export const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const R = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
const h2 = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  return lerp(lerp(h2(xi, yi), h2(xi + 1, yi), fx), lerp(h2(xi, yi + 1), h2(xi + 1, yi + 1), fx), fy);
}
export const fbm = (x, y, o = 4) => { let s = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { s += a * noise(x, y); n += a; x = x * 2.03 + 17; y = y * 2.03 + 9; a *= 0.5; } return s / n; };
// 滑らかな1次元カーブ [[t,v],...]
export function curve(p) {
  return (t) => {
    if (t <= p[0][0]) return p[0][1];
    const n = p.length; if (t >= p[n - 1][0]) return p[n - 1][1];
    let i = 0; while (t > p[i + 1][0]) i++;
    const [x0, y0] = p[i], [x1, y1] = p[i + 1], h = x1 - x0, d = (y1 - y0) / h;
    const sl = (j) => { if (j <= 0) return (p[1][1] - p[0][1]) / (p[1][0] - p[0][0]); if (j >= n - 1) return (p[n - 1][1] - p[n - 2][1]) / (p[n - 1][0] - p[n - 2][0]); const a = (p[j][1] - p[j - 1][1]) / (p[j][0] - p[j - 1][0]), b = (p[j + 1][1] - p[j][1]) / (p[j + 1][0] - p[j][0]); return a * b <= 0 ? 0 : (2 * a * b) / (a + b); };
    const m0 = sl(i), m1 = sl(i + 1), s = (t - x0) / h, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * y0 + (s3 - 2 * s2 + s) * h * m0 + (-2 * s3 + 3 * s2) * y1 + (s3 - s2) * h * m1;
  };
}
