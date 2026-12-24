import type { Drive } from './drive'; import type { Guide } from './lesson'; import { Pilot, type Leg } from './pilot'; import { roadCap } from './nav'; import { clamp } from '../core/math';
/**
 * The person in the passenger seat. It never touches the car: it follows the same path a careful driver would take,
 * looks at what the learner's feet and hands are doing, and names the single most useful next action.
 */
export class Instructor {
  private p: Pilot; private cur: Guide | null = null; private t = 0; private slowT = 0; private endT = 0; /** speed (m/s) a careful driver would have now */ want = 0; /** too far from the path to give sensible steering advice */ lost = false;
  constructor(private d: Drive, path: Leg[], private max = 0, /** on real roads the learner finds the line alone */ private hands = true, /** below 1 = advise a slower drive, after failed tries */ pace = 1, /** how fast this person reacts (s), measured from their own hands and feet */ private react = { t: .35 }) { this.p = new Pilot(d, path); this.p.pace = pace; if (max) this.p.cap = () => roadCap(d, max); }
  next(dt: number): Guide | null { const g = this.think(dt); this.t += dt; this.settle -= dt; this.learn(); if (g !== this.cur && (this.t > .35 || g === 'brake')) { this.cur = g; this.t = 0; this.was = this.pos(g); } return this.cur; }
  /** what the hint asks to move, growing as it is followed */ private was: number | null = null; /** a hand is still finishing the last turn of the wheel */ private settle = 0;
  private pos(g: Guide | null) { const c = this.d.car.c; return g === 'brake' ? c.brake : g === 'clutchDown' ? c.clutch : g === 'clutchBite' || g === 'clutchUp' ? -c.clutch : g === 'steerL' ? -c.steer : g === 'steerR' ? c.steer : null; }
  /** the time between a hint and the first movement. Slow people get their hints earlier */
  private learn() { const x = this.pos(this.cur); if (this.was === null || x === null) return; if (x < this.was) this.was = x; if (x > this.was + .05) { if (this.t > .08) this.react.t += (clamp(this.t, .1, 1) - this.react.t) * .3; this.was = null; } else if (this.t > 2.5) { this.react.t += (1 - this.react.t) * .3; this.was = null; } }
  private think(dt: number): Guide | null {
    const lag = Math.max(this.p.calm ? .35 : .5, this.react.t + .2), slow = Math.max(0, lag - .55), a = this.p.watch(dt, lag), car = this.d.car, c = car.c, sp = car.spec, b = sp.clutch; if (this.p.off > 3 || this.p.missed) this.lost = true; if (!car.on) return c.clutch < .82 ? 'clutchDown' : 'ignition';
    this.want = a?.want ?? 0; if (!a) { this.endT += dt; if (this.endT > 1.2) this.lost = true; } if (!a) return Math.abs(car.v) > .06 ? (Math.abs(car.v) > 2.5 || c.clutch > .7 ? 'brake' : 'clutchDown') : null; const { v, want, rev, steer } = a, g = car.gear, good = rev ? g === -1 : g > 0, up = Math.sin(car.slope) * (rev ? -1 : 1), e = want - v;
    if (!good) return v > .3 ? 'brake' : c.clutch < .82 ? 'clutchDown' : rev ? 'gearR' : 'gear1'; if (!rev && g > 1 && v < 1.2 && want > .1) return c.clutch < .82 ? 'clutchDown' : 'gear1';
    if (car.v * (rev ? -1 : 1) < -.12 && up > .02 && want > .08) return c.throttle > .2 && c.clutch > b.full + .04 && c.brake < .05 ? 'clutchUp' : 'brake'; // rolling away on a slope: catch it with the clutch, or with the brake
    if (want < .08) return v < .05 ? null : v > 2.6 && c.clutch < .7 ? 'brake' : c.clutch < .7 ? 'clutchDown' : 'brake';
    if (c.hand && (up < .04 || car.grip > .28 || car.tc > 20)) return 'hand';
    if (c.throttle > .05 && (e < -1 || (c.throttle > .2 && up < .04 && e - Math.max(0, car.ax * (rev ? -1 : 1)) * .5 < -.7 /* about to be too fast: say it before it happens */))) return 'easeGas';
    const de = steer - c.steer, park = want < 2.1 && Math.abs(g) === 1 && up < .05 && this.hands;
    if (park && v < .12) { // standing still: turn the wheel first, then roll
      const on = this.cur === 'steerL' ? -1 : this.cur === 'steerR' ? 1 : 0, re = this.react.t, full = Math.abs(steer) > .75; let turn = 0;
      if (full) turn = c.steer * Math.sign(steer) < (a.lock ? .96 : .88) * Math.abs(steer) ? Math.sign(steer) : 0; // right round: hold until it stops
      else if (on) turn = this.was !== null /* stay until the wheel moves */ || de * on > Math.max(.42, re * 1.2) /* let go early, the hand stops late */ ? on : 0;
      else if (this.settle <= 0 && Math.abs(de) > (a.calm ? clamp(re * .75, .38, .5) : .5)) turn = Math.sign(de);
      if (turn) return c.clutch < b.bite - .1 ? 'clutchDown' : turn < 0 ? 'steerL' : 'steerR';
      if (on && a.calm && !full) this.settle = re + .15; if (this.settle > 0) return null;
    }
    if (a.calm && v > .12 && Math.abs(de) > .7 + slow * .6) return c.clutch < .7 ? 'clutchDown' : 'brake'; // a big turn of the wheel is for a standing car
    if (a.calm && e - Math.max(0, car.ax * (rev ? -1 : 1)) * (c.clutch < .7 ? lag : 0) < -.3 && c.throttle <= .05 && Math.abs(de) < .4) return c.clutch < .7 ? 'clutchDown' : 'brake'; // the wheel is right, so mind the speed, before it is too much
    const st = this.cur === 'steerL' ? -1 : this.cur === 'steerR' ? 1 : 0; if (v > .12 && this.hands && !(a.calm && this.react.t > .42) /* slow hands steer only while the car stands */) { if (st && !(this.settle > 0) && (de * st > (a.calm ? Math.max(.2, this.react.t * 1.5) : .2 + slow * 1.3) /* let go early: the wheel keeps moving until the hand reacts */ || steer * st > .9 /* a full-lock turn is held, not tapped */)) return st < 0 ? 'steerL' : 'steerR'; if (st && a.calm && !(this.settle > 0)) this.settle = this.react.t + .15; if (this.settle <= 0 && Math.abs(de) > (v > 4 ? .15 : .22) + (a.calm ? Math.min(.2, slow) : slow * .8)) return de < 0 ? 'steerL' : 'steerR'; }
    if (!rev) { const U = sp.shiftUp, k = car.kmh; if (g < 5 && k > U[g - 1] + 2 && want * 3.6 > U[g - 1] + 2) return c.clutch < .8 && c.throttle > .3 && this.cur !== 'clutchDown' ? 'easeGas' : c.clutch < .82 ? 'clutchDown' : (`gear${g + 1}` as Guide); if (g > 1 && k < (g === 2 ? 6 : U[g - 2] - 9)) return c.clutch < .82 ? 'clutchDown' : (`gear${g - 1}` as Guide); if (g > 1 && c.clutch > .1 && e > -1.5) return 'clutchUp'; }
    const crawl = want < 2.1 && Math.abs(g) === 1; this.slowT = v < .1 && c.clutch < b.bite - .1 ? this.slowT + dt : 0;
    if (e < (crawl ? -.3 : -1.6)) return c.throttle > .05 ? 'easeGas' : up > .05 && e > -2.2 ? null /* the slope slows the car by itself */ : crawl && c.clutch < .7 ? 'clutchDown' : 'brake';
    if (crawl || v < 1.3) { if (!a.clutchOnly && c.throttle < .08 && (up > .02 || !crawl) && v < .6 && c.clutch > b.bite - .1) return 'gas'; if (e > .2 && (c.clutch > b.bite - .06 || (v < .1 && c.clutch < b.full))) return 'clutchBite'; if (this.slowT > 1 && c.clutch > b.full + .02 && e > .2) return !a.clutchOnly && c.throttle < .25 && up > .02 ? 'gas' : 'clutchUp'; return crawl || v < 1.3 ? (v < .1 || this.cur === 'clutchBite') && c.clutch > b.full ? 'clutchBite' : null : null; }
    if (c.clutch > .1) return 'clutchUp'; if (e > 1 && c.throttle < .22) return 'gas'; return null;
  }
}
/** how to get a standing car going, for places without a set path */
export function moveOff(d: Drive): Guide | null { const c = d.car, q = c.c, b = c.spec.clutch; if (!c.on) return q.clutch < .82 ? 'clutchDown' : 'ignition'; if (d.traffic && c.gear > 0 && roadCap(d, 6) < .8) return null; /* something in the way or a red light: waiting is right */ if (Math.abs(c.v) > 1.6) return q.clutch > .1 && q.brake < .05 && c.gear !== 0 ? 'clutchUp' : null; if (c.gear === 0) return q.clutch < .82 ? 'clutchDown' : 'gear1'; if (q.hand) return 'hand'; if (q.clutch < b.full && Math.abs(c.v) < .1) return 'clutchDown'; if (q.clutch > b.bite - .06) return q.throttle < .08 ? 'gas' : 'clutchBite'; return Math.abs(c.v) > .9 ? 'clutchUp' : null; }
