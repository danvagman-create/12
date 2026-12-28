// תנוחות ספורט: רכיבה על לוח, חתירה בשכיבה, אופניים, סקי, קיאק וכדומה.
import * as THREE from '../../vendor/three.min.js';
import { eq, BI } from './rig.js';
import { DEG, clamp, lerp, smooth } from '../core/math.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _f = V();
const _p = V();
const _d = V();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const UP = V(0, 1, 0);

// נקודה ומסגרת של עצם בעולם -> מרחב הדמות

// עמידה על לוח.
// o: { bp, bq: מיקום וסיבוב הלוח במרחב הדמות, front, back: מרחק הרגליים מהמרכז, deck: גובה פני הלוח,
//      crouch 0..1, lean: הטיה קדימה/אחורה של הגוף, shift: משקל לאורך הלוח, twist: סיבוב פלג גוף עליון (מעלות),
//      side: 1 רגיל (רגל שמאל קדימה) או -1, look, arms: { f, b } זוויות, grab, lift: הרמת רגליים באוויר }
export function ride(rig, o) {
  const s = o.side ?? 1;
  const F = s > 0 ? 'L' : 'R';
  const B = s > 0 ? 'R' : 'L';
  const c = clamp(o.crouch ?? 0.3, 0, 1.15);
  const front = o.front ?? 0.3;
  const back = o.back ?? 0.32;
  const deck = o.deck ?? 0.1;
  const bq = o.bq ?? _q2.identity();
  const bp = o.bp ?? _d.set(0, 0, 0);
  const shift = o.shift ?? 0;
  const base = 0.965 - 0.075 - c * 0.44 + deck - (o.push != null ? 0.035 : 0);
  rig.reset();
  const heel = s * (0.035 + c * 0.13); // הישבן נשלח לצד העקבים
  // האגן מעל מרכז הלוח
  _p.set(heel + (o.hx ?? 0), 0, (front - back) / 2 + shift * 0.16);
  rig.hip.set(_p.x + bp.x * 0.5, base - 0.965 + (o.hy ?? 0) + bp.y * 0.7, _p.z + bp.z * 0.5);
  const yaw = -s * (o.yaw ?? 66);
  const tw = o.twist ?? 0;
  const bend = o.bend ?? 0;
  rig.rot('hips', 12 + c * 26 + bend * 0.4, yaw + tw * 0.2, (o.roll ?? 0) * 0.5);
  rig.rot('spine', 6 + c * 17 + bend * 0.35, s * 9 + tw * 0.35, (o.roll ?? 0) * 0.25);
  rig.rot('chest', 3 + c * 9 + bend * 0.25, s * 14 + tw * 0.45, (o.roll ?? 0) * 0.25);
  rig.torso();
  rig.look(o.look ?? _d.set(0, -0.08, 1), 1, 84, 45);

  // רגליים אל הלוח
  for (const [side, z, fy, x0] of [[F, front, o.fy ?? 58, 0], [B, -back, o.by ?? 92, 0]]) {
    if (o.push != null && side === B) {
      // רגל אחורית דוחפת בקרקע: נגיעה, דחיפה לאחור והחזרה
      const t = o.push;
      const k = smooth(0, 0.16, t) * smooth(1, 0.78, t);
      const g = t < 0.52 ? smooth(0.08, 0.52, t) : 1 - smooth(0.52, 0.95, t);
      const liftY = t < 0.14 ? 0.1 * Math.sin((t / 0.14) * 3.14) : t > 0.5 ? 0.17 * Math.sin(clamp((t - 0.5) / 0.44) * 3.14) : 0;
      _f.set(lerp(s * 0.02, -s * 0.23, k), lerp(deck + 0.085, 0.085, k) + liftY, lerp(-back, lerp(0.2, -0.62, g), k));
      _q.copy(eq(t > 0.36 && t < 0.62 ? 38 * smooth(0.36, 0.52, t) * smooth(0.7, 0.58, t) : 0, lerp(-s * fy, -s * 8, k), 0));
      _p.set(-s * 0.25, 0.1, 1);
      rig.leg(side, _f, _q, _p);
      continue;
    }
    const up = o.lift ? (side === F ? o.lift[0] : o.lift[1]) : 0;
    _f.set(x0 + s * 0.02, deck, z).applyQuaternion(bq).add(bp);
    // קרסול מעל הסוליה, לאורך הנורמל של הלוח
    _d.copy(UP).applyQuaternion(bq);
    _f.addScaledVector(_d, 0.085 + up);
    _q.copy(bq).multiply(eq(o.toe ?? 0, -s * fy, 0));
    _f.addScaledVector(_p.set(0, 0, 1).applyQuaternion(_q), -0.045);
    _p.set(-s * Math.sin(fy * DEG), 0.12, Math.cos(fy * DEG) * 0.9 + (side === F ? 0.22 : -0.12));
    if (o.kneeIn) _p.z += (side === F ? -1 : 1) * o.kneeIn;
    rig.leg(side, _f, _q, _p);
  }
  // זרועות לאיזון
  const a = o.arms ?? {};
  const f = a.f ?? [18, 58, 0, 24];
  const b = a.b ?? [-14, 62, 0, 30];
  if (o.grab) {
    // יד אחורית או קדמית תופסת את הלוח
    const g = o.grab;
    _f.set(g.x ?? -s * 0.13, deck, g.z ?? 0).applyQuaternion(bq).add(bp);
    _d.copy(UP).applyQuaternion(bq);
    _f.addScaledVector(_d, 0.05);
    const gs = g.front ? F : B;
    _p.set(-s * 0.4, 0.1, g.front ? 0.8 : -0.8);
    rig.arm(gs, _f, _p);
    rig.fingers(gs, 60, 70);
    const os = g.front ? B : F;
    rig.armFK(os, ...(g.front ? b : f));
    rig.fingers(os, 16, 20);
  } else {
    rig.armFK(F, ...f);
    rig.armFK(B, ...b);
    rig.fingers(F, 14, 18);
    rig.fingers(B, 14, 18);
  }
}

// שכיבה על גלשן וחתירה. ph: מחזור, k: עוצמת חתירה, rise: הרמת חזה
export function paddle(rig, { ph = 0, k = 1, deck = 0.08, rise = 0.5, look = null }) {
  rig.reset();
  // הגוף אופקי: האגן מסתובב 90 מעלות קדימה
  rig.hip.set(0, -0.965 + deck + 0.125, -0.28);
  rig.rot('hips', 88, 0, Math.sin(ph * 6.283) * 5 * k);
  rig.rot('spine', -9 - rise * 7, 0, 0);
  rig.rot('chest', -10 - rise * 9, 0, Math.sin(ph * 6.283) * 7 * k);
  rig.torso();
  rig.look(look ?? _d.set(0, 0.12, 1), 1, 60, 80);
  rig.legFK('L', 4, 3, 0, 9, 62);
  rig.legFK('R', 4, 3, 0, 9, 62);
  for (const [side, o, sg] of [['L', 0, 1], ['R', 0.5, -1]]) {
    const t = (((ph + o) % 1) + 1) % 1;
    // יד במים: מקדימה לאחור. יציאה מעל פני המים
    const a = t * 6.283;
    const z = 0.42 + Math.cos(a) * 0.5;
    const under = t < 0.5;
    const y = deck + (under ? -0.05 - Math.sin(a) * 0.3 * k : 0.06 - Math.sin(a) * 0.26 * k);
    const x = sg * (0.36 + (under ? 0.02 : 0.1 * Math.sin(-a)));
    _f.set(x, y, lerp(0.5, z, k));
    _p.set(sg * 1, under ? 0.35 : 0.8, -0.1);
    rig.arm(side, _f, _p);
    rig.fingers(side, 8, 6);
  }
}

// ישיבה על גלשן בזמן המתנה
export function sitBoard(rig, t, look) {
  rig.reset();
  rig.hip.set(0, -0.965 + 0.2, -0.25);
  rig.rot('hips', -6, 0, 0);
  rig.rot('spine', 12 + Math.sin(t * 1.3) * 1.5, 0, 0);
  rig.rot('chest', 8, 0, 0);
  rig.torso();
  rig.look(look, 1, 80, 40);
  rig.legFK('L', 62, 34, 10, 72, 22);
  rig.legFK('R', 62, 34, 10, 72, 22);
  rig.armFK('L', 34, 10, 20, 42);
  rig.armFK('R', 34, 10, 20, 42);
}

export { UP, eq, BI };
