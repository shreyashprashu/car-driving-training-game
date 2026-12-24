import type { CarSpec } from '../../core/types';
/**
 * Kia Sonet HTK Plus, 1.2 petrol, 5-speed manual.
 * Published figures: 3995 x 1790 x 1642 mm, wheelbase 2500 mm, 83 PS / 115 Nm @ 4200, kerb weight ~1081 kg, turning radius ~5.3 m.
 * Gear ratios are not published for India; these are typical for the class and tuned so road speed per gear feels right.
 */
export const sonetHtkPlus: CarSpec = {
  id: 'sonet-htk-plus', name: 'Sonet HTK Plus', note: '1.2 petrol · 5-speed manual · matte black',
  dims: { length: 3.995, width: 1.79, height: 1.642, wheelbase: 2.5, track: 1.56, tyreR: .332, tyreW: .215, frontOverhang: .83, clearance: .205 },
  mass: 1081 + 140,
  engine: { idle: 820, stall: 430, redline: 6200, limiter: 6500, inertia: .14, torque: [[0, 40], [800, 74], [1500, 92], [2500, 106], [4200, 115], [5200, 109], [6000, 97], [6500, 80], [7000, 0]] },
  gears: [3.545, 1.955, 1.276, .951, .756], reverse: 3.4, final: 4.6, efficiency: .92,
  clutch: { bite: .74, full: .22, capacity: 210 },
  steer: { wheelTurns: 2.8, maxAngle: .592, understeer: .0032 },
  brake: { maxG: .95, handG: .38 },
  aero: { cda: .82, roll: .012, grip: .92 },
  shiftUp: [18, 32, 48, 66],
  eye: { side: .37, up: 1.27, back: .12 },
  paint: { color: 0x2a2c30, roughness: .5, metalness: .42, clearcoat: .12 },
};
