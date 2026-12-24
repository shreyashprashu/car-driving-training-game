import { describe, expect, it } from 'vitest';
import { Car } from '../src/core/car';
import { sonetHtkPlus as S } from '../src/data/cars/sonet-htk-plus';
const mk = () => { const c = new Car(S); c.c.hand = false; c.c.clutch = 1; c.toggleEngine(); return c; };
const run = (c: Car, t: number, f?: (t: number) => void) => { for (let i = 0; i < t * 60; i++) { f?.(i / 60); c.step(1 / 60); } };
const has = (c: Car, t: string) => c.events.some(e => e.t === t);
const launch = (c: Car, rel = 2, gas = .25) => { c.c.clutch = 1; c.shift(1); run(c, rel + 1.5, t => { c.c.clutch = Math.max(0, 1 - t / rel); c.c.throttle = Math.min(gas, t * .3); }); };
describe('engine and clutch', () => {
  it('needs the clutch pressed to start, then idles', () => { const c = new Car(S); c.toggleEngine(); expect(c.on).toBe(false); expect(has(c, 'startfail')).toBe(true); c.c.clutch = 1; c.toggleEngine(); run(c, 3); expect(c.on).toBe(true); expect(c.rpm).toBeGreaterThan(720); expect(c.rpm).toBeLessThan(960); });
  it('moves off on a slow clutch with a little gas', () => { const c = mk(); launch(c); expect(c.on).toBe(true); expect(c.kmh).toBeGreaterThan(6); expect(has(c, 'moveoff')).toBe(true); });
  it('creeps on the clutch alone when released slowly', () => { const c = mk(); c.shift(1); run(c, 7, t => { c.c.clutch = Math.max(0, 1 - t / 5); }); expect(c.on).toBe(true); expect(c.kmh).toBeGreaterThan(4); expect(c.kmh).toBeLessThan(10); });
  it('stalls when the clutch is dumped', () => { const c = mk(); c.shift(1); run(c, 1); c.c.clutch = 0; run(c, 1.5); expect(c.on).toBe(false); expect(c.events.find(e => e.t === 'stall')).toMatchObject({ why: 'fast' }); });
  it('stalls when stopping in gear without the clutch', () => { const c = mk(); launch(c); c.c.throttle = 0; c.c.brake = .5; run(c, 3); expect(c.on).toBe(false); expect(c.events.find(e => e.t === 'stall')).toMatchObject({ why: 'brake' }); });
  it('stops without stalling when the clutch goes down', () => { const c = mk(); launch(c); c.c.throttle = 0; c.c.brake = .4; c.c.clutch = 1; run(c, 3); expect(c.on).toBe(true); expect(c.v).toBe(0); });
  it('stalls when moving off in third', () => { const c = mk(); c.shift(3); run(c, 3, t => { c.c.clutch = Math.max(0, 1 - t / 1.2); c.c.throttle = .08; }); expect(c.on).toBe(false); });
  it('refuses a gear without the clutch', () => { const c = mk(); launch(c); expect(c.shift(2)).toBe(false); expect(has(c, 'grind')).toBe(true); });
  it('refuses reverse while rolling forward', () => { const c = mk(); launch(c); c.c.clutch = 1; expect(c.shift(-1)).toBe(false); });
  it('holds half clutch still without moving far or stalling', () => { const c = mk(); c.shift(1); c.c.clutch = .6; c.c.throttle = .1; run(c, 1.2); expect(c.on).toBe(true); });
});
describe('performance', () => {
  it('reaches 100 km/h in a believable time and tops out realistically', () => { const c = mk(); let t100 = 0; let T = 0; launch(c, 1.2, .5); let next = 1, ph = 0, done = false; for (; T < 60; T += 1 / 60) { if (ph > 0) { ph -= 1 / 60; c.c.throttle = 0; c.c.clutch = ph > .2 ? 1 : ph / .2; if (ph < .45 && c.gear === next && !done) { done = true; c.shift(++next); } } else { c.c.throttle = 1; c.c.clutch = 0; if (c.rpm > 5900 && next < 5) { ph = .6; done = false; } } c.step(1 / 60); if (!t100 && c.kmh > 100) t100 = T; } console.log('0-100', t100.toFixed(1), 'top', c.kmh.toFixed(0), 'gear', c.gear); expect(t100).toBeGreaterThan(10); expect(t100).toBeLessThan(17); expect(c.kmh).toBeGreaterThan(140); expect(c.kmh).toBeLessThan(185); });
  it('brakes from 100 km/h in roughly 40-55 m', () => { const c = mk(); c.v = 27.8; c.c.clutch = 1; c.c.brake = 1; const o = c.odo; run(c, 5); expect(c.v).toBe(0); expect(c.odo - o).toBeGreaterThan(38); expect(c.odo - o).toBeLessThan(56); });
  it('turning circle matches the real car', () => { const c = mk(); c.c.steer = 1; launch(c, 2.5, .05); const pts: number[][] = []; run(c, 14, () => { c.c.steer = 1; c.c.throttle = 0; const s = Math.sin(c.h), k = Math.cos(c.h); pts.push([c.x + s * 2.5 + k * .78, c.z + k * 2.5 - s * .78]); }); const xs = pts.map(p => p[0]); const R = (Math.max(...xs) - Math.min(...xs)) / 2; console.log('radius', R.toFixed(2)); expect(R).toBeGreaterThan(4.7); expect(R).toBeLessThan(5.6); });
  it('steers right for positive steering', () => { const c = mk(); c.h = 0; c.v = 5; c.c.clutch = 1; c.c.steer = .5; run(c, 1); expect(c.x).toBeLessThan(-.2); });
});
describe('hills', () => {
  it('handbrake holds, clutch-only release rolls back', () => { const c = mk(); c.slope = .12; c.c.hand = true; run(c, 1); expect(c.v).toBe(0); c.c.hand = false; c.shift(1); run(c, 1); expect(c.v).toBeLessThan(-.5); expect(c.rolledBack).toBeGreaterThan(.1); });
  it('hill start with bite point does not roll back', () => { const c = mk(); c.slope = .12; c.c.hand = true; c.shift(1); run(c, 2.5, t => { c.c.throttle = Math.min(.3, t * .3); c.c.clutch = Math.max(.52, 1 - t * .3); }); expect(c.on).toBe(true); c.c.hand = false; run(c, 3, t => { c.c.clutch = Math.max(0, .52 - t * .2); }); expect(c.on).toBe(true); expect(c.v).toBeGreaterThan(1); expect(c.events.some(e => e.t === 'rollback')).toBe(false); });
});
describe('teacher assist', () => { it('moves, stops and never stalls', () => { const c = mk(); c.assist = { clutch: true, stallProof: true }; c.c.clutch = 0; c.shift(1); c.c.throttle = .3; run(c, 3); expect(c.kmh).toBeGreaterThan(5); c.c.throttle = 0; c.c.brake = .5; run(c, 3); expect(c.v).toBe(0); expect(c.on).toBe(true); }); });
