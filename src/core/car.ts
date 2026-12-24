import { clamp, damp, KMH, lerp, smooth, wrapPi } from './math';
import type { CarSpec, Controls } from './types';

export type CarEvent =
  | { t: 'stall'; why: 'fast' | 'nogas' | 'gear' | 'brake' }
  | { t: 'start' } | { t: 'startfail'; why: 'clutch' }
  | { t: 'gear'; g: number; v: number } | { t: 'grind'; why: 'clutch' | 'reverse' | 'speed' }
  | { t: 'moveoff'; jerk: number } | { t: 'rollback'; m: number } | { t: 'stop'; decel: number };

const G = 9.81;
/**
 * Manual car: engine <-> clutch <-> gearbox <-> wheels, plus a bicycle steering model.
 * x,z is the middle of the rear axle. Heading h: forward = (sin h, cos h). Steering is positive to the right.
 */
export class Car {
  x = 0; z = 0; h = 0; v = 0; yaw = 0; steerAngle = 0;
  omega = 0; on = false; gear = 0; tc = 0; slip = 0; wheelSpin = 0;
  ax = 0; ay = 0; jerk = 0; slope = 0; odo = 0; abs = false; heat = 0;
  /** drive helpers used only by early lessons */
  assist = { clutch: false, stallProof: false };
  events: CarEvent[] = [];
  private low = 0; private wasStill = true; private moveT = 0; private peak = 0; private back = 0; private lastClutch = 0; private clutchRate = 0; private decelPk = 0; private cranking = 0;
  readonly c: Controls = { throttle: 0, brake: 0, clutch: 0, steer: 0, hand: true };
  constructor(public spec: CarSpec) {}

  get rpm() { return this.omega * 9.5493; }
  get kmh() { return Math.abs(this.v) * KMH; }
  get ratio() { const s = this.spec; return this.gear === 0 ? 0 : this.gear < 0 ? -s.reverse * s.final : s.gears[this.gear - 1] * s.final; }
  /** 0 = plates apart, 1 = fully gripping */
  get grip() { const c = this.spec.clutch; return 1 - smooth(c.full, c.bite, this.c.clutch); }
  get inBite() { const c = this.spec.clutch; return this.c.clutch < c.bite && this.c.clutch > c.full; }
  get fx() { return Math.sin(this.h); }
  get fz() { return Math.cos(this.h); }
  /** geometric centre of the body */
  centre() { const d = this.spec.dims, o = d.wheelbase + d.frontOverhang - d.length / 2; return { x: this.x + this.fx * o, z: this.z + this.fz * o }; }
  place(cx: number, cz: number, h: number) { const d = this.spec.dims, o = d.wheelbase + d.frontOverhang - d.length / 2; this.h = h; this.x = cx - Math.sin(h) * o; this.z = cz - Math.cos(h) * o; this.v = this.yaw = this.ax = this.ay = 0; this.wasStill = true; this.back = 0; }

  torqueAt(rpm: number) { const t = this.spec.engine.torque; for (let i = 1; i < t.length; i++) if (rpm <= t[i][0]) return lerp(t[i - 1][1], t[i][1], clamp((rpm - t[i - 1][0]) / (t[i][0] - t[i - 1][0]))); return 0; }

  toggleEngine() {
    if (this.on) { this.on = false; this.cranking = 0; return; }
    if (this.c.clutch < .8 && !this.assist.clutch && this.gear !== 0) { this.events.push({ t: 'startfail', why: 'clutch' }); return; }
    if (this.c.clutch < .8 && !this.assist.clutch) { this.events.push({ t: 'startfail', why: 'clutch' }); return; }
    this.on = true; this.omega = Math.max(this.omega, 105); this.low = 0; this.events.push({ t: 'start' });
  }
  /** Quick start used when a drive begins with the engine already running. */
  forceStart() { this.on = true; this.omega = this.spec.engine.idle / 9.5493; this.low = 0; }

  shift(g: number): boolean {
    if (g === this.gear) return true;
    if (g !== 0 && !this.assist.clutch && this.c.clutch < this.spec.clutch.bite - .06) { this.events.push({ t: 'grind', why: 'clutch' }); return false; }
    if (g === -1 && this.v > .8) { this.events.push({ t: 'grind', why: 'reverse' }); return false; }
    if (g > 0 && this.v < -1.2) { this.events.push({ t: 'grind', why: 'reverse' }); return false; }
    if (g > 0 && Math.abs(this.v) / this.spec.dims.tyreR * this.spec.gears[g - 1] * this.spec.final * 9.5493 > this.spec.engine.limiter + 400) { this.events.push({ t: 'grind', why: 'speed' }); return false; }
    this.gear = g; this.events.push({ t: 'gear', g, v: this.kmh }); return true;
  }

  /** equal slices of the frame, so motion stays even at any refresh rate */
  step(dt: number) { dt = Math.min(dt, .1); const n = Math.max(1, Math.ceil(dt * 240 - 1e-6)), h = dt / n; for (let i = 0; i < n; i++) this.sub(h); }

  private sub(dt: number) {
    const s = this.spec, e = s.engine, c = this.c, r = s.dims.tyreR, still0 = Math.abs(this.v) < .03;
    this.clutchRate = lerp(this.clutchRate, (this.lastClutch - c.clutch) / dt, damp(18, dt)); this.lastClutch = c.clutch;
    let grip = this.grip;
    if (this.assist.clutch) { // teacher works the clutch: engages with revs, opens before the engine would stall
      const want = this.gear === 0 ? 0 : c.brake > .05 && this.kmh < 9 ? 0 : clamp((this.rpm - 760) / 700 + (this.kmh > 9 ? 1 : 0)); grip = want;
    }
    // --- engine
    const rpm = this.rpm; let te = 0;
    if (this.on) {
      // drive-by-wire feel: small pedal gives solid low-rev torque, and the pedal also sets how high it will rev
      const drag = 9 + rpm * .0042, p = c.throttle < .02 ? 0 : c.throttle;
      const idle = clamp((e.idle - rpm) * .55 + drag, 0, drag + 62);
      const frac = (1 - Math.exp(-p * (1.9 + 3600 / Math.max(600, rpm)))) / (1 - Math.exp(-(1.9 + 3600 / Math.max(600, rpm)))), top = 1250 + 6800 * Math.pow(p, .85);
      const pull = p ? (this.torqueAt(rpm) + drag) * frac * clamp((top - rpm) / 500) : 0;
      te = rpm > e.limiter ? -drag : Math.max(idle, pull) - drag;
    } else te = -Math.min(24, this.omega * 14 + (this.omega > .2 ? 9 : 0));
    // --- clutch
    const R = this.ratio, wIn = this.v / r * R; let tc = 0; this.slip = R ? this.omega - wIn : 0;
    if (R !== 0) { const cap = Math.pow(grip, 1.7) * s.clutch.capacity; tc = clamp(this.slip * 9, -cap, cap); if (!this.on && this.omega < .5 && Math.abs(this.slip) < 3) tc = clamp(this.slip * 16, -cap, cap); }
    this.tc = tc; this.heat = clamp(this.heat + (Math.abs(tc * this.slip) / 26000 - .035) * dt);
    this.omega = Math.max(0, this.omega + (te - tc) / e.inertia * dt);
    if (this.assist.stallProof && this.on) this.omega = Math.max(this.omega, 78);
    // --- stall
    if (this.on) {
      if (this.rpm < e.stall) this.low += dt; else this.low = Math.max(0, this.low - dt * 2);
      if (this.low > .11) {
        this.on = false; this.low = 0;
        const why = c.brake > .15 ? 'brake' : Math.abs(this.gear) > 1 ? 'gear' : this.clutchRate > 1.1 || c.clutch < .12 ? 'fast' : 'nogas';
        this.events.push({ t: 'stall', why });
      }
    }
    // --- longitudinal
    const N = s.mass * G, drive = tc * R * s.efficiency / r, slopeF = -N * Math.sin(this.slope);
    const aero = -.6 * s.aero.cda * this.v * Math.abs(this.v);
    const ped = Math.pow(c.brake, 1.35) * s.brake.maxG, brakeCap = N * Math.min(s.aero.grip, ped + (c.hand ? s.brake.handG : 0)) + N * s.aero.roll;
    const limit = N * s.aero.grip * .62; let f = clamp(drive, -limit, limit) + slopeF + aero;
    const meff = s.mass * (1.04 + (this.gear === 1 || this.gear === -1 ? .06 : .02));
    let v = this.v;
    if (Math.abs(v) < .02 && Math.abs(f) <= brakeCap) { v = 0; }
    else { const sgn = Math.abs(v) < .02 ? Math.sign(f) : Math.sign(v), nv = v + (f - sgn * brakeCap) / meff * dt; v = Math.abs(v) >= .02 && Math.sign(nv) !== sgn && Math.abs(f) <= brakeCap ? 0 : nv; }
    this.abs = ped > s.aero.grip * .93 && Math.abs(v) > 3;
    const a = (v - this.v) / dt; this.jerk = lerp(this.jerk, Math.abs(a - this.ax), damp(30, dt)); this.ax = lerp(this.ax, a, damp(22, dt));
    // --- steering: kinematic at walking pace, understeer and grip limit at speed
    const target = c.steer * s.steer.maxAngle; this.steerAngle = lerp(this.steerAngle, target, damp(26, dt));
    const L = s.dims.wheelbase + s.steer.understeer * 9.5 * v * v / 10;
    let yaw = -v * Math.tan(this.steerAngle) / L; const lat = s.aero.grip * .86 * G, yMax = Math.abs(v) > .5 ? lat / Math.abs(v) : 9; yaw = clamp(yaw, -yMax, yMax);
    this.yaw = lerp(this.yaw, yaw, damp(Math.abs(v) < 4 ? 40 : 11, dt)); this.ay = this.yaw * v;
    this.v = v; const mid = this.h + this.yaw * dt / 2; this.x += Math.sin(mid) * v * dt; this.z += Math.cos(mid) * v * dt; this.h = wrapPi(this.h + this.yaw * dt);
    this.odo += Math.abs(v) * dt; this.wheelSpin += v / r * dt;
    this.track(dt, still0, a);
  }

  private track(dt: number, was: boolean, a: number) {
    const v = this.v, still = Math.abs(v) < .03;
    if (this.wasStill && Math.abs(v) > .35) { this.wasStill = false; this.moveT = .0001; this.peak = 0; }
    if (this.moveT > 0) { this.moveT += dt; this.peak = Math.max(this.peak, Math.abs(this.ax)); if (this.moveT > 1.3) { this.moveT = 0; if (Math.abs(v) > .4 && this.on) this.events.push({ t: 'moveoff', jerk: this.peak }); } }
    if (this.gear > 0 && v < -.02 && this.slope > .02) this.back -= v * dt; else if (v > .1) { if (this.back > .12) this.events.push({ t: 'rollback', m: this.back }); this.back = 0; }
    if (v > .1) this.decelPk = Math.max(this.decelPk * (1 - dt * .8), -this.ax);
    if (still && !was) { this.events.push({ t: 'stop', decel: this.decelPk }); this.decelPk = 0; }
    if (still) this.wasStill = true;
  }
  /** metres rolled backwards since the last stop on a slope */
  get rolledBack() { return this.back; }
}
