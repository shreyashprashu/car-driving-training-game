import type { Drive } from '../game/drive'; import type { Car } from '../core/car'; import { clamp } from '../core/math';
export type Mode = 'touch' | 'keys' | 'pad'; export type SteerKind = 'wheel' | 'slide' | 'tilt';
/** Things that happen once, wherever they come from (a button, a key, a gamepad). */
export type Act = 'horn' | 'blinkL' | 'blinkR' | 'hand' | 'ignition' | 'belt' | 'camera' | 'pause' | 'lights' | 'recover' | 'ok' | 'gear';
type Held = 'gas' | 'brake' | 'left' | 'right' | 'clutch' | 'bite';
const HOLD: Record<string, Held> = { ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'clutch', ShiftLeft: 'clutch', ShiftRight: 'clutch', KeyC: 'bite' };
const TAP: Record<string, Act> = { KeyH: 'horn', KeyZ: 'blinkL', KeyX: 'blinkR', KeyF: 'hand', KeyP: 'hand', KeyG: 'ignition', KeyI: 'ignition', KeyB: 'belt', KeyV: 'camera', Escape: 'pause', KeyL: 'lights', Enter: 'ok', Backspace: 'recover' };
const GEAR: Record<string, number> = { Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4, Digit5: 5, KeyR: -1, Digit0: 0, KeyN: 0, Numpad1: 1, Numpad2: 2, Numpad3: 3, Numpad4: 4, Numpad5: 5, Numpad0: 0 };
/** clutch position where the plates just start to pull the car */
export const biteMid = (c: Car) => c.spec.clutch.bite - (c.spec.clutch.bite - c.spec.clutch.full) * .33;
/** largest steering input that keeps the tyres comfortable at this speed */
export const steerLimit = (c: Car) => { const s = c.spec, v = Math.abs(c.v); if (v < 3) return 1; const L = s.dims.wheelbase + s.steer.understeer * .95 * v * v; return clamp(Math.atan(5 * L / (v * v)) / s.steer.maxAngle, .05, 1); };
/** a foot that knows the bite: quick through free play, slow where the plates meet */
export function riseRate(c: Car) { const { bite, full } = c.spec.clutch, q = c.c.clutch; if (q > bite + .01) return 2.6; if (q < full) return 2.4; if (c.gear === 0) return 3.2; if (c.kmh > 11 && c.gear > 1) return 1.15; return .27; }
/** Mixes touch, keys and gamepad into the car's pedals and wheel. It never decides for the driver, it only smooths. */
export class Input {
  /** seconds the wheel still waits while the thumb that turned it works the clutch */ private grip = 0;
  mode: Mode = 'touch'; steer: SteerKind = 'wheel'; sens = 1; onAct: (a: Act, g?: number, up?: boolean) => void = () => {}; onMode: (m: Mode) => void = () => {}; enabled = true;
  /** finger-driven values; null = no finger on it */
  touch = { clutch: null as number | null, gas: null as number | null, brake: null as number | null, steer: null as number | null }; tilt: number | null = null; look = { x: 0, y: 0 };
  clutchTo: 'stay' | 'down' | 'rise' = 'stay'; private held = new Set<Held>(); private gt = 0; private bt = 0; private lastPad = 0; private padB: boolean[] = []; private padOn = false; wheelA = 0; /** how deep a merely held accelerator may sink: a foot stays light until the clutch is up */ light = 1;
  /** a gamepad button went down; true when it was used for something else than driving */ onPad: (i: number) => boolean = () => false;
  /** read only the buttons, while the car is not being driven */ poll() { this.pad(0); }
  setMode(m: Mode) { if (this.mode !== m) { this.mode = m; this.onMode(m); } }
  release() { this.held.clear(); this.touch.gas = this.touch.brake = this.touch.steer = this.touch.clutch = null; this.gt = this.bt = this.grip = 0; }
  /** start of a drive or a retry */
  reset() { this.release(); this.clutchTo = 'stay'; }
  key(e: { code: string; repeat: boolean }, down: boolean): boolean {
    const h = HOLD[e.code]; if (h) { if (down) { if (!e.repeat) { this.setMode('keys'); this.held.add(h); } } else { this.held.delete(h); if ((h === 'clutch' || h === 'bite') && !this.held.has('clutch') && !this.held.has('bite')) this.clutchTo = 'rise'; } return true; }
    if (e.code in GEAR) { if (down && !e.repeat) { this.setMode('keys'); this.onAct('gear', GEAR[e.code]); } return true; } if (e.code === 'KeyE' || e.code === 'KeyQ') { if (down && !e.repeat) { this.setMode('keys'); this.onAct('gear', e.code === 'KeyE' ? 90 : -90); } return true; }
    const t = TAP[e.code]; if (t) { if (!e.repeat) { if (down && t !== 'pause' && t !== 'ok') this.setMode('keys'); this.onAct(t, 0, !down); } return true; } return false;
  }
  apply(dt: number, d: Drive) {
    const car = d.car, c = car.c, H = this.held, T = this.touch, P = this.pad(dt), to = (v: number, x: number, r: number) => v + clamp(x - v, -r * dt, r * dt); if (!this.enabled) return;
    // clutch
    const mid = biteMid(car); if (T.clutch !== null) { const b = car.spec.clutch; c.clutch = T.clutch < c.clutch && c.clutch <= b.bite + .01 && c.clutch > b.full && car.gear !== 0 && car.kmh < 9 ? to(c.clutch, T.clutch, .55) : to(Math.max(c.clutch, 0), T.clutch < b.bite && c.clutch > b.bite && car.gear !== 0 && car.kmh < 9 ? b.bite : T.clutch, 14); this.clutchTo = 'stay'; } else if (H.has('clutch') || P?.clutch) { c.clutch = to(c.clutch, 1, 8); } else if (H.has('bite') || P?.bite) { c.clutch = c.clutch > mid ? Math.max(mid, c.clutch - (c.clutch > car.spec.clutch.bite ? 2.6 : .5) * dt) : to(c.clutch, mid, 3); } else if (this.clutchTo === 'down') c.clutch = to(c.clutch, 1, 8); else if (this.clutchTo === 'rise') { c.clutch = to(c.clutch, 0, riseRate(car)); if (c.clutch <= 0) this.clutchTo = 'stay'; }
    // accelerator and brake: a held key presses gently first and deeper the longer it is held
    const tl = c.clutch > .12 && car.gear !== 0 && car.kmh < 14 ? .45 + Math.max(0, Math.sin(car.slope)) * 1.6 : 1; this.light = tl < this.light ? tl : to(this.light, tl, .5); if (this.gt > 1 && this.light < .5) this.gt = 1; this.gt = H.has('gas') ? this.gt + dt : 0; this.bt = H.has('brake') ? this.bt + dt : 0; const gas = T.gas ?? P?.gas ?? (this.gt ? clamp(.3 + Math.max(0, this.gt - .35) * .42, 0, this.light) : 0), br = T.brake ?? P?.brake ?? (this.bt ? clamp(.3 + Math.max(0, this.bt - .15) * .62) : 0); c.throttle = to(c.throttle, gas, gas < c.throttle ? 7 : 4.5); c.brake = to(c.brake, br, br < c.brake ? 8 : 5);
    // wheel
    const lim = steerLimit(car), v = Math.abs(car.v); if (T.steer !== null) this.grip = v < 6 ? .9 : .3; else this.grip = T.clutch !== null ? Math.max(0, this.grip - dt) : Math.min(this.grip, .15) && this.grip - dt * 6; if (T.steer !== null) { const s = Math.min(1, lim * 1.7) * this.sens; c.steer = to(c.steer, clamp(T.steer * Math.min(1, s), -1, 1), 9); this.wheelA = T.steer; } else if (this.steer === 'tilt' && this.tilt !== null && this.mode === 'touch') { const a = Math.sign(this.tilt) * Math.pow(Math.abs(this.tilt), 1.35); c.steer = to(c.steer, clamp(a * Math.min(1, lim * 1.7) * this.sens, -1, 1), 6); this.wheelA = a; } else if (P && Math.abs(P.steer) > .02) { c.steer = to(c.steer, P.steer * Math.min(1, lim * 1.5), 5); this.wheelA = P.steer; } else { const k = +H.has('right') - +H.has('left'); if (k) { const m = Math.min(1, lim * 1.15), r = (.35 + 1.25 * Math.pow(m, .7)) * this.sens * (v < .25 ? .75 /* heavier while the car stands */ : Math.sign(c.steer) !== k && c.steer ? 2 : 1); c.steer = Math.abs(c.steer) > m && Math.sign(c.steer) === k ? to(c.steer, k * m, 2.5) : to(c.steer, k * m, r); } else { // the tyres pull the wheel straight once the car moves. While the same thumb works the clutch, the wheel first stays where it was left
      const rest = this.mode === 'touch' && T.clutch !== null && this.grip > 0 && Math.abs(c.steer) > .04; const lock = v < 1.7 && Math.abs(c.steer) > .7 /* at walking pace a wheel turned right round stays there, as in a real car */; const r = v < .25 || rest || lock ? 0 : clamp(.25 + v * .55, 0, 3.4); c.steer = to(c.steer, 0, r); } this.wheelA = clamp(c.steer / Math.max(.05, Math.min(1, lim * 1.7)), -1, 1); }
  }
  /** standard gamepad: triggers for pedals, LB clutch, RB hold at the bite, d-pad and buttons for the rest */
  private pad(dt: number) {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return null; let g: Gamepad | null = null; try { for (const p of navigator.getGamepads()) if (p?.connected && p.mapping === 'standard') { g = p; break; } } catch { return null; } if (!g) return null; const B = g.buttons.map(b => b.pressed), ax = (v: number) => (Math.abs(v) < .09 ? 0 : (v - Math.sign(v) * .09) / .91), sx = ax(g.axes[0] ?? 0), any = B.some(Boolean) || Math.abs(sx) > .2; if (any) { this.setMode('pad'); this.padOn = true; } if (this.mode !== 'pad' || !this.padOn) return null;
    const was = this.padB; this.padB = B; const used = new Set<number>(); B.forEach((b, i) => { if (b && !was[i] && this.onPad(i)) used.add(i); }); const hit = (i: number) => B[i] && !was[i] && !used.has(i), up = (i: number) => !B[i] && was[i]; if (hit(0)) this.onAct('gear', 90); if (hit(2)) this.onAct('gear', -90); if (hit(1)) this.onAct('hand'); if (hit(3)) this.onAct('camera'); if (hit(8)) this.onAct('ignition'); if (hit(9)) this.onAct('pause'); if (hit(10)) this.onAct('horn'); if (up(10)) this.onAct('horn', 0, true); if (hit(14)) this.onAct('blinkL'); if (hit(15)) this.onAct('blinkR'); if (hit(12)) this.onAct('ok'); if (hit(13)) this.onAct('belt'); if ((up(4) || up(5)) && !B[4] && !B[5]) this.clutchTo = 'rise'; this.look.x = ax(g.axes[2] ?? 0); this.look.y = ax(g.axes[3] ?? 0); void dt;
    return { steer: Math.sign(sx) * Math.pow(Math.abs(sx), 1.6), gas: g.buttons[7]?.value ?? 0, brake: g.buttons[6]?.value ?? 0, clutch: B[4], bite: B[5] };
  }
}
/** iPhones ask the player for permission, and only after a tap */
export const tiltAsks = () => !!(globalThis as { DeviceOrientationEvent?: { requestPermission?: unknown } }).DeviceOrientationEvent?.requestPermission;
/** tilt steering. Returns a stop function, or null when the device refuses. */
export async function startTilt(cb: (v: number) => void): Promise<(() => void) | null> {
  const D = (globalThis as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent; if (!D) return null; try { if (D.requestPermission && (await D.requestPermission()) !== 'granted') return null; } catch { return null; }
  let got = false; const f = (e: DeviceOrientationEvent) => { if (e.beta === null || e.gamma === null) return; got = true; const a = (screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0) as number, t = a === 90 ? e.beta : a === 270 || a === -90 ? -e.beta : e.gamma; cb(clamp((Math.abs(t) < 1.5 ? 0 : t - Math.sign(t) * 1.5) / 38, -1, 1)); }; addEventListener('deviceorientation', f); await new Promise(r => setTimeout(r, 700)); if (!got) { removeEventListener('deviceorientation', f); return null; } return () => removeEventListener('deviceorientation', f);
}
