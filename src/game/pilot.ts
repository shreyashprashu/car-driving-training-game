import { clamp, damp, lerp, wrapPi } from '../core/math'; import type { Drive } from './drive';
/** A stretch of driving: points the rear axle should follow, forwards or backwards. */
export interface Leg { p: number[]; rev?: boolean; v: number; stop?: boolean; hold?: number; /** creep without touching the accelerator */ clutchOnly?: boolean; /** wheel turned right round, -1 left or 1 right, until the car points the right way */ lock?: number; /** parking: stop before turning the wheel far, correct gently */ calm?: boolean }
/** turning circle of the rear axle (m) with the wheel turned right round, with a little to spare */
export const LOCK = 3.85;
/** how briskly (rad/s) a person can correct the steering; tuned with simulated learners who react after .12 to .32 s */
const HUMAN = 1;
/** Draws paths the way you would describe them: go straight, turn left on a 6 m circle, reverse... */
export class Turtle {
  legs: Leg[] = []; private cur: Leg | null = null;
  constructor(public x: number, public z: number, public h: number) {}
  private leg(rev: boolean, v: number, lock = 0) { if (!this.cur || !!this.cur.rev !== rev || this.cur.stop || this.cur.v !== v || (this.cur.lock ?? 0) !== lock) { this.cur = { p: [this.x, this.z], rev, v, ...(lock && { lock }) }; this.legs.push(this.cur); } return this.cur; }
  go(d: number, v = 3) { return this.arc(1e6, 0, d, v); }
  back(d: number, v = 1.3) { return this.arc(1e6, 0, -d, v); }
  left(R: number, deg: number, v = 2.4) { return this.arc(R, 1, R * deg * Math.PI / 180, v); }
  right(R: number, deg: number, v = 2.4) { return this.arc(R, -1, R * deg * Math.PI / 180, v); }
  backLeft(R: number, deg: number, v = 1.2) { return this.arc(R, 1, -R * deg * Math.PI / 180, v); }
  backRight(R: number, deg: number, v = 1.2) { return this.arc(R, -1, -R * deg * Math.PI / 180, v); }
  stop(hold = .6) { if (this.cur) { this.cur.stop = true; this.cur.hold = hold; } return this; }
  private arc(R: number, side: number, d: number, v: number) { const L = this.leg(d < 0, v, R <= LOCK ? -side : 0), n = Math.max(1, Math.ceil(Math.abs(d) / .35)), s = d / n; for (let i = 0; i < n; i++) { const k = side ? side / R * s : 0; this.h += k / 2; this.x += Math.sin(this.h) * s; this.z += Math.cos(this.h) * s; this.h += k / 2; L.p.push(this.x, this.z); } return this; }
  /** the same path driven the other way round, starting from where this one ends */
  reversed(v?: number) { return this.legs.slice().reverse().map(l => { const p: number[] = []; for (let i = l.p.length - 2; i >= 0; i -= 2) p.push(l.p[i], l.p[i + 1]); return { p, rev: !l.rev, v: v ?? l.v, stop: true, hold: .5, ...(l.lock && { lock: l.lock }) } as Leg; }); }
}
/**
 * A careful driver who really uses the clutch, brake, gears and wheel. It shows learners how a manoeuvre looks,
 * and the automatic tests use it to prove that every lesson can be finished.
 */
export class Pilot {
  i = 0; done = false; private s = 0; private phase: 'go' | 'gear' | 'wait' = 'wait'; private cl = 1; private wantG = 1; private wait = .4; private gt = 0; private I = 0; private stuck = 0; desire = 0; path: Leg[]; private cum: number[] = [];
  /** optional upper limit on speed (m/s), e.g. for traffic or lights */
  cap: (() => number) | null = null; stopNow = false; /** drive this far to the left (+) or right (-) of the path */ shift = 0; private sh = 0; jam = 0; private near = 0; /** 1 = normal, less = slower, for a learner who needs more time */ pace = 1; /** distance to the side of the path */ off = 0; /** metres beyond the end of this stretch */ past = 0;
  constructor(public d: Drive, path: Leg[]) { this.path = path; this.begin(); }
  private begin() { const l = this.path[this.i]; this.s = 0; this.cum = [0]; if (!l) { this.done = true; return; } this.near = 0; this.rolled = false; for (let i = 2; i < l.p.length; i += 2) this.cum.push(this.cum[this.cum.length - 1] + Math.hypot(l.p[i] - l.p[i - 2], l.p[i + 1] - l.p[i - 1])); }
  /** on a parking stretch */ get calm() { return !!this.path[this.i]?.calm; }
  get left() { return (this.cum[this.cum.length - 1] ?? 0) - this.s; }
  private at(s: number): [number, number] { const l = this.path[this.i], c = this.cum, n = c.length - 1; if (s >= c[n]) { const i = n * 2, L = Math.hypot(l.p[i] - l.p[i - 2], l.p[i + 1] - l.p[i - 1]) || 1, e = s - c[n]; return [l.p[i] + (l.p[i] - l.p[i - 2]) / L * e, l.p[i + 1] + (l.p[i + 1] - l.p[i - 1]) / L * e]; } let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; } const t = (s - c[lo]) / (c[hi] - c[lo] || 1); return [lerp(l.p[lo * 2], l.p[hi * 2], t), lerp(l.p[lo * 2 + 1], l.p[hi * 2 + 1], t)]; }
  /** what a good driver would want right now: speed, steering and distance left on this stretch */
  private aim(dt: number, leg: Leg, lag = 0) { const car = this.d.car, c = car.c, sp = car.spec;
    // where along the path are we
    for (let k = 0; k < 40; k++) { const [x0, z0] = this.at(this.s), [x1, z1] = this.at(this.s + .12); if (this.s < this.cum[this.cum.length - 1] && Math.hypot(x1 - car.x, z1 - car.z) < Math.hypot(x0 - car.x, z0 - car.z)) this.s += .12; else break; }
    const v = Math.abs(car.v), rev = !!leg.rev, L = sp.dims.wheelbase, n = leg.p.length, endH = Math.atan2(leg.p[n - 2] - leg.p[n - 4], leg.p[n - 1] - leg.p[n - 3]) + (rev ? Math.PI : 0);
    if (leg.lock) this.s = Math.max(0, this.cum[this.cum.length - 1] - LOCK * Math.max(0, wrapPi(endH - car.h) * (rev ? 1 : -1) * leg.lock)); // a full-lock turn ends when the car points the right way, wherever it began
    const left = this.left;
    // follow the path: its own bend, plus a correction for sideways and heading error
    const hd = (q: number) => { const a = this.at(q - .3), e = this.at(q + .3); return Math.atan2(e[0] - a[0], e[1] - a[1]) + (rev ? Math.PI : 0); }, [px, pz] = this.at(this.s), hp = hd(this.s), er0 = -(this.sh += clamp(this.shift - this.sh, -dt * v * .5, dt * v * .5)) + (car.x - px) * Math.cos(hp) - (car.z - pz) * Math.sin(hp), th0 = wrapPi(car.h - hp), q = this.s + (lag && v < .12 ? .65 /* standing still: the turn that starts right here */ : .35 + v * .3), kp = wrapPi(hd(q + .35) - hd(q - .35)) / .7 * (rev ? -1 : 1), w = lag ? Math.min((leg.calm ? .65 : .95) / (1 + v * .16), HUMAN / Math.max(v, .1)) : .95 / (1 + v * .16), go = v * lag * (rev ? -1 : 1), /* people react late, so advice looks at where the car will be by then */ th = th0 - Math.tan(c.steer * sp.steer.maxAngle) / L * go - kp * go, er = er0 + Math.sin(clamp((th0 + th) / 2, -.6, .6)) * go, kap = clamp(kp, -.4, .4) + (rev ? 1 : -1) * 1.7 * w * th - w * w * clamp(er, -1.5, 1.5);
    const most = leg.calm && lag ? .55 : 1, steer = leg.lock ? leg.lock * .98 : clamp(-Math.atan(kap * L) / sp.steer.maxAngle, -most, most);
    let want = Math.max(Math.min(leg.v, .8), leg.v * this.pace); if (leg.stop || !this.path[this.i + 1] || !!this.path[this.i + 1]?.rev !== rev) want = Math.min(want, Math.sqrt(Math.max(0, 2 * (v > 7 ? 1.45 : .75) * Math.max(0, left - .06 - v * (.1 + lag + Math.max(0, lag - .5)))))); if (Math.abs(steer - c.steer) > .3 && v < 3) want = Math.min(want, .55); for (let a = 1; a < 3 + v * 2.2; a += 1.5) { const q0 = this.s + a, k = Math.abs(wrapPi(hd(q0 + .8) - hd(q0 - .8))) / 1.6; if (k > .03) want = Math.min(want, Math.sqrt(1.5 / k + 2 * 1.3 * Math.max(0, a - 2))); } if (this.cap) want = Math.min(want, this.cap()); if (this.stopNow) want = 0; this.desire = want; this.jam = v < .2 ? this.jam + dt : 0; this.off = leg.lock ? 0 : Math.abs(er0); /* rolled past the end */ this.past = leg.lock ? 0 : ((car.x - leg.p[n - 2]) * Math.sin(endH) + (car.z - leg.p[n - 1]) * Math.cos(endH)) * (rev ? -1 : 1); return { v, left, rev, steer, want };
  }
  /** follow along while somebody else drives, without touching anything */ missed = false; private rolled = false;
  watch(dt: number, /** how late this person reacts, s */ lag = .5) { const leg = this.path[this.i]; if (!leg || this.done) return null; const a = this.aim(dt, leg, lag), near = (this.near ||= leg.lock ? .42 : a.left < .9 ? .12 : leg.calm ? .25 : .4) /* a short correction must really be finished */, nx = this.path[this.i + 1], turn = !!nx && !!nx.rev !== a.rev; if (a.v > .15) this.rolled = true; if (a.v < .06 && a.left < near && (!leg.calm || this.d.car.c.clutch > .68 || this.d.car.c.brake > .05) /* stopped, not just creeping off */) { if (nx && this.rolled && (leg.calm || (this.past > .5 && leg.v < 2.5))) this.missed = true; /* look again from where the car really is */ else { this.i++; this.begin(); } } else if (a.left < .5 && !leg.stop && nx && !turn) { this.i++; this.begin(); } return { ...a, clutchOnly: !!leg.clutchOnly, calm: !!leg.calm, lock: !!leg.lock }; }
  step(dt: number) {
    const car = this.d.car, c = car.c, sp = car.spec; if (!car.on) { c.clutch = 1; c.throttle = 0; c.brake = .5; this.gt += dt; if (this.gt > .5) { this.gt = 0; car.toggleEngine(); this.phase = 'gear'; } return; }
    const leg = this.path[this.i]; if (!leg || this.done) { this.halt(dt); return; }
    const { v, left, rev, steer, want } = this.aim(dt, leg); c.steer += clamp(steer - c.steer, -1.9 * dt, 1.9 * dt);
    const dirOk = rev ? car.gear === -1 : car.gear > 0;
    if (left < .1 || (v < .03 && left < .35 && this.phase === 'go' && want < .9)) { c.throttle = 0; c.brake = Math.max(c.brake, .35); c.clutch = Math.min(1, c.clutch + dt * 5); if (v < .04) { this.wait += dt; if (this.wait > (leg.stop ? leg.hold ?? .4 : .1)) { this.wait = 0; this.i++; this.begin(); this.phase = 'gear'; } } else if (!leg.stop && this.path[this.i + 1] && !!this.path[this.i + 1].rev === rev) { this.i++; this.begin(); } return; }
    if (left < .5 && !leg.stop && this.path[this.i + 1] && !!this.path[this.i + 1].rev === rev) { this.i++; this.begin(); return; }
    // gears
    if (this.phase !== 'gear') { if (!dirOk) { this.phase = 'gear'; this.wantG = rev ? -1 : 1; } else if (!rev) { const g = car.gear, U = sp.shiftUp; if (g < 5 && car.kmh > U[g - 1] + 3 && want * 3.6 > U[g - 1] + 5) { this.phase = 'gear'; this.wantG = g + 1; } else if (g > 1 && car.kmh < (g === 2 ? 7 : U[g - 2] - 7)) { this.phase = 'gear'; this.wantG = g === 2 ? 1 : g - 1; } } }
    if (this.phase === 'gear') { if (!rev && this.wantG < 1) this.wantG = 1; if (rev) this.wantG = -1; if (!dirOk && v > .25 && (rev ? car.v > 0 : car.v < 0)) { c.brake = .5; c.throttle = 0; c.clutch = Math.min(1, c.clutch + dt * 4); return; } c.throttle = Math.max(0, c.throttle - dt * 4); c.brake = v < .5 || want < v - 1.5 ? Math.max(.25, c.brake - dt) : 0; c.clutch = Math.min(1, c.clutch + dt * 4.2); if (c.clutch > .95) { this.gt += dt; if (this.gt > .18) { this.gt = 0; car.shift(this.wantG); this.phase = 'go'; } } return; }
    // speed
    const slope = Math.sin(car.slope) * (rev ? -1 : 1), e = want - v, slow = want < 2.1 && Math.abs(car.gear) === 1;
    if (want < .05) { c.throttle = 0; c.brake = lerp(c.brake, v > 3 ? .42 : .36, damp(5, dt)); if (v < 2.4 || car.rpm < 950) c.clutch = Math.min(1, c.clutch + dt * 4); this.I = 0; return; }
    if (c.hand && (car.grip > .3 || slope < .02)) c.hand = false;
    if (slow || v < 1.6 || (Math.abs(car.gear) === 1 && car.slip * Math.sign(car.ratio) > 14 && e > 0)) { // half clutch: ask the plates for exactly the push the car needs
      const b = sp.clutch, noGas = !!leg.clutchOnly; this.I = clamp(this.I + e * dt * .5, -.4, .7); const acc = clamp(e * (slow ? .9 : .7), -.6, slow ? .7 : 1.5) + this.I * .6, N = sp.mass * 9.81, tq = Math.max(0, (sp.mass * 1.1 * acc + N * (slope + sp.aero.roll)) * sp.dims.tyreR / (Math.abs(car.ratio) * sp.efficiency)), g = clamp(Math.pow(tq / b.capacity, 1 / 1.7)), goal = e < -.35 ? b.bite + .06 : b.bite - invSmooth(g) * (b.bite - b.full); c.clutch += clamp(goal - c.clutch, -dt * (c.clutch > b.bite ? 1.8 : .55), dt * 1.6);
      const rev0 = 1150 + slope * 2600 + (slow ? 0 : 250 + v * 60); c.throttle = noGas ? 0 : clamp(c.throttle + ((rev0 - car.rpm) / 900 + tq / 160 - c.throttle * .8) * dt * 2.2, 0, .7); c.brake = e < -.25 ? clamp(-e * .34 + Math.max(0, -slope) * .8, 0, .5) : slope > .02 && v < .05 && car.grip < .25 ? .3 : 0;
      if (v < .05) { this.stuck += dt; if (this.stuck > 3) this.I = Math.min(.9, this.I + dt * .4); } else this.stuck = 0; return; }
    this.I = 0; c.clutch = Math.max(0, c.clutch - dt * (c.clutch > sp.clutch.bite ? 4 : 1.15)); c.brake = e < -.5 ? clamp(-e * .17, 0, .7) : 0; c.throttle = e < -.3 ? 0 : lerp(c.throttle, clamp(.12 + e * .22 + v * .011 + slope * 2.2, 0, .85), damp(5, dt)); if (car.rpm < 980 && c.brake > 0) c.clutch = Math.min(1, c.clutch + dt * 5);
  }
  private halt(dt: number) { const c = this.d.car.c; c.throttle = 0; c.brake = lerp(c.brake, .4, damp(6, dt)); c.clutch = Math.min(1, c.clutch + dt * 4); if (Math.abs(this.d.car.v) < .05) c.hand = true; }
}
const invSmooth = (g: number) => { let a = 0, b = 1; for (let i = 0; i < 16; i++) { const m = (a + b) / 2; if (m * m * (3 - 2 * m) < g) a = m; else b = m; } return (a + b) / 2; };
