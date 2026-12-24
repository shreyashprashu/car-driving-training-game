import { describe, expect, it } from 'vitest'; import { obey } from './learner';
const IDS = ['engine', 'bite', 'moveoff', 'stopline', 'gears', 'slalom', 'leftside', 'fit', 'reverse', 'bayfront', 'bayback', 'angle', 'parallel', 'hill', 'eight', 'htrack'];
/** The promise to a first-time driver: do what the hand shows and you will get through every practice lesson, whether you are quick or slow. */
describe('a complete beginner who only copies the animated hand', () => { for (const late of [.12, .2, .32]) for (const id of IDS) it(`finishes "${id}" reacting after ${late} s`, () => { const r = obey(id, null, 5, 300, undefined, late); expect(r.ok, `stopped at step ${r.step} of ${r.of}`).toBe(true); expect(r.stalls).toBeLessThan(6); expect(r.m.cones + r.m.bumps).toBeLessThan(8); }, 60000); });
