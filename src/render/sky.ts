import * as THREE from 'three';
import type { Text } from '../core/types';
export interface Mood { id: string; name: Text; top: number; mid: number; low: number; sun: number; sunI: number; amb: number; ambG: number; ambI: number; elev: number; azim: number; fog: number; fogN: number; fogF: number; cloud: number; night: number; wet: number; exp: number }
/** Times of day and weather are data: add an entry and it appears in the drive menu. */
export const MOODS: Mood[] = [
  { id: 'morning', name: { en: 'Morning', hi: 'सुबह' }, top: 0x3f7fc4, mid: 0x9cc6e8, low: 0xf3e3c8, sun: 0xfff0d2, sunI: 3.3, amb: 0xd3e0ee, ambG: 0xa8927a, ambI: 1.75, elev: 38, azim: 125, fog: 0xd5dde0, fogN: 90, fogF: 620, cloud: .45, night: 0, wet: 0, exp: 1.0 },
  { id: 'evening', name: { en: 'Golden evening', hi: 'सुनहरी शाम' }, top: 0x3d5a96, mid: 0xe8a873, low: 0xffcf8a, sun: 0xffb565, sunI: 3.2, amb: 0xd9c4c4, ambG: 0xa07c58, ambI: 1.6, elev: 13, azim: 235, fog: 0xe3b98e, fogN: 70, fogF: 560, cloud: .6, night: .12, wet: 0, exp: 1.0 },
  { id: 'rain', name: { en: 'Monsoon rain', hi: 'बरसात' }, top: 0x5a6672, mid: 0x87929b, low: 0xa9b2b6, sun: 0xcfd9e2, sunI: .9, amb: 0xb7c4cf, ambG: 0x5b5f60, ambI: 2.0, elev: 55, azim: 160, fog: 0x98a3a9, fogN: 25, fogF: 300, cloud: 1, night: .25, wet: 1, exp: .95 },
  { id: 'night', name: { en: 'Night', hi: 'रात' }, top: 0x0a1024, mid: 0x18223c, low: 0x40363a, sun: 0x9fb4dd, sunI: .5, amb: 0x7385b5, ambG: 0x6e5a44, ambI: 1.35, elev: 48, azim: 200, fog: 0x141826, fogN: 40, fogF: 380, cloud: .25, night: 1, wet: 0, exp: 1.12 },
];
export class Sky {
  dome: THREE.Mesh; sun = new THREE.DirectionalLight(); hemi = new THREE.HemisphereLight(); env: THREE.WebGLRenderTarget | null = null; mood = MOODS[0]; dir = new THREE.Vector3();
  private u = { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, low: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, sunD: { value: new THREE.Vector3() }, cloud: { value: 0 }, night: { value: 0 }, t: { value: 0 } };
  constructor(private scene: THREE.Scene, private renderer: THREE.WebGLRenderer) {
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: this.u, vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
      fragmentShader: `precision highp float; varying vec3 d; uniform vec3 top,mid,low,sunC,sunD; uniform float cloud,night,t;
        float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y);} float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);} 
        float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.03+17.; a*=.5;} return s; }
        void main(){ vec3 v=normalize(d); float y=max(v.y,0.); vec3 c=mix(low,mid,smoothstep(0.,.22,y)); c=mix(c,top,smoothstep(.12,.75,y)); float s=max(dot(v,sunD),0.);
          c+=sunC*(pow(s,8.)*.16+pow(s,60.)*.3)*(1.-night*.8); c+=sunC*smoothstep(.9994,.9998,s)*(6.-5.*night)*(1.-cloud*.5);
          if(v.y>.01){ vec2 p=v.xz/(v.y+.12)*1.1+t*.004; float f=fbm(p*1.3); float k=smoothstep(.72-cloud*.38,1.02-cloud*.3,f+.12)*smoothstep(.01,.2,v.y); vec3 cc=mix(mix(low,vec3(1.),.75),mid*.8,smoothstep(.5,.9,fbm(p*1.3+.35))); cc=mix(cc,top*1.6+.02,night); cc+=sunC*pow(s,6.)*.25; c=mix(c,cc,k*.85);
            if(night>.5){ vec2 g=floor(v.xz/(v.y+.4)*320.); float st=step(.9982,h(g)); c+=st*(1.-k)*vec3(.75,.8,1.)*h(g+3.)*smoothstep(.05,.3,v.y); } }
          gl_FragColor=vec4(c,1.); 
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), m); this.dome.renderOrder = -100; this.dome.frustumCulled = false; scene.add(this.dome, this.sun, this.sun.target, this.hemi); scene.fog = new THREE.Fog(0, 1, 2);
  }
  set(m: Mood) {
    this.mood = m; const e = m.elev * Math.PI / 180, a = m.azim * Math.PI / 180; this.dir.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); const u = this.u;
    u.top.value.setHex(m.top); u.mid.value.setHex(m.mid); u.low.value.setHex(m.low); u.sunC.value.setHex(m.sun); u.sunD.value.copy(this.dir); u.cloud.value = m.cloud; u.night.value = m.night;
    this.sun.color.setHex(m.sun); this.sun.intensity = m.sunI; this.hemi.color.setHex(m.amb); this.hemi.groundColor.setHex(m.ambG); this.hemi.intensity = m.ambI; const f = this.scene.fog as THREE.Fog; f.color.setHex(m.fog); f.near = m.fogN; f.far = m.fogF; this.renderer.toneMappingExposure = m.exp;
    const pm = new THREE.PMREMGenerator(this.renderer), s = new THREE.Scene(), d = new THREE.Mesh(this.dome.geometry, this.dome.material as THREE.Material), g = new THREE.Mesh(new THREE.CircleGeometry(9, 24).rotateX(-Math.PI / 2).translate(0, -.35, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(m.ambG).multiplyScalar(m.night ? .25 : .62) })); s.add(d, g);
    // soft city silhouettes so paint has something to reflect
    const bm = new THREE.MeshBasicMaterial({ color: new THREE.Color(m.fog).multiplyScalar(m.night ? .5 : .55) }); const box = new THREE.BoxGeometry(1, 1, 1); for (let i = 0; i < 14; i++) { const q = i / 14 * 6.283, w = 1 + (i * 37 % 5) * .4, b = new THREE.Mesh(box, bm); b.scale.set(w, .8 + (i * 53 % 7) * .22, .3); b.position.set(Math.cos(q) * 7, .1, Math.sin(q) * 7); b.lookAt(0, 0, 0); s.add(b); }
    this.env?.dispose(); this.env = pm.fromScene(s, .02, .1, 30); this.scene.environment = this.env.texture; this.scene.environmentIntensity = m.night > .5 ? .55 : .8; pm.dispose(); g.geometry.dispose(); (g.material as THREE.Material).dispose(); box.dispose(); bm.dispose();
  }
  /** keep the shadow frustum centred just ahead of the car, snapped to texels to stop shimmer */
  follow(x: number, y: number, z: number, size: number) { const c = this.sun.shadow.camera, tex = size * 2 / this.sun.shadow.mapSize.x, sx = Math.round(x / tex) * tex, sz = Math.round(z / tex) * tex; if (c.right !== size) { c.left = c.bottom = -size; c.right = c.top = size; c.near = 1; c.far = 160; c.updateProjectionMatrix(); } this.sun.target.position.set(sx, y, sz); this.sun.position.set(sx, y, sz).addScaledVector(this.dir, 80); }
  update(t: number) { this.u.t.value = t; }
}
