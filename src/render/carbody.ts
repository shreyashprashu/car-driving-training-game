import { Builder, GLASS, PAINT, TRIM, type Surf, type V3 } from './kit';
import { clamp, lerp, smooth } from '../core/math';
/** Shape sheet for a road car. A new car is a new set of numbers; the surfacing code is shared by the player car and traffic. */
export interface BodyShape {
  L: number; W: number; H: number; wheelR: number; axF: number; axR: number; sill: number; arch: number;
  nF: number; nR: number;                       // corner squareness front / rear
  hood: [z: number, y: number][];               // top edge of the lower body, nose -> tail (side view)
  glassF: number; glassR: number;               // base of windscreen / rear glass (z)
  roofF: number; roofR: number; roofY: [number, number]; roofIn: number; belt: number;
  crown: number; noseTuck: number; tailTuck: number;
  pillarB: number; pillarC: number; paint: Surf; roof: Surf; clad: number; res: number;
}
const curve = (p: [number, number][], z: number) => { for (let i = 1; i < p.length; i++) if (z >= p[i][0]) { const t = clamp((z - p[i][0]) / (p[i - 1][0] - p[i][0])), s = t * t * (3 - 2 * t); return lerp(p[i][1], p[i - 1][1], lerp(t, s, .5)); } return p[p.length - 1][1]; };
export class CarBody {
  constructor(public s: BodyShape) {}
  /** half width of the plan outline at z */
  plan(z: number) { const s = this.s, h = s.L / 2, n = z > 0 ? s.nF : s.nR; return s.W / 2 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(z) / h, n)), 1 / n); }
  top(z: number) { return curve(this.s.hood, z); }
  arch(z: number) { const s = this.s; let y = s.sill + (Math.abs(z) > s.L / 2 - .5 ? .05 * smooth(s.L / 2 - .5, s.L / 2, Math.abs(z)) : 0); for (const a of [s.axF, s.axR]) { const d = z - a; if (Math.abs(d) < s.arch) y = Math.max(y, s.wheelR + .01 + Math.sqrt(s.arch * s.arch - d * d)); } return y; }
  /** point on the outer skin. a = arc position 0 (nose centre) .. 1 (tail centre), y = height. off pushes outwards. */
  skin(a: number, y: number, off = 0): V3 {
    const s = this.s, [x, z, nx, nz] = this.at(a), t = clamp((y - s.sill) / (s.belt - s.sill));
    const side = -.045 * smooth(.42, 0, t) - .012 * Math.pow(clamp((t - .62) / .38), 2) * 3 + .012 * Math.exp(-(((t - .8) / .07) ** 2)) - .006 * Math.exp(-(((t - .45) / .12) ** 2));
    const end = nz > 0 ? -s.noseTuck * Math.pow(clamp((t - .5) / .5), 1.7) - .1 * smooth(.28, 0, t) + .018 * Math.exp(-(((t - .36) / .1) ** 2)) : -s.tailTuck * Math.pow(clamp((t - .42) / .58), 1.6) - .07 * smooth(.25, 0, t) + .02 * Math.exp(-(((t - .34) / .1) ** 2));
    const k = nz * nz, d = lerp(side, end, k) + off; return [x + nx * d, y, z + nz * d];
  }
  private at(a: number): [number, number, number, number] {
    const s = this.s, h = s.L / 2, th = a * Math.PI, n = th < Math.PI / 2 ? s.nF : s.nR, c = Math.cos(th), si = Math.sin(th), z = h * Math.sign(c) * Math.pow(Math.abs(c), 2 / n), x = s.W / 2 * Math.pow(si, 2 / n);
    let gx = Math.pow(x / (s.W / 2), n - 1) / (s.W / 2), gz = Math.sign(z) * Math.pow(Math.abs(z) / h, n - 1) / h; const l = Math.hypot(gx, gz) || 1; gx /= l; gz /= l; return [x, z, gx, gz];
  }
  /** arc position for a given z on the flank */
  aOfZ(z: number) { const s = this.s, h = s.L / 2, n = z > 0 ? s.nF : s.nR, c = Math.sign(z) * Math.pow(Math.min(1, Math.abs(z) / h), n / 2); return Math.acos(clamp(c, -1, 1)) / Math.PI; }
  /** arc position for a given x on the nose (or tail) */
  aOfX(x: number, tail = false) { const s = this.s, n = tail ? s.nR : s.nF, a = Math.asin(clamp(Math.pow(Math.abs(x) / (s.W / 2), n / 2))) / Math.PI; return tail ? 1 - a : a; }
  columns() {
    const s = this.s, h = s.L / 2, set = new Set<number>(), add = (a: number) => set.add(+a.toFixed(5)), r = s.res;
    for (let i = 0; i <= 12 * r; i++) { const x = s.W / 2 * .97 * i / (12 * r); add(this.aOfX(x)); add(this.aOfX(x, true)); }
    for (let z = -h * .93; z <= h * .93; z += .085 / r) add(this.aOfZ(z));
    for (const c of [s.axF, s.axR]) for (let i = 0; i <= 14 * r; i++) add(this.aOfZ(c + s.arch * Math.cos(Math.PI * i / (14 * r)) * .9999));
    add(.5); return [...set].sort((p, q) => p - q);
  }
  /** greenhouse skin: a 0..1 front centre -> rear centre, v 0 belt .. 1 roof */
  glass(a: number, v: number, off = 0): V3 {
    const s = this.s, th = a * Math.PI, n = 6, c = Math.cos(th), si = Math.sin(th), pc = Math.sign(c) * Math.pow(Math.abs(c), 2 / n), ps = Math.pow(si, 2 / n);
    const zc0 = (s.glassF + s.glassR) / 2, hz0 = (s.glassF - s.glassR) / 2, zc1 = (s.roofF + s.roofR) / 2, hz1 = (s.roofF - s.roofR) / 2, bow = Math.sin(v * Math.PI) * .028;
    const zb = zc0 + pc * hz0, zt = zc1 + pc * hz1, wb = Math.max(.05, this.plan(clamp(zb, -s.L / 2 * .985, s.L / 2)) - .055), wt = s.W / 2 - s.roofIn - (zt < 0 ? .03 * (zt / hz1) ** 2 : .02 * (zt / hz1) ** 2);
    const nx = ps ** (n - 1), nz = Math.sign(pc) * Math.abs(pc) ** (n - 1), l = Math.hypot(nx, nz) || 1, o = bow + off;
    const yb = this.top(clamp(zb, s.glassR, s.glassF)) - .012, yt = lerp(s.roofY[1], s.roofY[0], (zt - s.roofR) / (s.roofF - s.roofR));
    return [lerp(ps * wb, ps * wt, v) + nx / l * o, lerp(yb, yt, v) + off * .35, lerp(zb, zt, v) + nz / l * o + (c > .3 ? Math.sin(v * Math.PI) * .02 : 0)];
  }
  /** patch that follows the bodywork: corners given as [arc, height] */
  patch(b: Builder, q: [number, number][], s: Surf, off = .006, nu = 6, nv = 2, mirror = true) { b.sheet(nu, nv, (u, v) => this.skin(lerp(lerp(q[0][0], q[1][0], u), lerp(q[3][0], q[2][0], u), v), lerp(lerp(q[0][1], q[1][1], u), lerp(q[3][1], q[2][1], u), v), off), s, q[0][0] > q[1][0], mirror); }
  pane(b: Builder, q: [number, number][], s: Surf, off = .006, nu = 6, nv = 5, mirror = true) { b.sheet(nu, nv, (u, v) => this.glass(lerp(lerp(q[0][0], q[1][0], u), lerp(q[3][0], q[2][0], u), v), lerp(lerp(q[0][1], q[1][1], u), lerp(q[3][1], q[2][1], u), v), off), s, false, mirror); }
  draw(b: Builder) {
    const s = this.s, cols = this.columns(), n = cols.length - 1, rows = Math.round(12 * s.res), P = s.paint;
    const ca = (u: number) => cols[Math.round(u * n)];
    b.sheet(n, rows, (u, v) => { const a = ca(u), z = this.at(a)[1], y0 = this.arch(z), y1 = Math.max(this.top(z), y0 + .02); return this.skin(a, lerp(y0, y1, v)); }, P, false, true);
    // bonnet and boot decks: bridge mirrored top edges
    for (const deck of [0, 1]) {
      const cs = cols.filter(a => { const z = this.at(a)[1]; return deck ? z <= s.glassR + .12 : z >= s.glassF - .1; }), m = cs.length - 1; if (m < 2) continue;
      const cr = deck ? .02 : s.crown;
      b.sheet(18, m, (u, v) => { const a = cs[Math.round(v * m)], z = this.at(a)[1], p = this.skin(a, this.top(z)), t = u * 2 - 1, e = Math.abs(t); const bulge = deck ? 0 : .013 * smooth(.62, .5, e) * smooth(s.L / 2, s.L / 2 - .35, z); return [-t * p[0], p[1] + cr * (1 - Math.pow(e, 2.6)) * clamp(p[0] / (s.W * .4)) + bulge, p[2]]; }, P, [0, 20, 0]);
    }
    // glasshouse
    const m = Math.round(36 * s.res); b.sheet(m, 7, (u, v) => this.glass(u, v), GLASS, false, true);
    // roof with a crowned skin and a small lip
    const edge = (a: number): V3 => this.glass(a, 1, .012), my = (s.roofY[0] + s.roofY[1]) / 2;
    b.sheet(m, 5, (u, v) => { const e = edge(u), zc = (s.roofF + s.roofR) / 2, k = 1 - v; return [e[0] * k, lerp(e[1], my + .045, 1 - k * k) + (k > .99 ? 0 : .012), lerp(zc, e[2], k)]; }, s.roof, [0, 20, 0], true);
    b.sheet(m, 1, (u, v) => { const e = edge(u); return v ? [e[0], e[1] + .004, e[2]] : this.glass(u, .955, .012); }, s.roof, false, true);
    // floor so nothing shows through from below
    b.box(s.W * .86, .05, s.L * .9, TRIM, 0, s.sill + .06, 0); for (const c of [s.axF, s.axR]) b.sheet(12, 2, (u, v) => { const f = Math.PI * u, r = s.arch + .004, z = c + r * Math.cos(f), y = Math.max(s.sill, s.wheelR + .01 + r * Math.sin(f)); return [lerp(this.skin(this.aOfZ(z), y)[0] - .002, s.W / 2 - .4, v), y, z]; }, { c: 0x070708, r: 1 }, [s.W / 2 - .2, s.wheelR, c], true); b.both(k => { for (const z of [s.axF, s.axR]) b.box(.02, s.arch * 1.5, s.arch * 2.1, { c: 0x070708, r: 1 }, k * (s.W / 2 - .4), s.wheelR + .12, z); });
    if (s.clad) { // black arch rings and sills
      const C: Surf = { c: 0x0d0e0f, r: .88 };
      for (const c of [s.axF, s.axR]) b.sheet(18, 2, (u, v) => { const f = Math.PI * u, r = s.arch + .002 + v * s.clad, z = c + r * Math.cos(f), y = Math.max(s.wheelR - .07, s.wheelR + .01 + r * Math.sin(f)); return this.skin(this.aOfZ(z), y, v === 0 ? .004 : v < 1 ? .02 : .012); }, C, false, true);
      const A0 = this.aOfZ(s.axF - s.arch - .02), A1 = this.aOfZ(s.axR + s.arch + .02); b.sheet(14, 3, (u, v) => this.skin(lerp(A0, A1, u), s.sill - .01 + v * .13, .008 + .012 * Math.sin(v * Math.PI)), C, false, true);
    }
  }
}
/** wheel lying on the x axis, outer face towards +x */
export function wheel(b: Builder, r: number, w: number, style: 'alloy' | 'steel' | 'truck' | 'bike' | 'spoke', x = 0, y = 0, z = 0, hi = false) {
  const tyre: Surf = { c: 0x121213, r: .95 }, seg = hi ? 40 : 18, rim = style === 'bike' || style === 'spoke' ? r * .78 : r * .68; b.push(x, y, z, 0, 0, -Math.PI / 2);
  b.lathe([[rim, -w / 2], [r * .93, -w / 2], [r * .985, -w * .38], [r, -w * .2], [r, w * .2], [r * .985, w * .38], [r * .93, w / 2], [rim, w / 2]], tyre, 0, 0, 0, 0, 0, 0, seg);
  if (hi) for (const q of [-.12, .12]) b.lathe([[r + .0015, q * w - .006], [r + .0015, q * w + .006]], { c: 0x050505, r: 1 }, 0, 0, 0, 0, 0, 0, seg);
  const M: Surf = style === 'steel' ? { c: 0x6d7278, r: .5, m: .5 } : style === 'truck' ? { c: 0xb7431f, r: .6 } : { c: 0x9aa0a6, r: .32, m: .85 }, D: Surf = { c: 0x1b1d20, r: .6, m: .4 };
  b.lathe([[rim * .98, -w * .48], [rim * .9, -w * .1], [rim * .9, w * .3], [rim * .985, w * .5], [rim * 1.02, w * .5]], style === 'alloy' ? D : M, 0, 0, 0, 0, 0, 0, seg);
  if (style === 'alloy') {
    b.cyl(rim * .55, rim * .55, .02, { c: 0x55585c, r: .45, m: .8 }, 0, w * .12, 0, 0, 0, 0, 20); b.cyl(rim * .2, rim * .24, .05, M, 0, w * .38, 0, 0, 0, 0, 14);
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; b.push(0, w * .36, 0, 0, a, 0); b.both(k => { b.extrude([[rim * .12, k * .012 - .012], [rim * .95, k * .062 - .02], [rim * .95, k * .062 + .02], [rim * .12, k * .012 + .02]], .028, k > 0 ? M : D, .004, 0, 0, 0, -Math.PI / 2, 0, 0); }); b.pop(); }
  } else if (style === 'spoke') { for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; b.rod([Math.cos(a) * .03, 0, Math.sin(a) * .03], [Math.cos(a + .25) * rim * .95, 0, Math.sin(a + .25) * rim * .95], .004, CH, 3); } b.cyl(.04, .04, w, D); }
  else { b.cyl(rim * .92, rim * .92, .02, M, 0, w * .16, 0, 0, 0, 0, seg); b.cyl(rim * .3, rim * .34, w * .3, style === 'truck' ? { c: 0x222222, r: .7 } : M, 0, w * .3, 0, 0, 0, 0, 12); if (style !== 'bike') for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; b.cyl(rim * .09, rim * .09, .012, D, Math.cos(a) * rim * .62, w * .18, Math.sin(a) * rim * .62, 0, 0, 0, 8); } }
  b.pop();
}
const CH: Surf = { c: 0xbfc4c9, r: .3, m: .9 };
