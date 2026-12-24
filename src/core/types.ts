/** Shared contracts. New cars, cities, vehicles, lessons and languages only have to satisfy these. */
export interface Text { en: string; hi: string }

export interface CarSpec {
  id: string; name: string; note: string;
  dims: { length: number; width: number; height: number; wheelbase: number; track: number; tyreR: number; tyreW: number; frontOverhang: number; clearance: number };
  mass: number;
  engine: { idle: number; stall: number; redline: number; limiter: number; inertia: number; torque: [rpm: number, nm: number][] };
  gears: number[]; reverse: number; final: number; efficiency: number;
  clutch: { bite: number; full: number; capacity: number };
  steer: { wheelTurns: number; maxAngle: number; understeer: number };
  brake: { maxG: number; handG: number };
  aero: { cda: number; roll: number; grip: number };
  /** shift hints in km/h for gear i -> i+1 */
  shiftUp: number[];
  eye: { side: number; up: number; back: number };
  paint: { color: number; roughness: number; metalness: number; clearcoat: number };
}

export interface TrafficSpec {
  id: string; w: number; l: number; h: number; wheelR: number; wheels: [x: number, z: number, narrow?: number][];
  kind: 'car' | 'heavy' | 'three' | 'two' | 'cart' | 'person' | 'animal';
  speed: number; acc: number; brake: number;
  /** 0..1: willingness to squeeze through gaps, stop suddenly, ride the wrong way */
  squeeze: number; stop: number; wrong: number;
  paints: number[]; horn: 'car' | 'beep' | 'truck' | 'auto' | 'none';
}

export interface CitySpec {
  id: string; name: Text; blurb: Text; load: () => Promise<{ default: unknown }>;
  mix: Record<string, number>; /** start of the number plate, for example JH01 */ plate: string; /** place shown behind the home page and used for the first free drive */ home: string;
  signs: string[]; /** map names that may appear on boards (public places only) -> how to show them */ names: Record<string, string>;
}

export interface CityMap {
  id: string; attribution: string; tile: number; bounds: [number, number, number, number];
  nodes: [number, number, number][];
  edges: [a: number, z: number, oneway: number, width: number, speed: number, rank: number, park: number, ring: number, pair: number, name: string, pts: number[]][];
  tiles: Record<string, { r: number[][][]; f: number[][][]; m: number[][][]; w: number[][][]; l: number[][][]; g: number[][][] }>;
  kerbs: number[][]; medians: number[][]; islands: number[][]; water: number[][]; statues?: { t: string; x: number; z: number; h: number }[];
  greens: [kind: string, name: string, ring: number[]][]; real: [name: string, kind: string, levels: number, ring: number[]][];
  buildings: [x: number, z: number, h: number, w: number, d: number, floors: number, rank: number, seed: number][];
  signals: { name: string; x: number; z: number; r: number }[];
  places: { id: string; name: Text; x: number; z: number }[];
}

export type Skill = 'clutch' | 'gears' | 'braking' | 'steering' | 'left' | 'right' | 'reverse' | 'parking' | 'hazard' | 'gap' | 'signals' | 'hill';
export interface Controls { throttle: number; brake: number; clutch: number; steer: number; hand: boolean }
