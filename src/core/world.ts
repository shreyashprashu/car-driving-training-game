import { clamp, pointInRings, Rng, smooth } from './math';
import { RoadGraph, Signal, type Pose } from './roads';
import { Solids } from './solids';
import type { CityMap, Text } from './types';
export interface Prop { t: string; x: number; z: number; h: number; s?: number; v?: number; y?: number; /** heading it was knocked over towards */ fall?: number }
export interface Parked { t: string; x: number; z: number; h: number; v: number }
export interface Hole { x: number; z: number; r: number; d: number }
export interface Breaker { x: number; z: number; h: number; hw: number; hl: number; up: number; paint: boolean }
export interface Drain { p: number[]; w: number }
export type Surface = 'road' | 'foot' | 'dirt' | 'median';
/** What the car, traffic, lessons and renderer can ask of any place you can drive in. */
export interface World {
  kind: 'city' | 'ground' | 'highway'; graph: RoadGraph; solids: Solids; props: Prop[]; parked: Parked[]; holes: Hole[]; breakers: Breaker[]; drains: Drain[]; spawn: Pose; limit: number;
  surface(x: number, z: number): Surface; base(x: number, z: number): number; slope(x: number, z: number, h: number): number; inDrain(x: number, z: number): boolean;
}
export const KERB = .13;
class Hash<T> { m = new Map<number, T[]>(); constructor(public c: number) {} k(x: number, z: number) { return Math.floor(x / this.c) * 1000003 + Math.floor(z / this.c); } add(x: number, z: number, r: number, t: T) { const c = this.c; for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++) for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) { const k = i * 1000003 + j; let a = this.m.get(k); if (!a) this.m.set(k, (a = [])); a.push(t); } } at(x: number, z: number) { return this.m.get(this.k(x, z)); } }
/** Road-surface features shared by every world: speed breakers and potholes. */
export class Bumps {
  private hh = new Hash<Hole>(6); private bh = new Hash<Breaker>(6);
  constructor(holes: Hole[], breakers: Breaker[]) { for (const h of holes) this.hh.add(h.x, h.z, h.r, h); for (const b of breakers) this.bh.add(b.x, b.z, Math.hypot(b.hw, b.hl), b); }
  at(x: number, z: number) { let y = 0; for (const b of this.bh.at(x, z) ?? []) { const c = Math.cos(b.h), s = Math.sin(b.h), dx = x - b.x, dz = z - b.z, l = dx * s + dz * c, w = dx * c - dz * s; if (Math.abs(l) < b.hl && Math.abs(w) < b.hw) y = Math.max(y, b.up * Math.cos(l / b.hl * Math.PI / 2)); } for (const h of this.hh.at(x, z) ?? []) { const d = Math.hypot(x - h.x, z - h.z) / h.r; if (d < 1) y -= h.d * smooth(1, .55, d); } return y; }
  hole(x: number, z: number) { for (const h of this.hh.at(x, z) ?? []) if (Math.hypot(x - h.x, z - h.z) < h.r * .85) return h; return null; }
  breaker(x: number, z: number) { for (const b of this.bh.at(x, z) ?? []) { const c = Math.cos(b.h), s = Math.sin(b.h), dx = x - b.x, dz = z - b.z; if (Math.abs(dx * s + dz * c) < b.hl && Math.abs(dx * c - dz * s) < b.hw) return b; } return null; }
}
export function buildGraph(m: CityMap) {
  const g = new RoadGraph(); for (const n of m.nodes) g.addNode(...n); for (const e of m.edges) g.addRoad(e[0], e[1], e[10], e[3], !!e[2], e[4] / 3.6, e[5], e[9], !!e[7], e[6]);
  for (const s of m.signals) g.signals.push(new Signal(s.name, s.x, s.z, s.r)); g.finish(); return g;
}
export class CityWorld implements World {
  kind = 'city' as const; graph: RoadGraph; solids = new Solids(); props: Prop[] = []; parked: Parked[] = []; holes: Hole[] = []; breakers: Breaker[] = []; drains: Drain[] = []; spawn: Pose = { x: 0, z: 0, h: 0 }; limit = 40; wires: number[][] = []; private dh = new Hash<number[]>(6); bumps: Bumps;
  constructor(public map: CityMap, seed: number, public chaos = 1) {
    const g = (this.graph = buildGraph(map)), fix = new Rng(4242), r = new Rng(seed), S = this.solids, ring = (p: number[], tag: string) => { for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) S.wall(p[j], p[j + 1], p[i], p[i + 1], tag); };
    // ---- walls
    for (const b of map.buildings) { const [x, z, h, w, d] = b, c = Math.cos(h), s = Math.sin(h), q = (a: number, e: number): [number, number] => [x + c * a + s * e, z - s * a + c * e], A = q(-w / 2, d / 2), B = q(w / 2, d / 2), C = q(w / 2, -d / 2), D = q(-w / 2, -d / 2); S.wall(...A, ...B, 'house'); S.wall(...B, ...C, 'house'); S.wall(...D, ...A, 'house'); }
    for (const b of map.real) ring(b[3], 'house'); for (const m of map.medians) ring(m, 'divider'); for (const m of map.islands) ring(m, 'divider'); for (const q of map.statues ?? []) this.props.push({ t: q.t, x: q.x, z: q.z, h: q.h }); for (const w of map.water) ring(w, 'railing'); for (const q of map.greens) ring(q[2], 'wall');
    // ---- kerb side: drains, poles, wires, lamps, trees
    for (const k of map.kerbs) {
      const n = k.length, area = signed(k); if (Math.abs(area) < 120) continue; let run: number[] = [], on = false, dist = 0, nextPole = fix.range(4, 26), lastPole: number[] | null = null, nextTree = fix.range(8, 30), seg = 0;
      const flush = () => { if (run.length >= 8) { this.drains.push({ p: run, w: .42 }); } run = []; };
      for (let i = 0; i < n; i += 2) {
        const ax = k[i], az = k[i + 1], bx = k[(i + 2) % n], bz = k[(i + 3) % n], L = Math.hypot(bx - ax, bz - az); if (L < .01) continue; const ux = (bx - ax) / L, uz = (bz - az) / L, nx = uz, nz = -ux; // outward from the paved area
        const mx = (ax + bx) / 2, mz = (az + bz) / 2, near = g.locate(mx - nx * 1.2, mz - nz * 1.2), rank = near?.l.rank ?? 1, clear = near && near.s > near.l.s0 + 3 && near.s < near.l.s1 - 3;
        if (seg <= 0) { on = fix.chance(rank >= 3 ? .25 : .62); seg = fix.range(25, 70); } seg -= L;
        const inMed = map.medians.some(m => pointInRings([m], mx + nx * .3, mz + nz * .3)) || map.islands.some(m => pointInRings([m], mx + nx * .3, mz + nz * .3)), inWater = map.water.some(w => pointInRings([w], mx + nx * 2.4, mz + nz * 2.4));
        if (on && clear && !inMed && L < 60 && L > .4) { if (!run.length) run.push(ax + nx * .3, az + nz * .3); run.push(bx + nx * .3, bz + nz * .3); } else flush();
        for (; nextPole < dist + L && clear; nextPole += rank >= 3 ? 27 : 34) { const t = nextPole - dist; if (t < 0) { nextPole = dist + 1; continue; } const x = ax + ux * t + nx * (inMed ? .55 : rank >= 2 ? .85 : .62), z = az + uz * t + nz * (inMed ? .55 : rank >= 2 ? .85 : .62), h = Math.atan2(-nx, -nz); if (inMed) { if (fix.chance(.5)) { this.props.push({ t: 'lamp2', x: x + nx * .1, z: z + nz * .1, h }); } } else { S.post(x, z, .14, 'pole'); this.props.push({ t: 'pole', x, z, h, v: fix.int(0, 9) }); if (lastPole && Math.hypot(lastPole[0] - x, lastPole[1] - z) < 46) this.wires.push([lastPole[0], lastPole[1], x, z]); lastPole = [x, z]; if (rank >= 2 && fix.chance(.75)) this.props.push({ t: 'arm', x, z, h }); } }
        if (nextPole < dist + L) nextPole = dist + L + 2;
        for (; nextTree < dist + L; nextTree += fix.range(rank >= 3 ? 16 : 22, 48)) { const t = nextTree - dist, o = rank >= 2 ? 1.35 : .5; if (t < 0 || inMed || (rank < 2 && !inWater)) continue; const x = ax + ux * t + nx * o, z = az + uz * t + nz * o; if (clear && fix.chance(.6)) { S.post(x, z, .17, 'tree'); this.props.push({ t: 'tree' + fix.int(0, 2), x, z, h: fix.range(0, 6), s: fix.range(.55, .85) }); } }
        dist += L;
      } flush();
    }
    for (const d of this.drains) for (let i = 0; i < d.p.length - 2; i += 2) { const q = [d.p[i], d.p[i + 1], d.p[i + 2], d.p[i + 3]], L = Math.hypot(q[2] - q[0], q[3] - q[1]); for (let s = 0; s <= L; s += 4) this.dh.add(q[0] + (q[2] - q[0]) * s / (L || 1), q[1] + (q[3] - q[1]) * s / (L || 1), 1, q); }
    // ---- greens and medians
    for (const [kind, , p] of map.greens) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); } const n = clamp((x1 - x0) * (z1 - z0) / 260, 2, 90); for (let i = 0; i < n; i++) { const x = fix.range(x0, x1), z = fix.range(z0, z1); if (pointInRings([p], x, z) && pointInRings([p], x + 3, z) && pointInRings([p], x - 3, z) && pointInRings([p], x, z + 3) && pointInRings([p], x, z - 3)) this.props.push({ t: 'tree' + fix.int(0, 2), x, z, h: fix.range(0, 6), s: fix.range(.8, 1.35) }); } }
    for (const m of map.medians) for (let i = 0; i < m.length; i += 2) { const j = (i + 2) % m.length, L = Math.hypot(m[j] - m[i], m[j + 1] - m[i + 1]); for (let s = 2.5; s < L; s += 5.5) { const x = m[i] + (m[j] - m[i]) * s / L, z = m[i + 1] + (m[j + 1] - m[i + 1]) * s / L, nx = -(m[j + 1] - m[i + 1]) / L, nz = (m[j] - m[i]) / L, sg = pointInRings([m], x + nx * .35, z + nz * .35) ? 1 : -1; if (fix.chance(.4)) this.props.push({ t: 'shrub', x: x + nx * .4 * sg, z: z + nz * .4 * sg, h: fix.range(0, 6), s: fix.range(.6, 1.1) }); } }
    // ---- things that change on every drive
    for (const l of g.lanes) {
      const usable = l.s1 - l.s0; if (usable < 14) continue; const a = g.nodes[l.from], b = g.nodes[l.to], P = (s: number, d: number) => l.at(s, d);
      if (l.rank <= 2 || r.chance(.5)) for (let n = Math.floor(usable / (l.rank >= 3 ? 90 : 42) * chaos + r.next()); n > 0; n--) { const s = r.range(l.s0 + 3, l.s1 - 3), d = r.range(l.d0 + .7, l.d1 - .8), q = P(s, d); this.holes.push({ x: q.x, z: q.z, r: r.range(.35, .8), d: r.range(.045, .1) }); }
      if (l.rank <= 2 && !l.ring && usable > 45 && (l.one || l.from < l.to) && fix.chance(l.rank === 2 ? .55 : .3)) { const s = fix.chance(.5) ? l.s1 - 7 : (l.s0 + l.s1) / 2, W = l.one ? l.width / 2 : l.d1, q = P(s, 0); this.breakers.push({ x: q.x, z: q.z, h: q.h, hw: W - .15, hl: .48, up: .085, paint: fix.chance(.7) }); }
      if (b.b) { const q = P(l.len - 7, (l.d0 + l.d1) / 2), W = l.width / 2, c = Math.cos(q.h), s = Math.sin(q.h); this.props.push({ t: 'closed', x: q.x, z: q.z, h: q.h + Math.PI }); S.wall(q.x - c * W, q.z + s * W, q.x + c * W, q.z - s * W, 'closed'); }
      if (l.park && l.d1 - l.d0 > 3.4) for (let s = l.s0 + 8; s < l.s1 - 9;) { if (!r.chance(l.park)) { s += r.range(6, 13); continue; } const roomy = l.width > 4.4, t = r.weighted(roomy ? [{ w: 3, v: 'hatch' }, { w: 2, v: 'sedan' }, { w: 2, v: 'suv' }, { w: 4, v: 'auto' }, { w: 9, v: 'bikes' }, { w: 2, v: 'tempo' }, { w: 2, v: 'thela' }] : [{ w: 9, v: 'bikes' }, { w: 2, v: 'auto' }, { w: 1, v: 'thela' }]); if (t === 'bikes') { const n = r.int(2, 5); for (let i = 0; i < n; i++) { const q = P(s, l.d1 - (l.rank > 2 ? .9 : .45)); this.parked.push({ t: r.chance(.6) ? 'pbike' : 'pscooter', x: q.x, z: q.z, h: q.h + (l.rank > 2 ? -1.05 : -.12) + r.range(-.12, .12), v: r.int(0, 99) }); s += l.rank > 2 ? .95 : 2.3; } s += 4; } else { const w = t === 'suv' ? 1.85 : t === 'auto' ? 1.32 : t === 'thela' ? 1.1 : 1.7, q = P(s, l.d1 - w / 2 - .06); this.parked.push({ t: t === 'auto' ? 'pauto' : t, x: q.x, z: q.z, h: q.h + r.range(-.06, .06), v: r.int(0, 99) }); s += r.range(6, 9); } }
      if (l.rank >= 2) for (let s = l.s0 + 5; s < l.s1 - 5; s += r.range(24, 60)) if (r.chance(.55)) { const q = P(s, l.d1 + 1.05); if (this.surface(q.x, q.z) !== 'foot') continue; const t = r.pick(['chai', 'paan', 'bin', 'bench', 'juice']); this.props.push({ t, x: q.x, z: q.z, h: q.h - Math.PI / 2 }); S.post(q.x, q.z, t === 'bin' ? .3 : .55, 'stall', t === 'bin'); }
      if (a.b && !b.b && r.chance(.2)) this.props.push({ t: 'cone', x: P(9, l.d0 + .3).x, z: P(9, l.d0 + .3).z, h: 0 });
    }
    for (const s of g.signals) for (const l of s.lanes) { const q = l.at(l.s1 + .5, l.d1 + .75); this.props.push({ t: 'signal', x: q.x, z: q.z, h: q.h + Math.PI, v: g.signals.indexOf(s) * 16 + l.phase }); S.post(q.x, q.z, .12, 'pole'); }
    this.bumps = new Bumps(this.holes, this.breakers); this.start(map.places[0].id);
  }
  /** put the player on the left side of a road near a named place */
  start(id: string) { const p = this.map.places.find(q => q.id === id) ?? this.map.places[0]; let best: Pose | null = null, bd = 1e9; for (const l of this.graph.lanes) { if (l.rank < 2 || l.s1 - l.s0 < 45 || this.graph.nodes[l.from].b || l.ring) continue; const s = l.s0 + Math.min(16, (l.s1 - l.s0) * .3), q = l.at(s, l.d1 - 1.35), d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; best = { ...q }; } } this.spawn = best!; const S = this.spawn; this.parked = this.parked.filter(v => Math.hypot(v.x - S.x, v.z - S.z) > 13); return S; }
  tileAt(x: number, z: number) { const T = this.map.tile; return this.map.tiles[Math.floor(x / T) + ',' + Math.floor(z / T)]; }
  surface(x: number, z: number): Surface { const t = this.tileAt(x, z); if (!t) return 'dirt'; for (const r of t.r) if (pointInRings(r, x, z)) return 'road'; for (const r of t.m) if (pointInRings(r, x, z)) return 'median'; for (const r of t.f) if (pointInRings(r, x, z)) return 'foot'; return 'dirt'; }
  base(x: number, z: number) { return this.surface(x, z) === 'road' ? this.bumps.at(x, z) : KERB; }
  slope() { return 0; }
  inDrain(x: number, z: number) { for (const q of this.dh.at(x, z) ?? []) { const ux = q[2] - q[0], uz = q[3] - q[1], L2 = ux * ux + uz * uz || 1, t = clamp(((x - q[0]) * ux + (z - q[1]) * uz) / L2); if (Math.hypot(x - q[0] - ux * t, z - q[1] - uz * t) < .2) return true; } return false; }
}
const signed = (p: number[]) => { let a = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1]; return a / 2; };
/** Flat practice ground with a hump-back ramp for hill starts. Lessons add their own cones, lines and bays. */
export class GroundWorld implements World {
  kind = 'ground' as const; graph = new RoadGraph(); solids = new Solids(4); props: Prop[] = []; parked: Parked[] = []; holes: Hole[] = []; breakers: Breaker[] = []; drains: Drain[] = []; spawn: Pose = { x: 0, z: 0, h: 0 }; limit = 30; bumps = new Bumps([], []);
  static W = 74; static L = 96; static ramp = { x: 52, w: 5, z0: -62, up: 26, top: 14, down: 26, h: 2.75 };
  constructor() { const W = GroundWorld.W, L = GroundWorld.L, r = new Rng(7); this.solids.wall(-W, -L, W, -L, 'wall'); this.solids.wall(W, -L, W, L, 'wall'); this.solids.wall(W, L, -W, L, 'wall'); this.solids.wall(-W, L, -W, -L, 'wall'); for (let i = 0; i < 90; i++) { const a = i / 90 * 6.283 + r.range(-.02, .02), k = r.range(1.08, 1.9), x = Math.sin(a) * W * 1.35 * k, z = Math.cos(a) * L * 1.3 * k; if (Math.abs(x) > W + 4 || Math.abs(z) > L + 4) this.props.push({ t: 'tree' + r.int(0, 2), x, z, h: r.range(0, 6), s: r.range(.9, 1.6) }); } const q = GroundWorld.ramp, zl = q.z0 + q.up + q.top + q.down; for (const k of [-1, 1]) this.solids.wall(q.x + k * (q.w + .25), q.z0 + 5, q.x + k * (q.w + .25), zl - 5, 'divider'); }
  refresh() { this.bumps = new Bumps(this.holes, this.breakers); }
  surface(): Surface { return 'road'; }
  private hill(x: number, z: number) { const r = GroundWorld.ramp; if (Math.abs(x - r.x) > r.w + .3) return 0; const a = z - r.z0; return r.h * smooth(0, r.up, a) * smooth(r.up + r.top + r.down, r.up + r.top, a); }
  base(x: number, z: number) { return this.hill(x, z) + this.bumps.at(x, z); }
  slope(x: number, z: number, h: number) { const e = .6; return Math.atan2(this.hill(x + Math.sin(h) * e, z + Math.cos(h) * e) - this.hill(x - Math.sin(h) * e, z - Math.cos(h) * e), 2 * e); }
  inDrain() { return false; }
}
/** Endless-feeling hill highway: a long random centreline with gentle bends and climbs, new on every drive. */
export class HighwayWorld implements World {
  kind = 'highway' as const; graph = new RoadGraph(); solids = new Solids(10); props: Prop[] = []; parked: Parked[] = []; holes: Hole[] = []; breakers: Breaker[] = []; drains: Drain[] = []; spawn: Pose; limit = 80; bumps: Bumps;
  static STEP = 10; static MED = 1.6; static EDGE = 11.2; static LANE = 3.6; pts: number[] = []; y: number[] = []; hd: number[] = []; private ph: number[] = []; private h = new Hash<number>(30);
  constructor(seed: number, public km = 14) {
    const r = new Rng(seed), n = Math.round(km * 1000 / 10), ph = (this.ph = Array.from({ length: 8 }, () => r.range(0, 6.28))); let x = 0, z = 0, h = 0;
    for (let i = 0; i <= n; i++) { this.pts.push(x, z); this.hd.push(h); const s = i * 10, f = smooth(150, 500, s); h = f * (Math.sin(s / 520 + ph[0]) * .42 + Math.sin(s / 1130 + ph[1]) * .5 + Math.sin(s / 260 + ph[2]) * .1) - f * (Math.sin(ph[0]) * .42 + Math.sin(ph[1]) * .5) * .4; this.y.push(f * (Math.sin(s / 430 + ph[3]) * 13 + Math.sin(s / 1050 + ph[4]) * 34)); x += Math.sin(h) * 10; z += Math.cos(h) * 10; }
    for (let i = 0; i <= n; i++) this.h.add(this.pts[i * 2], this.pts[i * 2 + 1], 34, i);
    const g = this.graph, a = g.addNode(0, 0, 1), b = g.addNode(x, z, 1), q: number[] = []; for (let i = this.pts.length - 2; i >= 0; i -= 2) q.push(this.pts[i], this.pts[i + 1]); const M = HighwayWorld.MED, E = HighwayWorld.EDGE; const f = g.addLane(a, b, this.pts, M, E, 80 / 3.6, 5, 'NH-20', false), k = g.addLane(b, a, q, M, E, 80 / 3.6, 5, 'NH-20', false); f.opp = k; k.opp = f; g.finish(); f.next = []; k.next = [];
    for (let i = 0; i < n; i++) { const A = this.off(i, 0), B = this.off(i + 1, 0); this.solids.wall(A[0], A[1], B[0], B[1], 'divider'); for (const e of [-1, 1]) { const C = this.off(i, e * (E + 1.1)), D = this.off(i + 1, e * (E + 1.1)); this.solids.wall(C[0], C[1], D[0], D[1], 'rail'); } }
    for (let i = 6; i < n; i++) { const s = i * 10, P = (d: number, t: string, sc = 1, v = 0) => { const p = this.off(i, d); this.props.push({ t, x: p[0], z: p[1], h: this.hd[i], s: sc, v, y: this.y[i] }); }; for (const e of [-1, 1]) { if (r.chance(.75)) P(e * r.range(17, 46), 'tree' + r.int(0, 2), r.range(.9, 1.7)); if (r.chance(.4)) P(e * r.range(46, 90), 'tree' + r.int(0, 2), r.range(1.2, 2)); } if (i % 100 === 50) { P(E + 1.7, 'km', 1, Math.round(40 - s / 1000)); } if (i % 240 === 120) P(0, 'gantry', 1, i / 240 | 0); if (i % 70 === 35 && r.chance(.7)) P(E + 2.2, 'hsign', 1, r.int(0, 5)); if (r.chance(.012)) { P(21, 'dhaba', 1, r.int(0, 3)); } if (r.chance(.05)) { const p = this.off(i, r.range(M + 1, E - 1.4)); this.holes.push({ x: p[0], z: p[1], r: r.range(.3, .6), d: r.range(.04, .07) }); } if (i > 30 && r.chance(.016)) { const p = this.off(i, E - .5); this.parked.push({ t: r.chance(.7) ? 'truck' : 'sedan', x: p[0], z: p[1], h: this.hd[i], v: r.int(0, 9) }); for (const o of [2, 3, 4]) { const c = this.off(i - o, E - .7); this.props.push({ t: 'branch', x: c[0], z: c[1], h: r.range(0, 6), y: this.y[i - o] }); } } }
    for (const i of [1, n - 2]) { const A = this.off(i, -E - 1.1), B = this.off(i, E + 1.1); this.solids.wall(A[0], A[1], B[0], B[1], 'closed'); for (const d of [-9, -4.4, 4.4, 9]) { const p = this.off(i, d); this.props.push({ t: 'closed', x: p[0], z: p[1], h: this.hd[i], y: this.y[i] }); } }
    this.bumps = new Bumps(this.holes, []); const p = this.off(5, E - 1.6); this.spawn = { x: p[0], z: p[1], h: this.hd[5] };
  }
  get length() { return (this.hd.length - 1) * HighwayWorld.STEP; }
  off(i: number, d: number): [number, number] { const h = i > 0 && i < this.hd.length - 1 ? (this.hd[i] + this.hd[i - 1]) / 2 : this.hd[i]; return [this.pts[i * 2] + Math.cos(h) * d, this.pts[i * 2 + 1] - Math.sin(h) * d]; }
  /** height of the hillside relative to the carriageway */
  land(i: number, d: number) { const a = Math.abs(d), e = smooth(HighwayWorld.EDGE + 3, 70, a), s = i * 10, k = d < 0 ? 1 : 0, p = this.ph; return e * (Math.sin(s / 190 + p[5 + k]) * 15 + Math.sin(s / 83 + d / 37 + p[6]) * 5 + 4) + smooth(60, 130, a) * (18 + Math.sin(s / 310 + p[7] + k * 2) * 16) - smooth(HighwayWorld.EDGE + 1.4, HighwayWorld.EDGE + 4, a) * .35; }
  /** position along the road */
  where(x: number, z: number) { let bi = 0, bd = 1e18; for (const i of this.h.at(x, z) ?? []) { const d = (this.pts[i * 2] - x) ** 2 + (this.pts[i * 2 + 1] - z) ** 2; if (d < bd) { bd = d; bi = i; } } if (bd > 1e17) return null; const h = this.hd[Math.min(bi, this.hd.length - 1)], dx = x - this.pts[bi * 2], dz = z - this.pts[bi * 2 + 1], a = dx * Math.sin(h) + dz * Math.cos(h); return { i: bi, t: a / 10, s: bi * 10 + a, d: dx * Math.cos(h) - dz * Math.sin(h) }; }
  private hy(x: number, z: number) { const w = this.where(x, z); if (!w) return 0; const u = clamp(w.i + w.t, 0, this.y.length - 1.001), i = Math.floor(u); return this.y[i] + (this.y[i + 1] - this.y[i]) * (u - i); }
  surface(x: number, z: number): Surface { const w = this.where(x, z); if (!w) return 'dirt'; const d = Math.abs(w.d); return d < HighwayWorld.MED - .3 ? 'median' : d < HighwayWorld.EDGE ? 'road' : 'dirt'; }
  base(x: number, z: number) { return this.hy(x, z) + this.bumps.at(x, z); }
  slope(x: number, z: number, h: number) { return Math.atan2(this.hy(x + Math.sin(h) * 3, z + Math.cos(h) * 3) - this.hy(x - Math.sin(h) * 3, z - Math.cos(h) * 3), 6); }
  inDrain() { return false; }
}
export type PlaceName = { id: string; name: Text; x: number; z: number };
