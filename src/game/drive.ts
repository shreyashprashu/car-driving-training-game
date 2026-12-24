import { Car, type CarEvent } from '../core/car'; import { clamp, damp, lerp, obbHit, Rng, wrapPi, type Obb } from '../core/math'; import type { Lane } from '../core/roads'; import type { Solid } from '../core/solids'; import { Traffic, type Agent, type TrafficOpts } from '../core/traffic'; import type { CarSpec, TrafficSpec } from '../core/types'; import type { Prop, World } from '../core/world';
export type FineId = 'signal' | 'speed' | 'wrongside' | 'footpath' | 'belt';
/** Amounts follow the Motor Vehicles Act schedule for light vehicles; states may charge differently. */
export const FINES: Record<FineId, number> = { signal: 1000, speed: 1000, wrongside: 5000, footpath: 500, belt: 1000 };
export type DriveEvent = CarEvent
  | { t: 'cone'; tag: string } | { t: 'bump'; tag: string; v: number; side: 'front' | 'back' | 'left' | 'right'; cost: number } | { t: 'crash'; a: Agent; v: number; side: 'front' | 'back' | 'left' | 'right'; cost: number; mine: boolean; /** the player was standing still */ still: boolean } | { t: 'person'; a: Agent; v: number }
  | { t: 'close'; a: Agent; gap: number; side: number } | { t: 'pothole'; v: number; cost: number } | { t: 'breaker'; v: number } | { t: 'kerb'; v: number; cost: number } | { t: 'drain'; cost: number }
  | { t: 'warn'; id: FineId } | { t: 'fine'; id: FineId; amount: number } | { t: 'horn'; a: Agent; k: string } | { t: 'noindicator'; dir: number } | { t: 'tailgate' } | { t: 'riding' } | { t: 'lugging' } | { t: 'rewind' };
export interface DriveOpts { car: CarSpec; world: World; specs: Record<string, TrafficSpec>; traffic?: TrafficOpts | null; seed: number; rules?: boolean; start?: { x: number; z: number; h: number } }
interface Snap { x: number; z: number; h: number; t: number }
/** One drive: the player's car inside a world with traffic, contact, comfort and law. No drawing, no DOM, so tests and demo drivers can run it fast. */
export class Drive {
  car: Car; world: World; traffic: Traffic | null; t = 0; events: DriveEvent[] = []; rng: Rng; rules: boolean;
  body: Obb & { v: number } = { x: 0, z: 0, h: 0, hw: 0, hl: 0, v: 0 };
  /** suspension state for drawing: heave, pitch, roll plus height of each wheel (FL FR RL RR) */
  heave = 0; pitch = 0; roll = 0; wheelY = [0, 0, 0, 0]; private vh = 0; private vp = 0; private vr = 0; private lastY = [0, 0, 0, 0]; jolt = 0;
  bill = 0; fined = 0; fines: { id: FineId; amount: number; t: number }[] = []; belt = true; blink = 0; hornOn = false; hazard = false;
  lane: { l: Lane; s: number; d: number } | null = null; limit = 0; wrong = 0; private over = 0; private warned: Partial<Record<FineId, number>> = {}; private foot = 0; private lastLane: Lane | null = null; private cool = new Map<string, number>(); private hist: Snap[] = []; private histT = 0; private lt = 0; private closeT = new Map<number, number>();
  sensor = 9; frontGap = 99; moving = 0; best = 0; private head = 0; private turn = 0; private follow = 0; private ride = 0; private lug = 0; private pot = 0; private wasBreak = false; private lastCar = 0; held = false; cones = 0; hits = 0; people = 0;
  constructor(public o: DriveOpts) {
    this.car = new Car(o.car); this.world = o.world; this.rng = new Rng(o.seed); this.rules = o.rules ?? false; const d = o.car.dims; this.body.hw = d.width / 2; this.body.hl = d.length / 2; const s = o.start ?? o.world.spawn; this.car.place(s.x, s.z, s.h); this.sync(); this.settle();
    this.traffic = o.traffic ? new Traffic(o.world, o.traffic, o.specs) : null; this.traffic?.populate(this.body, true);
  }
  place(x: number, z: number, h: number) { this.car.place(x, z, h); this.sync(); this.settle(); this.hist.length = 0; this.head = h; this.turn = 0; }
  private sync() { const c = this.car.centre(); this.body.x = c.x; this.body.z = c.z; this.body.h = this.car.h; this.body.v = this.car.v; }
  private wheels(f: (x: number, z: number, i: number) => void) { const c = this.car, d = c.spec.dims, s = Math.sin(c.h), k = Math.cos(c.h); for (let i = 0; i < 4; i++) { const w = (i % 2 ? -1 : 1) * d.track / 2, l = i < 2 ? d.wheelbase : 0; f(c.x + k * w + s * l, c.z - s * w + k * l, i); } }
  private settle() { this.wheels((x, z, i) => { this.wheelY[i] = this.lastY[i] = this.world.base(x, z); }); const y = this.wheelY, d = this.car.spec.dims; this.heave = (y[0] + y[1] + y[2] + y[3]) / 4; this.pitch = Math.atan2((y[0] + y[1] - y[2] - y[3]) / 2, d.wheelbase); this.roll = Math.atan2((y[0] + y[2] - y[1] - y[3]) / 2, d.track); this.vh = this.vp = this.vr = 0; }
  private once(k: string, sec: number) { const n = this.cool.get(k) ?? -1; if (n > this.t) return false; this.cool.set(k, this.t + sec); return true; }
  private pay(n: number) { n = Math.round(n / 50) * 50; this.bill += n; return n; }

  step(dt: number) {
    if (this.held) return; this.t += dt; const c = this.car; c.slope = this.world.slope(this.body.x, this.body.z, c.h); c.step(dt); for (const e of c.events) this.events.push(e); c.events.length = 0; this.sync();
    this.ground(dt); this.contact(); if (this.traffic) { this.traffic.step(dt, this.body); for (const e of this.traffic.events) if (e.t === 'horn') this.events.push({ t: 'horn', a: e.a, k: e.k }); this.traffic.events.length = 0; this.agents(dt); }
    this.law(dt); this.habits(dt); if (c.v < -.05 || c.gear < 0) this.sensor = this.rear(); else this.sensor = 9;
    this.histT += dt; if (this.histT > .4) { this.histT = 0; if (Math.abs(c.v) > .5) { this.hist.push({ x: this.body.x, z: this.body.z, h: c.h, t: this.t }); if (this.hist.length > 30) this.hist.shift(); } } if (c.kmh > 2) this.moving += dt; this.best = Math.max(this.best, c.kmh);
  }
  private rear() { let m = this.world.solids.distance(this.body, 3); const b = this.body, s = Math.sin(b.h), k = Math.cos(b.h); if (this.traffic) for (const a of this.traffic.agents) { const dx = a.x - b.x, dz = a.z - b.z, lx = dx * k - dz * s, lz = dx * s + dz * k; if (Math.abs(lx) < b.hw + a.hw && lz < 0) m = Math.min(m, Math.max(0, -lz - b.hl - Math.max(a.hw, a.hl * Math.abs(Math.cos(a.h - b.h))))); } for (const p of this.world.parked) { const dx = p.x - b.x, dz = p.z - b.z; if (dx * dx + dz * dz > 60) continue; const t = this.o.specs[p.t.replace(/^p(?=bike|scooter|auto)/, '')], lx = dx * k - dz * s, lz = dx * s + dz * k; if (Math.abs(lx) < b.hw + t.w / 2 && lz < 0) m = Math.min(m, Math.max(0, -lz - b.hl - (Math.abs(Math.cos(p.h - b.h)) > .6 ? t.l / 2 : t.w / 2))); } return m; }

  private ground(dt: number) {
    const c = this.car, d = c.spec.dims, W = this.world, v = Math.abs(c.v), y = this.wheelY; let kerb = 0, drain = false, hole = false;
    this.wheels((x, z, i) => { let b = W.base(x, z); if (W.kind === 'city' && b > .1 && W.inDrain(x, z)) { b = -.12; drain = true; } const up = b - this.lastY[i]; if (up > .07 && W.kind === 'city') kerb = Math.max(kerb, up); if (up < -.03 && !drain && ((W as { bumps?: { hole(x: number, z: number): unknown } }).bumps?.hole(x, z))) hole = true; this.lastY[i] = b; y[i] += (b - y[i]) * damp(v > 1 ? 34 : 16, dt); });
    if (kerb && v > .1) { const cost = v > 3.6 ? this.pay(400 + v * v * 22) : 0; c.v *= clamp(1 - kerb * (v < 1.4 ? 5 : 1.6), .12, 1); this.jolt = Math.max(this.jolt, clamp(v * .12 + .15)); if (this.once('kerb', 1.6)) this.events.push({ t: 'kerb', v, cost }); }
    if (drain && this.once('drain', 5)) { c.v *= .3; this.jolt = 1; this.events.push({ t: 'drain', cost: this.pay(1200) }); }
    if (hole && v > 1.5 && this.once('hole', 1.1)) { const hard = v > 7; this.jolt = Math.max(this.jolt, clamp(v / 11)); this.pot++; this.events.push({ t: 'pothole', v, cost: hard ? this.pay(v * v * 5) : 0 }); }
    const f = this.car.fx, g = this.car.fz, bx = c.x + f * d.wheelbase, bz = c.z + g * d.wheelbase, on = !!(W as { bumps?: { breaker(x: number, z: number): unknown } }).bumps?.breaker(bx, bz); if (on && !this.wasBreak && v > 6.4) { this.jolt = Math.max(this.jolt, clamp(v / 14)); this.events.push({ t: 'breaker', v }); } this.wasBreak = on;
    // spring-damper body on four wheels
    const H = (y[0] + y[1] + y[2] + y[3]) / 4, P = Math.atan2((y[0] + y[1] - y[2] - y[3]) / 2, d.wheelbase) + clamp(c.ax * .0062, -.05, .035), R = Math.atan2((y[0] + y[2] - y[1] - y[3]) / 2, d.track) + clamp(c.ay * .0085, -.06, .06); const n = Math.max(1, Math.ceil(dt / .008)), h = dt / n; for (let i = 0; i < n; i++) { this.vh += ((H - this.heave) * 210 - this.vh * 11) * h; this.heave += this.vh * h; this.vp += ((P - this.pitch) * 95 - this.vp * 8.5) * h; this.pitch += this.vp * h; this.vr += ((R - this.roll) * 95 - this.vr * 8.5) * h; this.roll += this.vr * h; } this.jolt *= Math.exp(-4.5 * dt);
  }
  private side(px: number, pz: number): 'front' | 'back' | 'left' | 'right' { const b = this.body, dx = px - b.x, dz = pz - b.z, s = Math.sin(b.h), k = Math.cos(b.h), x = (dx * k - dz * s) / b.hw, z = (dx * s + dz * k) / b.hl; return Math.abs(z) > Math.abs(x) * .96 ? (z > 0 ? 'front' : 'back') : x > 0 ? 'left' : 'right'; }
  /** push the car out of something solid and take away the speed that ran into it */
  private resolve(nx: number, nz: number, depth: number, px: number, pz: number, give = 1) { const c = this.car, b = this.body, fn = c.fx * nx + c.fz * nz, vn = c.v * fn; c.x += nx * depth * give; c.z += nz * depth * give; const rx = px - b.x, rz = pz - b.z, tq = rz * nx - rx * nz; c.h = wrapPi(c.h + clamp(tq * depth * .32, -.03, .03) * give); if (vn < 0) c.v *= Math.max(0, 1 - Math.pow(Math.abs(fn), .8) * 1.02); this.sync(); return Math.max(0, -vn); }
  private contact() {
    const b = this.body, W = this.world, hits: [Solid, { nx: number; nz: number; depth: number; px: number; pz: number }][] = []; W.solids.hits(b, (s, h) => hits.push([s, h]));
    for (const [s, h] of hits) { if (s.soft) { s.down = 1; const p = (s as Solid & { prop?: Prop }).prop; if (p) p.fall = Math.atan2(-h.nx, -h.nz); this.cones++; this.car.v *= .985; this.events.push({ t: 'cone', tag: s.tag }); continue; } const v0 = Math.abs(this.car.v), v = this.resolve(h.nx, h.nz, h.depth, h.px, h.pz), hit = Math.max(v, v0 * .25 * +(v0 > 2)); if ((v > .12 || v0 > 1) && this.once('b' + s.tag, 1.2)) { this.hits++; this.jolt = Math.max(this.jolt, clamp(v / 5 + .12)); this.events.push({ t: 'bump', tag: s.tag, v: hit, side: this.side(h.px, h.pz), cost: this.pay(300 + hit * hit * 260) }); } }
    for (const p of W.parked) { const dx = p.x - b.x, dz = p.z - b.z; if (dx * dx + dz * dz > 46) continue; const t = this.o.specs[p.t.replace(/^p(?=bike|scooter|auto)/, '')], h = obbHit(b, { x: p.x, z: p.z, h: p.h, hw: t.w / 2, hl: t.l / 2 }); if (!h) continue; const v = this.resolve(h.nx, h.nz, h.depth, h.px, h.pz); if (v > .1 && this.once('p' + p.x, 1.5)) { this.hits++; this.jolt = Math.max(this.jolt, clamp(v / 5 + .12)); this.events.push({ t: 'bump', tag: 'parked', v, side: this.side(h.px, h.pz), cost: this.pay(500 + v * v * 320) }); } }
  }
  private agents(dt: number) {
    const b = this.body, c = this.car, T = this.traffic!, s = Math.sin(b.h), k = Math.cos(b.h); this.frontGap = 99; for (const a of T.agents) {
      const dx = a.x - b.x, dz = a.z - b.z, D = dx * dx + dz * dz; if (D > 3600) continue; const lx = dx * k - dz * s, lz = dx * s + dz * k, per = !!a.walk; if (lz > 0 && Math.abs(lx) < b.hw + a.hw * .8 && !per) this.frontGap = Math.min(this.frontGap, Math.max(0, lz - b.hl - a.hl)); if (D > 144) continue;
      if (per) { const h = obbHit(b, { x: a.x, z: a.z, h: a.h, hw: .24, hl: a.t.kind === 'animal' ? a.hl : .24 }); if (h) { const vn = Math.max(0, -(c.v * (c.fx * h.nx + c.fz * h.nz))); if (vn > .9 && a.hit <= 0) { a.hit = 3; this.people++; this.jolt = .5; c.v = 0; this.events.push({ t: 'person', a, v: vn }); } else { a.x -= h.nx * (h.depth + .03); a.z -= h.nz * (h.depth + .03); if (a.walk!.path && vn > .05) a.walk!.turn = true; } } else if (Math.abs(c.v) > 4) { const gx = Math.max(0, Math.abs(lx) - b.hw - .24), gz = Math.max(0, Math.abs(lz) - b.hl); if (gz < .2 && gx < .65 && (this.closeT.get(a.id) ?? -9) < this.t - 6) { this.closeT.set(a.id, this.t); this.events.push({ t: 'close', a, gap: gx, side: Math.sign(lx) }); } } continue; }
      const h = obbHit(b, a); if (!h) { if (Math.abs(c.v) > 3) { const cs = Math.abs(Math.cos(a.h - b.h)), gx = Math.abs(lx) - b.hw - (a.hw * cs + a.hl * (1 - cs)), gz = Math.abs(lz) - b.hl - a.hl; if (gz < 0 && gx < .3 && gx > 0 && (this.closeT.get(a.id) ?? -9) < this.t - 5) { this.closeT.set(a.id, this.t); this.events.push({ t: 'close', a, gap: gx, side: Math.sign(lx) }); } } continue; }
      const av = Math.sin(a.h) * h.nx * a.v + Math.cos(a.h) * h.nz * a.v, cv = c.v * (c.fx * h.nx + c.fz * h.nz), rel = Math.max(0, av - cv), mine = -cv > av * .8, m = a.t.kind === 'heavy' ? .1 : a.t.kind === 'car' ? .5 : .82; const v0 = c.v; this.resolve(h.nx, h.nz, h.depth, h.px, h.pz, 1 - m * .7); a.x -= h.nx * h.depth * m; a.z -= h.nz * h.depth * m; if (a.t.kind !== 'heavy') c.v = lerp(c.v, v0, m * .45); a.v *= .3; if (a.lane && !a.conn) { const p = a.lane.project(a.x, a.z); a.s = p.s; a.d = clamp(p.d, a.lane.d0 - 1.5, a.lane.d1); }
      if (rel > .25 && this.once('a' + a.id, 2.5)) { a.hit = rel > 2.2 ? 3.2 : 1.1; const still = !mine && Math.abs(v0) < .6; if (!still) this.hits++; this.jolt = Math.max(this.jolt, clamp(rel / 6 + .15)); this.events.push({ t: 'crash', a, v: rel, side: this.side(h.px, h.pz), cost: still ? 0 : this.pay(800 + rel * rel * 420), mine, still }); }
    } if (this.closeT.size > 200) this.closeT.clear(); void dt;
  }
  private fine(id: FineId, gap = 25) { if (!this.once('fine' + id, gap)) return; const amount = FINES[id]; this.fined += amount; this.fines.push({ id, amount, t: this.t }); this.events.push({ t: 'fine', id, amount }); }
  private warn(id: FineId) { if ((this.warned[id] ?? -99) < this.t - 12) { this.warned[id] = this.t; this.events.push({ t: 'warn', id }); } }
  private law(dt: number) {
    const g = this.world.graph, b = this.body, c = this.car; this.lt -= dt; if (!g.lanes.length) { this.lane = null; this.limit = this.world.limit; return; }
    const prev = this.lane; if (this.lt <= 0) { this.lt = .1; const q = g.locate(b.x, b.z, c.v < -.3 ? b.h : b.h); this.lane = q ? { l: q.l, s: q.s, d: q.d } : null; if (q) this.limit = Math.round(q.l.v * 3.6 / 5) * 5; } if (!this.rules) return;
    const q = this.lane; // red light: nose crosses the stop line of a lane we were following
    if (prev && prev.l.sig && this.lt === .1) { const nose = prev.l.project(b.x + c.fx * b.hl, b.z + c.fz * b.hl), was = this.lastS.get(prev.l) ?? nose.s; if (was < prev.l.s1 && nose.s >= prev.l.s1 && nose.s - was < 8 && c.v > .8 && Math.abs(wrapPi(prev.l.at(prev.l.s1).h - b.h)) < .8) { const st = prev.l.sig.state(prev.l), T = prev.l.sig.remain(prev.l), full = prev.l.sig.green + prev.l.sig.amber; if (st === 'r' && !(prev.l.sig.n > 1 && T > (prev.l.sig.n - 1) * full - .7)) this.fine('signal'); } this.lastS.clear(); this.lastS.set(prev.l, nose.s); }
    if (q) { const lim = this.limit / 3.6; if (c.v > lim + 1.4) { this.over += dt; if (this.over > .8) this.warn('speed'); if (this.over > 3.5 && c.v > lim * 1.12 + 1) { this.fine('speed', 40); this.over = 0; } } else this.over = Math.max(0, this.over - dt * 2);
      const dir = Math.abs(wrapPi(q.l.at(q.s).h - b.h)), inside = q.s > q.l.s0 + 1 && q.s < q.l.s1 - 1, off = q.d < q.l.d0 - b.hw * .55; if (inside && c.v > 1.5 && (dir > 2.2 || (dir < .7 && off && !q.l.one))) { this.wrong += dt; if (this.wrong > 2.6) this.warn('wrongside'); if (this.wrong > 8) { this.fine('wrongside', 60); this.wrong = 0; } } else this.wrong = Math.max(0, this.wrong - dt * 3); }
    if (this.world.kind === 'city' && this.lt === .1) { const f = this.world.surface(b.x, b.z); if (f === 'foot' && c.kmh > 6) { this.foot += .1; if (this.foot > .6) this.warn('footpath'); if (this.foot > 2.5) { this.fine('footpath'); this.foot = 0; } } else this.foot = 0; }
    if (!this.belt && c.kmh > 12) { this.warn('belt'); if (this.once('beltwait', 9e9)) this.cool.set('beltdue', this.t + 9); if ((this.cool.get('beltdue') ?? 1e9) < this.t) this.fine('belt', 90); }
    if (q && q.l !== this.lastLane) { if (this.lastLane && c.v > 1.5) { const dh = wrapPi(q.l.at(q.l.s0).h - this.lastLane.at(this.lastLane.s1).h); if (Math.abs(dh) > .8 && !q.l.ring && !this.lastLane.ring && this.blinkSeen !== Math.sign(dh)) this.events.push({ t: 'noindicator', dir: Math.sign(dh) }); } this.lastLane = q.l; this.blinkSeen = 0; } if (this.blink) this.blinkSeen = this.blink;
  }
  private lastS = new Map<Lane, number>(); private blinkSeen = 0;
  /** comfort and mechanical sympathy */
  private habits(dt: number) {
    const c = this.car, v = c.kmh; this.turn += wrapPi(c.h - this.head); this.head = c.h; if (this.blink && Math.abs(this.turn) > .9 && Math.sign(this.turn) === this.blink && Math.abs(c.steerAngle) < .06) { this.blink = 0; this.turn = 0; } if (!this.blink) this.turn *= 1 - Math.min(1, dt * .4);
    if (v > 18 && c.inBite && c.on) { this.ride += dt; if (this.ride > 3) { this.ride = -12; this.events.push({ t: 'riding' }); } } else this.ride = Math.min(0, this.ride + dt);
    if (c.on && c.gear > 1 && c.grip > .9 && c.rpm < 1050 && c.c.throttle > .3) { this.lug += dt; if (this.lug > 1.2) { this.lug = -10; this.events.push({ t: 'lugging' }); } } else this.lug = Math.min(0, this.lug + dt);
    if (v > 25 && this.frontGap < c.v * .75) { this.follow += dt; if (this.follow > 2.2) { this.follow = -14; this.events.push({ t: 'tailgate' }); } } else this.follow = Math.min(0, this.follow + dt); void this.lastCar;
  }
  /** take the car back a few seconds, standing still, with a clear space around it */
  rewind(sec = 3.5) { const h = this.hist; let s = h[0]; for (const q of h) if (q.t <= this.t - sec) s = q; if (!s) s = { x: this.body.x - this.car.fx * 9, z: this.body.z - this.car.fz * 9, h: this.car.h, t: 0 }; if (this.traffic) for (const a of this.traffic.agents) if (Math.hypot(a.x - s!.x, a.z - s!.z) < 9 || a.hit > 0) a.dead = true; this.place(s.x, s.z, s.h); this.car.gear = 0; this.car.forceStart(); this.car.c.hand = true; this.events.push({ t: 'rewind' }); }
  /** back on the road when lost, stuck or upside down in a drain */
  recover(at?: { x: number; z: number; h: number }) {
    const g = this.world.graph;
    if (g.lanes.length) {
      const b = this.body, u = at ?? b, q = g.locate(u.x, u.z, u.h) ?? g.nearest(u.x, u.z, 1), l = q.l, lo = l.d0 + 1.2, hi = l.d1 - 1.25, back = Math.hypot(b.x - this.car.x, b.z - this.car.z);
      // the nearest spot with room to drive off, first straight behind or ahead, then a little to either side
      const spot = () => {
        for (const room of [4.5, 1.5, .4]) {
          for (let i = 0; i < 14; i++) for (const o of [0, .7, -.7, 1.4, -1.4, -2.1, -2.8, -3.5, -4.2]) { const d = clamp(q.d, lo, hi) + o; if (o && (d < lo || d > hi)) continue; const p = l.at(clamp(q.s + (i % 2 ? -1 : 1) * i * 5, l.s0 + 3, l.s1 - 3), d); if (this.free(p.x, p.z, p.h, room)) return p; }
          for (const n of l.next) for (let s = n.s0 + 3; s < n.s1 - 3 && s < 90; s += 6) for (const d of [(n.d0 + n.d1) / 2, n.d0 + 1.2, n.d1 - 1.25]) { const p = n.at(s, d); if (this.free(p.x, p.z, p.h, room)) return p; }
        }
        return l.at(clamp(q.s, l.s0 + 3, l.s1 - 3), clamp(q.d, lo, hi));
      };
      const p = spot(); if (this.traffic) for (const a of this.traffic.agents) if (Math.hypot(a.x - p.x, a.z - p.z) < 8) a.dead = true; this.place(p.x - Math.sin(p.h) * back, p.z - Math.cos(p.h) * back, p.h);
    } else { const s = this.o.start ?? this.world.spawn; this.place(s.x, s.z, s.h); }
    this.car.gear = 0; this.car.c.hand = true; if (!this.car.on) this.car.forceStart();
  }
  /** nothing solid or parked where the car would stand, nor for `room` metres in front */
  private free(x: number, z: number, h: number, room: number) {
    const b = this.body, m = (room - .4) / 2, box = { x: x + Math.sin(h) * m, z: z + Math.cos(h) * m, h, hw: b.hw + .25, hl: b.hl + .4 + m }; let ok = true; this.world.solids.hits(box, s => { if (!s.soft) ok = false; });
    for (const p of this.world.parked) if (ok && Math.hypot(p.x - box.x, p.z - box.z) < box.hl + 7) { const t = this.o.specs[p.t.replace(/^p(?=bike|scooter|auto)/, '')]; if (obbHit(box, { x: p.x, z: p.z, h: p.h, hw: t.w / 2, hl: t.l / 2 })) ok = false; } return ok;
  }
  horn() { // people and bikes react to it
    if (!this.traffic) return; const b = this.body; for (const a of this.traffic.agents) { const dx = a.x - b.x, dz = a.z - b.z, f = dx * Math.sin(b.h) + dz * Math.cos(b.h), l = Math.abs(dx * Math.cos(b.h) - dz * Math.sin(b.h)); if (f < 0 || f > 24 || l > 4) continue; if (a.walk?.path && a.walk.path.t < a.walk.path.len * .4 && this.rng.chance(.35)) a.walk.turn = true; else if (a.walk?.path) a.walk.wait = Math.min(a.walk.wait, -.6); else if (a.t.kind === 'animal' && this.rng.chance(.4)) a.walk!.wait = 0; else if (a.lane && !a.conn && !a.walk && this.rng.chance(.5)) { a.dT = Math.min(a.lane.d1 - a.hw - .12, a.dT + .9); a.latCd = 1.6; if (a.stop > 0) a.stop = Math.min(a.stop, .8); } } }
}
