// האי כולו: פונקציית גובה אחת שממנה נגזרים כל האזורים, הנוף הרחוק והמפה.
// ציר x מזרחה, ציר z דרומה. היחידות במטרים.
import * as THREE from '../../vendor/three.min.js';
import { fbm2, ridged2, noise2, smooth, lerp, clamp } from '../core/math.js';
import { N as RELIEF_N, SIZE, Q, DATA } from './relief.js';

export const ZONES = {
  beach: { name: 'חוף הגלים', origin: [40, 1070], y: 0, r: 260 },
  mountain: { name: 'הר השלג', origin: [-240, -420], y: 486, r: 420 },
  park: { name: 'הפארק העירוני', origin: [860, 90], y: 16, r: 210 },
  arena: { name: 'מתחם הספורט', origin: [-880, 330], y: 14, r: 210 },
};
export const MOUNT_RECT = [-256, -320, 320, 704]; // השטח שאזור ההר בונה בעצמו

export const coast = (x, z) => {
  const a = Math.atan2(z, x);
  return 1330 + 150 * noise2(Math.cos(a) * 2.1 + 5, Math.sin(a) * 2.1) + 60 * noise2(Math.cos(a) * 6 + 9, Math.sin(a) * 6);
};

// תבליט מוכן מראש (tools/relief.mjs): רכסים שנחפרו בשחיקת נחלים. הפענוח קורה פעם אחת
let R = null;
function relief() {
  if (R) return R;
  const W = RELIEF_N + 1;
  const bin = atob(DATA);
  const cur = new Int32Array(W * W);
  R = new Float32Array(W * W);
  let p = 0;
  for (let q = 0; q < W * W; q++) {
    let d = 0;
    let sh = 0;
    let c;
    do {
      c = bin.charCodeAt(p++);
      d |= (c & 127) << sh;
      sh += 7;
    } while (c > 127);
    const i = q % W;
    const a = i ? cur[q - 1] : 0;
    const b = q >= W ? cur[q - W] : 0;
    cur[q] = (d & 1 ? -(d + 1) / 2 : d / 2) + (i && q >= W ? a + b - cur[q - W - 1] : i ? a : b);
    R[q] = cur[q] * Q;
  }
  return R;
}
const cub = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
export function baseHeight(x, z) {
  const H = relief();
  const W = RELIEF_N + 1;
  const k = RELIEF_N / SIZE;
  const u = clamp((x + SIZE / 2) * k, 1, RELIEF_N - 2.001);
  const v = clamp((z + SIZE / 2) * k, 1, RELIEF_N - 2.001);
  const i = Math.floor(u);
  const j = Math.floor(v);
  const fu = u - i;
  const fv = v - j;
  if (fu < 1e-6 && fv < 1e-6) return H[j * W + i];
  const row = (q) => cub(H[q - 1], H[q], H[q + 1], H[q + 2], fu);
  const q = j * W + i;
  return cub(row(q - W), row(q), row(q + W), row(q + 2 * W), fv);
}
// כמה השטח שייך לתבליט הטבעי (1) ולא לאזור ההר (0), לפי מרחק משולי המלבן שלו
export function mountEdge(x, z) {
  const [x0, z0, x1, z1] = MOUNT_RECT;
  if (x <= x0 || x >= x1 || z <= z0 || z >= z1) return 1;
  return Math.max(smooth(x0 + 104, x0 + 6, x), smooth(x1 - 104, x1 - 6, x), smooth(z0 + 46, z0 + 4, z), smooth(z1 - 42, z1 - 3, z));
}

const cityMask = (x, z) => smooth(520, 250, Math.hypot(x - 870, (z - 60) * 1.1));

export function islandHeight(x, z) {
  let h = baseHeight(x, z);
  // רמת העיר והפארק
  const c = cityMask(x, z);
  if (c > 0) h = lerp(h, ZONES.park.y, c);
  const a = ZONES.arena;
  const ka = smooth(380, 190, Math.hypot(x - a.origin[0], z - a.origin[1]));
  if (ka > 0) h = lerp(h, a.y, ka);
  // מפרץ החוף: מדרון חול עדין אל הים
  const b = ZONES.beach;
  const bx = x - b.origin[0];
  const bz = z - b.origin[1];
  const kb = smooth(520, 300, Math.hypot(bx, bz * 1.15 + 40));
  if (kb > 0) h = lerp(h, beachProfile(bx, bz), kb);
  // אזור ההר, חוץ משוליו
  const m = ZONES.mountain;
  const k = mountEdge(x - m.origin[0], z - m.origin[1]);
  if (k < 1) h = lerp(m.y + mountainShape(x - m.origin[0], z - m.origin[1]), h, k);
  return h;
}

// חתך החוף: z חיובי הוא הים. קו המים בערך ב-z = 0
export function beachProfile(x, z) {
  const curve = x * x * 0.00062; // מפרץ קמור: הקצוות נכנסים לים
  const s = z + curve - 6 * Math.sin(x * 0.011 + 1);
  let h;
  if (s > 0) h = -s * 0.052 - Math.pow(Math.max(0, s - 60) / 100, 2) * 2.2;
  else if (s > -46) h = -s * 0.062;
  else h = 2.85 + smooth(-46, -120, s) * 5.5 + (s < -120 ? (-120 - s) * 0.085 : 0);
  const dune = smooth(-52, -70, s) * smooth(-150, -90, s);
  h += dune * (1.9 * noise2(x * 0.035, z * 0.05) + 1.1);
  if (s < 0) h += fbm2(x * 0.045, z * 0.045, 3) * 0.55 * smooth(0, -20, s);
  // ראשי צוק סלעיים בקצות המפרץ
  const ax = Math.abs(x + 15);
  const head = smooth(182, 262, ax);
  if (head > 0) h = lerp(h, 13 + ridged2(x * 0.021, z * 0.021, 4) * 21 - smooth(30, 175, z) * 46 - 2, head * smooth(210, 70, z));
  return Math.max(h, -26);
}

// ---- ההר: כל הגבהים ביחס לרמה העליונה. z חיובי הוא במורד ----
export const RUN = { z0: 34, len: 590, slope: 0.312 };
const A1 = 0.074;
const F1 = 0.0216;
const P1 = 0.9;
const A2 = 0.042;
const F2 = 0.0513;
const P2 = 2.2;
// הגובה לאורך המסלולים, d מטרים מקצה הרמה
export function runY(d) {
  if (d <= 0) return 0;
  const e = Math.max(0, d - RUN.len + 6);
  const f = e > 0 ? e - 34 * (1 - Math.exp(-e / 34)) : 0;
  const q = d - f;
  const u = q - 13 * (1 - Math.exp(-q / 13));
  return -(RUN.slope * u - (A1 / F1) * (Math.cos(F1 * u + P1) - Math.cos(P1)) - (A2 / F2) * (Math.cos(F2 * u + P2) - Math.cos(P2))) - f * 0.03;
}
export function mountainShape(x, z) {
  let h = runY(z - RUN.z0);
  const ax = Math.abs(x);
  // קרקע טבעית מחוץ למסלולים
  const wild = smooth(58, 96, ax) * smooth(-34, 30, z) + smooth(-40, -70, z);
  if (wild > 0) h += wild * (fbm2(x * 0.017, z * 0.017, 4) * 5.4 + noise2(x * 0.07, z * 0.07) * 0.5);
  if (x < -58) {
    // ממערב: גדה מיוערת שעולה מעל המסלול, ואחריה ואדי
    const k = smooth(-58, -132, x);
    h += k * (13 + 16 * ridged2(x * 0.011 + 4, z * 0.011, 4)) * smooth(-10, 70, z) - Math.pow(Math.max(0, -x - 150) / 60, 1.5) * 14;
  } else if (x > 66) h -= (x - 66) * 0.075 * smooth(-10, 60, z) + Math.pow(Math.max(0, x - 196) / 60, 1.5) * 16;
  // הפסגה
  if (z < -26) {
    const r = Math.hypot((x - 14) * 0.8, z + 232);
    const up = clamp(1 - r / 206);
    const w = 1 - Math.hypot((x + 118) * 0.9, z + 196) / 150;
    const t = smooth(-26, -92, z);
    const rd = ridged2(x * 0.0125 + 2.2, z * 0.0125 + 8, 5);
    h += Math.pow(up, 1.34) * 224 + Math.pow(clamp(w), 1.2) * 96 + t * (rd * 46 - 8) * smooth(0, 0.3, Math.max(up, w));
    h -= smooth(-250, -420, z) * 60;
  }
  return h;
}

const PAL = {
  sand: new THREE.Color('#c9ad7c'), grass: new THREE.Color('#5d7433'), forest: new THREE.Color('#2c4322'), rock: new THREE.Color('#7b7268'), snow: new THREE.Color('#eef3f8'), sea: new THREE.Color('#1c5a68'), city: new THREE.Color('#8a8a84'), scrub: new THREE.Color('#8a8a4c'),
};
// מה מכסה את הקרקע: יער, שלג וסלע, כל אחד בין 0 ל-1. slope הוא 1 פחות רכיב y של הנורמל
export function landCover(x, z, h, slope, out) {
  const n = fbm2(x * 0.012, z * 0.012, 4);
  const [mx, mz] = ZONES.mountain.origin;
  const ux = x - mx;
  const uz = z - mz;
  const run = smooth(74, 50, Math.abs(ux + 1 + 9 * noise2(uz * 0.012, 4))) * smooth(-48, -16, uz) * smooth(712, 640, uz);
  const flat = Math.max(cityMask(x, z), smooth(300, 205, Math.hypot(x - ZONES.arena.origin[0], z - ZONES.arena.origin[1])), smooth(330, 250, Math.hypot(x - ZONES.beach.origin[0], z - ZONES.beach.origin[1] + 30)));
  const f = fbm2(x * 0.0075 + 40, z * 0.0075, 3) * 1.1 + 0.2 + fbm2(x * 0.024, z * 0.024 + 9, 2) * 0.5;
  out.forest = (1 - run) * smooth(-0.12, 0.3, f) * smooth(7, 30, h) * smooth(470, 380, h + n * 90) * smooth(0.5, 0.36, slope) * (1 - flat);
  out.snow = Math.max(run, smooth(300, 400, h + n * 80) * smooth(0.6, 0.3, slope));
  out.rock = (1 - run) * Math.max(smooth(0.24, 0.42, slope), smooth(330, 420, h + n * 60) * 0.6);
  out.n = n;
  out.city = cityMask(x, z);
  return out;
}
const cover = {};
// צבע הקרקע בלי יער, סלע ושלג
export function groundColor(x, z, h, n, city, out) {
  out.copy(PAL.grass).lerp(PAL.scrub, smooth(-0.1, 0.35, n) * 0.55);
  out.lerp(PAL.sand, smooth(5.5, 2.5, h));
  if (city > 0.1) out.lerp(PAL.city, city * 0.45 * smooth(-0.2, 0.2, noise2(x * 0.02, z * 0.02)));
  if (h < 0) out.lerp(PAL.sea, smooth(0, -6, h));
  return out;
}
export function islandColor(x, z, h, slope, out = new THREE.Color()) {
  const c = landCover(x, z, h, slope, cover);
  groundColor(x, z, h, c.n, c.city, out);
  return out.lerp(PAL.rock, c.rock).lerp(PAL.forest, c.forest).lerp(PAL.snow, c.snow);
}

// מפת האי: תמונה מוצללת שנוצרת מאותה פונקציית גובה
export function drawMap(canvas) {
  const S = canvas.width;
  const x = canvas.getContext('2d');
  const img = x.createImageData(S, S);
  const c = new THREE.Color();
  const k = 3000 / S;
  const f = (i, j) => islandHeight((i - S / 2) * k, (j - S / 2) * k);
  let prev = null;
  for (let j = 0; j < S; j++) {
    const cur = new Float32Array(S + 1);
    for (let i = 0; i <= S; i++) cur[i] = f(i, j);
    for (let i = 0; i < S; i++) {
      const h = cur[i];
      const p = (j * S + i) * 4;
      const X = (i - S / 2) * k;
      const Zz = (j - S / 2) * k;
      if (h > 0) {
        const dx = (cur[i + 1] - h) / k;
        const dz = ((prev ? prev[i] : h) - h) / k;
        const l = Math.hypot(dx, 1, dz);
        islandColor(X, Zz, h, 1 - 1 / l, c);
        const sh = clamp(0.62 + ((-dx * -0.6 + 0.55 + dz * -0.5) / l) * 0.75, 0.35, 1.5);
        c.multiplyScalar(sh);
        c.convertLinearToSRGB();
        img.data[p] = clamp(c.r) * 255;
        img.data[p + 1] = clamp(c.g) * 255;
        img.data[p + 2] = clamp(c.b) * 255;
        img.data[p + 3] = 255;
      } else {
        const t = smooth(-22, 0, h);
        img.data[p] = lerp(12, 96, t);
        img.data[p + 1] = lerp(74, 178, t);
        img.data[p + 2] = lerp(94, 180, t);
        img.data[p + 3] = 255;
      }
    }
    prev = cur;
  }
  x.putImageData(img, 0, 0);
}
export const mapPoint = (key) => {
  const [x, z] = ZONES[key].origin;
  return [50 + (x / 3000) * 100, 50 + (z / 3000) * 100];
};
