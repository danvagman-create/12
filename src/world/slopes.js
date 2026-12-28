// גאומטריית ההר: מסלול הסנובורד עם קפיצות ומעקות, מסלול הסלאלום ושביל האופניים.
// אותה פונקציית גובה בונה את הרשת ומשמשת את הפיזיקה.
import * as THREE from '../../vendor/three.min.js';
import { mountainShape, mountEdge, baseHeight, runY, RUN, ZONES } from './island.js';
import { clamp, lerp, smooth, noise2, rng } from '../core/math.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export { RUN };
export const zOf = (d) => RUN.z0 + d;
const slopeAt = (d) => (runY(d - 0.5) - runY(d + 0.5));

// ---- סנובורד ----
export const PB = { x: -36, hw: 17.5 };
// lip: שפת המקפצה, L: אורך העלייה, up: שיפוע היציאה מעל האופק, gap: אורך השולחן, land: אורך הנחיתה, u: היסט צידי, w: חצי רוחב
export const KICKS = [
  { lip: 74, L: 8, up: 0.1, gap: 7, land: 15, u: 0, w: 5.5 },
  { lip: 186, L: 9, up: 0.16, gap: 9.5, land: 19, u: 5.5, w: 4.6 },
  { lip: 186, L: 7, up: 0.06, gap: 6, land: 15, u: -7, w: 4 },
  { lip: 304, L: 9.5, up: 0.19, gap: 11, land: 21, u: -4.5, w: 4.8 },
  { lip: 304, L: 7, up: 0.08, gap: 6.5, land: 16, u: 7.5, w: 4 },
  { lip: 432, L: 10, up: 0.21, gap: 12, land: 22, u: 4, w: 4.8 },
  { lip: 520, L: 11, up: 0.24, gap: 14, land: 25, u: -2, w: 6 },
].map((k) => {
  const h = ((k.up + slopeAt(k.lip)) * k.L) / 2;
  return { ...k, h, t: h * 0.82, s0: k.lip - k.L, s2: k.lip + k.gap, s3: k.lip + k.gap + k.land };
});
function kickH(d, u) {
  let h = 0;
  for (const k of KICKS) {
    if (d < k.s0 || d > k.s3) continue;
    const a = Math.abs(u - k.u);
    if (a > k.w + 1.8) continue;
    let y;
    if (d <= k.lip) y = k.h * Math.pow((d - k.s0) / k.L, 2);
    else if (d < k.s2) y = lerp(k.h, k.t, smooth(0, 0.55, d - k.lip));
    else {
      const t = (d - k.s2) / (k.s3 - k.s2);
      y = k.t * (1 - smooth(-0.12, 1, t));
    }
    h = Math.max(h, y * smooth(k.w + 1.8, k.w, a));
  }
  return h;
}
// מעקות וקופסאות: d0 עד d1, היסט u, גובה מעל השלג
const RB = [
  { d0: 122, d1: 134, u: 6, h: 0.42, kind: 'box' }, { d0: 122, d1: 133, u: -5, h: 0.5, kind: 'rail' },
  { d0: 240, d1: 256, u: -6, h: 0.5, kind: 'rail' }, { d0: 242, d1: 254, u: 5, h: 0.42, kind: 'box' },
  { d0: 372, d1: 392, u: 1.5, h: 0.52, kind: 'rail' }, { d0: 376, d1: 388, u: -8, h: 0.42, kind: 'box' }, { d0: 470, d1: 484, u: 8, h: 0.5, kind: 'rail' },
];
const entry = (d, u) => {
  // רמפה קטנה לפני כל מעקה
  let h = 0;
  for (const r of RB) {
    const t = (d - (r.d0 - 4.6)) / 4.1;
    if (t <= 0 || t > 1 || Math.abs(u - r.u) > 1.9) continue;
    h = Math.max(h, (r.h + 0.1) * Math.pow(t, 1.35) * smooth(1.9, 1.2, Math.abs(u - r.u)));
  }
  return h;
};
// בולי עץ וסלעים על המסלול: היסט u, חצי אורך hl (לרוחב) או רדיוס r, גובה h
export const BLOCKS = [
  { d: 152, u: -8.5, hl: 3.4, h: 0.55, kind: 'log', ry: 0.12 }, { d: 160, u: 9.5, hl: 3, h: 0.5, kind: 'log', ry: -0.2 }, { d: 272, u: 3, hl: 3.6, h: 0.6, kind: 'log', ry: 0.06 },
  { d: 346, u: -3, r: 1.0, h: 1.0, kind: 'rock' }, { d: 352, u: 8, r: 1.3, h: 1.3, kind: 'rock' }, { d: 358, u: -10.5, r: 1.2, h: 1.2, kind: 'rock' }, { d: 408, u: -6, hl: 3.4, h: 0.6, kind: 'log', ry: -0.1 }, { d: 492, u: -9, r: 1.2, h: 1.2, kind: 'rock' },
];

// ---- סקי ----
export const PS = { x: 34, hw: 18.5 };
export const GATES = (() => {
  const g = [];
  const r = rng(41);
  let d = 34;
  let side = 1;
  let i = 0;
  while (d < 556) {
    const wide = i % 9 === 6;
    const off = (wide ? 5.4 : 3.5) + r.range(-0.4, 0.5);
    const mid = 3.6 * Math.sin(d * 0.017 + 0.6);
    const x = PS.x + mid + side * off;
    // הקורה הפנימית היא נקודת הפנייה, והחיצונית מסמנת את השער
    g.push({ d, x, side, out: x + side * 4.8, red: i % 2 === 0, i });
    d += (wide ? 24 : 19.8) + r.range(-0.8, 1);
    side = -side;
    i++;
  }
  return g;
})();

// ---- שביל אופני הרים ----
const CP = [
  [84, 12], [88, 40], [108, 62], [134, 76], [147, 97], [134, 118], [109, 127], [97, 145], [106, 168], [127, 188], [148, 207], [169, 228], [181, 250], [167, 271], [140, 277], [113, 285], [99, 303], [112, 323], [138, 331], [163, 341], [173, 361],
  [158, 381], [131, 389], [106, 401], [95, 421], [103, 447], [113, 474], [124, 502], [141, 524], [162, 541], [169, 563], [154, 585], [130, 595], [112, 611], [106, 634], [106, 656],
];
export const TR = (() => {
  const c = new THREE.CatmullRomCurve3(CP.map(([x, z]) => V(x, 0, z)), false, 'centripetal');
  const L = c.getLength();
  const N = Math.round(L);
  c.arcLengthDivisions = 2400;
  c.updateArcLengths();
  const pts = c.getSpacedPoints(N);
  const st = L / N;
  const n = pts.length;
  const base = pts.map((p) => mountainShape(p.x, p.z));
  // החלקת הפרופיל לאורך השביל
  let y = base.slice();
  for (let k = 0; k < 5; k++) {
    const w = 9;
    const q = new Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0;
      let c2 = 0;
      for (let j = -w; j <= w; j++) {
        const a = i + j;
        if (a < 0) s += y[0] - (y[1] - y[0]) * a * 0;
        else if (a >= n) s += y[n - 1];
        else s += y[a];
        c2++;
      }
      q[i] = s / c2;
    }
    y = q;
  }
  const k = new Array(n).fill(0);
  for (let i = 3; i < n - 3; i++) {
    const a = pts[i - 3];
    const b = pts[i];
    const d = pts[i + 3];
    const h1 = Math.atan2(b.x - a.x, b.z - a.z);
    const h2 = Math.atan2(d.x - b.x, d.z - b.z);
    let q = h2 - h1;
    if (q > Math.PI) q -= 2 * Math.PI;
    if (q < -Math.PI) q += 2 * Math.PI;
    k[i] = q / (3 * st); // חיובי: פנייה לכיוון x+ (שמאלה)
  }
  const ks = k.map((_, i) => {
    let s = 0;
    for (let j = -4; j <= 4; j++) s += k[clamp(i + j, 0, n - 1)];
    return s / 9;
  });
  return { pts, y, k: ks, n, st, len: L };
})();
// קפיצות, גלים ודרופים לאורך השביל. s במטרים מתחילתו
export const FEATS = (() => {
  const near = (x, z) => {
    let b = 0;
    let bd = 1e9;
    TR.pts.forEach((p, i) => {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) {
        bd = d;
        b = i;
      }
    });
    return b * TR.st;
  };
  const jl = near(106, 168);
  const rg = near(98, 430);
  const fin = near(141, 524);
  return {
    // קפיצות: שפה, אורך עלייה, גובה, שולחן, נחיתה
    jumps: [{ s: jl + 12, L: 4.6, h: 0.95, gap: 5, land: 8 }, { s: jl + 40, L: 5, h: 1.15, gap: 6, land: 9 }, { s: jl + 70, L: 5.4, h: 1.3, gap: 7, land: 10 }, { s: near(162, 341) - 17, L: 4, h: 0.7, gap: 4, land: 6 }, { s: fin - 13, L: 5.4, h: 1.25, gap: 6.5, land: 11 }],
    rolls: [{ s: near(108, 62) - 22, n: 3, l: 6.4, h: 0.32 }, { s: near(140, 277) - 8, n: 4, l: 5.8, h: 0.28 }, { s: near(131, 389) - 6, n: 3, l: 6, h: 0.3 }, { s: near(130, 595) - 9, n: 4, l: 5.6, h: 0.3 }],
    rocks: [rg + 4, rg + 44],
    drops: [{ s: rg + 52, h: 0.8 }],
  };
})();
function featH(s) {
  let h = 0;
  for (const j of FEATS.jumps) {
    const q = s - j.s;
    if (q < -j.L || q > j.gap + j.land) continue;
    if (q <= 0) h += j.h * Math.pow(1 + q / j.L, 1.75);
    else if (q < j.gap) h += lerp(j.h, j.h * 0.8, smooth(0, 0.9, q));
    else {
      const t = (q - j.gap) / j.land;
      h += j.h * 0.8 * (1 - smooth(0, 1, t));
    }
  }
  for (const r of FEATS.rolls) {
    const q = (s - r.s) / r.l;
    if (q > 0 && q < r.n) h += r.h * (0.5 - 0.5 * Math.cos(q * 6.2832));
  }
  for (const d of FEATS.drops) {
    const q = s - d.s;
    if (q > -7 && q <= 0) h += d.h * smooth(-7, -1.5, q);
    else if (q > 0 && q < 0.4) h += d.h * (1 - q / 0.4);
  }
  return h;
}
// רשת חיפוש לנקודה הקרובה על השביל
const CELL = 8;
const BIN = new Map();
TR.pts.forEach((p, i) => {
  if (i === TR.n - 1) return;
  for (let dx = -1; dx <= 1; dx++)
    for (let dz = -1; dz <= 1; dz++) {
      const k = (Math.floor(p.x / CELL) + dx) * 4096 + Math.floor(p.z / CELL) + dz;
      if (!BIN.has(k)) BIN.set(k, []);
      BIN.get(k).push(i);
    }
});
const _tr = { s: 0, o: 0, d: 99, y: 0, k: 0 };
// s: מרחק לאורך השביל, o: היסט (חיובי לכיוון שמאל), y: גובה הפרופיל, k: עקמומיות
export function trailAt(x, z, out = _tr) {
  const list = BIN.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL));
  if (!list) return null;
  let bd = 1e9;
  let bi = 0;
  let bt = 0;
  let bo = 0;
  for (const i of list) {
    const a = TR.pts[i];
    const b = TR.pts[i + 1];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const l2 = ex * ex + ez * ez;
    const t = clamp(((x - a.x) * ex + (z - a.z) * ez) / l2);
    const px = x - a.x - ex * t;
    const pz = z - a.z - ez * t;
    const d = px * px + pz * pz;
    if (d < bd) {
      bd = d;
      bi = i;
      bt = t;
      bo = (px * ez - pz * ex) / Math.sqrt(l2);
    }
  }
  out.d = Math.sqrt(bd);
  out.o = Math.sign(bo || 1) * out.d;
  out.s = (bi + bt) * TR.st;
  out.y = lerp(TR.y[bi], TR.y[bi + 1], bt);
  out.k = lerp(TR.k[bi], TR.k[bi + 1], bt);
  out.i = bi;
  return out;
}
export const TW = 1.25; // חצי רוחב הרכיבה
function trailH(x, z, h) {
  const t = trailAt(x, z);
  if (!t || t.d > 7) return h;
  const a = t.d;
  let y = t.y + featH(t.s) * smooth(3.4, 1.9, a);
  // קיר משופע בצד החיצוני של הפנייה
  const bk = clamp(Math.abs(t.k) * 11 - 0.12);
  const o = -t.o * Math.sign(t.k || 1); // חיובי: צד חיצוני
  if (bk > 0) y += bk * (o > 0 ? 0.11 * o + 0.82 * Math.pow(smooth(0.2, 3.1, o), 1.4) : 0.13 * o * smooth(3, 0, -o));
  y += 0.16 * smooth(0.9, 2.1, a) * (1 - bk);
  const [r0, r1] = FEATS.rocks;
  if (t.s > r0 && t.s < r1) y += (Math.max(0, noise2(x * 1.15, z * 1.15)) * 0.2 + noise2(x * 2.6, z * 2.6) * 0.04) * smooth(r0, r0 + 4, t.s) * smooth(r1, r1 - 4, t.s);
  return lerp(y, h, smooth(bk > 0.2 && o > 0 ? 3.1 : 2.0, 6.4, a));
}

const MO = ZONES.mountain.origin;
// גובה מלא של ההר
export function mountH(x, z) {
  let h = mountainShape(x, z);
  if (z > RUN.z0 && x < 0 && x > PB.x - PB.hw - 6) {
    const d = z - RUN.z0;
    const u = x - PB.x;
    h += Math.max(kickH(d, u), entry(d, u));
  }
  if (x > 74) h = trailH(x, z, h);
  // בשוליים השטח עובר אל התבליט של שאר האי
  const k = mountEdge(x, z);
  if (k > 0) h = lerp(h, baseHeight(x + MO[0], z + MO[1]) - ZONES.mountain.y, k);
  return h;
}

export const RAILS_B = RB.map((r) => {
  const x = PB.x + r.u;
  const z0 = zOf(r.d0);
  const z1 = zOf(r.d1);
  const a = V(x, mountH(x, z0) + r.h, z0);
  const b = V(x, mountH(x, z1) + r.h, z1);
  const len = a.distanceTo(b);
  return { ...r, a, b, len, dir: b.clone().sub(a).normalize(), r: r.kind === 'box' ? 0.2 : 0.045 };
});
