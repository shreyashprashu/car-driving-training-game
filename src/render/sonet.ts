import * as THREE from 'three';
import { Builder, CHROME, GLASS, TRIM, canvasTex, kitMaterial, type Surf, type V3 } from './kit';
import { CarBody, wheel, type BodyShape } from './carbody';
import type { CarSpec } from '../core/types';
import { lerp } from '../core/math';

const SHAPE: BodyShape = {
  L: 3.995, W: 1.79, H: 1.61, wheelR: .332, axF: 1.1675, axR: -1.3325, sill: .235, arch: .385, nF: 4.6, nR: 6.5,
  hood: [[1.9975, .885], [1.86, .945], [1.45, 1.0], [.86, 1.055], [.2, 1.03], [-.6, 1.05], [-1.2, 1.1], [-1.9975, 1.09]],
  glassF: .9, glassR: -1.93, roofF: .13, roofR: -1.66, roofY: [1.575, 1.55], roofIn: .275, belt: 1.03, crown: .055, noseTuck: .07, tailTuck: .05,
  pillarB: -.3, pillarC: -1.2, paint: { c: 0x17181a, r: .5, m: .35 }, roof: { c: 0x0b0c0d, r: .3, m: .3 }, clad: .055, res: 2,
};
const GLOSS: Surf = { c: 0x060708, r: .16, m: .4 }, BLACK: Surf = { c: 0x0c0d0e, r: .8 }, SILVER: Surf = { c: 0xa6abb0, r: .4, m: .7 }, GAP: Surf = { c: 0x020202, r: 1 };
const LED: Surf = { c: 0xf4f8ff, r: .25, e: .55, lamp: 4 }, RED: Surf = { c: 0xb80d12, r: .22, e: .22, lamp: 1 }, AMB: Surf = { c: 0xb85a08, r: .25, e: 0, lamp: 2 };

export interface PlayerCar {
  root: THREE.Group; body: THREE.Group; exterior: THREE.Group; interior: THREE.Group; wheels: THREE.Group[]; steer: THREE.Group; lever: THREE.Group; mirrors: { left: THREE.Mesh; right: THREE.Mesh; centre: THREE.Mesh };
  setLamps(brake: number, left: number, right: number, head: number, rev: number): void; gauge: { ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture; w: number; h: number }; centreGauge: { ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture; w: number; h: number };
}

export function buildSonet(spec: CarSpec, plateText = 'JH01 HC 2026'): PlayerCar {
  const S = { ...SHAPE, paint: { c: spec.paint.color, r: spec.paint.roughness, m: spec.paint.metalness } }, body = new CarBody(S), b = new Builder(), X = (x: number) => body.aOfX(x), T = (x: number) => body.aOfX(x, true), Z = (z: number) => body.aOfZ(z);
  body.draw(b);
  // ---- shut lines, doors, handles
  const line = (z0: number, y0: number, z1: number, y1: number, w = .0045) => body.patch(b, [[Z(z0 + w), y0], [Z(z0 - w), y0], [Z(z1 - w), y1], [Z(z1 + w), y1]], GAP, .0035, 1, 8);
  line(.72, .34, .76, 1.02); line(-.28, .34, -.3, 1.03); line(-1.0, .74, -1.18, 1.07); line(-.93, .4, -1.0, .74); // doors
  body.patch(b, [[Z(.72), .345], [Z(-.93), .345], [Z(-.93), .354], [Z(.72), .354]], GAP, .0035, 14, 1);
  for (const z of [-.12, -.98]) body.patch(b, [[Z(z + .1), .895], [Z(z - .1), .9], [Z(z - .1), .932], [Z(z + .1), .927]], { c: spec.paint.color, r: .35, m: .5 }, .03, 4, 2);
  body.patch(b, [[Z(.86), 1.012], [Z(-1.62), 1.062], [Z(-1.62), 1.078], [Z(.86), 1.028]], SILVER, .004, 26, 1); // window line
  body.patch(b, [[Z(.7), .5], [Z(-.92), .5], [Z(-.92), .56], [Z(.7), .545]], BLACK, .014, 14, 2); body.patch(b, [[Z(.55), .515], [Z(-.8), .515], [Z(-.8), .527], [Z(.55), .527]], SILVER, .018, 12, 1);
  // ---- nose: wide grille, stacked lamps, vertical light signature
  body.patch(b, [[X(0), .765], [X(.58), .775], [X(.56), .875], [X(0), .868]], GLOSS, .007, 12, 4);
  for (let i = 0; i < 9; i++) for (const y of [.783, .815, .847]) body.patch(b, [[X(.03 + i * .06), y], [X(.075 + i * .06), y + .002], [X(.063 + i * .06), y + .02], [X(.018 + i * .06), y + .018]], { c: 0x2a2d30, r: .35, m: .8 }, .014, 1, 1);
  body.patch(b, [[X(0), .872], [X(.6), .879], [X(.6), .892], [X(0), .884]], { c: 0x3a3d41, r: .3, m: .9 }, .013, 12, 1);
  body.patch(b, [[X(0), .756], [X(.4), .758], [X(.4), .768], [X(0), .766]], { c: 0x3a3d41, r: .3, m: .9 }, .013, 8, 1);
  body.patch(b, [[X(.56), .735], [Z(1.72), .75], [Z(1.62), .905], [X(.57), .885]], { c: 0x0a0c0e, r: .08, m: .5 }, .01, 12, 5); // lamp housing
  for (const [x, w] of [[.6, .05], [.675, .05], [.745, .045]] as const) { body.patch(b, [[X(x), .795], [X(x + w), .798], [X(x + w), .85], [X(x), .847]], { ...LED, c: 0xe9eef6, e: .12 }, .018, 3, 2); body.patch(b, [[X(x + .012), .81], [X(x + w - .012), .811], [X(x + w - .012), .837], [X(x + .012), .836]], LED, .024, 2, 1); }
  body.patch(b, [[X(.6), .872], [Z(1.66), .888], [Z(1.67), .902], [X(.6), .884]], LED, .019, 9, 1); // light bar over the lamps
  body.patch(b, [[Z(1.745), .53], [Z(1.70), .53], [Z(1.655), .89], [Z(1.69), .885]], LED, .017, 1, 7); body.patch(b, [[X(.77), .53], [Z(1.72), .53], [Z(1.72), .552], [X(.77), .552]], LED, .016, 4, 1); // vertical L
  body.patch(b, [[X(.6), .757], [X(.79), .762], [X(.79), .778], [X(.6), .773]], AMB, .016, 4, 1);
  body.patch(b, [[X(0), .4], [X(.6), .4], [X(.68), .62], [X(0), .62]], BLACK, .009, 12, 4); for (let i = 0; i < 5; i++) body.patch(b, [[X(0), .43 + i * .036], [X(.57), .432 + i * .036], [X(.575), .444 + i * .036], [X(0), .442 + i * .036]], { c: 0x24272a, r: .5, m: .5 }, .02, 9, 1);
  body.patch(b, [[X(0), .27], [X(.66), .28], [X(.58), .375], [X(0), .37]], SILVER, .022, 12, 3); body.patch(b, [[X(0), .24], [Z(1.62), .25], [Z(1.62), .3], [X(0), .275]], BLACK, .012, 16, 2);
  body.patch(b, [[X(.66), .43], [Z(1.74), .43], [Z(1.72), .5], [X(.7), .5]], BLACK, .012, 5, 2); b.both(k => { const p = body.skin(X(.76), .465, .012); b.cyl(.034, .034, .02, { c: 0xdfe6ee, r: .1, e: .1, lamp: 4 }, k * p[0], p[1], p[2], Math.PI / 2, 0, 0, 16); });
  // ---- tail: full-width light bar with vertical ends
  body.patch(b, [[T(0), .925], [T(.62), .93], [T(.62), .985], [T(0), .985]], GLOSS, .01, 12, 2); body.patch(b, [[T(0), .95], [T(.7), .952], [T(.7), .966], [T(0), .964]], RED, .018, 12, 1);
  body.patch(b, [[T(.6), .73], [Z(-1.74), .75], [Z(-1.7), 1.03], [T(.58), 1.0]], { c: 0x2b0507, r: .1, m: .3 }, .011, 9, 6);
  body.patch(b, [[T(.76), .76], [Z(-1.82), .76], [Z(-1.79), .99], [T(.75), .99]], RED, .02, 4, 5); body.patch(b, [[T(.62), .945], [T(.76), .948], [T(.76), .972], [T(.62), .97]], RED, .019, 3, 1);
  body.patch(b, [[T(.63), .8], [T(.73), .8], [T(.73), .85], [T(.63), .85]], AMB, .019, 2, 1); body.patch(b, [[T(.63), .86], [T(.73), .86], [T(.73), .9], [T(.63), .9]], { c: 0xe8eef4, r: .2, lamp: 5 }, .019, 2, 1);
  body.patch(b, [[T(0), .25], [Z(-1.68), .27], [Z(-1.68), .54], [T(0), .5]], BLACK, .012, 18, 4); body.patch(b, [[T(0), .28], [T(.5), .29], [T(.44), .37], [T(0), .37]], SILVER, .024, 9, 2);
  body.patch(b, [[T(.6), .46], [T(.78), .46], [T(.78), .49], [T(.6), .49]], { c: 0x8a0a0e, r: .3, e: .1 }, .018, 3, 1); body.patch(b, [[T(0), .6], [T(.33), .6], [T(.33), .77], [T(0), .77]], { c: 0x0a0b0c, r: .5 }, .004, 6, 2);
  body.patch(b, [[T(0), .905], [T(.5), .905], [T(.5), .911], [T(0), .911]], GAP, .006, 6, 1); body.patch(b, [[T(.72), .54], [T(.725), .54], [T(.7), .74], [T(.695), .74]], GAP, .004, 1, 4);
  // ---- pillars, spoiler, rails, aerial, wipers
  const dark: Surf = { c: 0x08090a, r: .3, m: .3 }, aG = (z: number, v: number) => { let lo = 0, hi = 1; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (body.glass(m, v)[2] > z) lo = m; else hi = m; } return lo; };
  body.pane(b, [[.205, 0], [.29, 0], [.265, 1], [.2, 1]], { c: spec.paint.color, r: .45, m: .4 }, .011, 4, 7);
  body.pane(b, [[aG(-.24, 0), 0], [aG(-.36, 0), 0], [aG(-.36, 1), 1], [aG(-.26, 1), 1]], dark, .008, 2, 6);
  body.pane(b, [[aG(-1.12, 0), 0], [aG(-1.24, 0), 0], [aG(-1.2, 1), 1], [aG(-1.12, 1), 1]], dark, .008, 2, 6);
  body.pane(b, [[aG(-1.42, 0), 0], [.79, 0], [.79, 1], [aG(-1.28, 1), 1]], { c: spec.paint.color, r: .45, m: .4 }, .011, 8, 7);
  body.pane(b, [[0, .0], [.2, 0], [.2, .05], [0, .05]], dark, .009, 8, 1); body.pane(b, [[.3, .9], [.78, .9], [.78, 1], [.3, 1]], dark, .009, 14, 2);
  b.sheet(12, 3, (u, v) => { const x = lerp(0, .6, u), e = body.glass(T(Math.min(.78, x * 1.2)), 1); return [x, e[1] + .02 - v * .02 + (v > .9 ? -.02 : 0), -1.64 - v * .15 + x * x * .12]; }, S.paint, [0, 20, 0], true); b.sheet(12, 1, (u, v) => { const x = lerp(0, .6, u); return [x, 1.553 - v * .04, -1.79 + v * .1 + x * x * .12]; }, dark, [0, 1, -20], true); body.patch(b, [[T(0), 1.0], [T(.01), 1.0], [T(.01), 1.0], [T(0), 1.0]], dark);
  b.box(.3, .014, .02, { ...RED, e: .12 }, 0, 1.528, -1.79);
  b.both(k => { b.path([[k * .605, 1.588, -.02], [k * .612, 1.632, -.16], [k * .614, 1.636, -.8], [k * .6, 1.624, -1.42], [k * .59, 1.572, -1.55]], .014, { c: 0x3b3e42, r: .4, m: .7 }, 8); });
  b.extrude([[0, 0], [.13, 0], [.035, .085], [0, .09]], .028, dark, .006, 0, 1.59, -1.42, 0, Math.PI / 2, 0);
  for (const [x0, x1] of [[-.62, -.05], [.02, .52]]) { b.rod([x0, 1.075, .93], [x1, 1.12, .84], .008, BLACK, 5); b.rod([x0 + .02, 1.085, .925], [x1, 1.128, .835], .005, { c: 0x050505, r: 1 }, 4); }
  // ---- mirrors
  b.both(k => { b.push(k * .965, 1.115, .66, 0, k * .14, 0, [k, 1, 1]); b.sheet(12, 8, (u, v) => { const a = u * Math.PI * 2, r = Math.sin(v * Math.PI / 2); return [Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** .7 * .118 * r, Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** .7 * .08 * r + .006, .085 * Math.cos(v * Math.PI / 2)]; }, S.paint, [0, 0, 5]); b.rbox(.225, .15, .03, BLACK, 0, .004, -.008); b.box(.1, .012, .01, AMB, .05, .01, .082); b.pop(); b.rod([k * .82, 1.045, .64], [k * .91, 1.07, .655], .028, BLACK, 8); });
  // ---- exhaust, underbody
  b.box(1.1, .06, .9, BLACK, 0, .2, 0); b.cyl(.025, .025, .14, STEELD, -.45, .24, -1.93, Math.PI / 2);
  const mat = kitMaterial(), exterior = new THREE.Group(), shell = new THREE.Mesh(b.build(), mat); shell.castShadow = shell.receiveShadow = true; exterior.add(shell);

  const plate = canvasTex(512, 116, (x, w, h) => { x.fillStyle = '#f7f7f2'; x.fillRect(0, 0, w, h); x.strokeStyle = '#111'; x.lineWidth = 6; x.strokeRect(6, 6, w - 12, h - 12); x.fillStyle = '#0b3aa8'; x.fillRect(12, 12, 40, h - 24); x.fillStyle = '#fff'; x.font = 'bold 20px Arial'; x.textAlign = 'center'; x.fillText('IND', 32, h - 24); x.fillStyle = '#0a0a0a'; x.font = 'bold 60px Arial'; x.fillText(plateText, w / 2 + 22, h * .69); });
  const pm = new THREE.MeshStandardMaterial({ map: plate, roughness: .5 }), pg = new THREE.PlaneGeometry(.5, .113), pf = new THREE.Mesh(pg, pm), pr = new THREE.Mesh(pg, pm); const f = body.skin(0, .5, .035), r = body.skin(1, .685, .02); pf.position.set(0, f[1] + .02, f[2]); pr.position.set(0, r[1], r[2]); pr.rotation.y = Math.PI; pr.rotation.x = .06; exterior.add(pf, pr);

  // ---- wheels
  const wb = new Builder(); wheel(wb, .332, .215, 'alloy', 0, 0, 0, true); const wg = wb.build(), wheels: THREE.Group[] = []; const db = new Builder(); db.cyl(.15, .15, .02, { c: 0x777a7d, r: .4, m: .9 }, 0, 0, 0, 0, 0, Math.PI / 2, 24); const dg = db.build();
  for (const [x, z] of [[.78, S.axF], [-.78, S.axF], [.78, S.axR], [-.78, S.axR]]) { const g = new THREE.Group(), w = new THREE.Mesh(wg, mat); w.castShadow = true; if (x < 0) w.rotation.y = Math.PI; const spin = new THREE.Group(); spin.add(w); g.add(spin, new THREE.Mesh(dg, mat)); g.position.set(x, .332, z); g.userData.spin = spin; wheels.push(g); }

  const inn = interior(spec, mat), root = new THREE.Group(), bodyG = new THREE.Group(); bodyG.add(exterior, inn.group); root.add(bodyG, ...wheels);
  // mirror glasses get their picture from the renderer
  const mg = (w: number, h: number, x: number, y: number, z: number, ry: number, rx = 0) => { const s = new THREE.Shape(), k = Math.min(w, h) * .28; s.moveTo(-w / 2 + k, -h / 2); s.lineTo(w / 2 - k, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + k); s.lineTo(w / 2, h / 2 - k); s.quadraticCurveTo(w / 2, h / 2, w / 2 - k, h / 2); s.lineTo(-w / 2 + k, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - k); s.lineTo(-w / 2, -h / 2 + k); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + k, -h / 2); const g = new THREE.ShapeGeometry(s, 5), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + .5, p.getY(i) / h + .5); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x5a6670, fog: false })); m.position.set(x, y, z); m.rotation.set(rx, Math.PI + ry, 0, 'YXZ'); bodyG.add(m); return m; };
  const mirrors = { left: mg(.205, .13, .965, 1.119, .632, .14), right: mg(.205, .13, -.965, 1.119, .632, -.14), centre: mg(.215, .055, -.02, 1.452, .278, -.3, .08) };
  const L = mat.userData.u.uLamp.value as THREE.Vector4, R = mat.userData.u.uRev;
  return { root, body: bodyG, exterior, interior: inn.group, wheels, steer: inn.steer, lever: inn.lever, mirrors, gauge: inn.gauge, centreGauge: inn.centre, setLamps(br, l, r, h, rev) { L.set(br * 2.6, l * 4.5, r * 4.5, h * 2.2); R.value = rev * 1.6; } };
}
const STEELD: Surf = { c: 0x6a6e73, r: .4, m: .8 };

function interior(spec: CarSpec, mat: THREE.Material) {
  const b = new Builder(), D: Surf = { c: 0x1d1f22, r: .82 }, D2: Surf = { c: 0x2b2d31, r: .78 }, LINER: Surf = { c: 0x8f8c86, r: .95 }, SEAT: Surf = { c: 0x232529, r: .85 }, SEAT2: Surf = { c: 0x4a4540, r: .85 }, SV: Surf = { c: 0x8b9095, r: .35, m: .75 }, eyeX = -spec.eye.side, EYE: V3 = [eyeX, 1.27, -.12];
  // dashboard top, face and driver's binnacle
  b.sheet(28, 10, (u, v) => { const x = lerp(.76, -.76, u), z = lerp(.9, .43, v), bin = Math.exp(-(((x - eyeX) / .24) ** 4)) * .012 * Math.sin(Math.min(1, v * 1.15) * Math.PI / 2); return [x, .985 - Math.abs(x) * .03 + Math.sin(v * Math.PI) * .012 + bin - (v > .92 ? .01 : 0), z + Math.abs(x) ** 2 * -.02]; }, D, EYE);
  b.sheet(24, 8, (u, v) => { const x = lerp(.76, -.76, u); return [x, lerp(.968 - Math.abs(x) * .03, .56, v), .43 + Math.sin(v * Math.PI) * -.03 + v * .05]; }, D2, EYE);
  b.rbox(1.5, .018, .03, SV, 0, .835, .392); b.rbox(1.46, .06, .03, { c: 0x111214, r: .3, m: .2 }, 0, .8, .398);
  for (const x of [.64, .16, -.13, -.66]) { b.rbox(.15, .085, .035, SV, x, .89, .402, -.05); b.rbox(.134, .07, .04, { c: 0x0a0b0c, r: .7 }, x, .89, .398, -.05); for (let i = 0; i < 3; i++) b.box(.125, .005, .012, D2, x, .87 + i * .02, .376, -.3); }
  b.rbox(.31, .165, .03, { c: 0x050607, r: .18, m: .2 }, .015, 1.0, .405, -.12); b.rbox(.34, .155, .035, { c: 0x050607, r: .4 }, eyeX, 1.0, .425, -.12); b.rbox(.37, .02, .12, D, eyeX, 1.082, .43, -.05);
  b.both(k => b.rbox(.014, .15, .1, D, eyeX + k * .176, 1.005, .43));
  // climate panel, console, lever gate
  b.rbox(.3, .075, .03, { c: 0x0c0d0e, r: .3 }, .015, .745, .405); for (const x of [-.09, .12]) { b.cyl(.026, .028, .03, SV, x, .745, .382, Math.PI / 2, 0, 0, 20); b.cyl(.02, .02, .032, { c: 0x17181a, r: .5 }, x, .745, .381, Math.PI / 2, 0, 0, 16); }
  b.rbox(.24, .2, .95, D, .0, .46, .02); b.rbox(.2, .02, .34, { c: 0x0b0c0d, r: .3 }, 0, .57, .16); b.cyl(.05, .075, .05, { c: 0x141414, r: .95 }, 0, .59, .14, 0, 0, 0, 12); b.rbox(.18, .1, .3, D2, 0, .6, -.32); for (const z of [.02, -.08]) b.cyl(.038, .038, .012, { c: 0x050505, r: .9 }, .045, .583, z, 0, 0, 0, 18); b.rod([-.045, .59, -.06], [-.045, .64, .1], .013, D, 8);
  // doors, sills, handles
  b.both(k => { b.sheet(14, 6, (u, v) => { const z = lerp(.82, -1.45, u), y = lerp(1.045 + Math.max(0, -z - .4) * .05, .3, v); return [k * (.775 - Math.sin(v * Math.PI) * .035 - (v < .1 ? 0 : .02)), y, z]; }, D, EYE); b.sheet(12, 1, (u, v) => { const z = lerp(.82, -1.45, u); return [k * lerp(.86, .775, v), 1.047 + Math.max(0, -z - .4) * .05, z]; }, D, [0, 5, 0]); b.rbox(.07, .05, .5, D2, k * .7, .78, .05); b.rbox(.02, .16, .55, SEAT2, k * .725, .87, .05); b.rbox(.02, .022, .13, SV, k * .72, .93, .32); });
  // pillars, roof lining, visors, mirror stalk
  b.both(k => { b.sheet(4, 8, (u, v) => { const z = lerp(.86, .13, v), x = lerp(.8, .575, v), y = lerp(1.04, 1.545, v); const w = u - .5; return [k * (x - .02 + w * .012), y + w * .03, z + w * -.085]; }, D, EYE); b.sheet(4, 8, (u, v) => { const w = u - .5; return [k * (lerp(.79, .6, v) - .025), lerp(1.05, 1.54, v), -.3 + w * .11]; }, LINER, EYE); b.rbox(.32, .012, .13, LINER, k * .34, 1.522, .1, -.18); });
  b.sheet(8, 10, (u, v) => { const x = lerp(.6, -.6, u); return [x, 1.562 - x * x * .06, lerp(.14, -1.6, v)]; }, LINER, EYE); b.rod([0, 1.545, .2], [-.01, 1.475, .275], .009, D, 6); b.rbox(.24, .072, .022, D, -.02, 1.452, .292, .08, -.3, 0); b.rbox(.1, .03, .1, D, 0, 1.53, .13);
  // seats
  for (const [x, z] of [[.37, -.33], [-.37, -.33], [.37, -1.15], [-.37, -1.15]]) { b.rbox(.5, .14, .5, SEAT, x, .5, z + .12, -.12, 0, 0, .05); b.rbox(.48, .6, .13, SEAT, x, .83, z - .17, -.2, 0, 0, .05); b.rbox(.26, .52, .02, SEAT2, x, .83, z - .095, -.2, 0, 0, .008); b.rbox(.25, .16, .09, SEAT, x, 1.22, z - .27, -.2, 0, 0, .04); }
  b.box(1.5, .03, 2.6, { c: 0x101112, r: 1 }, 0, .27, -.3);
  const group = new THREE.Group(); group.add(new THREE.Mesh(b.build(), mat));
  // steering wheel
  const w = new Builder(), L: Surf = { c: 0x141517, r: .6 }; const rim: V3[] = []; for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2, y = Math.sin(a) * .183; rim.push([Math.cos(a) * .188, Math.max(y, -.168), 0]); } w.path(rim, .0155, L, 10, true);
  w.rbox(.15, .115, .045, L, 0, 0, -.004, 0, 0, 0, .025); w.both(k => { w.rbox(.105, .038, .024, L, k * .12, .006, 0, 0, 0, k * -.05, .01); w.rbox(.05, .024, .008, SV, k * .105, .008, -.016); w.rod([k * .03, -.05, 0], [k * .062, -.165, 0], .012, SV, 8); }); w.cyl(.021, .021, .008, SV, 0, .012, -.03, Math.PI / 2, 0, 0, 24); w.box(.014, .02, .034, { c: 0xd8342b, r: .5 }, 0, .183, 0);
  const steer = new THREE.Group(), spin = new THREE.Group(); spin.add(new THREE.Mesh(w.build(), mat)); steer.add(spin); steer.position.set(eyeX, .925, .262); steer.rotation.set(-.42, 0, 0); steer.userData.spin = spin; group.add(steer);
  const st = new Builder(); st.cyl(.035, .05, .2, D, 0, 0, .11, Math.PI / 2, 0, 0, 14); st.rod([.04, .02, .05], [.17, .035, .045], .008, D, 6); st.rod([-.04, .02, .05], [-.17, .035, .045], .008, D, 6); steer.add(new THREE.Mesh(st.build(), mat));
  // gear lever
  const g = new Builder(); g.rod([0, 0, 0], [0, .13, .01], .009, SV, 8); g.sph(.03, { c: 0x0b0b0c, r: .3 }, 0, .155, .012, .95, 1.15, 1); g.cyl(.016, .016, .004, SV, 0, .19, .013, .05); const lever = new THREE.Group(); lever.add(new THREE.Mesh(g.build(), mat)); lever.position.set(0, .6, .14); group.add(lever);
  const panel = (W: number, H: number, cw: number, ch: number, x: number, y: number, z: number) => { const c = document.createElement('canvas'); c.width = cw; c.height = ch; const ctx = c.getContext('2d')!, tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex, fog: false, toneMapped: false })); m.position.set(x, y, z); m.rotation.set(.12, Math.PI, 0, 'YXZ'); group.add(m); return { ctx, tex, w: cw, h: ch }; };
  const gauge = panel(.31, .13, 620, 260, eyeX, 1.003, .404), centre = panel(.285, .145, 420, 214, .015, 1.002, .387);
  return { group, steer, lever, gauge, centre };
}
