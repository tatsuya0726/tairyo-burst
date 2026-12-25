import * as THREE from 'three';
import { curve, clamp, lerp, sstep, noise, fbm, TAU } from './util.js';
import { SPECIES } from './species.js';
import { bakeData, TW, TH } from './bake.js';

const c3 = (h) => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
export const mx = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

class Buf { // 頂点バッファ
  constructor() { this.p = []; this.uv = []; this.c = []; this.f = []; this.i = []; }
  v(x, y, z, u = 0, v = 0, c = [1, 1, 1], f = 0) { this.p.push(x, y, z); this.uv.push(u, v); this.c.push(...c); this.f.push(f); return this.p.length / 3 - 1; }
  grid(n, m, fn) { const b = this.p.length / 3; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) this.v(...fn(i / n, j / m)); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = b + i * (m + 1) + j; this.i.push(a, a + m + 1, a + 1, a + 1, a + m + 1, a + m + 2); } }
  // 閉じた形状: 符号付き体積が負なら面を反転し、必ず外向きにする
  solid(n, m, fn) { const s = this.i.length; this.grid(n, m, fn); const p = this.p, q = this.i; let v = 0; for (let k = s; k < q.length; k += 3) { const a = q[k] * 3, b = q[k + 1] * 3, c = q[k + 2] * 3; v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]); } if (v < 0) for (let k = s; k < q.length; k += 3) { const t = q[k + 1]; q[k + 1] = q[k + 2]; q[k + 2] = t; } }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aFlap', new THREE.Float32BufferAttribute(this.f, 1)); g.setIndex(this.i); g.computeVertexNormals(); return g; }
  merge(g, col, flap = 0, uvs = null) { const b = this.p.length / 3, p = g.attributes.position; for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k); this.v(x, y, z, uvs ? uvs[0] : 0.5, uvs ? uvs[1] : 0.5, typeof col === 'function' ? col(x, y, z, k) : col, typeof flap === 'function' ? flap(x, y, z) : flap); } if (g.index) for (const k of g.index.array) this.i.push(b + k); else for (let k = 0; k < p.count; k++) this.i.push(b + k); }
}

// 鰭の条（共通テクスチャ）
let finTex; function getFinTex() {
  if (finTex) return finTex; const w = 256, h = 64, d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = x / w, r = y / h, ray = Math.pow(Math.abs(Math.sin(u * Math.PI * 22 + noise(u * 9, r * 3) * 0.6)), 0.6), v = 0.62 + 0.38 * ray + (noise(x * 0.3, y * 0.4) - 0.5) * 0.08, i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = clamp(v) * 255; d[i + 3] = 255; }
  finTex = new THREE.DataTexture(d, w, h); finTex.colorSpace = THREE.SRGBColorSpace; finTex.generateMipmaps = true; finTex.minFilter = THREE.LinearMipmapLinearFilter; finTex.magFilter = THREE.LinearFilter; finTex.anisotropy = 4; finTex.needsUpdate = true; return finTex;
}

const ready = new Map(), jobs = new Map(), pend = new Map(); let pool = null, turn = 0, seq = 0;
function workers() {
  if (pool) return pool; pool = []; try { const url = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' })), n = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)); for (let i = 0; i < n; i++) { const w = new Worker(url); w.onmessage = ({ data }) => { const p = pend.get(data.n); pend.delete(data.n); p?.ok(data.d); }; w.onerror = () => { pool = []; for (const [k, p] of pend) { pend.delete(k); p.ok(bakeData(p.id, p.gold)); } }; pool.push(w); } } catch { pool = []; }
  return pool;
}
// 模様を先に計算しておく。Worker が使えない環境ではその場で計算する
export function prebake(id, gold = false) {
  const k = id + (gold ? '*' : ''); if (ready.has(k) || cache.has(k)) return Promise.resolve(); if (jobs.has(k)) return jobs.get(k); const w = workers();
  const j = (w.length ? new Promise((ok) => { const n = ++seq; pend.set(n, { ok, id, gold }); w[turn++ % w.length].postMessage({ n, id, gold }); }) : new Promise((r) => setTimeout(r)).then(() => bakeData(id, gold))).then((d) => { ready.set(k, d); jobs.delete(k); }); jobs.set(k, j); return j;
}
export const baked = (id, gold = false) => { const k = id + (gold ? '*' : ''); return ready.has(k) || cache.has(k); };
export function release(id) { for (const k of [id, id + '*']) { const r = cache.get(k); ready.delete(k); if (!r) continue; for (const t of Object.values(r.tex)) t?.dispose(); if (k === id) for (const q of ['body', 'fin', 'eye']) r.geo[q].dispose(); cache.delete(k); } }
function bake(id, gold) {
  const k = id + (gold ? '*' : ''), { col, bmp, emi } = ready.get(k) ?? bakeData(id, gold); ready.delete(k);
  const T = (d, srgb) => { const x = new THREE.DataTexture(d, TW, TH); x.wrapT = THREE.RepeatWrapping; if (srgb) x.colorSpace = THREE.SRGBColorSpace; x.generateMipmaps = true; x.minFilter = THREE.LinearMipmapLinearFilter; x.magFilter = THREE.LinearFilter; x.anisotropy = 8; x.needsUpdate = true; return x; };
  return { map: T(col, true), bump: T(bmp), emi: emi && T(emi, true) };
}

function eyeAt(buf, pos, nrm, r, sp) {
  const g = new THREE.SphereGeometry(r, 26, 30), p = g.attributes.position; const iris = c3(sp.iris ?? 0xf5b52a), dark = sp.eyeDark;
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), nrm), cols = [], v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const a = Math.acos(clamp(v.y / r, -1, 1)); let c = a < 0.52 ? [0.01, 0.01, 0.015] : a < 0.58 ? mx([0.01, 0.01, 0.015], iris, (a - 0.52) / 0.06) : a < 0.95 ? mx(iris, iris.map((k) => k * 0.45), (a - 0.58) / 0.37) : a < 1.08 ? [0.03, 0.03, 0.04] : dark ? [0.05, 0.05, 0.06] : [0.92, 0.93, 0.9]; cols.push(c); v.y *= 0.8; v.applyQuaternion(q).add(pos); p.setXYZ(i, v.x, v.y, v.z); }
  buf.merge(g, (x, y, z, k) => cols[k]);
  const hi = new THREE.SphereGeometry(r * 0.15, 10, 8); const o = pos.clone().addScaledVector(nrm, r * 0.7).add(new THREE.Vector3(0, r * 0.3, r * 0.22)); hi.translate(o.x, o.y, o.z); buf.merge(hi, [3, 3, 3]);
}
const tube = (pts, r, n = 14, seg = 8, taper = 0.2) => { const c = new THREE.CatmullRomCurve3(pts.map((a) => new THREE.Vector3(...a))), g = new THREE.TubeGeometry(c, n, r, seg), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = Math.floor(i / (seg + 1)) / n, q = c.getPointAt(k), f = lerp(1, taper, k); p.setXYZ(i, q.x + (p.getX(i) - q.x) * f, q.y + (p.getY(i) - q.y) * f, q.z + (p.getZ(i) - q.z) * f); } g.computeVertexNormals(); return g; };

function buildGeo(sp) {
  const L = sp.len, body = new Buf(), fin = new Buf(), eye = new Buf();
  if (sp.type === 'manta') return buildManta(sp, body, fin, eye);
  if (sp.type === 'chest') return buildChest(sp, body, fin, eye);
  const top = curve(sp.top), bot = curve(sp.bot), wid = curve(sp.wid), pw = sp.box ?? 1;
  const Z = (t) => L * (0.5 - t), sg = (v) => Math.sign(v) * Math.pow(Math.abs(v), pw);
  const surf = (t, a) => { const s = Math.sin(a), c = Math.cos(a); return [sg(s) * wid(t) * L, sg(c) * (c > 0 ? top(t) : bot(t)) * L + (c < 0 && top(t) < 0 ? 0 : 0), Z(t)]; };
  const N = sp.seg ?? 84, M = 36;
  body.solid(N, M, (i, j) => { const t = lerp(i, (1 - Math.cos(Math.PI * i)) / 2, 0.75), p = surf(t, j * TAU), hw = sp.hammer; if (hw) { const k = sstep(0, 0.012, t) * sstep(0.105, 0.06, t); p[0] *= 1 + k * hw; p[1] *= 1 - k * 0.3; p[2] -= k * Math.pow(Math.abs(p[0]) / L / 0.16, 2) * L * 0.03; } return [...p, t, j]; });
  const fc = (o) => [c3(o.c ?? sp.fin[0]), c3(o.e ?? o.c ?? sp.fin[1] ?? sp.fin[0])];
  const vfin = (o, up) => { // 背鰭・臀鰭
    const [t0, t1] = o.t, hh = curve(o.h), cc = fc(o), prof = up ? top : bot, sw = o.sw ?? 0.6; fin.grid(o.n ?? 30, 7, (s, r) => { const t = lerp(t0, t1, s), H = hh(s) * L, y0 = prof(t) * L * 0.86; const jag = o.jag ? 1 - o.jag * Math.abs(Math.sin(s * Math.PI * (o.jn ?? 9))) * r : 1; const y = y0 + H * r * jag; return [Math.sin(s * 9 + r * 2) * 0.004 * L * r, up ? y : -y, Z(t) - sw * H * r * r - sw * 0.4 * H * r, s * (o.rays ?? 1), r, mx(cc[0], cc[1], sstep(0.25, 1, r)), 0]; }); };
  (sp.dorsal ?? []).forEach((o) => vfin(o, true)); (sp.anal ?? []).forEach((o) => vfin(o, false));
  if (sp.tail) { const o = sp.tail, cc = fc(o), sp0 = o.span * L, ln = o.len * L, t0 = o.t ?? 0.965, y0 = top(t0) * L * 0.8, z0 = Z(t0); const sh = { fork: (y) => 0.38 + 0.62 * Math.pow(y, 1.5), lun: (y) => 0.2 + 0.85 * Math.pow(y, 1.8), round: (y) => Math.sqrt(Math.max(0.02, 1 - y * y * 0.8)), flat: (y) => 0.9 + 0.1 * y }[o.k];
    fin.grid(34, 10, (s, r) => { const y = s * 2 - 1, ay = Math.abs(y), up = y > 0 ? o.up ?? 1 : 1, len = ln * sh(ay) * (y > 0 ? 1 + (up - 1) * ay : 1); const rr = Math.pow(r, 0.9); return [Math.sin(y * 6 + r * 3) * 0.004 * L * r, lerp(y * y0, y * sp0 * up, Math.pow(rr, o.k === 'lun' ? 0.75 : 0.85)), z0 - len * rr * lerp(0.75, 1, r), s, r, mx(cc[0], cc[1], sstep(0.35, 1, r)), 0]; }); }
  (sp.pect ?? []).forEach((o) => { const cc = fc(o), a0 = o.a ?? 1.9, l = o.l * L, ch = o.c0 * L; for (const sd of [-1, 1]) { const dn = o.down ?? 0.45, sw = o.sw ?? 0.8, pa = surf(o.t, a0);
    fin.grid(16, 8, (s, r) => { const e = o.pt ? 1 - Math.pow(s, 1.4) * 0.72 : Math.sin(Math.PI * Math.pow(s, 0.7) * 0.86 + 0.42), c = lerp(1, o.pt ? 0.25 : 1.25, r), k = r * l * Math.max(0.08, e); return [sd * (pa[0] * 0.9 + k * Math.cos(dn)), pa[1] - k * Math.sin(dn) + Math.sin(r * 2.4) * l * 0.06, pa[2] - (s - 0.5) * ch * c - sw * k, s, r, mx(cc[0], cc[1], sstep(0.2, 1, r)), k * (o.flap ?? 0.35)]; }); } });
  if (sp.eye) { const [t, h, r, out] = sp.eye; for (const sd of [-1, 1]) { const a = Math.acos(h), p = surf(t, a); if (sp.hammer) { p[0] = L * 0.147; p[2] -= L * 0.026; } eyeAt(eye, new THREE.Vector3(sd * (p[0] - r * L * (out ?? 0.45)), p[1], p[2]), new THREE.Vector3(sd, sp.hammer ? 0 : h * 0.35, 0.3).normalize(), r * L, sp); } }
  if (sp.jaw) { // 開いた口と牙
    const { t, w, h, y, n = 13, len = 0.02, d = 0.05, front } = sp.jaw, bt = bot(t), cy = front ? y : -bt * 0.8, W = w * L, D = d * L;
    const g = new THREE.SphereGeometry(1, 28, 16); g.scale(W, h * L, D); g.rotateX(front ? 0.32 : 0.12); g.translate(0, cy * L, Z(t)); eye.merge(g, [0.22, 0.015, 0.03]);
    const jy = front ? 0 : cy - h * 1.05; if (!front) { const q = new THREE.SphereGeometry(1, 30, 18), p = q.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * W * 1.1, p.getY(i) * h * L * (p.getY(i) > 0 ? 0.3 : 0.85), p.getZ(i) * D * 1.05 - (p.getZ(i) < 0 ? 0.05 * L * -p.getZ(i) : 0)); q.rotateX(0.2); q.translate(0, jy * L, Z(t) - 0.004 * L); q.computeVertexNormals(); body.merge(q, [1, 1, 1], 0, [0.12, 0.5]); }
    for (const u of [1, -1]) for (let k = 0; k < n; k++) { const a = lerp(-1.3, 1.3, k / (n - 1)), tl = len * L * (0.75 + 0.35 * Math.cos(a * 1.1) + (k % 2) * 0.18) * (front || u > 0 ? 1 : 0.8), c = new THREE.ConeGeometry(tl * 0.36, tl, 6); c.scale(1, 1, 0.55); if (u > 0) c.rotateX(Math.PI); c.rotateY(a); const ry = front ? y + u * (h * 0.88 * Math.cos(a * 0.55)) - u * tl / L * 0.35 : u > 0 ? -bt * (0.62 + 0.24 * Math.cos(a)) - tl / L * 0.42 : jy + h * 0.1 + tl / L * 0.4 - Math.cos(a) * 0.2 * d; c.translate(Math.sin(a) * W * 0.95, ry * L, Z(t) + Math.cos(a) * D * 0.94 + (front ? u * h * L * 0.25 : 0)); eye.merge(c, [1.0, 0.98, 0.9]); } }
  if (sp.bill) { const g = tube([[0, sp.bill.y * L, Z(0.03)], [0, sp.bill.y * L, L * 0.5 + sp.bill.l * L * 0.5], [0, (sp.bill.y + 0.004) * L, L * 0.5 + sp.bill.l * L]], sp.bill.r * L, 16, 10, 0.1); body.merge(g, [1, 1, 1], 0, [0.03, 0.12]); }
  if (sp.lure) { const g = tube([[0, top(0.12) * L * 0.95, Z(0.12)], [0, top(0.12) * L + 0.2 * L, Z(0.03)], [0, top(0.12) * L + 0.2 * L, Z(-0.12)], [0, top(0.12) * L + 0.08 * L, Z(-0.2)]], 0.011 * L, 22, 8, 0.6); eye.merge(g, [0.25, 0.16, 0.16]); const s = new THREE.SphereGeometry(0.042 * L, 18, 14); s.translate(0, top(0.12) * L + 0.07 * L, Z(-0.2)); eye.merge(s, [4, 7, 5]); }
  if (sp.tent) { const r0 = 0.03 * L; for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU, lg = k === 2 || k === 7, l = (lg ? 0.85 : 0.44) * L, ca = Math.cos(a), sa = Math.sin(a), o = 0.055 * L, pts = []; for (let i = 0; i <= 6; i++) { const s = i / 6, sp2 = o * (1 + Math.sin(s * 2.6) * 1.8) ; pts.push([ca * sp2 + Math.sin(s * 5 + k) * 0.018 * L * s, sa * sp2 + Math.cos(s * 4 + k * 2) * 0.018 * L * s, Z(0.97) - s * l]); } body.merge(tube(pts, lg ? r0 * 0.55 : r0, 26, 8, lg ? 0.55 : 0.12), [1, 1, 1], 0, [0.8, 0.1 + (k % 3) * 0.05]); if (lg) { const e = pts[6], s = new THREE.SphereGeometry(r0 * 1.1, 12, 8); s.scale(0.7, 0.5, 2.2); s.translate(e[0], e[1], e[2]); body.merge(s, [1, 1, 1], 0, [0.8, 0.12]); } }
    const wc = fc({}); for (const sd of [-1, 1]) fin.grid(20, 8, (s, r) => { const t = lerp(0.02, 0.36, s), w = Math.sin(Math.PI * Math.pow(s, 0.75)) * 0.17 * L * r; return [sd * (wid(t) * L * 0.8 + w), Math.sin(s * 8 + r) * 0.01 * L * r, Z(t) - w * 0.25, s, r, mx(wc[0], wc[1], r), w * 0.5]; }); }
  (sp.spikes ?? []).forEach((o) => { for (let k = 0; k < o.n; k++) { const t = lerp(o.t[0], o.t[1], k / (o.n - 1)), l = o.l * L * (0.65 + 0.35 * Math.sin((k / (o.n - 1)) * Math.PI)) * (k % 2 ? 0.8 : 1), g = new THREE.ConeGeometry(o.r * L, l, 5); g.translate(0, l * 0.36, 0); g.rotateX(-(o.lean ?? 0.45)); g.rotateZ((k % 3 - 1) * 0.22); g.translate(0, top(t) * L * 0.92, Z(t)); eye.merge(g.toNonIndexed(), o.c[k % o.c.length]); } });
  if (sp.dragon) dragonHead(L, body, fin, eye, top, Z);
  return { body: body.geo(), fin: fin.geo(), eye: eye.geo(), L, H: Math.max(...sp.top.map((a) => a[1])) * L };
}

function dragonHead(L, body, fin, eye, top, Z) {
  const u = L * 0.062, z0 = Z(0.0), head = [[1, 1, 1], 0, [0.05, 0.02]];
  const loft = (prof, y0, col) => { const n = 26, m = 22, b = new Buf(); b.solid(n, m, (i, j) => { const [w, h, y] = prof(i), a = j * TAU, s = Math.sin(a), c = Math.cos(a); return [Math.sign(s) * Math.pow(Math.abs(s), 0.8) * w * u, (y + Math.sign(c) * Math.pow(Math.abs(c), 0.8) * h + y0) * u, z0 + (-0.9 + i * 4.1) * u]; }); body.merge(b.geo(), col, 0, [0.06, 0.2]); };
  const W = curve([[0, 0.9], [0.18, 1.25], [0.42, 0.95], [0.7, 0.72], [0.9, 0.78], [1, 0.02]]), H = curve([[0, 0.9], [0.2, 0.95], [0.42, 0.55], [0.7, 0.36], [0.9, 0.42], [1, 0.02]]), Hy = curve([[0, 0.15], [0.3, 0.35], [0.55, 0.3], [1, 0.36]]);
  loft((i) => [W(i), H(i), Hy(i)], 0.1, [1, 1, 1]);
  const Jw = curve([[0, 0.8], [0.3, 0.85], [0.85, 0.55], [1, 0.02]]), Jh = curve([[0, 0.4], [0.4, 0.24], [0.9, 0.2], [1, 0.02]]); loft((i) => [Jw(i), Jh(i), -0.55 - Math.pow(i, 1.2) * 0.85], 0, [0.9, 0.9, 0.85]);
  const m = new THREE.SphereGeometry(u, 18, 12); m.scale(0.72, 0.42, 1.35); m.rotateX(0.18); m.translate(0, -0.28 * u, z0 + 1.0 * u); eye.merge(m, [0.4, 0.02, 0.03]);
  for (const sd of [-1, 1]) {
    for (let k = 0; k < 7; k++) { const c = new THREE.ConeGeometry(0.09 * u, (k === 6 ? 0.62 : 0.34) * u, 6); c.rotateX(Math.PI); c.translate(sd * (0.72 - k * 0.02) * u, -0.02 * u, z0 + (0.6 + k * 0.34) * u); eye.merge(c, [1, 0.97, 0.85]); const d = new THREE.ConeGeometry(0.08 * u, 0.3 * u, 6); d.translate(sd * (0.62 - k * 0.03) * u, (-0.62 - k * 0.09) * u, z0 + (0.6 + k * 0.3) * u); eye.merge(d, [1, 0.97, 0.85]); }
    eye.merge(tube([[sd * 0.5 * u, 1.05 * u, z0], [sd * 0.95 * u, 2.1 * u, z0 - 0.9 * u], [sd * 1.25 * u, 2.8 * u, z0 - 2.4 * u], [sd * 1.1 * u, 3.7 * u, z0 - 3.2 * u]], 0.21 * u, 20, 8, 0.12), [1, 0.82, 0.42]);
    eye.merge(tube([[sd * 1.0 * u, 2.2 * u, z0 - 1.1 * u], [sd * 1.6 * u, 2.9 * u, z0 - 0.9 * u], [sd * 1.9 * u, 3.4 * u, z0 - 1.3 * u]], 0.13 * u, 12, 7, 0.15), [1, 0.82, 0.42]);
    eye.merge(tube([[sd * 0.6 * u, 0.35 * u, z0 + 2.9 * u], [sd * 1.8 * u, 0.7 * u, z0 + 2.9 * u], [sd * 2.7 * u, 0.1 * u, z0 + 0.8 * u], [sd * 3.0 * u, 0.9 * u, z0 - 1.6 * u], [sd * 2.5 * u, 0.4 * u, z0 - 3.8 * u]], 0.075 * u, 40, 6, 0.2), [1.0, 0.85, 0.4]);
    eyeAt(eye, new THREE.Vector3(sd * 0.92 * u, 0.88 * u, z0 + 0.45 * u), new THREE.Vector3(sd, 0.25, 0.45).normalize(), 0.3 * u, { iris: 0xffc21a, eyeDark: true });
    const br = new THREE.SphereGeometry(0.34 * u, 12, 8); br.scale(0.8, 0.4, 1.4); br.rotateX(-0.25); br.translate(sd * 0.85 * u, 1.18 * u, z0 + 0.45 * u); body.merge(br, [1, 1, 1], 0, [0.06, 0.14]);
    const no = new THREE.SphereGeometry(0.2 * u, 10, 8); no.translate(sd * 0.42 * u, 0.78 * u, z0 + 2.75 * u); body.merge(no, [1, 1, 1], 0, [0.06, 0.14]);
    for (let q = 0; q < 5; q++) fin.grid(5, 10, (s, r) => { const a = -0.5 + q * 0.5, l = (2.6 - Math.abs(q - 1.5) * 0.35) * u; return [sd * (0.9 * u + Math.cos(a) * l * r * 0.55), 0.3 * u + Math.sin(a) * l * r * 0.8 + Math.sin(r * 5 + q) * 0.12 * u, z0 - 0.5 * u - l * r * 0.8 + (s - 0.5) * 0.85 * u * (1 - r * 0.92), s * 0.3, r, mx([0.95, 0.5, 0.1], [1, 0.92, 0.5], r), r * 0.1 * u]; });
    for (const [t, f] of [[0.22, 1], [0.62, -1]]) { const z = Z(t), y = -0.5 * u; body.merge(tube([[sd * 0.7 * u, y, z], [sd * 1.8 * u, y - 0.6 * u, z - 0.5 * u], [sd * 2.0 * u, y - 1.6 * u, z + 0.3 * u]], 0.38 * u, 14, 9, 0.55), [1, 1, 1], 0, [0.4, 0.2]); for (let k = 0; k < 4; k++) { const a = -0.9 + k * 0.6; eye.merge(tube([[sd * 2.0 * u, y - 1.55 * u, z + 0.3 * u], [sd * (2.0 + Math.sin(a) * 0.5) * u, y - 1.75 * u, z + (0.3 + Math.cos(a) * 0.6) * u], [sd * (2.0 + Math.sin(a) * 0.75) * u, y - 2.25 * u, z + (0.3 + Math.cos(a) * 0.85) * u]], 0.13 * u, 9, 6, 0.1), [1, 0.85, 0.45]); } }
  }
}

function buildManta(sp, body, fin, eye) {
  const L = sp.len, S = L * 0.92, N = 64, M = 30; // S: 半翼幅
  const lead = curve([[0, 0.4], [0.18, 0.36], [0.5, 0.24], [0.8, 0.02], [1, -0.24]]), tr = curve([[0, -0.44], [0.12, -0.36], [0.4, -0.2], [0.75, -0.2], [1, -0.26]]), th = curve([[0, 0.12], [0.16, 0.09], [0.45, 0.04], [1, 0.004]]);
  body.solid(N, M, (i, j) => { const u = i * 2 - 1, au = Math.abs(u), a = j * TAU, c = Math.cos(a), s = Math.sin(a), ld = lead(au) * L, tl = tr(au) * L, k = (1 - c) / 2, z = lerp(ld, tl, k); const f = Math.pow(Math.sin(Math.PI * Math.pow(k, 0.62)), 0.8) || 0; const y = Math.sign(s) * f * th(au) * L * (s > 0 ? 1 : 0.7) - au * au * 0.05 * L; return [u * S, y, z, 0.5 + z / L * 0.95, (s >= 0 ? 0.25 : 0.75) + u * 0.24, [1, 1, 1], 0]; });
  for (const sd of [-1, 1]) { fin.grid(8, 10, (s, r) => [sd * (0.15 - r * 0.02) * L + (s - 0.5) * 0.02 * L, -0.02 * L - r * 0.05 * L + (s - 0.5) * 0.09 * L * (1 - r * 0.4), 0.33 * L + r * 0.2 * L, s, r, c3(sp.fin[0]), 0]); eyeAt(eye, new THREE.Vector3(sd * 0.185 * L, 0.0, 0.335 * L), new THREE.Vector3(sd, 0.1, 0.4).normalize(), 0.022 * L, { iris: sp.iris ?? 0x888888, eyeDark: true }); }
  const m = new THREE.SphereGeometry(1, 20, 12); m.scale(0.125 * L, 0.03 * L, 0.03 * L); m.translate(0, -0.012 * L, 0.372 * L); eye.merge(m, [0.03, 0.03, 0.05]);
  body.merge(tube([[0, 0.02 * L, -0.4 * L], [0, 0.02 * L, -0.8 * L], [0, 0.05 * L, -1.2 * L]], 0.02 * L, 26, 8, 0.12), [1, 1, 1], 0, [0.12, 0.25]);
  fin.grid(8, 5, (s, r) => [0, 0.05 * L + r * 0.06 * L * Math.sin(Math.PI * s * 0.9 + 0.2), -0.36 * L - s * 0.1 * L - r * 0.05 * L, s, r, c3(sp.fin[0]), 0]);
  return { body: body.geo(), fin: fin.geo(), eye: eye.geo(), L, H: L * 0.2 };
}
function buildChest(sp, body, fin, eye) {
  const L = sp.len, w = L * 0.95, d = L * 0.62, h = L * 0.42, wd = (x, y, z) => { const v = 0.7 + noise(x * 5, y * 14 + z * 3) * 0.5; return [0.5 * v, 0.24 * v, 0.1 * v]; }, au = [1, 0.7, 0.2];
  const b = new THREE.BoxGeometry(w, h, d, 14, 6, 10); eye.merge(b, wd);
  const lid = new THREE.CylinderGeometry(d / 2, d / 2, w, 30, 10, false, 0, Math.PI); lid.rotateZ(Math.PI / 2); lid.rotateX(0); { const p = lid.attributes.position; let mn = 9; for (let i = 0; i < p.count; i++) mn = Math.min(mn, p.getY(i)); if (mn < -0.01) lid.rotateX(Math.PI); } lid.translate(0, h / 2 + 0.02 * L, 0); eye.merge(lid, wd);
  const G = []; const bx = (a, bb, c, x, y, z) => { const g = new THREE.BoxGeometry(a, bb, c); g.translate(x, y, z); G.push(g); };
  for (const x of [-0.31, 0, 0.31]) { bx(0.08 * L, h * 1.04, d * 1.05, x * L, 0, 0); const t = new THREE.TorusGeometry(d / 2 + 0.005 * L, 0.04 * L, 8, 26, Math.PI); t.rotateY(Math.PI / 2); t.translate(x * L, h / 2 + 0.02 * L, 0); G.push(t); }
  bx(w * 1.03, 0.06 * L, d * 1.05, 0, h / 2, 0); bx(w * 1.03, 0.06 * L, d * 1.05, 0, -h / 2, 0); bx(0.17 * L, 0.19 * L, 0.05 * L, 0, h / 2 - 0.03 * L, d / 2 + 0.03 * L);
  for (const g of G) body.merge(g, au, 0, [0.5, 0.5]);
  const gm = [[1, 0.1, 0.2], [0.1, 0.8, 1], [0.2, 1, 0.4]]; gm.forEach((c, k) => { const g = new THREE.OctahedronGeometry(0.055 * L); g.translate((k - 1) * 0.22 * L, h / 2 + d / 2 - 0.0 * L, 0.17 * L); eye.merge(g, c); });
  fin.v(0, 0, 0); fin.v(0, 0, 0); fin.v(0, 0, 0); fin.i.push(0, 1, 2);
  return { body: body.geo(), fin: fin.geo(), eye: eye.geo(), L: L * 0.9, H: L * 0.4 };
}

const cache = new Map();
export function proto(id, gold = false) {
  const k = id + (gold ? '*' : ''); if (cache.has(k)) return cache.get(k);
  const sp = SPECIES[id], geo = cache.get(id)?.geo ?? buildGeo(sp), tex = bake(id, gold); const r = { sp, geo, tex }; cache.set(k, r); return r;
}

function swim(mat, U, key) {
  mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, U);
    s.vertexShader = `attribute float aFlap;uniform float uPh,uAmp,uWv,uLn,uWing,uTurn;
      float bx(float z){float k=smoothstep(.42,-.5,z);return sin(uPh+z*uWv)*uAmp*uLn*(.05+k*k)+uTurn*uLn*z*z*sign(-z)*.9;}
      ` + s.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      float zn=position.z/uLn;if(uWing<.001){float sl=(bx(zn+.01)-bx(zn-.01))/(.02*uLn);objectNormal.z-=sl*objectNormal.x;objectNormal=normalize(objectNormal);}
      else{float ax=abs(position.x)/uLn;float sw=(sin(uPh-(ax+.01)*2.6)*pow(ax+.01,1.5)-sin(uPh-ax*2.6)*pow(ax,1.5))/.01*uWing;objectNormal.x-=sw*sign(position.x)*objectNormal.y;objectNormal=normalize(objectNormal);}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      float zb=position.z/uLn;if(uWing<.001)transformed.x+=bx(zb);else{float aw=abs(position.x)/uLn;transformed.y+=sin(uPh-aw*2.6)*pow(aw,1.5)*uWing*uLn;}
      transformed.y+=sin(uPh*.7+position.z)*aFlap;`); };
  mat.customProgramCacheKey = () => 'swim' + key; return mat;
}

export function makeFish(id, gold = false) {
  const { sp, geo, tex } = proto(id, gold), chest = sp.type === 'chest';
  const U = { uPh: { value: Math.random() * 9 }, uAmp: { value: sp.amp ?? 0.1 }, uWv: { value: sp.wv ?? 5 }, uLn: { value: geo.L }, uWing: { value: sp.type === 'manta' ? 0.34 : 0 }, uTurn: { value: 0 } };
  if (chest) U.uAmp.value = 0;
  const metal = gold ? 0.85 : chest ? 0.45 : sp.metal ?? 0.12;
  const bm = swim(new THREE.MeshPhysicalMaterial({ map: chest ? null : tex.map, vertexColors: true, bumpMap: chest ? null : tex.bump, bumpScale: 1.6, metalness: metal, roughness: gold ? 0.26 : chest ? 0.3 : sp.rough ?? 0.38, clearcoat: gold ? 1 : 0.55, clearcoatRoughness: 0.22, emissive: tex.emi ? 0xffffff : gold ? 0xffa020 : chest ? 0xc06a00 : 0xffffff, emissiveMap: chest ? null : tex.emi || tex.map, emissiveIntensity: tex.emi ? 2.4 : 0.22 }), U, 'b');
  const fm = swim(new THREE.MeshPhysicalMaterial({ map: getFinTex(), vertexColors: true, side: THREE.DoubleSide, metalness: gold ? 0.7 : 0.05, roughness: 0.42, clearcoat: 0.3, color: gold ? 0xffb52e : 0xffffff, emissive: sp.glow && !gold ? new THREE.Color(...sp.glow) : gold ? 0x3a2000 : 0, emissiveIntensity: sp.glow ? 0.22 : 0.5 }), U, 'f');
  const em = swim(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: chest ? 0.6 : 0.3, metalness: 0, clearcoat: chest ? 0.2 : 0.6, emissive: 0xffffff, emissiveIntensity: 0 }), U, 'e');
  const g = new THREE.Group(); for (const [a, m] of [[geo.body, bm], [geo.fin, fm], [geo.eye, em]]) { const q = new THREE.Mesh(a, m); q.castShadow = true; q.frustumCulled = false; g.add(q); }
  g.userData = { U, mats: [bm, fm, em], sp, gold, L: geo.L, H: geo.H };
  g.userData.dispose = () => [bm, fm, em].forEach((m) => m.dispose());
  return g;
}
