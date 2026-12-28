// שלד: מיקומי מפרקים בתנוחת מנוחה (זרועות ב-42 מעלות) ומשקלי עור.
import { DEG, clamp } from '../core/math.js';

const A = 42 * DEG;
export const ARM_DIR = [Math.sin(A), -Math.cos(A), 0]; // זרוע שמאל (x חיובי). ימין היא מראה
const at = (p, d, l) => [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l];

const shoulder = [0.176, 1.432, -0.012];
const elbow = at(shoulder, ARM_DIR, 0.285);
const wrist = at(elbow, ARM_DIR, 0.255);
const knuckle = at(wrist, ARM_DIR, 0.092);
const finger2 = at(wrist, ARM_DIR, 0.132);

export const J = {
  hips: [0, 0.965, 0], spine: [0, 1.075, -0.004], chest: [0, 1.235, -0.01], neck: [0, 1.49, -0.02], head: [0, 1.575, -0.008],
  clav: [0.035, 1.44, -0.01], arm: shoulder, fore: elbow, hand: wrist, fin: knuckle, fin2: finger2,
  thigh: [0.092, 0.92, 0], shin: [0.102, 0.5, 0.006], foot: [0.108, 0.085, -0.018], toe: [0.111, 0.022, 0.092],
};

// סדר העצמות ושמות. L = צד שמאל של הדמות (x חיובי כשהיא פונה ל-z חיובי)
export const BONES = [
  ['hips', null, 'hips'], ['spine', 'hips', 'spine'], ['chest', 'spine', 'chest'], ['neck', 'chest', 'neck'], ['head', 'neck', 'head'],
  ...['L', 'R'].flatMap((s) => [
    ['clav' + s, 'chest', 'clav'], ['arm' + s, 'clav' + s, 'arm'], ['fore' + s, 'arm' + s, 'fore'], ['hand' + s, 'fore' + s, 'hand'],
    ['fin' + s, 'hand' + s, 'fin'], ['finb' + s, 'fin' + s, 'fin2'],
    ['thigh' + s, 'hips', 'thigh'], ['shin' + s, 'thigh' + s, 'shin'], ['foot' + s, 'shin' + s, 'foot'], ['toe' + s, 'foot' + s, 'toe'],
  ]),
];
export const BI = Object.fromEntries(BONES.map((b, i) => [b[0], i]));
export const PARENT = BONES.map((b) => (b[1] ? BI[b[1]] : -1));
export const REST = BONES.map(([n, , k]) => {
  const p = J[k];
  return n.endsWith('R') && n !== 'hipsR' ? [-p[0], p[1], p[2]] : [p[0], p[1], p[2]];
});

export const LEN = {
  arm: 0.285, fore: 0.255, thigh: Math.hypot(0.01, 0.42, 0.006), shin: Math.hypot(0.006, 0.415, 0.024), ankle: 0.085,
};

const S = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const dot = (x, y, z, p, n) => (x - p[0]) * n[0] + (y - p[1]) * n[1] + (z - p[2]) * n[2];
const SHN = (() => {
  const v = [ARM_DIR[0] + 0.55, ARM_DIR[1] * 0.45, 0];
  const l = Math.hypot(...v);
  return v.map((c) => c / l);
})();

// משקלי עור לפי מישורי מפרקים. מחזיר [עצם, משקל, ...] עד ארבעה זוגות
export function skinWeights(x, y, z, region = null) {
  const s = x >= 0 ? 'L' : 'R';
  const ax = Math.abs(x);
  const w = [];
  const add = (b, v) => v > 0.002 && w.push([BI[b], v]);
  if (region === 'head') return [[BI.head, 1]];
  // קו מפריד בין הזרוע לגו: עובר בבית השחי, באמצע הזווית ביניהם
  const pit = (ax - 0.15) * 0.934 + (y - 1.33) * 0.358;
  const isArm = region !== 'torso' && pit > 0.03 && ax > 0.24;
  // רגל
  if (region === 'drape' && !isArm && y < 1.0) {
    // חולצה רפויה: הגב נשאר עם האגן, והשוליים הקדמיים מתרוממים עם הירכיים
    const f = S(-0.06, 0.05, z);
    const th = S(-0.075, 0.09, (ax - J.thigh[0]) * 0.32 + (J.thigh[1] - y) * 0.95 + 0.012) * (0.2 + 0.75 * f);
    const l = S(-0.08, 0.08, x);
    const sp = S(1.0, 1.13, y);
    add('hips', (1 - th) * (1 - sp));
    add('spine', (1 - th) * sp);
    add('thighL', th * l);
    add('thighR', th * (1 - l));
  } else if (!isArm && y < 0.985 && region !== 'torso') {
    const side = S(-0.012, 0.018, ax); // הפרדה בין הרגליים
    const nx = 0.32;
    const ny = -0.95;
    const th = S(-0.075, 0.07, (ax - J.thigh[0]) * nx + (y - J.thigh[1]) * ny + 0.012) * (0.5 + 0.5 * side);
    const kn = S(-0.055, 0.05, J.shin[1] - y);
    const an = y < 0.16 ? S(-0.03, 0.035, J.foot[1] + 0.012 - y + Math.max(0, z - 0.02) * 0.9) : 0;
    const to = an > 0 ? S(-0.022, 0.022, z - J.toe[2]) : 0;
    add('hips', 1 - th);
    add('thigh' + s, th * (1 - kn));
    add('shin' + s, th * kn * (1 - an));
    add('foot' + s, th * kn * an * (1 - to));
    add('toe' + s, th * kn * an * to);
  } else {
    const sh = region === 'torso' ? 0 : isArm ? Math.max(S(-0.05, 0.052, dot(ax, y, z, J.arm, SHN)), 0.001) : S(-0.05, 0.052, dot(ax, y, z, J.arm, SHN)) * S(-0.022, 0.026, pit);
    if (sh > 0) {
      const el = S(-0.042, 0.042, dot(ax, y, z, J.fore, ARM_DIR));
      const wr = S(-0.02, 0.028, dot(ax, y, z, J.hand, ARM_DIR));
      // האגודל נשאר עם כף היד
      const thumb = z > 0.0455 + J.hand[2];
      const f1 = thumb ? 0 : S(-0.009, 0.011, dot(ax, y, z, J.fin, ARM_DIR));
      const f2 = thumb ? 0 : S(-0.008, 0.01, dot(ax, y, z, J.fin2, ARM_DIR));
      add('arm' + s, sh * (1 - el));
      add('fore' + s, sh * el * (1 - wr));
      add('hand' + s, sh * wr * (1 - f1));
      add('fin' + s, sh * wr * f1 * (1 - f2));
      add('finb' + s, sh * wr * f1 * f2);
    }
    const r = 1 - sh;
    if (r > 0.002) {
      const hd = S(1.535, 1.6, y + (z > 0.01 ? (z - 0.01) * 0.6 : 0));
      const nk = S(1.445, 1.515, y);
      const ch = S(1.15, 1.3, y);
      const sp = S(1.0, 1.13, y);
      const cl = S(0.045, 0.14, ax) * S(1.33, 1.43, y) * (1 - nk) * 0.85;
      add('head', r * hd);
      add('neck', r * (1 - hd) * nk);
      add('clav' + s, r * (1 - hd) * (1 - nk) * cl);
      add('chest', r * (1 - hd) * (1 - nk) * (1 - cl) * ch);
      add('spine', r * (1 - hd) * (1 - nk) * (1 - cl) * (1 - ch) * sp);
      add('hips', r * (1 - hd) * (1 - nk) * (1 - cl) * (1 - ch) * (1 - sp));
    }
  }
  w.sort((a, b) => b[1] - a[1]);
  w.length = Math.min(w.length, 4);
  const t = w.reduce((q, c) => q + c[1], 0) || 1;
  for (const c of w) c[1] /= t;
  return w;
}
