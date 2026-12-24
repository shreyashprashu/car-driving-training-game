import { clamp, corners, damp, lerp, obbHit, Rng, wrapPi, type Obb } from './math';
import { connector, type Lane, type Pose } from './roads';
import type { World } from './world';
import type { TrafficSpec } from './types';
/**
 * Indian traffic: nobody owns a lane. Every agent follows its road but picks its own sideways position, squeezes into gaps,
 * swerves around potholes, stops without warning and honks. All choices are seeded per drive so no two drives match.
 */
export interface Stat { s: number; d: number; hw: number; hl: number; k: 'parked' | 'hole' | 'breaker' }
export type Horn = 'car' | 'beep' | 'truck' | 'auto' | 'none';
export class Agent implements Obb {
  x = 0; z = 0; h = 0; y = 0; v = 0; a = 0; hw: number; hl: number; lane: Lane | null = null; s = 0; d = 0; dT = 0; dP = 0; conn: { p: number[]; c: number[]; len: number; s: number; to: Lane; d: number } | null = null; next: Lane | null = null;
  rev = false; vmax = 8; nerve = .5; blink = 0; brake = 0; stop = 0; stopIn = 0; stuck = 0; ghost = 0; nudge = 0; horn = 0; hornCd = 0; think = 0; latCd = 0; paint = 0; dead = false; hit = 0; flash = 0;
  // people and animals
  walk: { mode: 'along' | 'cross' | 'stand' | 'flee'; dir: number; path?: { x0: number; z0: number; x1: number; z1: number; len: number; t: number }; wait: number; turn: boolean } | null = null; gait = 0; phase = 0; tagged = ''; /** what it is waiting for, and how far away */ by: Obb | null = null; lead = 1e9; back = 0; free = 0;
  constructor(public id: number, public t: TrafficSpec) { this.hw = t.w / 2; this.hl = t.l / 2; }
}
export interface Player extends Obb { v: number; steer?: number }
export interface TrafficOpts { mix: Record<string, number>; density: number; people: number; chaos: number; radius: number; seed: number }
export type TrafficEvent = { t: 'horn'; a: Agent; k: Horn } | { t: 'jumpred'; a: Agent };
let ids = 1;
export class Traffic {
  agents: Agent[] = []; events: TrafficEvent[] = []; r: Rng; stat = new Map<Lane, Stat[]>(); private bag: { w: number; v: string }[]; private folk: { w: number; v: string }[]; time = 0; frozen = false;
  constructor(public w: World, public o: TrafficOpts, private specs: Record<string, TrafficSpec>) {
    this.r = new Rng(o.seed); const e = Object.entries(o.mix); this.bag = e.filter(([k]) => !/person|animal/.test(specs[k].kind)).map(([v, w]) => ({ w, v })); this.folk = e.filter(([k]) => /person|animal/.test(specs[k].kind)).map(([v, w]) => ({ w, v }));
    const put = (x: number, z: number, h: number, hw: number, hl: number, k: Stat['k']) => { for (const l of w.graph.near(x, z)) { if (l.len > 3000 && k === 'parked' && false) continue; const p = l.project(x, z); if (p.d > l.d0 - 1 && p.d < l.d1 + 1.4 && p.dist < 16 && p.s > 0 && p.s < l.len) { const dh = l.at(p.s).h - h, c = Math.abs(Math.cos(dh)), s = Math.abs(Math.sin(dh)); let a = this.stat.get(l); if (!a) this.stat.set(l, (a = [])); a.push({ s: p.s, d: p.d, hw: hw * c + hl * s, hl: hl * c + hw * s, k }); } } };
    for (const v of w.parked) { const t = specs[v.t.replace(/^p(?=bike|scooter|auto)/, '')]; put(v.x, v.z, v.h, t.w / 2, t.l / 2, 'parked'); } for (const q of w.holes) put(q.x, q.z, 0, q.r, q.r, 'hole'); for (const b of w.breakers) put(b.x, b.z, b.h, b.hw, b.hl, 'breaker'); for (const a of this.stat.values()) a.sort((p, q) => p.s - q.s);
  }
  spawnAgent(id: string) { const a = new Agent(ids++, this.specs[id]); a.paint = this.r.int(0, a.t.paints.length - 1); a.nerve = this.r.next(); a.think = this.r.next() * .1; a.stopIn = this.r.range(6, 40) / Math.max(.05, a.t.stop * 2.2); a.phase = this.r.range(0, 6); this.agents.push(a); return a; }
  put(a: Agent, l: Lane, s: number, d: number, rev = false) { a.lane = l; a.s = s; a.d = a.dT = a.dP = d; a.rev = rev; this.pose(a); a.y = this.w.base(a.x, a.z); }
  private pose(a: Agent) { const p = a.lane!.at(a.s, a.d); a.x = p.x; a.z = p.z; a.h = a.rev ? wrapPi(p.h + Math.PI) : p.h; }
  private range(l: Lane, a: Agent): [number, number] { return [l.d0 + a.hw + .12, Math.max(l.d0 + a.hw + .13, l.d1 - a.hw - .12)]; }
  private prefer(l: Lane, a: Agent) { const [lo, hi] = this.range(l, a), k = a.t.kind, hw = l.rank >= 5; let f = k === 'two' ? this.r.range(.25, 1) : k === 'three' ? this.r.range(.55, 1) : k === 'cart' ? 1 : k === 'heavy' ? this.r.range(.2, .7) : this.r.range(.1, .85); if (hw) { const L = [.22, .6]; f = k === 'two' || k === 'three' ? .9 : k === 'heavy' ? this.r.pick([.2, .58, .58]) : this.r.pick(L); } return lerp(lo, hi, f); }
  private cruise(a: Agent, l: Lane) { const hw = l.rank >= 5; a.vmax = hw ? clamp(l.v * a.t.speed * this.r.range(.82, 1.18), 4, 34) : l.v * a.t.speed * this.r.range(.75, 1.1); }
  populate(p: Player, first = false) {
    const o = this.o, R = o.radius, hw = this.w.kind === 'highway'; let cars = 0, people = 0; for (const a of this.agents) if (a.walk) people++; else cars++;
    const lanes = hw ? this.w.graph.lanes : this.laneRing(p, R); if (!lanes.length) return;
    for (let k = 0; k < (first ? 400 : 3) && cars < o.density; k++) {
      const l = this.r.pick(lanes); let s: number; if (hw) { const q = l.project(p.x, p.z).s; s = q + (l.id === 0 ? this.r.range(-R * .6, R) : this.r.range(-R, R)); } else s = this.r.range(l.s0, l.s1); if (s < 2 || s > l.len - 4) continue; const pos = l.at(s, (l.d0 + l.d1) / 2), D = Math.hypot(pos.x - p.x, pos.z - p.z), front = (pos.x - p.x) * Math.sin(p.h) + (pos.z - p.z) * Math.cos(p.h) > 0; if (D > R || D < (first ? 13 : hw ? 130 : front ? 62 : 38)) continue;
      const id = this.r.weighted(this.bag), t = this.specs[id]; if (l.rank < 2 && (t.kind === 'heavy' || (t.w > 1.75 && this.r.chance(.7)))) continue; if (t.w > l.width - .5) continue; if (hw && (id === 'erick' || id === 'thela' || id === 'cycle')) continue; if (this.agents.some(a => Math.hypot(a.x - pos.x, a.z - pos.z) < a.hl + t.l / 2 + 2.5 && !a.walk)) continue;
      const a = this.spawnAgent(id), rev = l.one && !l.ring && l.rank >= 2 && this.r.chance(t.wrong * o.chaos); this.cruise(a, l); const [lo, hi] = this.range(l, a); this.put(a, l, s, rev ? hi : clamp(this.prefer(l, a), lo, hi), rev); if (rev) a.vmax *= .6; a.v = a.vmax * .7; if (this.clash(a)) { this.agents.pop(); continue; } cars++;
    }
    for (let k = 0; k < (first ? 200 : 2) && people < o.people; k++) {
      const l = this.r.pick(lanes), s = hw ? l.project(p.x, p.z).s + this.r.range(-60, R) : this.r.range(l.s0, l.s1); if (s < 2 || s > l.len - 2 || (hw && this.r.chance(.6))) continue; const side = l.d1 + (hw ? 3 : l.rank < 2 ? -.35 : .95), pos = l.at(s, side), D = Math.hypot(pos.x - p.x, pos.z - p.z); if (D > R * .8 || D < (first ? 9 : 45)) continue;
      const id = this.r.weighted(this.folk); if (this.specs[id].kind === 'animal' && this.agents.filter(a => a.t.kind === 'animal').length > 3) continue; const n = this.specs[id].kind === 'person' && this.r.chance(.3) ? this.r.int(2, 3) : 1; for (let i = 0; i < n; i++) { const a = this.spawnAgent(i ? this.r.pick(['man', 'saree', 'kurta', 'girl', 'boy']) : id); this.put(a, l, clamp(s + i * .7, 1, l.len - 1), side + (i % 2) * .45); a.walk = { mode: this.r.chance(.75) ? 'along' : 'stand', dir: this.r.chance(.5) ? 1 : -1, wait: this.r.range(2, 14), turn: false }; a.vmax = a.t.kind === 'animal' ? .7 : this.r.range(1, 1.5); people++; }
    }
  }
  private laneRing(p: Player, R: number) { const o: Lane[] = []; for (const l of this.w.graph.lanes) { const m = l.at(l.len / 2); if (Math.hypot(m.x - p.x, m.z - p.z) < R + l.len / 2 && l.s1 - l.s0 > 8) for (let i = 0; i < Math.max(1, l.rank * 2 - 1); i++) o.push(l); } return o; }
  clash(a: Obb) { return this.agents.some(b => b !== a && !b.walk && obbHit({ ...a, hw: a.hw + .15, hl: a.hl + .3 } as Obb, b)); }

  step(dt: number, p: Player) {
    this.time += dt; for (const s of this.w.graph.signals) s.step(dt); if (this.frozen) return; const R = this.o.radius * 1.2;
    for (let i = this.agents.length - 1; i >= 0; i--) { const a = this.agents[i]; if (a.dead || (Math.hypot(a.x - p.x, a.z - p.z) > R && !a.tagged)) this.agents.splice(i, 1); }
    // a knot right in front of a waiting player loosens by itself after a while
    if (p.v < .25 && p.v > -.25) this.idle += dt; else this.idle = 0; if (this.idle > 8) { this.idle = 5; for (const a of this.agents) if (!a.walk && a.v < .4 && a.stop <= 0 && Math.hypot(a.x - p.x, a.z - p.z) < 15 && (a.x - p.x) * Math.sin(p.h) + (a.z - p.z) * Math.cos(p.h) > 0 && !(a.lane?.sig && a.lane.sig.state(a.lane) !== 'g' && a.lane.s1 - a.s < 40)) a.free = 5; }
    for (const a of this.agents) { if (a.walk) this.person(a, dt, p); else this.drive(a, dt, p); }
    this.populate(p);
  }
  private idle = 0;
  private route(a: Agent) { const n = a.lane!.next.filter(l => l.width > a.hw * 2 + .4 && !(l.rank < 2 && a.t.kind === 'heavy')); const from = n.length ? n : a.lane!.next; if (!from.length) { a.next = null; return; } const h = a.lane!.at(a.lane!.len).h; a.next = this.r.weighted(from.map(l => { const turn = Math.abs(wrapPi(l.at(0).h - h)); return { w: (turn < .5 ? 4 : turn < 2 ? 1.3 : .15) * (l.rank + (this.w.graph.nodes[l.to].b ? .2 : 1)), v: l }; })); }
  private px = new Float64Array(8); private pz = new Float64Array(8); private pc = new Float64Array(8);
  /** sample the path this agent intends to drive */
  private path(a: Agent, look: number) {
    const n = 7, X = this.px, Z = this.pz, C = this.pc; let k = 0; X[0] = a.x; Z[0] = a.z; C[0] = 0; const tmp: Pose = { x: 0, z: 0, h: 0 };
    for (k = 1; k <= n; k++) { const q = look * k / n; if (a.conn) { const r = a.conn.s + q; if (r <= a.conn.len) along(a.conn, r, tmp); else a.conn.to.at(a.conn.to.s0 + r - a.conn.len, a.conn.d, tmp); } else { const l = a.lane!, s = a.rev ? a.s - q : a.s + q, e = l.s1; const m = q * swing(a) * .85, d = a.d + clamp((a.dT - a.d) * clamp(q / Math.max(4, a.v * 1.3)), -m, m); if (s <= e || !a.next || a.rev) l.at(clamp(s, 0, l.len), d, tmp); else { const b = a.next.at(a.next.s0, this.entry(a, a.next)), c = l.at(e, d), L = Math.max(1, Math.hypot(b.x - c.x, b.z - c.z)), t = (s - e) / L; if (t < 1) { const m = connector(c, b, 4), u = t * 4, i = Math.min(3, Math.floor(u)); tmp.x = lerp(m[i * 2], m[i * 2 + 2], u - i); tmp.z = lerp(m[i * 2 + 1], m[i * 2 + 3], u - i); } else a.next.at(a.next.s0 + (t - 1) * L, this.entry(a, a.next), tmp); } }
      X[k] = tmp.x; Z[k] = tmp.z; C[k] = C[k - 1] + Math.hypot(X[k] - X[k - 1], Z[k] - Z[k - 1]); }
    return n;
  }
  private entry(a: Agent, l: Lane) { const f = clamp((a.d - a.lane!.d0) / a.lane!.width), [lo, hi] = this.range(l, a); return clamp(lerp(l.d0, l.d1, f), lo, hi); }
  private seen: { al: number; lat: number; hw: number; hl: number; v: number; o: Obb | null; ped: boolean; on: boolean }[] = [];
  private look(a: Agent, p: Player, R: number) {
    const n = this.path(a, R), S = this.seen; S.length = 0; const test = (o: Obb & { v: number }, ped: boolean, who: Obb) => {
      const dx = o.x - a.x, dz = o.z - a.z; if (dx * dx + dz * dz > (R + 9) ** 2 || dx * Math.sin(a.h) + dz * Math.cos(a.h) < -a.hl - 5) return; let bd = 1e9, al = 0, lat = 0, sh = a.h;
      for (let i = 0; i < n; i++) { const ux = this.px[i + 1] - this.px[i], uz = this.pz[i + 1] - this.pz[i], L2 = ux * ux + uz * uz; if (L2 < 1e-6) continue; const L = Math.sqrt(L2), rx = o.x - this.px[i], rz = o.z - this.pz[i]; let t = (rx * ux + rz * uz) / L2; const tc = i === 0 ? Math.min(1, t) : clamp(t); const ex = rx - ux * tc, ez = rz - uz * tc, d = ex * ex + ez * ez; if (d < bd) { bd = d; al = this.pc[i] + tc * L; lat = (rx * uz - rz * ux) / L; sh = Math.atan2(ux, uz); } }
      const dh = o.h - sh, c = Math.abs(Math.cos(dh)), s = Math.abs(Math.sin(dh)); S.push({ al, lat, hw: o.hw * c + o.hl * s, hl: o.hl * c + o.hw * s, v: o.v * Math.cos(dh), o: who, ped, on: Math.cos(dh) < -.5 && o.v > .5 });
    };
    test(p, false, p); for (const b of this.agents) if (b !== a && !(a.free > 0 && !b.walk && b.v < 3)) { if (b.walk) { if (b.walk.mode === 'cross' || b.walk.mode === 'flee' || b.t.kind === 'animal' || b.d < (b.lane?.d1 ?? 0) + .1) test({ x: b.x, z: b.z, h: b.h, hw: .35, hl: b.t.kind === 'animal' ? b.hl : .35, v: b.v }, true, b); } else if (!(a.ghost > 0 && b.v < .6 && (a.conn || b.conn || a.lane !== b.lane))) test(b, false, b); }
    if (a.lane && !a.conn && a.free <= 0) { const st = this.stat.get(a.lane); if (st) for (const q of st) { const al = a.rev ? a.s - q.s : q.s - a.s; if (al < -4 || al > R) continue; const lat = (q.d - a.d) * (a.rev ? -1 : 1); if (q.k === 'parked') S.push({ al, lat, hw: q.hw, hl: q.hl, v: 0, o: null, ped: false, on: false }); } }
    return S;
  }
  private drive(a: Agent, dt: number, p: Player) {
    if (a.back > 0) { a.back -= dt; const sn = Math.sin(a.h), cs = Math.cos(a.h), free = (o: Obb) => { const dx = o.x - a.x, dz = o.z - a.z, f = dx * sn + dz * cs, w = Math.abs(dx * cs - dz * sn); return f > 0 || f < -a.hl - o.hl - .6 || w > a.hw + o.hw + .1; }; const ok = free(p) && this.agents.every(b => b === a || Math.abs(b.x - a.x) + Math.abs(b.z - a.z) > 9 || free(b)); if (a.conn && ok) { a.v = 0; const q: Pose = { x: 0, z: 0, h: 0 }; a.conn.s = Math.max(0, a.conn.s - .75 * dt); along(a.conn, a.conn.s, q); a.x = q.x; a.z = q.z; a.h = turnTo(a.h, q.h, dt * 4); return; } if (a.lane && !a.conn && ok) { a.v = 0; const k = .75 * dt; a.s = Math.max(a.lane.s0, a.s - (a.rev ? -k : k)); a.d += clamp(a.dT - a.d, -.35 * dt, .35 * dt); this.pose2(a, dt); a.brake = 0; return; } a.back = 0; }
    const l = a.lane!, two = a.t.kind === 'two', hwy = this.w.kind === 'highway'; a.think -= dt; a.hornCd -= dt; a.horn = Math.max(0, a.horn - dt); a.ghost = Math.max(0, a.ghost - dt); a.free = Math.max(0, a.free - dt); a.flash = Math.max(0, a.flash - dt); if (a.hit > 0) { a.hit -= dt; a.v = Math.max(0, a.v - 9 * dt); this.move(a, dt); return; }
    if (a.think <= 0) {
      a.think = .085 + this.r.next() * .03; if (!a.next && !a.conn && !a.rev) this.route(a);
      const R = clamp(a.v * a.v / (2 * a.t.brake * .55) + a.v * 1.3 + 9, 10, hwy ? 110 : 48), S = this.look(a, p, R), s0 = two ? .55 : a.t.kind === 'heavy' ? 1.7 : 1; let vD = a.vmax, acc: number, lead = 1e9, lv = 0, who: Obb | null = null, wped = false; const m = two ? .14 : .22;
      for (const q of S) { if (q.al + q.hl < 0) continue; const g = q.al - q.hl - a.hl, w = a.hw + q.hw + (g < -.05 ? -.1 : q.on ? .08 : m); if (Math.abs(q.lat) < w && !(g < -.05 && q.al < .25)) { if (g > -a.hl * 1.4 && g < lead) { lead = g; lv = q.v; who = q.o; wped = q.ped; } } }
      // slow for bends, breakers and signals
      if (a.conn || (a.next && l.s1 - a.s < 14)) { const h0 = a.h, h1 = a.conn ? a.conn.to.at(a.conn.to.s0).h : a.next!.at(a.next!.s0).h, t = Math.abs(wrapPi(h1 - h0)); vD = Math.min(vD, t > .35 ? lerp(5.6, 3.2, clamp((t - .35) / 1.2)) : vD); }
      if (!a.conn) { const st = this.stat.get(l); if (st) for (const q of st) if (q.k === 'breaker') { const al = a.rev ? a.s - q.s : q.s - a.s; if (al > -1.5 && al < 12) vD = Math.min(vD, two ? 4.2 : a.t.kind === 'heavy' ? 2.2 : 3); } }
      if (l.sig && !a.conn && !a.rev) { const st = l.sig.state(l), g = l.s1 - a.s - a.hl; if (st !== 'g' && g > -1 && g < 45 && (st === 'r' || g > a.v * a.v / 7)) { if (two && a.nerve > .88 && st === 'r' && a.v < 1.5 && l.sig.remain(l) < 4) { if (a.stuck > 2) this.events.push({ t: 'jumpred', a }); } else if (g < lead) { lead = Math.max(.05, g); lv = 0; who = null; } } }
      if (!a.next && !a.conn && !a.rev && l.len - a.s < 3) a.dead = true; if (a.rev && a.s < l.s0 + 2) a.dead = true;
      // spontaneous stops (passengers, tea, phone calls)
      if (a.t.stop > 0 && !a.conn) { if (a.stop > 0) { a.stop -= .1; vD = 0; if (a.stop <= 0) { a.stopIn = this.r.range(10, 40) / Math.max(.05, a.t.stop * 2.2); a.blink = 0; a.dP = this.prefer(l, a); } } else { a.stopIn -= .1; if (a.stopIn < 0 && l.s1 - a.s > 16 && a.s > l.s0 + 5 && !hwy) { a.dT = a.dP = this.range(l, a)[1]; a.blink = this.r.chance(.45) ? 1 : 0; vD = Math.min(vD, 2.6); if (Math.abs(a.d - a.dT) < .5 || a.stopIn < -3.5) a.stop = this.r.range(3, 8) * (a.t.kind === 'heavy' ? 1.4 : 1); } } }
      // sideways choice: bikes and autos hunt for the emptiest strip, everyone dodges potholes
      a.latCd -= .1; const crowd = lead < Math.max(7, a.v * 2.4); if (!a.conn && !a.rev && a.stop <= 0 && a.stopIn > 0 && (a.latCd <= 0 || (crowd && a.latCd < .5))) {
        a.latCd = this.r.range(.7, 1.9) * (1.4 - a.t.squeeze * .6); let [lo, hi] = this.range(l, a); if (two && !l.one && crowd && !S.some(q => q.on && q.al < 34 && q.lat < 0)) lo -= 1.6 * a.nerve; let best = a.dT, bs = -1e9; const st = this.stat.get(l), sq = .35 + a.t.squeeze * (.6 + a.nerve * .7);
        for (let d = lo; d <= hi + .01; d += Math.max(.45, (hi - lo) / 7)) { let g = 40, side = 0; const sh = d - a.d; for (const q of S) { if (Math.abs(q.lat - sh) < a.hw + q.hw + m + .06) { const e = q.al - q.hl - a.hl; if (e > -1 && e < g) g = e + clamp(q.v - a.v, -8, 3) * 1.1; } if (q.al > -q.hl - a.hl - 1.2 && q.al < q.hl + a.hl + .8 && Math.min(sh, 0) - a.hw - .18 < q.lat + q.hw && Math.max(sh, 0) + a.hw + .18 > q.lat - q.hw && Math.abs(sh) > .15) side = 1; } let sc = Math.min(g, 40) / 40 * 2.2 * sq - Math.abs(sh) * .07 - Math.abs(d - a.dP) * (hwy ? .05 : .1) - side * 3; if (st) for (const q of st) if (q.k === 'hole') { const al = q.s - a.s; if (al > 1 && al < 9 + a.v && Math.abs(q.d - d) < q.hw + a.hw * .8) sc -= .28; } if (sc > bs) { bs = sc; best = d; } }
        if (Math.abs(best - a.dT) > .3) { a.dT = best; if (a.t.kind !== 'cart') a.blink = Math.abs(best - a.d) > 1 && a.nerve < .4 ? Math.sign(best - a.d) : 0; } }
      for (const q of S) if (q.o && !q.ped && Math.abs(q.al) < (q.hl + a.hl) * .95 && Math.abs(q.lat) < a.hw + q.hw + .02 && !a.conn && !a.rev) { const [lo, hi] = this.range(l, a); a.dT = clamp(a.d - (q.lat >= 0 ? .7 : -.7), lo, hi); a.latCd = .4; if (q.al > .6 || (Math.abs(q.al) <= .6 && 'id' in q.o && a.id > (q.o as Agent).id)) { if (lead > .5) { lead = .2; lv = 0; } a.s = Math.max(l.s0, a.s - .07); } }
      // car following (IDM), firmer for people
      const dv = a.v - lv, T = two ? .55 : hwy ? 1.05 : .8, st = s0 + (wped ? .9 : 0) + Math.max(0, a.v * T + a.v * dv / (2 * Math.sqrt(a.t.acc * a.t.brake)));
      acc = a.t.acc * (1 - Math.pow(a.v / Math.max(.1, vD), 4)); if (vD < .1) acc = -a.t.brake * .6; if (lead < 1e8) acc -= a.t.acc * Math.pow(st / Math.max(.12, lead), 2); a.a = clamp(acc, -a.t.brake * 1.7, a.t.acc);
      a.by = who; a.lead = lead;
      if (a.conn && a.stuck > 3 && lead < 1.5 && who === p && this.r.chance(.12)) { a.back = this.r.range(.9, 1.8); a.stuck = 1; }
      // after a long wait drivers inch backwards and pick another line, as they do in real jams
      if (a.stuck > 3 && !a.conn && a.stop <= 0 && !(l.sig && l.sig.state(l) === 'r' && l.s1 - a.s < 30) && lead < 1.6 && this.r.chance(who === p ? .16 : .05) && a.s > l.s0 + 2) { a.back = this.r.range(.7, 1.5); const [lo, hi] = this.range(l, a), ref = who ? l.project(who.x, who.z).d : a.d; a.dT = clamp(ref > a.d ? a.d - this.r.range(.8, 1.9) : a.d + this.r.range(.8, 1.9), lo - (two ? .9 : 0), hi); a.latCd = 3.5; a.stuck = .6; }
      // horns and gridlock
      if (a.v < .35 && a.stop <= 0) a.stuck += .1; else a.stuck = Math.max(0, a.stuck - .3); const byPlayer = who === p; if (byPlayer && a.t.horn !== 'none' && a.hornCd <= 0 && lead < 14 && (p.v < 2.2 || dv > 3) && !(l.sig && l.sig.state(l) !== 'g') && (a.stuck > 1.6 + a.nerve || dv > 4)) this.toot(a, p); else if (!byPlayer && a.stuck > 2.5 && a.hornCd <= 0 && this.r.chance(.03) && a.t.horn !== 'none') this.toot(a, p);
      if (hwy && a.t.kind === 'car' && byPlayer && a.vmax > p.v + 3 && lead < 35) a.flash = .25; if (a.stuck > 3.6 && who !== p && !wped && !(l.sig && l.sig.state(l) === 'r' && !a.conn)) { a.ghost = 2.6; a.stuck = 1; }
    }
    a.v = clamp(a.v + a.a * dt, 0, 40); a.brake = damp1(a.brake, a.a < -.7 || a.v < .1 ? 1 : 0, dt * 9);
    // nobody drives into a car that has been standing there for a while
    if (this.idle > .8 && Math.abs(a.x - p.x) + Math.abs(a.z - p.z) < 16) { const k = { x: a.x, z: a.z, h: a.h, s: a.s, d: a.d, lane: a.lane, next: a.next, conn: a.conn }, cs = a.conn?.s ?? 0, was = this.touches(a, p); this.move(a, dt); if (!was && this.touches(a, p)) { Object.assign(a, k); if (a.conn) a.conn.s = cs; a.v = 0; a.a = 0; a.brake = 1; a.nudge += dt; if (a.nudge > 1.1) { a.nudge = 0; a.back = this.r.range(.8, 1.6); a.latCd = 3.5; } } else a.nudge = Math.max(0, a.nudge - dt * .3); return; }
    this.move(a, dt);
  }
  private touches(a: Agent, p: Player) { return !!obbHit({ x: a.x, z: a.z, h: a.h, hw: a.hw + .06, hl: a.hl + .12 }, p); }
  private toot(a: Agent, p: Player) { a.horn = .5; a.hornCd = this.r.range(1.6, 6); if (Math.hypot(a.x - p.x, a.z - p.z) < 60) this.events.push({ t: 'horn', a, k: a.t.horn }); }
  private move(a: Agent, dt: number) {
    const ds = a.v * dt; if (a.conn) { const c = a.conn; c.s += ds; const q: Pose = { x: 0, z: 0, h: 0 }; along(c, Math.min(c.s, c.len), q); a.x = q.x; a.z = q.z; a.h = turnTo(a.h, q.h, dt * 7); if (c.s >= c.len) { a.lane = c.to; a.s = c.to.s0 + c.s - c.len; a.d = a.dT = c.d; a.conn = null; a.next = null; a.blink = 0; a.dP = this.prefer(a.lane, a); this.cruise(a, a.lane); this.pose2(a, dt); } }
    else { const l = a.lane!; a.s += a.rev ? -ds : ds; const mv = Math.min(1.7, swing(a) * a.v); const e = a.dT - a.d, st = clamp(e * 2.2, -mv, mv); a.d += st * dt; this.pose2(a, dt, a.v > .3 ? Math.atan2(st, Math.max(2, a.v)) * .9 * (a.rev ? -1 : 1) : 0);
      if (!a.rev && a.s >= l.s1 && a.next) { const d = this.entry(a, a.next), q = a.next.at(a.next.s0, d), c = l.at(l.s1, a.d); const p = connector(c, q), cu = [0]; for (let i = 2; i < p.length; i += 2) cu.push(cu[cu.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])); a.conn = { p, c: cu, len: cu[cu.length - 1], s: a.s - l.s1, to: a.next, d }; const t = wrapPi(q.h - c.h); a.blink = Math.abs(t) > .5 && a.nerve < .75 ? Math.sign(t) : 0; } }
    a.y = damp1(a.y, this.w.base(a.x, a.z), dt * 14);
  }
  private pose2(a: Agent, dt: number, yaw = 0) { const p = a.lane!.at(a.s, a.d); a.x = p.x; a.z = p.z; a.h = turnTo(a.h, wrapPi(p.h + (a.rev ? Math.PI : 0) + yaw), dt * 6); }

  // ---- people and animals
  /** send someone across the road from where they stand. Returns false when there is no far side. */
  cross(a: Agent, hurry = 1) { const l = a.lane!, q = l.at(a.s, a.d); let far = 0; const sx = -Math.cos(q.h), sz = Math.sin(q.h); for (let k = 2; k < 34; k += .5) { const x = a.x + sx * k, z = a.z + sz * k, f = this.w.surface(x, z); if (this.w.kind !== 'city' ? k > 22 : f === 'foot' || f === 'dirt') { far = k + .7; break; } } if (!far) return false; const sk = this.r.range(-.18, .18) * far, ux = Math.sin(q.h), uz = Math.cos(q.h); a.walk = { mode: 'cross', dir: 1, wait: 0, turn: false, path: { x0: a.x, z0: a.z, x1: a.x + sx * far + ux * sk, z1: a.z + sz * far + uz * sk, len: Math.hypot(far, sk), t: 0 } }; a.vmax *= hurry; return true; }
  private person(a: Agent, dt: number, p: Player) {
    const w = a.walk!, an = a.t.kind === 'animal'; let want = 0; if (a.hit > 0) { a.hit -= dt; a.v = 0; a.gait = 0; return; }
    if (w.mode === 'cross' && w.path) {
      const q = w.path, ux = (q.x1 - q.x0) / q.len, uz = (q.z1 - q.z0) / q.len; want = a.vmax; a.think -= dt; if (a.think <= 0) { a.think = .12; let danger = 1e9; for (const c of [p as Player & { x: number }, ...this.agents.filter(b => !b.walk && b.v > 1)]) { const fx = Math.sin(c.h), fz = Math.cos(c.h), rx = a.x + ux * 1.1 - c.x, rz = a.z + uz * 1.1 - c.z, al = rx * fx + rz * fz - c.hl, lt = Math.abs(rx * fz - rz * fx); if (al > -.5 && lt < c.hw + .75 && c.v > .8) danger = Math.min(danger, al / c.v); } w.wait = danger < 1.7 ? (danger < .75 && q.t > q.len * .35 && !an ? -1 : .5) : 0; if (danger < 1.4 && !w.turn && q.t < q.len * .3 && a.nerve < .35 && !an) { w.turn = true; } }
      if (w.wait > 0) want = an ? .25 : 0; else if (w.wait < 0) want = a.vmax * 1.9; if (w.turn) want = -a.vmax * 1.2; a.v = damp1(a.v, want, dt * 6); q.t += a.v * dt; if (q.t >= q.len || q.t < 0) { const back = q.t < 0; a.vmax = an ? .7 : this.r.range(1, 1.5); w.mode = 'along'; w.path = undefined; w.wait = this.r.range(6, 20); a.tagged = ''; const n = this.w.graph.locate(a.x, a.z) ?? null; if (n && !back) { let l = n.l; if (n.d < 0 && l.opp) l = l.opp; const e = l.project(a.x, a.z); a.lane = l; a.s = e.s; a.d = Math.max(e.d, l.d1 + .7); } else if (!n) a.dead = true; w.turn = false; return; }
      a.x = q.x0 + ux * q.t; a.z = q.z0 + uz * q.t; a.h = turnTo(a.h, Math.atan2(ux * (a.v < 0 ? -1 : 1), uz * (a.v < 0 ? -1 : 1)), dt * 8);
    } else {
      const l = a.lane!; w.wait -= dt; want = w.mode === 'along' ? a.vmax : 0; if (w.wait < 0) { w.wait = this.r.range(4, 18); const c = this.r.next(); if (c < .34 * this.o.chaos && a.s > l.s0 && a.s < l.s1 && Math.hypot(a.x - p.x, a.z - p.z) > 9) this.cross(a); else w.mode = c < .8 ? 'along' : 'stand'; if (this.r.chance(.2)) w.dir *= -1; }
      a.v = damp1(a.v, want, dt * 4); if (w.mode !== 'cross') { a.s += a.v * w.dir * dt; if (a.s < l.s0 * .7 || a.s > l.len - (l.len - l.s1) * .7) { w.dir *= -1; a.s = clamp(a.s, 0, l.len); } const q = l.at(a.s, a.d); a.x = q.x; a.z = q.z; a.h = turnTo(a.h, w.mode === 'stand' ? q.h - Math.PI / 2 : q.h + (w.dir < 0 ? Math.PI : 0), dt * 5); }
    }
    a.gait = Math.abs(a.v) < .12 ? 0 : a.t.kind === 'person' ? 3.4 + Math.abs(a.v) * 2.7 : 3 + Math.abs(a.v) * 3.4; a.y = damp1(a.y, this.w.base(a.x, a.z), dt * 12);
  }
}
/** metres sideways per metre forward: more at walking pace, where the wheels can turn fully */
const swing = (a: Agent) => lerp(.42, .28, clamp((a.v - 2) / 4)) * (a.t.kind === 'two' ? 1.25 : 1);
const damp1 = (a: number, b: number, k: number) => a + (b - a) * Math.min(1, k);
const turnTo = (a: number, b: number, k: number) => wrapPi(a + wrapPi(b - a) * Math.min(1, k));
function along(c: { p: number[]; c: number[]; len: number }, s: number, o: Pose) { let i = 0; while (i < c.c.length - 2 && c.c[i + 1] < s) i++; const L = c.c[i + 1] - c.c[i] || 1, t = clamp((s - c.c[i]) / L), p = c.p; o.x = lerp(p[i * 2], p[i * 2 + 2], t); o.z = lerp(p[i * 2 + 1], p[i * 2 + 3], t); o.h = Math.atan2(p[i * 2 + 2] - p[i * 2], p[i * 2 + 3] - p[i * 2 + 1]); }
export { corners };
