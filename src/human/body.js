// פיסול הדמות: גוף, פנים, שיער, בגדים וציוד. הכול נוצר בקוד מצורות יסוד.
import { sph, ell, cone, box, grow, carve, field, polygonize } from './sdf.js';
import { J, ARM_DIR, skinWeights } from './skeleton.js';
import { noise2, clamp, lerp, smooth, smax } from '../core/math.js';

// אינדקסים של חומרים בלוח הצבעים
export const M = { skin: 0, hair: 1, top: 2, topB: 3, bottom: 4, bottomB: 5, shoe: 6, sole: 7, eye: 8, gear: 9, gearB: 10, lens: 11, glove: 12, sock: 13, metal: 14, dark: 15 };

const D = ARM_DIR;
const PZ = [0, 0, 1];
const IN = [D[1], -D[0], 0]; // כיוון כף היד פנימה
const armR = [IN, D, PZ];
const along = (p, t, x = 0, z = 0) => [p[0] + D[0] * t + IN[0] * x, p[1] + D[1] * t + IN[1] * x, p[2] + z];

// ---- צורות הגוף, צד שמאל בלבד. הצד השני הוא מראה ----
function bodyShapes(b) {
  const f = b === 'B'; // מבנה גוף ב: כתפיים צרות יותר, אגן רחב יותר
  const sw = f ? 0.93 : 1;
  const torso = [
    ell([0, 1.285, -0.005], [0.15 * sw, 0.185, f ? 0.1 : 0.108], 0.04),
    ell([0, 1.372, -0.006], [0.148 * sw, 0.1, 0.092], 0.05),
    f ? ell([0.068, 1.315, 0.062], [0.066, 0.062, 0.056], 0.03) : ell([0.07, 1.345, 0.058], [0.082, 0.058, 0.04], 0.035),
    ell([0.095 * sw, 1.285, -0.045], [0.068, 0.135, 0.058], 0.05),
    cone([0.016, 1.518, -0.034], [0.148 * sw, 1.446, -0.022], 0.043, 0.036, 0.045),
    ell([0, 1.105, 0.002], [f ? 0.115 : 0.128, 0.15, f ? 0.082 : 0.09], 0.05),
    ell([0, 1.15, 0.043], [0.085, 0.15, 0.052], 0.04),
    ell([0, 0.985, -0.004], [f ? 0.166 : 0.155, 0.105, 0.105], 0.05),
    ell([f ? 0.103 : 0.095, 0.94, 0], [f ? 0.086 : 0.08, 0.1, 0.09], 0.05),
    ell([0.074, 0.932, f ? -0.063 : -0.056], [0.083, 0.086, f ? 0.076 : 0.069], 0.035),
  ];
  const am = f ? 0.88 : 1;
  const arm = [
    ell(along(J.arm, 0.012, 0, 0.001), [0.056 * am, 0.076, 0.058 * am], 0.035, armR),
    cone(J.arm, J.fore, 0.046 * am, 0.036 * am, 0.025),
    ell(along(J.arm, 0.155, 0, 0.013), [0.034 * am, 0.078, 0.036 * am], 0.02, armR),
    ell(along(J.arm, 0.125, 0, -0.017), [0.035 * am, 0.085, 0.034 * am], 0.02, armR),
    cone(J.fore, J.hand, 0.0365 * am, 0.0235 * am, 0.02),
    ell(along(J.fore, 0.07, 0, 0.003), [0.0365 * am, 0.078, 0.038 * am], 0.02, armR),
  ];
  const lg = f ? 1.0 : 1;
  const leg = [
    cone([0.092, 0.9, 0], [0.102, 0.5, 0.004], 0.083 * lg, 0.05, 0.03),
    ell([0.099, 0.72, 0.024], [0.062, 0.165, 0.056], 0.03),
    ell([0.097, 0.7, -0.03], [0.055, 0.15, 0.048], 0.03),
    ell([0.102, 0.497, 0.016], [0.044, 0.052, 0.042], 0.02),
    cone([0.102, 0.49, 0.002], [0.108, 0.09, -0.018], 0.045, 0.031, 0.025),
    ell([0.106, 0.375, -0.03], [0.047, 0.105, 0.047], 0.03),
  ];
  return { torso, arm, leg };
}

const handShapes = () => {
  const p = [box(along(J.hand, 0.05, 0.002), [0.0125, 0.047, 0.04], 0.012, 0.012, armR), cone(J.hand, along(J.hand, 0.03), 0.0235, 0.02, 0.02)];
  const fs = [[0.0295, 0.077, 0.0086], [0.0098, 0.087, 0.009], [-0.0098, 0.081, 0.0087], [-0.0285, 0.064, 0.0078]];
  for (const [z, l, r] of fs) {
    const a = along(J.hand, 0.088, 0.001, z);
    const m = along(J.hand, 0.088 + l * 0.5, 0.004, z * 1.03);
    const e = along(J.hand, 0.088 + l * 0.98, 0.014, z * 1.0);
    p.push(cone(a, m, r * 1.06, r, 0.004), cone(m, e, r, r * 0.84, 0.004));
  }
  const t0 = along(J.hand, 0.022, 0.008, 0.026);
  const t1 = along(J.hand, 0.058, 0.02, 0.052);
  const t2 = along(J.hand, 0.092, 0.027, 0.06);
  p.push(cone(t0, t1, 0.0145, 0.011, 0.012), cone(t1, t2, 0.011, 0.009, 0.004));
  return p;
};

const footShapes = () => [
  cone([0.108, 0.12, -0.02], [0.108, 0.055, -0.03], 0.031, 0.034, 0.02),
  ell([0.108, 0.036, -0.045], [0.032, 0.036, 0.034], 0.025),
  cone([0.108, 0.058, -0.005], [0.113, 0.024, 0.1], 0.034, 0.022, 0.03),
  ell([0.112, 0.022, 0.1], [0.045, 0.02, 0.05], 0.025),
  ...[[0.086, 0.158, 0.0135], [0.106, 0.162, 0.0095], [0.122, 0.154, 0.0088], [0.136, 0.143, 0.008], [0.149, 0.128, 0.0075]].map(([x, z, r]) => cone([x, 0.016, z - 0.035], [x, 0.0125, z], r, r * 0.95, 0.006)),
];

// ---- ראש ----
const headShapes = (b) => {
  const f = b === 'B';
  return [
    ell([0, 1.702, -0.012], [0.073, 0.095, 0.092], 0.02),
    ell([0, 1.665, 0.022], [0.064, 0.075, 0.066], 0.03),
    ell([0, 1.63, 0.028], [f ? 0.047 : 0.052, 0.05, 0.058], 0.03),
    ell([0, 1.594, 0.06], [f ? 0.018 : 0.023, 0.017, 0.02], 0.025),
    cone([0.05, 1.655, 0.0], [0.03, 1.603, 0.045], 0.022, 0.016, 0.03),
    ell([0.043, 1.653, 0.053], [0.024, 0.021, 0.022], 0.025),
    cone([0.012, 1.697, 0.078], [0.046, 1.7, 0.062], 0.011, 0.0105, 0.018),
    carve(sph([0.0315, 1.675, 0.094], 0.0165), 0.012),
    cone([0, 1.687, 0.082], [0, 1.652, 0.1], 0.0075, f ? 0.0098 : 0.0115, 0.012),
    ell([0.0105, 1.648, 0.09], [0.0078, 0.0065, 0.0098], 0.006),
    ell([0, 1.623, 0.078], [0.03, 0.022, 0.018], 0.018),
    ell([0, 1.6245, 0.0925], [0.021, f ? 0.0062 : 0.0052, 0.0085], 0.004),
    ell([0, 1.6145, 0.0905], [0.0185, f ? 0.0072 : 0.0062, 0.0088], 0.004),
    carve(cone([-0.02, 1.6195, 0.0985], [0.02, 1.6195, 0.0975], 0.0014, 0.0012), 0.0025),
    // עפעפיים סביב גלגל העין
    ell([0.0315, 1.6838, 0.0728], [0.0168, 0.0072, 0.0142], 0.004),
    ell([0.0315, 1.6655, 0.0725], [0.0155, 0.0052, 0.0128], 0.004),
    // אוזניים
    ell([0.0755, 1.668, -0.012], [0.0075, 0.03, 0.0175], 0.006, [[0.94, 0, 0.34], [0, 1, 0], [-0.34, 0, 0.94]]),
    carve(ell([0.0845, 1.67, -0.004], [0.0055, 0.018, 0.0088], 0.006), 0.006),
    // צוואר
    cone([0, 1.43, -0.034], [0, 1.6, -0.014], f ? 0.054 : 0.062, f ? 0.046 : 0.053, 0.03),
    cone([0.022, 1.455, 0.028], [0.058, 1.61, -0.018], 0.009, 0.011, 0.022),
  ];
};

const n3 = (x, y, z) => noise2(x + z * 0.71, y - z * 0.43) * 0.6 + noise2(y * 1.1 + 31.7, z * 1.3 + x * 0.6) * 0.4;
const armT = (x, y) => (Math.abs(x) - J.arm[0]) * D[0] + (y - J.arm[1]) * D[1]; // מרחק לאורך הזרוע מהכתף

// קפלי בד
const folds = (amp, scale = 1) => (d, x, y, z) => {
  if (Math.abs(d) > 0.03) return d;
  const w = n3(x * 7 * scale, y * 19 * scale + x * 9, z * 7 * scale) + 0.5 * n3(x * 15 * scale + 4, y * 31 * scale - x * 14, z * 13 * scale);
  return d - amp * w;
};

// שולי הצווארון: טבעת מלפנים, קו אופקי מאחור. אותה נוסחה בהצללה ב-character.js
const collarD = (x, y, z) => {
  const s = Math.hypot(x, (y - 1.49) * 0.9, z) - 0.0862;
  const b = Math.max(1.506 + x * x * 2.2 - y, Math.hypot(x, z + 0.02) - 0.105);
  return lerp(s, b, smooth(-0.005, -0.05, z));
};
const neckHole = cone([0, 1.565, -0.02], [0, 1.66, -0.012], 0.07, 0.066);

// בד שנופל מהחזה אל מעבר לאגן, בלי להיצמד לגוף.
// כל שורה: גובה, חצי רוחב, עומק הגב, עומק הבטן
const DRAPE = {
  A: [[0.82, 0.204, -0.158, 0.134], [0.97, 0.197, -0.15, 0.123], [1.12, 0.17, -0.116, 0.107], [1.3, 0.152, -0.112, 0.1]],
  B: [[0.82, 0.212, -0.17, 0.132], [0.97, 0.206, -0.162, 0.121], [1.12, 0.145, -0.103, 0.107], [1.3, 0.141, -0.104, 0.108]],
};
const drapeTube = (body, loose) => {
  // מעיל עבה נופל ישר יותר ולא מסמן מותניים
  const w = clamp((loose - 0.01) / 0.012);
  const K = (DRAPE[body] ?? DRAPE.A).map(([y, a, b, c], i) => (i === 2 ? [y, a + 0.028 * w, b - 0.022 * w, c + 0.006 * w] : i < 2 ? [y, a - 0.01 * w, b + 0.014 * w, c] : [y, a, b, c]));
  return {
    k: 0.06,
    d: (x, y, z) => {
      let i = 0;
      while (i < 2 && y > K[i + 1][0]) i++;
      const p = K[i];
      const q = K[i + 1];
      const t = smooth(p[0], q[0], y);
      const a = lerp(p[1], q[1], t) + loose;
      const zb = lerp(p[2], q[2], t) - loose;
      const zf = lerp(p[3], q[3], t) + loose;
      const b = (zf - zb) / 2;
      const r = ((Math.abs(x) / a) ** 2.8 + (Math.abs(z - (zf + zb) / 2) / b) ** 2.8) ** (1 / 2.8);
      return Math.max((r - 1) * Math.min(a, b), y - 1.3, 0.78 - y);
    },
  };
};

// ---- בגדים: כל חלק מוגדר לפי אורך, רוחב וצווארון ----
// אותן צורות ובאותו סדר כמו הגוף, מוגדלות ב-c: מעטפת במרחק אחיד מהעור
const skinOf = (S, c, arms = true) => [...S.torso, ...(arms ? S.arm : []), ...S.leg].map((p) => grow(p, c));
const shirt = (S, o, body) => {
  const loose = o.loose ?? 0.012;
  const drape = loose >= 0.009;
  const list = drape ? S.torso.slice(0, 5).map((p) => grow(p, loose, p.k + 0.02)) : S.torso.map((p, i) => grow(p, i >= 5 ? loose * 1.35 + 0.004 : loose, p.k + 0.02));
  if (drape) list.push(drapeTube(body, loose * 0.8));
  const sl = o.sleeve ?? 0.165; // אורך השרוול
  const sleeveR = o.sleeveLoose ?? loose;
  if (sl > 0) {
    list.push(grow(S.arm[0], sleeveR * 0.85, 0.04));
    if (sl < 0.3) list.push(cone(J.arm, along(J.arm, sl + 0.05), 0.051 + sleeveR, 0.052 + sleeveR * 1.25, 0.04));
    else {
      list.push(cone(J.arm, J.fore, 0.05 + sleeveR, 0.04 + sleeveR, 0.04), cone(J.fore, along(J.hand, 0.02), 0.04 + sleeveR, 0.027 + sleeveR * 0.75, 0.03));
      list.push(grow(S.arm[2], sleeveR * 0.8, 0.03), grow(S.arm[3], sleeveR * 0.8, 0.03), grow(S.arm[5], sleeveR * 0.8 + 0.002, 0.03));
    }
  }
  const hem = o.hem ?? 0.9;
  const fold = folds(o.fold ?? 0.0035, o.foldScale ?? 1);
  const nr = o.neckY ?? 1.475;
  const bend = (d, x, y, z) => {
    if (Math.abs(d) < 0.05) {
      if (o.puffy) {
        // תפרים אופקיים של מעיל מרופד
        const q = armT(x, y, z) > 0.03 ? armT(x, y, z) : y;
        d -= Math.abs(Math.sin(q * o.puffy)) ** 0.5 * 0.008 - 0.004;
      }
      d = fold(d, x, y, z);
      // קפלים אנכיים שמתרחבים כלפי מטה
      if (drape) {
        const r = Math.hypot(x, z) + 1e-5;
        d -= 0.0085 * smooth(1.22, 0.9, y) * noise2((x / r) * 3.3 + 5, (z / r) * 3.3 + y * 2.4);
      }
    }
    return d;
  };
  const f = field(list, (d, x, y, z) => {
    d = smax(d, hem + (o.hemCurve ?? 0) * x * x - y, 0.014);
    // חיתוך השרוול חל רק בצד הזרוע של בית השחי
    if (sl > 0) d = Math.max(d, Math.min(armT(x, y, z) - sl, (Math.abs(x) - 0.15) * 0.934 + (y - 1.33) * 0.358 + 0.02));
    else d = Math.max(d, (0.072 - Math.hypot((Math.abs(x) - J.arm[0] - 0.022) * 0.9, (y - J.arm[1] + 0.02) * 0.66, z - J.arm[2])) * 0.8);
    if (o.collar) return d;
    const hole = Math.min(neckHole.d(x, y, z), Math.hypot(x * 0.9, (y - nr - 0.018) * 1.0, (z - 0.07) * 0.85) - 0.052, y > 1.4 ? collarD(x, y, z) : 1);
    // קצה מעוגל, כדי שהרשת תישאר חלקה
    const q = clamp(0.5 + (d + hole) / 0.028);
    return d * q - hole * (1 - q) + 0.014 * q * (1 - q);
  }, true, { fold: bend, skin: skinOf(S, 0.0035, sl > 0) });
  if (o.collar) {
    list.push(cone([0, 1.44, -0.032], [0, 1.49 + o.collar, -0.012], 0.07 + loose * 0.4, 0.068 + loose * 0.4, 0.03));
    const inner = f;
    const g = (x, y, z) => Math.max(inner(x, y, z), y - 1.5 - o.collar);
    g.local = (x, y, z, r) => {
      const l = inner.local(x, y, z, r);
      return (a, b, c) => Math.max(l(a, b, c), b - 1.5 - o.collar);
    };
    return { f: g, min: [-0.68, hem - 0.02, -0.24], max: [0.68, 1.64, 0.24], sl, drape };
  }
  return { f, min: [-0.68, hem - 0.02, -0.24], max: [0.68, 1.56, 0.24], sl, drape };
};

const pants = (S, o, boot) => {
  const loose = o.loose ?? 0.014;
  const len = o.hem ?? 0.52;
  const flare = o.flare ?? 0.018;
  const list = [
    ...S.torso.slice(7).map((p) => grow(p, loose * 0.4, 0.024)),
    grow(S.torso[5], loose * 0.3, 0.03),
    cone([0.094, 0.9, 0], [0.104, 0.5, 0.004], 0.087 + loose, 0.056 + loose + (len > 0.4 ? flare : 0), 0.04),
    grow(S.leg[1], loose, 0.03), grow(S.leg[2], loose, 0.03),
  ];
  // בד רפוי נמתח בין שני צידי האגן ולא נכנס פנימה
  if (loose >= 0.01) list.push(ell([0, 0.925, -0.036], [0.12, 0.095, 0.088 + loose * 0.4], 0.024));
  if (len < 0.4) list.push(cone([0.104, 0.5, 0.004], [0.109, 0.06, boot ? -0.024 : -0.012], 0.054 + loose, 0.04 + loose + flare + (boot ? 0.014 : 0), 0.03), grow(S.leg[5], loose * 0.9, 0.03));
  const waist = o.waist ?? 1.045;
  const fold = folds(o.fold ?? 0.004, 0.9);
  const bend = (d, x, y, z) => {
    if (Math.abs(d) < 0.04) {
      d = fold(d, x, y, z);
      if (len < 0.4 && o.stack !== 0) {
        // בד נערם מעל הנעל ומאחורי הברך
        const st = smooth(0.32, 0.1, y) + smooth(0.09, 0, Math.abs(y - 0.5)) * (z < 0 ? 0.8 : 0.2);
        d -= (o.stack ?? 0.004) * st * Math.sin(y * 105 + 3 * noise2(x * 12, z * 12));
      }
    }
    return d;
  };
  const cut = (d, x, y) => Math.max(smax(d, len - y, 0.014), y - waist);
  const f = field(list, cut, true, { fold: bend, skin: skinOf(S, 0.003, false) });
  return { f, min: [-0.26, len - 0.02, -0.24], max: [0.26, waist + 0.02, 0.22], len, waist };
};

const shoeField = (o) => {
  const w = o.wide ?? 0;
  const hi = o.high ?? 0.105;
  const upper = [
    cone([0.108, 0.11, -0.022], [0.108, 0.062, -0.03], 0.043 + w, 0.044 + w, 0.02),
    cone([0.108, 0.066, -0.002], [0.113, 0.045, 0.105], 0.045 + w, 0.036 + w, 0.03),
    ell([0.112, 0.036, 0.118], [0.05 + w, 0.036 + (o.toe ?? 0), 0.062], 0.03),
    ell([0.108, 0.05, -0.05], [0.041 + w, 0.05, 0.042], 0.02),
  ];
  if (hi > 0.13) upper.push(cone([0.108, 0.07, -0.022], [0.108, hi, -0.024], 0.046 + w, 0.05 + w + (o.cuff ?? 0), 0.02));
  const lace = o.lace ?? 0.002;
  return field(upper, (d, x, y, z) => {
    if (Math.abs(d) < 0.03) {
      if (z > 0.0 && z < 0.1 && Math.abs(Math.abs(x) - 0.111) < 0.024 && y > 0.05) d -= lace * (Math.sin(z * 330) > 0.1 ? 1 : -0.4);
      if (o.boot) d -= 0.003 * Math.sin(y * 60);
    }
    return Math.max(d, y - hi, 0.018 - y);
  });
};
const soleField = (o) => {
  const w = (o.wide ?? 0) + 0.004;
  const t = o.sole ?? 0.026;
  const pts = [[0.109, -0.052, 0.039], [0.108, 0.02, 0.037], [0.113, 0.1, 0.047], [0.112, 0.135, 0.043]];
  const list = [];
  for (let i = 0; i < pts.length - 1; i++) list.push(cone([pts[i][0], 0, pts[i][1]], [pts[i + 1][0], 0, pts[i + 1][1]], pts[i][2] + w, pts[i + 1][2] + w, 0.02));
  return field(list, (d, x, y, z) => {
    // הדפסה דו-ממדית כלפי מעלה, עם עקב מוגבה מעט
    const lift = z > 0.12 ? (z - 0.12) ** 2 * 1.6 : 0;
    const dd = d + (y < 0.006 ? 0.004 : 0);
    return Math.max(dd, y - t - lift - (z < -0.02 ? 0.005 : 0), lift + 0.0005 - y);
  });
};

// ---- שיער ----
// גובה שולי הכובע: מעליהם השיער דחוס אל הראש
const RIM = { cap: (z) => 1.716 + z * 0.12, beanie: (z) => 1.688 + z * 0.28, helmet: (z) => 1.664 + (z > 0 ? z * 0.4 : 0), snowhelmet: (z) => 1.632 + (z > 0 ? z * 0.4 : 0) };
const hairPieces = (style, b, gear) => {
  const rim = RIM[gear];
  const scalp = ell([0, 1.705, -0.014], [0.0755, 0.0985, 0.0945], 0.02);
  const skull = [ell([0, 1.705, -0.016], [0.0775, 0.1, 0.0955], 0.02), ell([0, 1.675, -0.03], [0.074, 0.08, 0.08], 0.03)];
  const strand = (x, y, z) => {
    const r = Math.hypot(x, z + 0.03) + 1e-4;
    return noise2((x / r) * 17 + y * 5, ((z + 0.03) / r) * 17 - y * 3);
  };
  // עור הראש והעורף, כדי שהשיער יתקצר בהדרגה אליהם
  const hd = headShapes(b);
  const skin = (x, y, z) => Math.min(hd[0].d(x, y, z), hd[1].d(x, y, z), hd.at(-2).d(x, y, z));
  // [עובי בקו השיער, אורך ההתעבות מלפנים, מאחור]
  const taper = { short: [0.002, 0.05, 0.105], medium: [0.012, 0.035, 0.05], long: [0.004, 0.035, 0], pony: [0.002, 0.035, 0.07], curly: [0.012, 0.045, 0.06], buzz: [0.001, 0.02, 0.05] }[style] ?? [0.002, 0.04, 0.08];
  const line = (x, y, z) => {
    // קו השיער: מצח, רקות ועורף
    const front = 1.728 + 0.012 * Math.cos(x * 40) - 0.0;
    const zz = z + 0.012;
    const ax = Math.abs(x);
    const back = 1.618;
    const t = smooth(0.012, 0.05, zz + (ax < 0.05 ? 0 : 0));
    const side = 1.655;
    const s = zz > -0.02 ? side + (front - side) * smooth(0.0, 0.048, zz) : back + (side - back) * smooth(-0.07, -0.02, zz);
    return s + t * 0;
  };
  const vol = { short: 0.013, medium: 0.018, long: 0.016, pony: 0.008, curly: 0.034, buzz: 0.0025 }[style] ?? 0.008;
  const out = [];
  const list = skull.map((p) => grow(p, vol * 0.8));
  if (style === 'short') list.push(ell([0.014, 1.782, 0.034], [0.054, 0.026, 0.05], 0.035), ell([-0.03, 1.783, 0.0], [0.05, 0.025, 0.07], 0.035));
  if (style === 'medium') list.push(ell([0.02, 1.795, 0.018], [0.062, 0.034, 0.072], 0.03), ell([-0.028, 1.782, 0.05], [0.05, 0.026, 0.045], 0.03));
  if (style === 'curly') list.push(ell([0, 1.74, -0.02], [0.112, 0.105, 0.118], 0.03));
  const lower = style === 'long' ? 1.44 : style === 'medium' ? 1.6 : style === 'curly' ? 1.61 : 0;
  if (style === 'long') list.push(cone([0, 1.66, -0.07], [0, 1.45, -0.078], 0.046, 0.03, 0.04), cone([0.045, 1.66, -0.055], [0.055, 1.46, -0.062], 0.05, 0.034, 0.04), cone([0.07, 1.68, -0.01], [0.083, 1.5, -0.018], 0.024, 0.018, 0.03));
  if (style === 'medium') list.push(cone([0.03, 1.66, -0.07], [0.03, 1.6, -0.068], 0.05, 0.036, 0.03));
  const amp = style === 'curly' ? 0.012 : style === 'buzz' ? 0.0006 : 0.0036;
  const f = field(list, (d, x, y, z) => {
    if (Math.abs(d) < 0.05) d -= style === 'curly' ? amp * (n3(x * 60, y * 60, z * 60) * 1.4) : amp * strand(x, y, z);
    let h = line(x, y, z) - (lower && z < 0.02 ? (line(x, y, z) - lower) * smooth(0.045, -0.012, z) : 0);
    h += 0.004 * noise2(x * 130, z * 130) + 0.003 * noise2(x * 310 + 9, z * 290);
    // השיער צומח בהדרגה מהעור, בלי מדף בקו השיער
    const nape = smooth(0.035, -0.02, z);
    const span = lerp(taper[1], taper[2], nape);
    if (span > 0.001 && (style !== 'long' || nape < 0.5)) d = smax(d, skin(x, y, z) - lerp(taper[0], 0.055, smooth(0, span, y - h) ** 1.3), 0.005);
    if (rim) {
      const u = rim(z) - y;
      if (style !== 'long' || u < 0.075) d = Math.max(d, scalp.d(x, y, z) - lerp(0.002, style === 'long' ? 0.07 : vol + 0.012, smooth(0.004, 0.07, u)));
    }
    return Math.max(d, (h - y) * 0.8);
  }, style !== 'medium' && style !== 'short');
  out.push({ f, min: [-0.14, lower ? lower - 0.03 : 1.58, -0.17], max: [0.14, 1.87, 0.12], h: 0.006, mat: M.hair, region: 'head' });
  if (style === 'pony') {
    // מתחת לכובע או קסדה הקוקו נמוך
    const low = rim && gear !== 'cap' ? 0.085 : 0;
    const at = (y, z) => [0, y - low, z + low * 0.55];
    const g = field([ell(at(1.735, -0.118), [0.02, 0.02, 0.018], 0.02), cone(at(1.735, -0.13), at(1.655, -0.165), 0.021, 0.026, 0.02), cone(at(1.655, -0.165), at(1.53, -0.15), 0.026, 0.009, 0.02)], (d, x, y, z) => (Math.abs(d) < 0.03 ? d - 0.004 * noise2(x * 260, y * 16 + z * 30) : d));
    out.push({ f: g, min: [-0.06, 1.5 - low, -0.21], max: [0.06, 1.78 - low, -0.05], h: 0.006, mat: M.hair, region: 'head' });
  }
  return out;
};

// ---- כובעים, קסדות ומשקפיים ----
const headgear = (type) => {
  const out = [];
  const skull = (a) => ell([0, 1.705, -0.014], [0.0755 + a, 0.0985 + a, 0.0945 + a], 0.02);
  if (type === 'cap') {
    const f = field([skull(0.011)], (d, x, y, z) => Math.max(d, 1.716 - y + z * 0.12, -(skull(0.004).d(x, y, z))));
    out.push({ f, min: [-0.1, 1.69, -0.13], max: [0.1, 1.83, 0.11], h: 0.005, mat: M.gear });
    const v = field([box([0, 1.733, 0.118], [0.066, 0.0042, 0.056], 0.004)], (d, x, y, z) => {
      const yy = y - 1.733 + x * x * 3.2 + (z - 0.08) * 0.24;
      const r = Math.hypot(x / 0.074, (z - 0.066) / 0.104);
      return Math.max(Math.abs(yy) - 0.0032, (r - 1) * 0.07, 0.07 - z);
    }, false);
    out.push({ f: v, min: [-0.09, 1.69, 0.06], max: [0.09, 1.75, 0.19], h: 0.0045, mat: M.gearB });
  } else if (type === 'beanie') {
    const f = field([skull(0.014), ell([0, 1.775, -0.025], [0.07, 0.052, 0.078], 0.03)], (d, x, y, z) => {
      if (Math.abs(d) < 0.02) d -= 0.0022 * Math.sin(Math.atan2(x, z + 0.014) * 46);
      const cuff = y < 1.732 - z * 0.05 ? 0.005 : 0;
      return Math.max(d - cuff, 1.688 - y + z * 0.28, -skull(0.003).d(x, y, z));
    });
    out.push({ f, min: [-0.11, 1.66, -0.14], max: [0.11, 1.86, 0.12], h: 0.005, mat: M.gear });
  } else if (type === 'helmet' || type === 'snowhelmet' || type === 'fullface') {
    const a = 0.021;
    const low = type === 'helmet' ? 1.664 : 1.632;
    const f = field([skull(a), ell([0, 1.725, -0.035], [0.094, 0.088, 0.104], 0.04)], (d, x, y, z) => {
      const face = Math.max(0.03 - z, y - 1.735 - 0.05 * Math.abs(x) * 6 * 0.15); // פתח הפנים
      d = Math.max(d, low + (z > 0 ? z * 0.4 : 0) - y);
      d = Math.max(d, -Math.max(-face * 0 - (0.026 - z), 0) * 0 - 1);
      const open = Math.max(-(z - 0.022), y - (1.742 - 9 * x * x * 0.12));
      d = Math.max(d, -open);
      if (type === 'helmet') {
        // פתחי אוורור
        const vx = Math.abs(Math.abs(x) - 0.034);
        const vent = Math.max(vx - 0.0085, Math.abs(z + 0.028) - 0.055, 1.758 - y);
        d = Math.max(d, -vent);
      }
      return Math.max(d, -skull(0.006).d(x, y, z));
    });
    out.push({ f, min: [-0.13, 1.6, -0.17], max: [0.13, 1.87, 0.14], h: 0.0062, mat: M.gear });
    if (type === 'fullface') {
      const g = field([cone([0.088, 1.655, 0.02], [0.05, 1.622, 0.118], 0.02, 0.021, 0.03), cone([0.05, 1.622, 0.118], [0, 1.618, 0.135], 0.021, 0.021, 0.03)]);
      out.push({ f: g, min: [-0.13, 1.57, -0.02], max: [0.13, 1.7, 0.17], h: 0.0055, mat: M.gear });
      const v = field([box([0, 1.785, 0.12], [0.07, 0.005, 0.062], 0.004)], (d, x, y, z) => Math.max(Math.abs(y - 1.79 + x * x * 2.2 - (z - 0.1) * 0.22) - 0.0036, (Math.hypot(x / 0.085, (z - 0.06) / 0.125) - 1) * 0.08, 0.062 - z), false);
      out.push({ f: v, min: [-0.1, 1.75, 0.05], max: [0.1, 1.83, 0.2], h: 0.0048, mat: M.gearB });
    } else if (type === 'helmet') {
      const s = field([cone([0.077, 1.69, -0.008], [0.03, 1.6, 0.025], 0.004, 0.004, 0.004), cone([0.03, 1.6, 0.025], [0, 1.588, 0.034], 0.005, 0.005, 0.004)]);
      out.push({ f: s, min: [-0.09, 1.57, -0.03], max: [0.09, 1.71, 0.06], h: 0.0038, mat: M.dark });
    }
  } else if (type === 'swimcap') {
    const f = field([skull(0.0035), ell([0, 1.675, -0.03], [0.0745, 0.08, 0.08], 0.03)], (d, x, y, z) => Math.max(d, 1.652 - y + smooth(-0.02, 0.07, z) * 0.072));
    out.push({ f, min: [-0.1, 1.62, -0.13], max: [0.1, 1.82, 0.1], h: 0.005, mat: M.gear });
  }
  return out.map((p) => ({ ...p, region: 'head' }));
};

const eyewear = (type) => {
  const out = [];
  if (type === 'goggles') {
    const lens = field([ell([0.026, 1.682, 0.058], [0.062, 0.036, 0.055], 0.02)], (d, x, y, z) => Math.max(d, 0.058 - z, -(ell([0, 1.678, 0.03], [0.074, 0.06, 0.068]).d(x, y, z) - 0.002)));
    out.push({ f: lens, min: [-0.1, 1.63, 0.05], max: [0.1, 1.73, 0.13], h: 0.0042, mat: M.lens });
    const frame = field([ell([0.026, 1.682, 0.052], [0.067, 0.041, 0.05], 0.02)], (d, x, y, z) => Math.max(d, 0.045 - z, z - 0.075 + x * x * 3, -(ell([0, 1.678, 0.03], [0.074, 0.06, 0.066]).d(x, y, z))));
    out.push({ f: frame, min: [-0.1, 1.62, 0.03], max: [0.1, 1.74, 0.12], h: 0.0042, mat: M.dark });
    const strap = field([ell([0, 1.706, -0.014], [0.0755 + 0.0245, 0.1235, 0.0945 + 0.0245], 0.02)], (d, x, y, z) => Math.max(d, Math.abs(y - 1.69 - z * -0.06) - 0.014, z - 0.05, -(ell([0, 1.706, -0.014], [0.0965, 0.12, 0.1155]).d(x, y, z))));
    out.push({ f: strap, min: [-0.12, 1.66, -0.16], max: [0.12, 1.72, 0.06], h: 0.0048, mat: M.gearB });
  } else if (type === 'swimgoggles') {
    const lens = field([ell([0.0315, 1.675, 0.078], [0.0195, 0.0135, 0.0165], 0.006)], (d, x, y, z) => Math.max(d, 0.068 - z));
    out.push({ f: lens, min: [-0.06, 1.65, 0.06], max: [0.06, 1.7, 0.1], h: 0.0036, mat: M.lens });
    const strap = field([ell([0, 1.7, -0.014], [0.0795, 0.1, 0.0985], 0.02)], (d, x, y, z) => Math.max(d, Math.abs(y - 1.682 - z * -0.05) - 0.0045, z - 0.062));
    out.push({ f: strap, min: [-0.1, 1.66, -0.13], max: [0.1, 1.71, 0.08], h: 0.004, mat: M.dark });
  } else if (type === 'shades') {
    const lens = field([ell([0.031, 1.676, 0.082], [0.0225, 0.0155, 0.012], 0.004)], (d, x, y, z) => Math.max(d, 0.078 - z + Math.abs(x) * 0.16));
    out.push({ f: lens, min: [-0.07, 1.65, 0.06], max: [0.07, 1.7, 0.11], h: 0.0034, mat: M.lens });
    const arm = field([cone([0.053, 1.682, 0.078], [0.077, 1.68, -0.012], 0.0024, 0.0026, 0.003), cone([0, 1.681, 0.0925], [0.015, 1.682, 0.0905], 0.0022, 0.0022, 0.003)]);
    out.push({ f: arm, min: [-0.09, 1.665, -0.03], max: [0.09, 1.7, 0.1], h: 0.0034, mat: M.dark });
  }
  return out.map((p) => ({ ...p, region: 'head' }));
};

// ---- בניית רשת מלאה מתלבושת ----
const cache = new Map();
export function buildBody(outfit, lod = 1) {
  const key = JSON.stringify([outfit, lod]);
  if (cache.has(key)) return cache.get(key);
  const S = bodyShapes(outfit.body);
  const parts = [];
  const o = outfit;
  const top = o.top ? shirt(S, o.top, o.body) : null;
  const bot = o.bottom ? pants(S, o.bottom, o.shoes?.boot) : null;
  const hiddenTop = (x, y, z) => {
    // האם נקודה בגוף מכוסה בבגד, עם שוליים קטנים
    if (top) {
      const t = armT(x, y, z);
      const arm = Math.abs(x) > 0.2;
      const nk = Math.hypot(x, y - 1.5, z); // מרחק מפתח הצוואר
      const cover = y > (o.top.hem ?? 0.9) + 0.035 && nk > 0.15 && (arm ? t < (top.sl || -0.2) - 0.035 : true);
      if (cover && top.f(x, y, z) < 0.0008) return true;
    }
    if (bot && Math.abs(x) < 0.24 && y < bot.waist - 0.02 && y > bot.len + 0.035 && bot.f(x, y, z) < 0.0008) return true;
    return false;
  };
  const vis = (extra) => (x, y, z) => !hiddenTop(x, y, z) && (!extra || extra(x, y, z));
  // עור
  const k = lod;
  const footHi = o.shoes ? (o.shoes.high ?? 0.105) : 0;
  const bodyF = field([...S.torso, ...S.arm, ...S.leg, ...(o.shoes ? [] : footShapes()), headShapes(o.body).at(-2)], o.shoes ? null : (d, x, y) => Math.max(d, 0.002 - y));
  parts.push({ f: bodyF, min: [-0.62, 0, -0.2], max: [0.62, 1.5, 0.22], h: 0.0135 * k, mat: o.suit ? M.top : M.skin, keep: vis((x, y, z) => y < 1.497 && (Math.abs(x) < 0.24 || armT(x, y, z) < 0.535) && (!o.shoes || y > footHi - 0.03)) });
  parts.push({ f: field([...headShapes(o.body), S.torso[4]]), min: [-0.14, 1.47, -0.13], max: [0.14, 1.82, 0.13], h: 0.005 * (k > 1 ? k * 1.1 : 1), mat: M.skin, region: null, keep: (x, y) => y > 1.488 });
  const hs = handShapes();
  const hf = field(o.gloves ? hs.map((p) => grow(p, 0.0035)) : hs);
  const w0 = along(J.hand, -0.02);
  const w1 = along(J.hand, 0.19);
  for (const s of [1, -1]) {
    const lo = [Math.min(w0[0], w1[0]) - 0.05, Math.min(w0[1], w1[1]) - 0.05, -0.08];
    const hi = [Math.max(w0[0], w1[0]) + 0.05, Math.max(w0[1], w1[1]) + 0.05, 0.09];
    parts.push({ f: hf, min: s > 0 ? lo : [-hi[0], lo[1], lo[2]], max: s > 0 ? hi : [-lo[0], hi[1], hi[2]], h: 0.0055 * (k > 1 ? k * 1.05 : 1), mat: o.gloves ? M.glove : M.skin, keep: (x, y, z) => armT(x, y, z) > 0.53 });
  }
  if (lod < 1.7) {
    // עיניים
    parts.push({ f: field([sph([0.0315, 1.6745, 0.0728], 0.0128)]), min: [-0.05, 1.655, 0.055], max: [0.05, 1.692, 0.09], h: 0.0036, mat: M.eye, region: 'head', keep: (x, y, z) => z > 0.07 });
  }
  if (top) parts.push({ f: top.f, min: top.min, max: top.max, h: 0.0135 * k, mat: M.top, region: top.drape ? 'drape' : undefined });
  if (bot) {
    // מכנסיים שמוסתרים לגמרי מתחת לחולצה לא נבנים, ולכן גם לא בוקעים דרכה
    const under = top?.drape ? (o.top.hem ?? 0.9) + 0.03 : 9;
    parts.push({ f: bot.f, min: bot.min, max: bot.max, h: 0.0135 * k, mat: M.bottom, keep: (x, y, z) => z < 0.02 || y < under || top.f(x, y, z) > -0.002 });
  }
  if (o.shoes) {
    parts.push({ f: shoeField(o.shoes), min: [-0.19, 0.01, -0.13], max: [0.19, footHi + 0.015, 0.21], h: 0.0082 * k, mat: M.shoe, keep: bot && bot.len < 0.2 ? (x, y) => y < bot.len + 0.05 : undefined });
    parts.push({ f: soleField(o.shoes), min: [-0.19, -0.004, -0.13], max: [0.19, 0.05, 0.21], h: 0.0078 * k, mat: M.sole });
    if (o.sock) {
      const f = field([grow(S.leg[4], 0.0035), grow(S.leg[5], 0.0035)], (d, x, y) => Math.max(d, y - o.sock, footHi - 0.02 - y));
      parts.push({ f, min: [-0.18, footHi - 0.03, -0.1], max: [0.18, o.sock + 0.02, 0.07], h: 0.0085 * k, mat: M.sock });
    }
  }
  if (o.hair && o.hair !== 'none') parts.push(...hairPieces(o.hair, o.body, o.headgear).map((p) => ({ ...p, h: p.h * k })));
  if (o.headgear) parts.push(...headgear(o.headgear).map((p) => ({ ...p, h: p.h * k })));
  if (o.eyewear && lod < 1.7) parts.push(...eyewear(o.eyewear));
  if (o.vest) {
    // אפוד ציפה
    const f = field([...S.torso.slice(0, 7).map((p) => grow(p, 0.034, 0.05))], (d, x, y, z) => {
      if (Math.abs(d) < 0.03) d += 0.007 * smooth(0.012, 0.0, Math.abs(((y * 9.2) % 1) - 0.5) * 0.11) + (z > 0 ? 0.01 * smooth(0.008, 0, Math.abs(x)) : 0);
      const armhole = Math.hypot((Math.abs(x) - 0.215) * 0.9, (y - 1.4) * 0.62, z) - 0.083;
      const neckc = Math.hypot(x, (y - 1.52) * 0.8, z - 0.02) - 0.098;
      return Math.max(d, 1.06 - y, y - 1.475, -armhole, -neckc);
    });
    parts.push({ f, min: [-0.24, 1.04, -0.2], max: [0.24, 1.5, 0.2], h: 0.0105 * k, mat: M.gearB, region: 'torso' });
  }
  if (o.kneepads) {
    const f = field([ell([0.102, 0.495, 0.02], [0.062, 0.085, 0.056], 0.02)], (d, x, y, z) => Math.max(d, -0.01 - z + 0.0));
    parts.push({ f, min: [-0.18, 0.39, -0.03], max: [0.18, 0.6, 0.09], h: 0.0085 * k, mat: M.dark });
  }
  if (o.quiver) {
    const f = field([cone([0.08, 1.04, -0.17], [-0.07, 1.43, -0.185], 0.04, 0.045, 0.01)], (d, x, y) => Math.max(d, y - 1.43), false);
    parts.push({ f, min: [-0.16, 0.95, -0.25], max: [0.14, 1.45, -0.1], h: 0.009 * k, mat: M.gearB, region: 'torso' });
  }

  // מיזוג לחוצץ אחד
  let nv = 0;
  let ni = 0;
  const ms = parts.map((p) => {
    const m = polygonize(p.f, p.min, p.max, p.h, { keep: p.keep });
    nv += m.pos.length / 3;
    ni += m.idx.length;
    return m;
  });
  const out = {
    position: new Float32Array(nv * 3), normal: new Float32Array(nv * 3), mat: new Float32Array(nv), skinIndex: new Uint8Array(nv * 4), skinWeight: new Float32Array(nv * 4), index: new Uint32Array(ni),
  };
  let v = 0;
  let q = 0;
  ms.forEach((m, pi) => {
    const p = parts[pi];
    out.position.set(m.pos, v * 3);
    out.normal.set(m.nor, v * 3);
    const n = m.pos.length / 3;
    for (let i = 0; i < n; i++) {
      out.mat[v + i] = p.mat;
      const w = skinWeights(m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2], p.region);
      for (let c = 0; c < w.length; c++) {
        out.skinIndex[(v + i) * 4 + c] = w[c][0];
        out.skinWeight[(v + i) * 4 + c] = w[c][1];
      }
    }
    for (let i = 0; i < m.idx.length; i++) out.index[q + i] = m.idx[i] + v;
    v += n;
    q += m.idx.length;
  });
  cache.set(key, out);
  if (cache.size > 14) cache.delete(cache.keys().next().value);
  return out;
}
