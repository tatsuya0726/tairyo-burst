// 魚の模様（色・凹凸・発光）を画素配列として計算する。重いので通常は Worker で並列に実行
import { clamp, lerp, sstep, noise, TAU } from './util.js';
import { SPECIES } from './species.js';
export const TW = 512, TH = 256;
const mx = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export function bakeData(id, gold) {
  const sp = SPECIES[id];
  const col = new Uint8Array(TW * TH * 4), bmp = new Uint8Array(TW * TH * 4), emi = sp.glow ? new Uint8Array(TW * TH * 4) : null;
  const sc = sp.scale ?? 1, wing = sp.type === 'manta';
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    const t = (x + 0.5) / TW, a = (y / TH) * TAU, h = Math.cos(a), i = (y * TW + x) * 4;
    let c = sp.pat(t, h, a) , b = 0.5;
    if (!wing) {
      if (sc > 0) { // 鱗
        const n = 46 * (sp.scaleN ?? 1), sx = t * n, row = Math.floor(sx), sy = (y / TH) * Math.round(n * 0.8) + (row % 2) * 0.5; const fx = sx - row, fy = sy - Math.floor(sy) - 0.5; const dd = Math.hypot(fx * 0.9, fy * 1.25), e = sstep(0.42, 0.62, dd), k = sc * sstep(0.2, 0.32, t);
        b = 0.5 + (0.32 * (1 - dd) - 0.3 * e) * k; const l = 1 + (0.1 * (1 - dd * 1.6) - e * 0.13) * k; c = [c[0] * l, c[1] * l, c[2] * l, c[3]];
      } else { b = 0.5 + (noise(t * 160, y * 0.9) - 0.5) * 0.22; }
      const g = sp.gill ?? 0.25; // えら
      if (sp.gills) { for (let q = 0; q < 5; q++) { const gx = g + q * 0.016, dl = Math.abs(t - gx - h * h * 0.012); if (h < 0.35 && h > -0.62) { const s = 1 - sstep(0.001, 0.0045, dl); b -= s * 0.5; c = [c[0] * (1 - s * 0.75), c[1] * (1 - s * 0.75), c[2] * (1 - s * 0.7), c[3]]; } } }
      else if (g > 0) { const dl = t - (g + 0.028 * (1 - h * h * 1.6)); const s = (1 - sstep(0.0, 0.012, Math.abs(dl))) * sstep(0.75, 0.5, Math.abs(h + 0.1)); b -= s * 0.45; c = [c[0] * (1 - s * 0.42), c[1] * (1 - s * 0.42), c[2] * (1 - s * 0.4), c[3]]; }
      if (sp.mouth) { const [mt, mh, md] = sp.mouth; const my = mh - (t / mt) * (md ?? 0.25); const s = (1 - sstep(0.02, 0.075, Math.abs(h - my))) * (1 - sstep(mt * 0.9, mt, t)); b -= s * 0.5; c = [c[0] * (1 - s * 0.85) + s * 0.03, c[1] * (1 - s * 0.9), c[2] * (1 - s * 0.88), c[3]]; }
    }
    if (gold) { const l = clamp(c[0] * 0.35 + c[1] * 0.5 + c[2] * 0.15); c = [...mx(mx([0.62, 0.3, 0.02], [1, 0.72, 0.16], sstep(0, 0.5, l)), [1, 0.94, 0.62], sstep(0.55, 1, l)), c[3]]; }
    const n = 1 + (noise(x * 0.11, y * 0.13) - 0.5) * 0.08;
    col[i] = clamp(c[0] * n) * 255; col[i + 1] = clamp(c[1] * n) * 255; col[i + 2] = clamp(c[2] * n) * 255; col[i + 3] = 255; bmp[i] = bmp[i + 1] = bmp[i + 2] = clamp(b) * 255; bmp[i + 3] = 255;
    if (emi) { const e = c[3] || 0, g = gold ? [1, 0.7, 0.2] : sp.glowC ? c : sp.glow; emi[i] = clamp(e * g[0]) * 255; emi[i + 1] = clamp(e * g[1]) * 255; emi[i + 2] = clamp(e * g[2]) * 255; emi[i + 3] = 255; }
  }
  return { col, bmp, emi };
}
