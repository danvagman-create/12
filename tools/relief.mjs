// יוצר את תבליט האי: שלד של רכסים, ואחריו שחיקת נחלים. הפלט הוא src/world/relief.js
// הרצה: node tools/relief.mjs [קובץ גובה גולמי לתצוגה]
import { writeFileSync } from 'fs';
import { ZONES, mountainShape, mountEdge, coast, beachProfile } from '../src/world/island.js';

const N = 450;
const SIZE = 3600;
const DX = SIZE / N;
const W = N + 1;
const sm = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

// ---- רעש סימפלקס ----
const P = new Uint8Array(512);
{
  let s = 90210;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
}
const GR = Array.from({ length: 16 }, (_, i) => [Math.cos((i / 16) * 6.2832), Math.sin((i / 16) * 6.2832)]);
function simplex(x, y) {
  const s = (x + y) * 0.3660254;
  const i = Math.floor(x + s);
  const j = Math.floor(y + s);
  const t = (i + j) * 0.21132487;
  const x0 = x - i + t;
  const y0 = y - j + t;
  const a = x0 > y0 ? 1 : 0;
  const pts = [[x0, y0, 0, 0], [x0 - a + 0.21132487, y0 - 1 + a + 0.21132487, a, 1 - a], [x0 - 1 + 0.42264973, y0 - 1 + 0.42264973, 1, 1]];
  let n = 0;
  for (const [u, v, di, dj] of pts) {
    const k = 0.5 - u * u - v * v;
    if (k > 0) {
      const g = GR[P[((i + di) & 255) + P[(j + dj) & 255]] & 15];
      n += k * k * k * k * (g[0] * u + g[1] * v);
    }
  }
  return n * 70;
}
const fbm = (x, y, o) => {
  let a = 0.5;
  let s = 0;
  for (let i = 0; i < o; i++) {
    s += a * simplex(x, y);
    x = x * 2.03 + 11.7;
    y = y * 2.03 + 5.3;
    a *= 0.5;
  }
  return s;
};

// ---- שלד הרכסים: [שיפוע הצלע, חצי רוחב הגב, ואז [x, z, גובה]...] ----
const RIDGES = [
  [0.66, 176, [-208, -400, 490], [-208, 200, 306]],
  [0.72, 0, [-226, -652, 705], [-205, -820, 560], [-130, -1000, 385], [-160, -1180, 170], [-190, -1330, 20]],
  [0.74, 0, [-226, -652, 705], [-400, -745, 560], [-570, -800, 515], [-760, -880, 335], [-960, -960, 150], [-1090, -1010, 40]],
  [0.8, 0, [-480, -720, 510], [-640, -570, 420], [-800, -505, 400], [-950, -420, 255], [-1130, -330, 90]],
  [0.74, 0, [-226, -652, 705], [-60, -705, 565], [120, -690, 430], [300, -645, 500], [450, -600, 405], [640, -645, 255], [860, -560, 120], [1010, -450, 50]],
  [0.66, 0, [300, -645, 500], [350, -470, 330], [300, -300, 190], [360, -180, 100]],
  [0.62, 0, [-240, 284, 296], [-205, 400, 205], [-120, 520, 130], [-50, 650, 78]],
  [0.8, 0, [-496, -60, 345], [-590, 30, 215], [-640, 90, 110]],
  [0.74, 0, [-496, -420, 430], [-620, -330, 300], [-760, -230, 190], [-900, -120, 95]],
  [0.72, 0, [80, -210, 330], [210, -165, 225], [390, -70, 110]],
  [0.7, 0, [80, 90, 285], [190, 190, 175], [300, 320, 88]],
  [0.7, 0, [-130, -1000, 385], [80, -1080, 230], [260, -1160, 90]],
  [0.7, 0, [-570, -800, 515], [-620, -980, 320], [-560, -1140, 140]],
];
function ridge(x, z) {
  let h = -1e9;
  for (const [sl, hw, ...p] of RIDGES)
    for (let i = 1; i < p.length; i++) {
      const [ax, az, ah] = p[i - 1];
      const [bx, bz, bh] = p[i];
      const ux = bx - ax;
      const uz = bz - az;
      const t = Math.min(1, Math.max(0, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz)));
      const d = Math.hypot(x - ax - ux * t, z - az - uz * t);
      h = Math.max(h, mix(ah, bh, t) - sl * Math.max(0, d - hw));
    }
  return h;
}
function start(x, z) {
  const d = Math.hypot(x * 0.95, z * 1.12);
  const inland = (coast(x, z) - d) / 1000;
  if (inland <= 0) return -46 * sm(0, 0.3, -inland);
  let h = 26 * sm(0, 0.16, inland) + 30 * sm(0.1, 0.6, inland);
  h += (fbm(x * 0.0024 + 3, z * 0.0024, 4) * 62 + 10) * sm(0.04, 0.4, inland);
  // עיוות התחום שובר את הקווים הישרים של השלד
  const wx = x + 74 * fbm(x * 0.0036 + 31, z * 0.0036, 3) + 18 * simplex(x * 0.013, z * 0.013 + 9);
  const wz = z + 74 * fbm(x * 0.0036, z * 0.0036 + 57, 3) + 18 * simplex(x * 0.013 + 23, z * 0.013);
  const r = ridge(wx, wz);
  const k = 30;
  const e = Math.max(k - Math.abs(h - r), 0) / k;
  h = Math.max(h, r) + (e * e * k) / 4;
  h += fbm(x * 0.0085 + 70, z * 0.0085, 5) * 58 * sm(60, 260, h);
  return Math.min(h, 26 + inland * 2600);
}

const H = new Float64Array(W * W);
const K = new Float32Array(W * W); // כמה הנחלים חופרים בכל תא
const fixed = new Uint8Array(W * W);
const at = (i, j) => j * W + i;
const pos = (i) => -SIZE / 2 + i * DX;
const [MX, MZ] = ZONES.mountain.origin;
for (let j = 0; j < W; j++)
  for (let i = 0; i < W; i++) {
    const x = pos(i);
    const z = pos(j);
    const q = at(i, j);
    let h = start(x, z);
    let k = 1;
    // אזורים ששומרים על צורתם
    const city = sm(520, 250, Math.hypot(x - 870, (z - 60) * 1.1));
    h = mix(h, ZONES.park.y, city);
    const ar = sm(380, 190, Math.hypot(x - ZONES.arena.origin[0], z - ZONES.arena.origin[1]));
    h = mix(h, ZONES.arena.y, ar);
    const bx = x - ZONES.beach.origin[0];
    const bz = z - ZONES.beach.origin[1];
    const be = sm(520, 300, Math.hypot(bx, bz * 1.15 + 40));
    if (be > 0) h = mix(h, beachProfile(bx, bz), be);
    k *= (1 - city) * (1 - ar) * (1 - be);
    const e = mountEdge(x - MX, z - MZ);
    if (e < 1) h = mix(ZONES.mountain.y + mountainShape(x - MX, z - MZ), h, e);
    if (e < 0.02) fixed[q] = 1;
    // ליד אזור ההר השחיקה מתחזקת בהדרגה, כדי שהשלוחה תרד אל הצלעות ולא תיחתך
    const ux = x - MX;
    const uz = z - MZ;
    const out = Math.hypot(Math.max(-152 - ux, 0, ux - 216), Math.max(-274 - uz, 0, uz - 662));
    k *= e * (0.25 + 0.75 * sm(3, 30, h)) * (0.06 + 0.94 * sm(10, 300, out));
    if (h < 0 || i === 0 || j === 0 || i === N || j === N) fixed[q] = 1;
    if (city > 0.98 || ar > 0.98 || be > 0.98) fixed[q] = 1;
    H[q] = h;
    K[q] = k * (0.7 + 0.6 * sm(-0.4, 0.4, simplex(x * 0.004 + 200, z * 0.004)));
  }

// ---- שחיקה: מילוי שקעים, כיווני זרימה, שטח ניקוז, וחפירה לפי עוצמת הנחל ----
const D8 = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
function flood() {
  const F = new Float64Array(W * W).fill(Infinity);
  const heap = [];
  const push = (q, h) => {
    let i = heap.length;
    heap.push([h, q]);
    while (i) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= h) break;
      heap[i] = heap[p];
      i = p;
    }
    heap[i] = [h, q];
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[c][0] >= last[0]) break;
        heap[i] = heap[c];
        i = c;
      }
      heap[i] = last;
    }
    return top;
  };
  const recv = new Int32Array(W * W).fill(-1);
  const order = [];
  for (let q = 0; q < W * W; q++) {
    const i = q % W;
    const j = (q / W) | 0;
    if (H[q] < 0 || i === 0 || j === 0 || i === N || j === N) {
      F[q] = H[q];
      push(q, H[q]);
    }
  }
  while (heap.length) {
    const [h, q] = pop();
    if (h > F[q]) continue;
    order.push(q);
    const i = q % W;
    const j = (q / W) | 0;
    for (const [a, b, l] of D8) {
      const I = i + a;
      const J = j + b;
      if (I < 0 || J < 0 || I > N || J > N) continue;
      const n = at(I, J);
      if (F[n] !== Infinity) continue;
      F[n] = Math.max(H[n], h + 1e-4 * l);
      push(n, F[n]);
    }
  }
  const len = new Float32Array(W * W).fill(1);
  for (const q of order) {
    const i = q % W;
    const j = (q / W) | 0;
    let best = 0;
    for (const [a, b, l] of D8) {
      const I = i + a;
      const J = j + b;
      if (I < 0 || J < 0 || I > N || J > N) continue;
      const n = at(I, J);
      const s = (F[q] - F[n]) / l;
      if (s > best) {
        best = s;
        recv[q] = n;
        len[q] = l;
      }
    }
  }
  return { F, recv, order, len };
}
const STEPS = 46;
const M = 0.46;
const KE = 0.0145;
let area;
for (let s = 0; s < STEPS; s++) {
  const { recv, order, len } = flood();
  area = new Float64Array(W * W).fill(DX * DX);
  for (let o = order.length - 1; o >= 0; o--) {
    const q = order[o];
    if (recv[q] >= 0) area[recv[q]] += area[q];
  }
  for (const q of order) {
    const r = recv[q];
    if (r < 0 || fixed[q]) continue;
    const f = (KE * K[q] * Math.pow(Math.min(area[q], 9e5), M)) / len[q];
    if (H[q] > H[r]) H[q] = (H[q] + f * H[r]) / (1 + f);
  }
  // זחילת קרקע, ומדרון מרבי שסלע מחזיק
  for (let it = 0; it < 2; it++) {
    const G = H.slice();
    for (let j = 1; j < N; j++)
      for (let i = 1; i < N; i++) {
        const q = at(i, j);
        if (fixed[q]) continue;
        const l = (H[q - 1] + H[q + 1] + H[q - W] + H[q + W]) / 4 - H[q];
        let d = l * 0.05 * K[q];
        for (const [a, b, c] of D8) {
          const n = at(i + a, j + b);
          const lim = 1.3 * DX * c;
          const e = H[n] - H[q];
          if (Math.abs(e) > lim) d += (e - Math.sign(e) * lim) * 0.11;
        }
        G[q] = H[q] + d;
      }
    H.set(G);
  }
}

// ---- קידוד: חיזוי מהשכנים, הפרש ברזולוציה של 10 ס״מ, אורך משתנה ----
const Q = 0.1;
const bytes = [];
const cur = new Int32Array(W * W);
for (let j = 0; j < W; j++)
  for (let i = 0; i < W; i++) {
    const q = at(i, j);
    const v = Math.round(H[q] / Q);
    cur[q] = v;
    const a = i ? cur[q - 1] : 0;
    const b = j ? cur[q - W] : 0;
    const c = i && j ? cur[q - W - 1] : 0;
    const pr = i && j ? Math.round(a + b - c) : i ? a : b;
    let d = v - pr;
    d = d >= 0 ? d * 2 : -d * 2 - 1;
    while (d > 127) {
      bytes.push((d & 127) | 128);
      d >>= 7;
    }
    bytes.push(d);
  }
const b64 = Buffer.from(bytes).toString('base64');
writeFileSync(new URL('../src/world/relief.js', import.meta.url), `// נוצר על ידי tools/relief.mjs: גובהי האי ברשת של ${W}×${W}, תא של ${DX} מטר. לא לערוך ביד\nexport const N = ${N};\nexport const SIZE = ${SIZE};\nexport const Q = ${Q};\nexport const DATA =\n  '${b64}';\n`);
if (process.argv[2]) writeFileSync(process.argv[2], Buffer.from(Float32Array.from(H).buffer));
let mx = 0;
for (const h of H) mx = Math.max(mx, h);
console.log(`${W}x${W}`, 'max', mx.toFixed(0), 'KB', (b64.length / 1024).toFixed(0));
