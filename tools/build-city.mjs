// OpenStreetMap extract -> compact drivable city file. Usage: node tools/build-city.mjs ranchi
import fs from 'fs'; import path from 'path'; import C from 'clipper-lib';
const id = process.argv[2] || 'ranchi', dir = path.join(import.meta.dirname, 'cities');
const cfg = (await import(path.join(dir, id + '.config.mjs'))).default;
const kx = 111320 * Math.cos(cfg.origin.lat * Math.PI / 180), ky = 110574;
const P = p => [(p.lon - cfg.origin.lon) * kx, -(p.lat - cfg.origin.lat) * ky]; // x east, z south
const B = { x0: cfg.bounds.x0, x1: cfg.bounds.x1, z0: -cfg.bounds.n1, z1: -cfg.bounds.n0 };
const els = cfg.raw.flatMap(f => JSON.parse(fs.readFileSync(path.join(dir, f))).elements);
const seen = new Set(), uniq = els.filter(e => { const k = e.type + e.id; if (seen.has(k)) return false; seen.add(k); return true; });
let seed = 77; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const S = 100, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const inB = p => p[0] >= B.x0 && p[0] <= B.x1 && p[1] >= B.z0 && p[1] <= B.z1;

// ---------- 1. graph ----------
let nodes = new Map(), edges = [], fake = -1;
const node = (k, p) => { if (!nodes.has(k)) nodes.set(k, { k, x: p[0], z: p[1], b: 0 }); return k; };
const ways = uniq.filter(e => e.type === 'way' && cfg.roads[e.tags?.highway]);
const use = new Map(); for (const w of ways) w.nodes.forEach((n, i) => use.set(n, (use.get(n) || 0) + (i === 0 || i === w.nodes.length - 1 ? 2 : 1)));
const clipT = (a, b) => { let t = 1; for (const [d, q] of [[a[0] - b[0], a[0] - B.x0], [b[0] - a[0], B.x1 - a[0]], [a[1] - b[1], a[1] - B.z0], [b[1] - a[1], B.z1 - a[1]]]) if (d > 1e-9) t = Math.min(t, q / d); return t; };
for (const w of ways) {
  const t = w.tags, g = w.geometry.map(P), ring = t.junction === 'roundabout' || t.junction === 'circular';
  let one = t.oneway === 'yes' || t.oneway === '1' || ring, rev = t.oneway === '-1'; if (rev) one = true;
  const spec = cfg.roads[t.highway], ow = one ? 1 : 0, wd = one ? spec.one : (t.lanes === '2' && t.highway === 'primary' ? 9 : spec.two);
  const base = { cls: t.highway, name: t.name || '', one: ow, w: wd, foot: spec.foot, v: spec.speed, rank: spec.rank, park: spec.park, ring: ring ? 1 : 0 };
  let cur = null; const flush = () => { if (cur && cur.pts.length > 1) edges.push(cur); cur = null; };
  for (let i = 0; i < g.length; i++) {
    const p = g[i], inside = inB(p);
    if (inside) {
      if (!cur) {
        if (i > 0) { const t0 = clipT(p, g[i - 1]), q = [p[0] + (g[i - 1][0] - p[0]) * t0, p[1] + (g[i - 1][1] - p[1]) * t0], k = node('b' + fake--, q); nodes.get(k).b = 1; cur = { ...base, a: k, pts: [q, p], z: null }; }
        else cur = { ...base, a: node(w.nodes[i], p), pts: [p], z: null };
      } else cur.pts.push(p);
      if (use.get(w.nodes[i]) > 1 && cur.pts.length > 1) { cur.z = node(w.nodes[i], p); const c = cur; flush(); c && 0; cur = { ...base, a: w.nodes[i], pts: [p], z: null }; }
      else if (use.get(w.nodes[i]) > 1) node(w.nodes[i], p);
    } else if (cur) { const l = cur.pts.at(-1), t0 = clipT(l, p), q = [l[0] + (p[0] - l[0]) * t0, l[1] + (p[1] - l[1]) * t0], k = node('b' + fake--, q); nodes.get(k).b = 1; cur.pts.push(q); cur.z = k; flush(); }
  }
  if (cur && cur.pts.length > 1 && cur.z == null) { cur.z = node(w.nodes.at(-1), g.at(-1)); } flush();
}
edges = edges.filter(e => e.z != null); for (const e of edges) if (e.one && uniq.find) { } // oneway=-1 is rare; kept as drawn
const len = p => p.slice(1).reduce((s, q, i) => s + dist(q, p[i]), 0);
const deg = () => { const m = new Map(); for (const e of edges) { for (const k of [e.a, e.z]) { if (!m.has(k)) m.set(k, []); m.get(k).push(e); } } return m; };
for (let pass = 0; pass < 8; pass++) {
  let d = deg(), n0 = edges.length;
  edges = edges.filter(e => { const L = len(e.pts), da = d.get(e.a).length === 1 && !nodes.get(e.a).b, dz = d.get(e.z).length === 1 && !nodes.get(e.z).b; return !((da || dz) && L < 70 && e.rank < 3) && !(e.a === e.z && L < 60); });
  d = deg(); const dead = new Set();
  for (const [k, es] of d) { // merge degree-2 nodes
    if (es.length !== 2 || es[0] === es[1] || dead.has(es[0]) || dead.has(es[1])) continue; let [p, q] = es;
    if (p.one !== q.one || Math.abs(p.w - q.w) > .1 || p.ring !== q.ring) continue;
    if (p.one) { if (q.z === k) [p, q] = [q, p]; if (p.z !== k || q.a !== k) continue; }
    else { if (p.a === k) { p.pts.reverse();[p.a, p.z] = [p.z, p.a]; } if (q.z === k) { q.pts.reverse();[q.a, q.z] = [q.z, q.a]; } }
    if (p.a === q.z) continue; p.pts = p.pts.concat(q.pts.slice(1)); p.z = q.z; p.name ||= q.name; dead.add(q);
  }
  edges = edges.filter(e => !dead.has(e)); if (edges.length === n0) break;
}
// weld nodes closer than 5 m (very short links confuse both traffic and learners)
for (let guard = 0; guard < 400; guard++) { const e = edges.find(e => e.a !== e.z && len(e.pts) < 5 && !e.ring); if (!e) break; const A = nodes.get(e.a), Z = nodes.get(e.z); if (!Z.b) { A.x = (A.x + Z.x) / 2; A.z = (A.z + Z.z) / 2; } edges = edges.filter(x => x !== e); for (const x of edges) { if (x.a === e.z) x.a = e.a; if (x.z === e.z) x.z = e.a; if (x.a === e.a) x.pts[0] = [A.x, A.z]; if (x.z === e.a) x.pts[x.pts.length - 1] = [A.x, A.z]; } }
// strongly connected core so nobody can get trapped by one-ways
const reach = f => { const s = [edges.filter(e => e.rank >= 3 && !nodes.get(e.a).b && !nodes.get(e.z).b).sort((a, b) => len(b.pts) - len(a.pts))[0].a], v = new Set(s); while (s.length) { const k = s.pop(); for (const e of edges) for (const [a, z] of (e.one ? [[e.a, e.z]] : [[e.a, e.z], [e.z, e.a]])) { const [u, w] = f ? [a, z] : [z, a]; if (u === k && !v.has(w)) { v.add(w); s.push(w); } } } return v; };
{ const f = reach(true), r = reach(false); const before = edges.length; edges = edges.filter(e => (f.has(e.a) || nodes.get(e.a).b) && (r.has(e.z) || nodes.get(e.z).b) && (f.has(e.a) || f.has(e.z) || r.has(e.a) || r.has(e.z))); console.log('edges', before, '->', edges.length); }
const dp = (p, eps) => { if (p.length < 3) return p; const a = p[0], b = p.at(-1), L = dist(a, b) || 1e-9; let m = 0, k = 0; for (let i = 1; i < p.length - 1; i++) { const d = dist(a, b) < 1e-6 ? dist(a, p[i]) : Math.abs((b[0] - a[0]) * (a[1] - p[i][1]) - (a[0] - p[i][0]) * (b[1] - a[1])) / L; if (d > m) { m = d; k = i; } } return m > eps ? dp(p.slice(0, k + 1), eps).slice(0, -1).concat(dp(p.slice(k), eps)) : [a, b]; };
const chaikin = p => { if (p.length < 3) return p; const o = [p[0]]; for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1]; if (i > 0) o.push([a[0] * .78 + b[0] * .22, a[1] * .78 + b[1] * .22]); if (i < p.length - 2) o.push([a[0] * .22 + b[0] * .78, a[1] * .22 + b[1] * .78]); } o.push(p.at(-1)); return o; };
for (const e of edges) { e.pts = dp(e.pts, .35); for (let i = 0; i < 2; i++) e.pts = chaikin(e.pts); e.pts = dp(e.pts, .06); }
// twin carriageways: shrink width where the opposite one-way is close so a divider always fits
for (const e of edges) if (e.one && !e.ring) { let m = 99; for (let i = 1; i < e.pts.length; i++) { const a = e.pts[i - 1], b = e.pts[i], L = dist(a, b), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; if (L < 6) continue; for (const f of edges) if (f !== e && f.one && !f.ring) for (let j = 1; j < f.pts.length; j++) { const c = f.pts[j - 1], d = f.pts[j], M = dist(c, d), v = [(d[0] - c[0]) / M, (d[1] - c[1]) / M]; if (u[0] * v[0] + u[1] * v[1] > -.9) continue; const t = (mid[0] - c[0]) * v[0] + (mid[1] - c[1]) * v[1]; if (t < 0 || t > M) continue; m = Math.min(m, Math.abs((mid[0] - c[0]) * v[1] - (mid[1] - c[1]) * v[0])); } } if (m < 30) { e.pair = 1; e.gap = m; } }
const gaps = edges.filter(e => e.pair).map(e => e.gap.toFixed(1)); console.log('twin gaps', gaps.join(' '));
for (const e of edges) if (e.pair) e.w = Math.max(5.6, Math.min(e.w, e.gap - .9));

// ---------- 2. polygons ----------
const toC = p => p.map(q => ({ X: Math.round(q[0] * S), Y: Math.round(q[1] * S) })), fromC = p => p.map(q => [q.X / S, q.Y / S]);
const offs = (paths, d, open) => { const co = new C.ClipperOffset(2, 6), o = []; co.AddPaths(paths, C.JoinType.jtRound, open ? C.EndType.etOpenRound : C.EndType.etClosedPolygon); co.Execute(o, d * S); return o; };
const op = (type, a, b) => { const c = new C.Clipper(), o = []; c.AddPaths(a, C.PolyType.ptSubject, true); if (b) c.AddPaths(b, C.PolyType.ptClip, true); c.Execute(type, o, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero); return o; };
const U = C.ClipType.ctUnion, D = C.ClipType.ctDifference, I = C.ClipType.ctIntersection;
const stroke = f => op(U, edges.flatMap(e => offs([toC(e.pts)], f(e), true)));
let road = stroke(e => e.w / 2);
const area = p => Math.abs(C.Clipper.Area(p)) / S / S;
{ const closed = offs(offs(road, 4), -4), fill = op(D, closed, road).filter(p => { const b = C.Clipper.GetBounds([p]); return area(p) < 14 && Math.max(b.right - b.left, b.bottom - b.top) / S < 9 && C.Clipper.Orientation(p); }); console.log('fillets', fill.length); road = op(U, road.concat(fill)); }
// slivers inside junctions
road = road.filter(p => C.Clipper.Orientation(p) || area(p) > 2.2); road = C.Clipper.CleanPolygons(road, 4).filter(p => p.length > 2);
const holes = road.filter(p => !C.Clipper.Orientation(p)), medians = holes.filter(h => { const r = h.slice().reverse(); return offs([r], -3.2).length === 0; }).map(h => h.slice().reverse());
const wide = op(U, stroke(e => e.w / 2 + e.foot).concat(road)); let foot = op(D, wide, road.concat(medians.length ? medians : []));
const rings = edges.filter(e => e.ring); // roundabout islands
const isl = holes.map(h => h.slice().reverse()).filter(h => { const b = C.Clipper.GetBounds([h]), cx = (b.left + b.right) / 200, cz = (b.top + b.bottom) / 200; return !medians.some(m => m[0].X === h[0].X && m[0].Y === h[0].Y) && rings.some(r => { const c = r.pts.reduce((s, p) => [s[0] + p[0] / r.pts.length, s[1] + p[1] / r.pts.length], [0, 0]); return dist(c, [cx, cz]) < 25; }) && area(h) < 1500; });
foot = op(D, foot, isl);
const solid = op(U, wide.concat(medians, isl));
const box = toC([[B.x0, B.z0], [B.x1, B.z0], [B.x1, B.z1], [B.x0, B.z1]]);
const blocks = op(D, [box], solid);

// ---------- 3. areas, buildings, POIs ----------
const water = uniq.filter(e => e.tags?.natural === 'water' && e.geometry).map(e => e.geometry.map(P)), green = [];
for (const e of uniq) { const t = e.tags || {}; if (e.type === 'way' && e.geometry && !t.highway && !t.building && !t.natural && (t.leisure || /school|college|university|hospital|place_of_worship/.test(t.amenity || ''))) green.push({ k: t.leisure || t.amenity, n: t['name:en'] || t.name || '', p: e.geometry.map(P) }); }
const waterC = op(D, op(U, water.map(toC)), solid), greenC = green.map(g => ({ ...g, c: op(D, op(U, [toC(g.p)]), solid.concat(waterC)) })).filter(g => g.c.length && area(g.c[0]) > 60);
const real = uniq.filter(e => e.tags?.building && e.geometry).map(e => ({ n: e.tags['name:en'] || e.tags.name || '', k: e.tags.building, lv: +e.tags['building:levels'] || 0, c: op(D, op(U, [toC(e.geometry.map(P))]), solid)[0] })).filter(b => b.c && b.c.length > 2 && area(b.c) > 40 && inB(fromC(b.c)[0]));
const avoid = op(U, solid.concat(waterC, greenC.flatMap(g => g.c), real.map(r => r.c)));
const obb = (x, z, w, d, h) => { const c = Math.cos(h), s = Math.sin(h); return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, b]) => [x + a * c + b * s, z - a * s + b * c]); };
const cell = 24, grid = new Map(), gk = (x, z) => Math.floor(x / cell) + ',' + Math.floor(z / cell);
const sat = (A, Q) => { for (const R of [A, Q]) for (let i = 0; i < 4; i++) { const a = R[i], b = R[(i + 1) % 4], n = [a[1] - b[1], b[0] - a[0]]; const pr = X => { let lo = 1e9, hi = -1e9; for (const p of X) { const v = p[0] * n[0] + p[1] * n[1]; lo = Math.min(lo, v); hi = Math.max(hi, v); } return [lo, hi]; }; const [a0, a1] = pr(A), [b0, b1] = pr(Q); if (a1 <= b0 + .05 || b1 <= a0 + .05) return false; } return true; };
const free = q => { for (const p of q) if (!inB(p)) return false; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const o of grid.get(gk(q[0][0] + i * cell, q[0][1] + j * cell)) || []) if (sat(q, o)) return false; return op(I, [toC(q)], near(q)).reduce((s, p) => s + area(p), 0) < .4; };
// spatial index of the avoid polygons by tile to keep clipping fast
const T = 60, avT = new Map(); for (let x = Math.floor(B.x0 / T); x <= B.x1 / T; x++) for (let z = Math.floor(B.z0 / T); z <= B.z1 / T; z++) { const t = op(I, [toC([[x * T - 20, z * T - 20], [x * T + T + 20, z * T - 20], [x * T + T + 20, z * T + T + 20], [x * T - 20, z * T + T + 20]])], avoid); avT.set(x + ',' + z, t); }
const near = q => avT.get(Math.floor((q[0][0] + q[2][0]) / 2 / T) + ',' + Math.floor((q[0][1] + q[2][1]) / 2 / T)) || [];
const put = q => { const k = gk(q[0][0], q[0][1]); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(q); };
const buildings = [];
const rankAt = (x, z) => { let m = 99, r = 1; for (const e of edges) for (let i = 1; i < e.pts.length; i++) { const a = e.pts[i - 1], b = e.pts[i], L2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / L2)), d = Math.hypot(x - a[0] - t * (b[0] - a[0]), z - a[1] - t * (b[1] - a[1])) - e.w / 2; if (d < m - .5 || (d < m + 3 && e.rank > r)) { m = Math.min(m, d); r = e.rank; } } return r; };
for (const bl of blocks) {
  const p = fromC(bl), hole = !C.Clipper.Orientation(bl);
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], L = dist(a, b); if (L < 5) continue;
    if ((Math.abs(a[0] - b[0]) < .1 && (Math.abs(a[0] - B.x0) < 1 || Math.abs(a[0] - B.x1) < 1)) || (Math.abs(a[1] - b[1]) < .1 && (Math.abs(a[1] - B.z0) < 1 || Math.abs(a[1] - B.z1) < 1))) continue;
    const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-u[1], u[0]]; // interior is on the left for positive area in y-down coords
    let s = .4; const rk = rankAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    while (s < L - 4) {
      let w = rk >= 3 ? 7 + rnd() * 9 : 6 + rnd() * 6; w = Math.min(w, L - s - .3); if (w < 4.5) break; const d = (rk >= 3 ? 9 : 7) + rnd() * 5, set = rk >= 3 ? .2 + rnd() * .5 : .3 + rnd() * 1.6;
      const cx = a[0] + u[0] * (s + w / 2) + n[0] * (set + d / 2), cz = a[1] + u[1] * (s + w / 2) + n[1] * (set + d / 2), h = Math.atan2(-n[0], -n[1]); // model +Z faces the street
      const q = obb(cx, cz, w - .12, d, h);
      if (free(q)) { put(q); const f = rk >= 3 ? 2 + Math.floor(rnd() ** 1.4 * 4) : 1 + Math.floor(rnd() * 3); buildings.push([+cx.toFixed(2), +cz.toFixed(2), +h.toFixed(4), +(w - .12).toFixed(2), +d.toFixed(2), f, rk, Math.floor(rnd() * 9999)]); s += w + (rnd() < .12 ? 1.5 + rnd() * 3 : .05); } else s += 1.6;
    }
  }
}
console.log('buildings', buildings.length, 'real', real.length);

// ---------- 4. output ----------
const r2 = v => Math.round(v * 100) / 100, flat = p => p.flatMap(q => [r2(q[0]), r2(q[1])]), used = [...new Set(edges.flatMap(e => [e.a, e.z]))], idx = new Map(used.map((k, i) => [k, i]));
const tiles = {}, TS = cfg.tile;
for (let x = Math.floor(B.x0 / TS); x < Math.ceil(B.x1 / TS); x++) for (let z = Math.floor(B.z0 / TS); z < Math.ceil(B.z1 / TS); z++) {
  const sq = [toC([[x * TS, z * TS], [x * TS + TS, z * TS], [x * TS + TS, z * TS + TS], [x * TS, z * TS + TS]])]; const cut = a => { const c = new C.Clipper(), t = new C.PolyTree(); c.AddPaths(a, C.PolyType.ptSubject, true); c.AddPaths(sq, C.PolyType.ptClip, true); c.Execute(I, t, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero); return C.JS.PolyTreeToExPolygons(t).map(e => [flat(fromC(e.outer)), ...e.holes.map(h => flat(fromC(h)))]); };
  const t = { r: cut(road), f: cut(foot), m: cut(medians.concat(isl)), w: cut(waterC), l: cut(op(I, greenC.flatMap(g => g.c), sq)), g: cut(op(D, op(D, sq, solid), waterC.concat(greenC.flatMap(g => g.c)))) }; tiles[x + ',' + z] = t;
}
const signals = cfg.junctions.map(j => ({ name: j.name, x: j.x, z: -j.n, r: j.r }));
const out = {
  id: cfg.id, attribution: 'Map data © OpenStreetMap contributors (ODbL)', tile: TS, bounds: [B.x0, B.z0, B.x1, B.z1],
  nodes: used.map(k => { const n = nodes.get(k); return [r2(n.x), r2(n.z), n.b]; }),
  edges: edges.map(e => [idx.get(e.a), idx.get(e.z), e.one, r2(e.w), e.v, e.rank, e.park, e.ring, e.pair ? 1 : 0, e.name, flat(e.pts)]),
  tiles, kerbs: road.map(p => flat(fromC(p))), medians: medians.map(p => flat(fromC(p))), islands: isl.map(p => flat(fromC(p))), statues: (cfg.statues ?? []).map(q => { const all = isl.map(p => flat(fromC(p))).map(r => { let x = 0, z = 0; for (let i = 0; i < r.length; i += 2) { x += r[i]; z += r[i + 1]; } return [x / (r.length / 2), z / (r.length / 2)]; }), c = all.sort((a, b) => Math.hypot(a[0] - q.x, a[1] + q.n) - Math.hypot(b[0] - q.x, b[1] + q.n))[0]; return { t: q.t, x: +c[0].toFixed(1), z: +c[1].toFixed(1), h: q.h ?? 0 }; }), water: waterC.map(p => flat(fromC(p))),
  greens: greenC.flatMap(g => g.c.filter(c => area(c) > 60).map(c => [g.k, g.n, flat(fromC(c))])), real: real.map(b => [b.n, b.k, b.lv, flat(fromC(b.c))]), buildings, signals,
  places: cfg.places.map(p => ({ id: p.id, name: p.name, x: p.x, z: -p.n })),
};
const file = path.join(import.meta.dirname, '..', 'src/data/cities', id + '.map.json'); fs.writeFileSync(file, JSON.stringify(out));
console.log('nodes', used.length, 'edges', edges.length, 'km', (edges.reduce((s, e) => s + len(e.pts), 0) / 1000).toFixed(1), 'medians', medians.length, 'islands', isl.length, 'tiles', Object.keys(tiles).length, (fs.statSync(file).size / 1024).toFixed(0) + ' KB');
// preview
const px = v => ((v - B.x0) * .75).toFixed(1), pz = v => ((v - B.z0) * .75).toFixed(1), dstr = rs => rs.map(f => { let s = ''; for (let i = 0; i < f.length; i += 2) s += (i ? 'L' : 'M') + px(f[i]) + ' ' + pz(f[i + 1]); return s + 'Z'; }).join('');
let svg = `<rect width="100%" height="100%" fill="#e9e4d8"/>`; for (const g of out.greens) svg += `<path d="${dstr([g[2]])}" fill="#b9dba6"/>`; svg += `<path d="${dstr(out.water)}" fill="#7db9e8"/>`;
for (const b of out.buildings) { const q = obb(b[0], b[1], b[3], b[4], b[2]).flat(); svg += `<path d="${dstr([q])}" fill="${['', '#d8b98f', '#cf9f77', '#b98566', '#a86f5a'][b[6]]}"/>`; } for (const b of out.real) svg += `<path d="${dstr([b[3]])}" fill="#8a7aa8"/>`;
for (const t of Object.values(tiles)) { svg += `<path fill-rule="evenodd" d="${t.f.map(dstr).join('')}" fill="#c9c9c9"/><path fill-rule="evenodd" d="${t.r.map(dstr).join('')}" fill="#444"/><path fill-rule="evenodd" d="${t.m.map(dstr).join('')}" fill="#e6b800"/>`; }
for (const n of out.nodes) svg += `<circle cx="${px(n[0])}" cy="${pz(n[1])}" r="${n[2] ? 4 : 1.5}" fill="${n[2] ? 'red' : '#0ff'}"/>`; for (const s of signals) svg += `<circle cx="${px(s.x)}" cy="${pz(s.z)}" r="${s.r * .75}" fill="none" stroke="lime" stroke-width="2"/>`;
fs.writeFileSync(path.join(dir, id + '.preview.html'), `<body style="margin:0"><svg width="${(B.x1 - B.x0) * .75}" height="${(B.z1 - B.z0) * .75}">${svg}</svg>`);
