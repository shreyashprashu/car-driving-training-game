export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** frame-rate independent approach factor */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const TAU = Math.PI * 2;
export const wrapPi = (a: number) => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
export const KMH = 3.6;

/** Seedable random generator (mulberry32): same seed, same world; new seed, new traffic. */
export class Rng {
  constructor(public s = (Math.random() * 2 ** 32) >>> 0) {}
  next() { let t = (this.s = (this.s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  int(a: number, b: number) { return Math.floor(this.range(a, b + 1)); }
  chance(p: number) { return this.next() < p; }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.next() * a.length)]; }
  weighted<T>(items: readonly { w: number; v: T }[]): T { let t = 0; for (const i of items) t += i.w; let r = this.next() * t; for (const i of items) if ((r -= i.w) <= 0) return i.v; return items[items.length - 1].v; }
}

/** Oriented box on the ground plane. Heading h: forward = (sin h, cos h) in (x,z). */
export interface Obb { x: number; z: number; h: number; hw: number; hl: number }
export interface Hit { nx: number; nz: number; depth: number; px: number; pz: number }

export function corners(o: Obb): number[] {
  const s = Math.sin(o.h), c = Math.cos(o.h), out: number[] = [];
  for (const [a, b] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) out.push(o.x + c * o.hw * a + s * o.hl * b, o.z - s * o.hw * a + c * o.hl * b);
  return out;
}
/** Separating-axis test. Normal points from b towards a. */
export function obbHit(a: Obb, b: Obb): Hit | null {
  const dx = a.x - b.x, dz = a.z - b.z, r = Math.hypot(a.hw, a.hl) + Math.hypot(b.hw, b.hl);
  if (dx * dx + dz * dz > r * r) return null;
  let best = Infinity, nx = 0, nz = 0;
  for (let k = 0; k < 2; k++) {
    const h = k ? b.h : a.h, s = Math.sin(h), c = Math.cos(h);
    for (let j = 0; j < 2; j++) {
      const ax = j ? c : s, az = j ? -s : c;
      const ext = (o: Obb) => { const os = Math.sin(o.h), oc = Math.cos(o.h); return o.hl * Math.abs(os * ax + oc * az) + o.hw * Math.abs(oc * ax - os * az); };
      const d = dx * ax + dz * az, over = ext(a) + ext(b) - Math.abs(d);
      if (over <= 0) return null;
      if (over < best) { best = over; const sg = d < 0 ? -1 : 1; nx = ax * sg; nz = az * sg; }
    }
  }
  // contact point: deepest corner
  let px = b.x, pz = b.z, m = Infinity; const A = corners(a), B = corners(b);
  for (let i = 0; i < 8; i += 2) { const d = (A[i] - b.x) * nx + (A[i + 1] - b.z) * nz; if (d < m) { m = d; px = A[i]; pz = A[i + 1]; } }
  let m2 = -Infinity, qx = 0, qz = 0; for (let i = 0; i < 8; i += 2) { const d = (B[i] - a.x) * nx + (B[i + 1] - a.z) * nz; if (d > m2) { m2 = d; qx = B[i]; qz = B[i + 1]; } }
  const inside = (o: Obb, x: number, z: number) => { const s = Math.sin(o.h), c = Math.cos(o.h), rx = x - o.x, rz = z - o.z; return Math.abs(rx * c - rz * s) <= o.hw + .02 && Math.abs(rx * s + rz * c) <= o.hl + .02; };
  if (!inside(b, px, pz) && inside(a, qx, qz)) { px = qx; pz = qz; }
  return { nx, nz, depth: best, px, pz };
}
export function segHit(o: Obb, ax: number, az: number, bx: number, bz: number): Hit | null {
  const L = Math.hypot(bx - ax, bz - az); if (L < 1e-4) return null;
  return obbHit(o, { x: (ax + bx) / 2, z: (az + bz) / 2, h: Math.atan2(bx - ax, bz - az), hw: .04, hl: L / 2 });
}
export function pointInRings(rings: number[][], x: number, z: number) {
  let odd = false;
  for (const r of rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const zi = r[i + 1], zj = r[j + 1]; if (zi > z !== zj > z && x < ((r[j] - r[i]) * (z - zi)) / (zj - zi) + r[i]) odd = !odd; }
  return odd;
}
