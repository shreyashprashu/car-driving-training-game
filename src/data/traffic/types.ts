import type { TrafficSpec } from '../../core/types';
/** Everything that moves on the road. Add an entry here plus a model in render/vehicles.ts and list it in a city's mix. */
const CARS = [0xf2f2ef, 0xf2f2ef, 0xd9dadb, 0x9aa0a6, 0x3a3d42, 0x8c1d1d, 0x1f3f7a, 0x5b6b57, 0xb98a4a, 0x7a2230], BIKES = [0x1a1a1d, 0x8f1414, 0x1b3f8c, 0x3d3d3d, 0x0f5f56, 0xc9c9c9];
const w4 = (x: number, f: number, r: number): [number, number][] => [[x, f], [-x, f], [x, r], [-x, r]];
export const TRAFFIC: TrafficSpec[] = [
  { id: 'hatch', kind: 'car', w: 1.68, l: 3.75, h: 1.5, wheelR: .29, wheels: w4(.72, 1.13, -1.2), speed: 1, acc: 1.8, brake: 4, squeeze: .35, stop: .05, wrong: 0, paints: CARS, horn: 'car' },
  { id: 'sedan', kind: 'car', w: 1.73, l: 4.1, h: 1.48, wheelR: .3, wheels: w4(.74, 1.3, -1.25), speed: 1.05, acc: 1.9, brake: 4.2, squeeze: .3, stop: .04, wrong: 0, paints: CARS, horn: 'car' },
  { id: 'suv', kind: 'car', w: 1.85, l: 4.45, h: 1.8, wheelR: .36, wheels: w4(.79, 1.38, -1.38), speed: 1.12, acc: 2, brake: 4, squeeze: .45, stop: .04, wrong: 0, paints: CARS, horn: 'car' },
  { id: 'van', kind: 'car', w: 1.6, l: 3.65, h: 1.85, wheelR: .28, wheels: w4(.68, 1.2, -1.15), speed: .85, acc: 1.3, brake: 3.4, squeeze: .35, stop: .14, wrong: 0, paints: [0xf4f4f0, 0xf4f4f0, 0xc8cbd0, 0x3f6fae], horn: 'car' },
  { id: 'tempo', kind: 'heavy', w: 1.65, l: 4.1, h: 1.9, wheelR: .28, wheels: w4(.68, 1.3, -1.2), speed: .75, acc: 1.1, brake: 3, squeeze: .25, stop: .12, wrong: .02, paints: [0xf3f3ee, 0xe4b01a, 0x2c5da8], horn: 'car' },
  { id: 'truck', kind: 'heavy', w: 2.45, l: 7.6, h: 3.2, wheelR: .5, wheels: [[1.02, 2.65], [-1.02, 2.65], [1.02, -1.35], [-1.02, -1.35], [1.02, -2.55], [-1.02, -2.55]], speed: .62, acc: .7, brake: 2.8, squeeze: 0, stop: .03, wrong: 0, paints: [0xd8842a, 0xc23b22, 0x2f6fb3, 0xe0b52c, 0x3f8f5a], horn: 'truck' },
  { id: 'bus', kind: 'heavy', w: 2.45, l: 8.6, h: 3.05, wheelR: .48, wheels: w4(1.12, 2.75, -2.4), speed: .72, acc: .9, brake: 3, squeeze: .05, stop: .2, wrong: 0, paints: [0x2467b5, 0xc7362b, 0xf0efe6, 0x2f8f5f], horn: 'truck' },
  { id: 'auto', kind: 'three', w: 1.32, l: 2.75, h: 1.75, wheelR: .22, wheels: [[0, 1.02, 1], [.55, -.82, 1], [-.55, -.82, 1]], speed: .72, acc: 1.3, brake: 4, squeeze: .75, stop: .4, wrong: .05, paints: [0x2f7d3b, 0x2f7d3b, 0x256b33], horn: 'auto' },
  { id: 'erick', kind: 'three', w: 1.05, l: 2.8, h: 1.75, wheelR: .23, wheels: [[0, 1.1, 1], [.44, -.75, 1], [-.44, -.75, 1]], speed: .45, acc: .8, brake: 3, squeeze: .6, stop: .5, wrong: .12, paints: [0xc62828, 0x1e63b5, 0x2e8b57, 0xd98219], horn: 'beep' },
  { id: 'bike', kind: 'two', w: .74, l: 2.0, h: 1.65, wheelR: .3, wheels: [[0, .66, 1], [0, -.66, 1]], speed: 1.15, acc: 2.8, brake: 5, squeeze: 1, stop: .04, wrong: .1, paints: BIKES, horn: 'beep' },
  { id: 'bike2', kind: 'two', w: .74, l: 2.0, h: 1.65, wheelR: .3, wheels: [[0, .66, 1], [0, -.66, 1]], speed: 1, acc: 2.2, brake: 4.6, squeeze: .9, stop: .05, wrong: .1, paints: BIKES, horn: 'beep' },
  { id: 'scooter', kind: 'two', w: .7, l: 1.8, h: 1.6, wheelR: .23, wheels: [[0, .62, 1], [0, -.6, 1]], speed: .9, acc: 2.2, brake: 4.6, squeeze: .9, stop: .06, wrong: .12, paints: [0x274b8f, 0xb02a37, 0xe9e9e4, 0x37474f, 0x5b3a7a], horn: 'beep' },
  { id: 'cycle', kind: 'two', w: .6, l: 1.75, h: 1.6, wheelR: .33, wheels: [[0, .56, 1], [0, -.52, 1]], speed: .32, acc: .7, brake: 2.5, squeeze: .7, stop: .08, wrong: .2, paints: [0x1c1c1c, 0x7a1c1c, 0x1c4a7a], horn: 'none' },
  { id: 'tractor', kind: 'heavy', w: 1.8, l: 6.2, h: 2.4, wheelR: .4, wheels: [[.6, 2.55], [-.6, 2.55], [.78, -2.0], [-.78, -2.0]], speed: .4, acc: .6, brake: 2.4, squeeze: 0, stop: .03, wrong: 0, paints: [0xb5251f, 0x1f5fae, 0x3f7f35], horn: 'truck' },
  { id: 'thela', kind: 'cart', w: 1.1, l: 2.5, h: 1.6, wheelR: .3, wheels: [[.5, .42, 1], [-.5, .42, 1], [.5, -.42, 1], [-.5, -.42, 1]], speed: .11, acc: .4, brake: 1.5, squeeze: .1, stop: .3, wrong: .1, paints: [0x2f7fb8, 0xc7772c, 0x3f8f5a], horn: 'none' },
  { id: 'cow', kind: 'animal', w: .7, l: 2.1, h: 1.45, wheelR: 0, wheels: [], speed: .07, acc: .3, brake: 1, squeeze: 0, stop: 1, wrong: .5, paints: [0xf1ece2, 0xb08a63, 0x3b322c, 0xd7c6ae], horn: 'none' },
  { id: 'dog', kind: 'animal', w: .32, l: .95, h: .6, wheelR: 0, wheels: [], speed: .2, acc: 1.5, brake: 3, squeeze: 0, stop: .6, wrong: .5, paints: [0xb68a55, 0xe6dccb, 0x4a3a2c], horn: 'none' },
  ...(['man', 'kurta', 'saree', 'girl', 'boy'] as const).map(id => ({ id, kind: 'person' as const, w: .5, l: .4, h: id === 'boy' ? 1.35 : 1.68, wheelR: 0, wheels: [], speed: .1, acc: 2, brake: 4, squeeze: 0, stop: 0, wrong: 0, paints: [0x3466a5, 0xc23b3b, 0xf0f0ea, 0xe0a12e, 0x3f8f6a, 0x7a3f8f, 0xd9598c, 0x37414a, 0xe57f3c], horn: 'none' as const })),
];
export const trafficById = Object.fromEntries(TRAFFIC.map(t => [t.id, t]));
