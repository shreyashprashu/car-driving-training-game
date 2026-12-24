import { obbHit, segHit, type Hit, type Obb } from './math';
/** Static obstacles in a spatial hash: walls (segments), posts (circles). `soft` things fall over instead of stopping the car. */
export interface Solid { k: 'seg' | 'post'; ax: number; az: number; bx: number; bz: number; r: number; tag: string; soft?: boolean; down?: number; id?: number }
export class Solids {
  private g = new Map<number, Solid[]>(); all: Solid[] = [];
  constructor(private cell = 8) {}
  private key(x: number, z: number) { return Math.floor(x / this.cell) * 73856093 ^ Math.floor(z / this.cell) * 19349663; }
  add(s: Solid) {
    this.all.push(s); const c = this.cell, x0 = Math.min(s.ax, s.bx) - s.r, x1 = Math.max(s.ax, s.bx) + s.r, z0 = Math.min(s.az, s.bz) - s.r, z1 = Math.max(s.az, s.bz) + s.r;
    for (let x = Math.floor(x0 / c); x <= Math.floor(x1 / c); x++) for (let z = Math.floor(z0 / c); z <= Math.floor(z1 / c); z++) { const k = this.key(x * c + .1, z * c + .1); let a = this.g.get(k); if (!a) this.g.set(k, (a = [])); a.push(s); } return s;
  }
  wall(ax: number, az: number, bx: number, bz: number, tag: string) { return this.add({ k: 'seg', ax, az, bx, bz, r: .05, tag }); }
  post(x: number, z: number, r: number, tag: string, soft = false) { return this.add({ k: 'post', ax: x, az: z, bx: x, bz: z, r, tag, soft }); }
  near(x: number, z: number, r: number, f: (s: Solid) => void) { const c = this.cell, seen = new Set<Solid>(); for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++) for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) { const a = this.g.get(this.key(i * c + .1, j * c + .1)); if (a) for (const s of a) if (!seen.has(s)) { seen.add(s); f(s); } } }
  hits(o: Obb, f: (s: Solid, h: Hit) => void) { this.near(o.x, o.z, Math.hypot(o.hw, o.hl) + .3, s => { if (s.down) return; const h = s.k === 'seg' ? segHit(o, s.ax, s.az, s.bx, s.bz) : obbHit(o, { x: s.ax, z: s.az, h: o.h, hw: s.r, hl: s.r }); if (h) f(s, h); }); }
  /** distance along a ray to the first wall/post, for sensors */
  distance(o: Obb, max: number) { let m = max; this.near(o.x, o.z, o.hl + max, s => { if (s.down) return; const c = Math.cos(o.h), sn = Math.sin(o.h); for (const [x, z] of s.k === 'seg' ? [[s.ax, s.az], [s.bx, s.bz], [(s.ax + s.bx) / 2, (s.az + s.bz) / 2]] : [[s.ax, s.az]]) { const rx = x - o.x, rz = z - o.z, lx = rx * c - rz * sn, lz = rx * sn + rz * c; if (Math.abs(lx) < o.hw + .25 && lz < -o.hl + .3) m = Math.min(m, -lz - o.hl - (s.k === 'post' ? s.r : 0)); } }); return Math.max(0, m); }
}
