import { clamp, lerp, wrapPi } from './math';
/** Directed road pieces. `d` is the sideways position from the reference line, positive towards the LEFT kerb (we keep left). */
export interface Pose { x: number; z: number; h: number }
export class Lane {
  len = 0; cum: number[] = [0]; next: Lane[] = []; opp: Lane | null = null; s0 = 0; s1 = 0; sig: Signal | null = null; phase = 0; occ: number[] = [];
  constructor(public id: number, public from: number, public to: number, public p: number[], public d0: number, public d1: number, public v: number, public rank: number, public name: string, public one: boolean, public ring: boolean, public park: number) {
    for (let i = 2; i < p.length; i += 2) this.cum.push(this.len += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])); this.s1 = this.len;
  }
  get width() { return this.d1 - this.d0; }
  private seg(s: number) { const c = this.cum; let lo = 0, hi = c.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; } return lo; }
  at(s: number, d = 0, out: Pose = { x: 0, z: 0, h: 0 }): Pose {
    const i = this.seg(clamp(s, 0, this.len)), p = this.p, L = this.cum[i + 1] - this.cum[i] || 1, t = (s - this.cum[i]) / L, ux = (p[i * 2 + 2] - p[i * 2]) / L, uz = (p[i * 2 + 3] - p[i * 2 + 1]) / L;
    let h = Math.atan2(ux, uz); const n = this.cum.length - 1; // soften heading across vertices
    if (t < .5 && i > 0) { const h0 = Math.atan2(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]); h += wrapPi(h0 - h) * (.5 - clamp(t)) ; } else if (t > .5 && i < n - 1) { const h1 = Math.atan2(p[i * 2 + 4] - p[i * 2 + 2], p[i * 2 + 5] - p[i * 2 + 3]); h += wrapPi(h1 - h) * (clamp(t) - .5); }
    out.x = lerp(p[i * 2], p[i * 2 + 2], t) + Math.cos(h) * d; out.z = lerp(p[i * 2 + 1], p[i * 2 + 3], t) - Math.sin(h) * d; out.h = h; return out;
  }
  project(x: number, z: number) { let bd = Infinity, bs = 0, bl = 0; const p = this.p; for (let i = 0; i < p.length - 2; i += 2) { const ux = p[i + 2] - p[i], uz = p[i + 3] - p[i + 1], L2 = ux * ux + uz * uz || 1, t = clamp(((x - p[i]) * ux + (z - p[i + 1]) * uz) / L2), dx = x - p[i] - ux * t, dz = z - p[i + 1] - uz * t, d = dx * dx + dz * dz; if (d < bd) { bd = d; const L = Math.sqrt(L2); bs = this.cum[i / 2] + t * L; bl = (dx * uz - dz * ux) / L; } } return { s: bs, d: bl, dist: Math.sqrt(bd) }; }
}
export class Signal {
  t = 0; phase = 0; n = 1; yellow = false; lanes: Lane[] = [];
  constructor(public name: string, public x: number, public z: number, public r: number, public green = 14, public amber = 3) {}
  step(dt: number) { this.t += dt; const T = this.green + this.amber; if (this.t > T) { this.t -= T; this.phase = (this.phase + 1) % this.n; } this.yellow = this.t > this.green; }
  state(l: Lane): 'g' | 'y' | 'r' { return l.phase !== this.phase ? 'r' : this.yellow ? 'y' : 'g'; }
  remain(l: Lane) { const T = this.green + this.amber; return l.phase === this.phase ? Math.max(0, this.green - this.t) : ((l.phase - this.phase - 1 + this.n) % this.n) * T + T - this.t; }
}
export interface NodeInfo { x: number; z: number; b: number; out: Lane[]; in: Lane[]; r: number }
export class RoadGraph {
  lanes: Lane[] = []; nodes: NodeInfo[] = []; signals: Signal[] = []; private g = new Map<number, Lane[]>(); private cell = 40;
  addNode(x: number, z: number, b = 0) { this.nodes.push({ x, z, b, out: [], in: [], r: 0 }); return this.nodes.length - 1; }
  addLane(from: number, to: number, p: number[], d0: number, d1: number, v: number, rank: number, name: string, one: boolean, ring = false, park = 0) { const l = new Lane(this.lanes.length, from, to, p, d0, d1, v, rank, name, one, ring, park); this.lanes.push(l); this.nodes[from].out.push(l); this.nodes[to].in.push(l); return l; }
  addRoad(a: number, z: number, p: number[], w: number, one: boolean, v: number, rank: number, name: string, ring = false, park = 0) {
    if (one) return [this.addLane(a, z, p, -w / 2, w / 2, v, rank, name, true, ring, park)];
    const q: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) q.push(p[i], p[i + 1]); const f = this.addLane(a, z, p, 0, w / 2, v, rank, name, false, ring, park), b = this.addLane(z, a, q, 0, w / 2, v, rank, name, false, ring, park); f.opp = b; b.opp = f; return [f, b];
  }
  finish() {
    for (const n of this.nodes) { let r = 0; for (const l of [...n.out, ...n.in]) r = Math.max(r, l.one ? l.width / 2 : l.width); n.r = n.in.length + n.out.length <= 2 && !n.b ? .5 : r + 2.2; }
    for (const l of this.lanes) { const ring = l.ring ? .35 : 1; l.s0 = Math.min(this.nodes[l.from].b ? 0 : this.nodes[l.from].r * ring, l.len * .34); l.s1 = l.len - Math.min(this.nodes[l.to].b ? 0 : this.nodes[l.to].r * ring, l.len * .34); const n = this.nodes[l.to]; l.next = n.out.filter(o => o !== l.opp); if (!l.next.length && !n.b && l.opp) l.next = [l.opp];
      const h = this.hashOf(l); for (const k of h) { let a = this.g.get(k); if (!a) this.g.set(k, (a = [])); a.push(l); } }
    for (const s of this.signals) { const inn = this.lanes.filter(l => { const a = this.nodes[l.from], b = this.nodes[l.to]; return Math.hypot(b.x - s.x, b.z - s.z) < s.r && Math.hypot(a.x - s.x, a.z - s.z) >= s.r * .8 && l.len > 14; }), ph: number[] = []; for (const l of inn) { const h = l.at(l.len - 1).h, ax = ((h % Math.PI) + Math.PI) % Math.PI; let k = ph.findIndex(q => Math.min(Math.abs(q - ax), Math.PI - Math.abs(q - ax)) < .62); if (k < 0) { ph.push(ax); k = ph.length - 1; } l.sig = s; l.phase = k; } s.lanes = inn; s.n = Math.max(1, ph.length); }
    this.signals = this.signals.filter(s => s.lanes.length > 1 && s.n > 1); for (const l of this.lanes) if (l.sig && !this.signals.includes(l.sig)) l.sig = null;
  }
  private hashOf(l: Lane) { const s = new Set<number>(); for (let q = 0; q <= l.len; q += 10) { const p = l.at(q); for (const [a, b] of [[0, 0], [9, 9], [-9, 9], [9, -9], [-9, -9]]) s.add(this.key(p.x + a, p.z + b)); } const e = l.at(l.len); s.add(this.key(e.x, e.z)); return s; }
  private key(x: number, z: number) { return Math.floor(x / this.cell) * 1000003 + Math.floor(z / this.cell); }
  near(x: number, z: number) { return this.g.get(this.key(x, z)) ?? []; }
  /** best matching lane for a position and heading (heading optional) */
  locate(x: number, z: number, h?: number) { let best: { l: Lane; s: number; d: number; dist: number } | null = null, bs = Infinity; for (const l of this.near(x, z)) { const p = l.project(x, z), over = Math.max(0, l.d0 - p.d, p.d - l.d1); let sc = over * 2 + Math.abs(p.d - (l.d0 + l.d1) / 2) * .1 + (p.s <= 0 || p.s >= l.len ? 1.5 : 0); if (over > 6 || p.dist > 16) continue; if (h !== undefined) sc += Math.abs(wrapPi(l.at(p.s).h - h)) * 1.6; if (sc < bs) { bs = sc; best = { l, ...p }; } } return best; }
  nearest(x: number, z: number, minRank = 0) { let b = { l: this.lanes[0], s: 0, d: 0, dist: 1e9 }; for (const l of this.lanes) { if (l.rank < minRank) continue; const p = l.project(x, z); if (p.dist < b.dist) b = { l, ...p }; } return b; }
  /** shortest drive between two lanes (Dijkstra on length) */
  route(from: Lane, to: { x: number; z: number }) { const goal = this.locate(to.x, to.z) ?? this.nearest(to.x, to.z); const goals = new Set([goal.l, goal.l.opp].filter(Boolean) as Lane[]), dist = new Map<Lane, number>([[from, 0]]), prev = new Map<Lane, Lane>(), open = [from]; while (open.length) { let k = 0; for (let i = 1; i < open.length; i++) if (dist.get(open[i])! < dist.get(open[k])!) k = i; const l = open.splice(k, 1)[0]; if (goals.has(l)) { const r = [l]; let q = l; while (prev.has(q)) { q = prev.get(q)!; r.unshift(q); } return r; } for (const n of l.next) { const D = dist.get(l)! + n.len / (n.rank + 1) + 6; if (D < (dist.get(n) ?? Infinity)) { if (!dist.has(n)) open.push(n); dist.set(n, D); prev.set(n, l); } } } return []; }
}
/** smooth turn between two poses */
export function connector(a: Pose, b: Pose, n = 9): number[] { const L = Math.hypot(b.x - a.x, b.z - a.z), k = Math.max(.6, L * .42), uturn = Math.abs(wrapPi(b.h - a.h)) > 2.6 ? 1.6 : 1, x1 = a.x + Math.sin(a.h) * k * uturn, z1 = a.z + Math.cos(a.h) * k * uturn, x2 = b.x - Math.sin(b.h) * k * uturn, z2 = b.z - Math.cos(b.h) * k * uturn, o: number[] = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; o.push(u * u * u * a.x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * b.x, u * u * u * a.z + 3 * u * u * t * z1 + 3 * u * t * t * z2 + t * t * t * b.z); } return o; }
