import * as THREE from 'three';
/**
 * Procedural modelling kit. Every vehicle, person and prop is one merged mesh drawn with one shared shader:
 *   color  – base colour        aMat  – roughness, metalness, glow, paint mask (takes the instance colour)
 *   aLamp  – 1 brake/tail 2 left indicator 3 right indicator 4 headlamp 5 reverse   aLimb – swing weight for walking
 */
export interface Surf { c: number; r?: number; m?: number; e?: number; p?: number; lamp?: number; limb?: number }
export type V3 = [number, number, number];
export const PAINT: Surf = { c: 0xffffff, r: .38, m: .25, p: 1 };
export const GLASS: Surf = { c: 0x0b1015, r: .07, m: .75 };
export const RUBBER: Surf = { c: 0x141416, r: .92 };
export const TRIM: Surf = { c: 0x17181a, r: .75 };
export const CHROME: Surf = { c: 0xcfd3d8, r: .2, m: .95 };
export const STEEL: Surf = { c: 0x8d9298, r: .42, m: .7 };
const _c = new THREE.Color(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

export class Builder {
  pos: number[] = []; nor: number[] = []; col: number[] = []; mat: number[] = []; lamp: number[] = []; idx: number[] = []; leaf: number[] | null = null;
  private stack = [new THREE.Matrix4()];
  get n() { return this.pos.length / 3; }
  push(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s: number | V3 = 1) {
    const sc = typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s);
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(_m.compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), sc))); return this;
  }
  pop() { this.stack.pop(); return this; }
  geo(g: THREE.BufferGeometry, s: Surf, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const M = this.stack[this.stack.length - 1].clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    const p = g.attributes.position, n = g.attributes.normal, N = new THREE.Matrix3().getNormalMatrix(M), v = new THREE.Vector3(), base = this.n; const flip = M.determinant() < 0;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(M); this.pos.push(v.x, v.y, v.z); v.fromBufferAttribute(n, i).applyMatrix3(N).normalize(); this.nor.push(v.x, v.y, v.z); this.surf(s); }
    const id = g.index; const c = id ? id.count : p.count; for (let i = 0; i < c; i += 3) { const a = id ? id.getX(i) : i, b = id ? id.getX(i + 1) : i + 1, d = id ? id.getX(i + 2) : i + 2; if (flip) this.idx.push(base + a, base + d, base + b); else this.idx.push(base + a, base + b, base + d); }
    g.dispose(); return this;
  }
  private surf(s: Surf) { _c.setHex(s.c); this.col.push(_c.r, _c.g, _c.b); this.mat.push(s.r ?? .6, s.m ?? 0, s.e ?? 0, s.p ?? 0); this.lamp.push(s.lamp ?? 0, s.limb ?? 0); }
  box(w: number, h: number, d: number, s: Surf, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { return this.geo(new THREE.BoxGeometry(w, h, d), s, x, y, z, rx, ry, rz); }
  /** box with softened edges */
  rbox(w: number, h: number, d: number, s: Surf, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, b = .04) {
    b = Math.min(b, w * .49, h * .49, d * .49); const g = new THREE.BoxGeometry(w, h, d, 3, 3, 3), p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), c = new THREE.Vector3();
    const snap = (q: number, half: number) => { const k = Math.round((q + half) / (half * 2) * 3); return [-half, -half + b, half - b, half][k]; };
    for (let i = 0; i < p.count; i++) { v.set(snap(p.getX(i), w / 2), snap(p.getY(i), h / 2), snap(p.getZ(i), d / 2)); c.set(THREE.MathUtils.clamp(v.x, -w / 2 + b, w / 2 - b), THREE.MathUtils.clamp(v.y, -h / 2 + b, h / 2 - b), THREE.MathUtils.clamp(v.z, -d / 2 + b, d / 2 - b)); const o = v.clone().sub(c); if (o.lengthSq() > 1e-9) { o.normalize(); v.copy(c).addScaledVector(o, b); n.setXYZ(i, o.x, o.y, o.z); } p.setXYZ(i, v.x, v.y, v.z); }
    return this.geo(g, s, x, y, z, rx, ry, rz);
  }
  cyl(r0: number, r1: number, h: number, s: Surf, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, seg = 14, open = false) { return this.geo(new THREE.CylinderGeometry(r0, r1, h, seg, 1, open), s, x, y, z, rx, ry, rz); }
  sph(r: number, s: Surf, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, w = 12, h = 9) { this.push(x, y, z, 0, 0, 0, [sx, sy, sz]); this.geo(new THREE.SphereGeometry(r, w, h), s); return this.pop(); }
  /** tube between two points */
  rod(a: V3, b: V3, r: number, s: Surf, seg = 6, r2 = r) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r2, r, d.length(), seg, 1, false); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); const m = A.add(B).multiplyScalar(.5); return this.geo(g, s, m.x, m.y, m.z); }
  path(pts: V3[], r: number, s: Surf, seg = 6, closed = false) { return this.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), closed, 'catmullrom', .5), pts.length * 5, r, seg, closed), s); }
  lathe(pts: [number, number][], s: Surf, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, seg = 28) { return this.geo(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), seg), s, x, y, z, rx, ry, rz); }
  extrude(poly: [number, number][], depth: number, s: Surf, bevel = 0, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const g = new THREE.ExtrudeGeometry(new THREE.Shape(poly.map(p => new THREE.Vector2(...p))), { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 6 }); g.translate(0, 0, -depth / 2 + bevel); return this.geo(g, s, x, y, z, rx, ry, rz); }
  /** Smooth parametric sheet. f(i/nu, j/nv) returns a point. Normals are derived from the surface. */
  sheet(nu: number, nv: number, f: (u: number, v: number) => V3, s: Surf | ((u: number, v: number) => Surf), flip: boolean | V3 = false, mirror = false) {
    const P: THREE.Vector3[] = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(new THREE.Vector3(...f(i / nu, j / nv)));
    const at = (i: number, j: number) => P[j * (nu + 1) + i], N: THREE.Vector3[] = [];
    if (typeof flip !== 'boolean') { // flip given as a viewpoint: turn the sheet so it is visible from there
      const e = new THREE.Vector3(...flip); let sum = 0; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = at(i, j), n = at(i + 1, j).clone().sub(a).cross(at(i, j + 1).clone().sub(a)); sum += n.dot(e.clone().sub(a)); } flip = sum < 0;
    }
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = at(Math.min(i + 1, nu), j).clone().sub(at(Math.max(i - 1, 0), j)), b = at(i, Math.min(j + 1, nv)).clone().sub(at(i, Math.max(j - 1, 0))); const n = a.cross(b); if (n.lengthSq() < 1e-14) n.set(0, 1, 0); n.normalize(); if (flip) n.negate(); N.push(n); }
    const M = this.stack[this.stack.length - 1], NM = new THREE.Matrix3().getNormalMatrix(M);
    for (const sx of mirror ? [1, -1] : [1]) {
      const base = this.n, fl = flip !== (sx < 0);
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const k = j * (nu + 1) + i, v = P[k].clone(), n = N[k].clone(); v.x *= sx; n.x *= sx; v.applyMatrix4(M); n.applyMatrix3(NM).normalize(); this.pos.push(v.x, v.y, v.z); this.nor.push(n.x, n.y, n.z); this.surf(typeof s === 'function' ? s(i / nu, j / nv) : sx < 0 && s.lamp && (s.lamp === 2 || s.lamp === 3) ? { ...s, lamp: 5 - s.lamp } : s); }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; if (fl) this.idx.push(a, c, b, b, c, d); else this.idx.push(a, b, c, b, d, c); }
    }
    return this;
  }
  /** textured leaf card. Normals point away from the crown centre so the whole crown shades softly. */
  card(x: number, y: number, z: number, w: number, h: number, ry: number, rx: number, c: number, cx: number, cy: number, cz: number) {
    if (!this.leaf) this.leaf = new Array(this.n * 2).fill(-1); while (this.leaf.length < this.n * 2) this.leaf.push(-1); const base = this.n, e = new THREE.Euler(rx, ry, 0, 'YXZ'), n = new THREE.Vector3(x - cx, (y - cy) * 1.3 + .5, z - cz).normalize();
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const p = new THREE.Vector3((u - .5) * w, (v - .5) * h, 0).applyEuler(e); this.pos.push(x + p.x, y + p.y, z + p.z); this.nor.push(n.x, n.y, n.z); const sh = .5 + .62 * Math.min(1, Math.max(0, (y + p.y - cy) / 2.6 + .5)); this.surf({ c, r: .95 }); const k = this.col.length - 3; this.col[k] *= sh; this.col[k + 1] *= sh; this.col[k + 2] *= sh; this.leaf.push(u, v); } this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3); return this;
  }
  /** repeat what a callback draws on the other side */
  both(f: (side: 1 | -1) => void) { f(1); f(-1); return this; }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.mat, 4)); g.setAttribute('aLamp', new THREE.Float32BufferAttribute(this.lamp, 2)); if (this.leaf) { while (this.leaf.length < this.n * 2) this.leaf.push(-1); g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(this.leaf, 2)); } g.setIndex(this.idx); g.computeBoundingSphere(); return g;
  }
}

/** One shader for everything built with Builder. uniform or per-instance lamp levels: brake, left, right, head */
export const kitUniforms = { uTime: { value: 0 }, uNight: { value: 0 } };
export function kitMaterial(opts: { instanced?: boolean; walk?: boolean; leaf?: THREE.Texture; side?: THREE.Side } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: opts.leaf ? THREE.DoubleSide : opts.side ?? THREE.FrontSide }), u = { uLamp: { value: new THREE.Vector4() }, uRev: { value: 0 }, uPaint: { value: new THREE.Color(1, 1, 1) } };
  m.userData.u = u;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, kitUniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aMat; attribute vec2 aLamp; varying vec4 vMat; varying float vGlow; uniform vec4 uLamp; uniform float uRev,uTime,uNight; uniform vec3 uPaint;
      ${opts.instanced ? 'attribute vec4 iLamp; attribute vec3 iPaint;' : ''} ${opts.walk ? 'attribute vec2 iWalk;' : ''} ${opts.leaf ? 'attribute vec2 aLeaf; varying vec2 vLeaf;' : ''}`)
      .replace('#include <color_vertex>', `${opts.leaf ? 'vLeaf = aLeaf;' : ''} vColor = color; vMat = aMat; ${opts.instanced ? 'vec4 L = iLamp; vec3 pc = iPaint;' : 'vec4 L = uLamp; vec3 pc = uPaint;'}
        vColor = mix(vColor, vColor * pc, aMat.w); float k = aLamp.x; vGlow = aMat.z;
        if(k>.5&&k<1.5) vGlow += L.x; else if(k<2.5&&k>1.5) vGlow += L.y; else if(k<3.5&&k>2.5) vGlow += L.z; else if(k<4.5&&k>3.5) vGlow += L.w; else if(k>4.5) vGlow += uRev;`)
      .replace('#include <begin_vertex>', opts.walk ? `vec3 transformed = position; { float w = aLamp.y; float a = sin(uTime*iWalk.x + iWalk.y) * w; float hip = abs(w)>1.0 ? 1.35 : .86; if(w!=0.){ float d = position.y - hip; a *= abs(w)>1.0?.28:.55; transformed.y = hip + d*cos(a); transformed.z += d*sin(a)*-1.; } transformed.y += abs(sin(uTime*iWalk.x+iWalk.y))*.025; }` : '#include <begin_vertex>');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vMat; varying float vGlow;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMat.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.y;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * vGlow;');
    if (opts.leaf) { s.uniforms.uLeaf = { value: opts.leaf }; s.fragmentShader = s.fragmentShader.replace('varying float vGlow;', 'varying float vGlow; varying vec2 vLeaf; uniform sampler2D uLeaf;').replace('#include <color_fragment>', '#include <color_fragment>\n if(vLeaf.x>=0.){ vec4 q=texture2D(uLeaf,vLeaf); if(q.a<.42) discard; diffuseColor.rgb*=q.rgb*1.55; }').replace('#include <normal_fragment_begin>', 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;'); }
  };
  m.customProgramCacheKey = () => `kit${+!!opts.instanced}${+!!opts.walk}${+!!opts.leaf}`;
  return m;
}
/** soft round shadow used under everything that has no real shadow */
export function blobTexture() { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 4, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,.75)'); g.addColorStop(.55, 'rgba(0,0,0,.45)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); }
export function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!, w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
