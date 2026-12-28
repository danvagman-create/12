// שלד חי: תנוחות, קינמטיקה ישרה והפוכה. מרחב הדמות: y למעלה, z קדימה, x לצד שמאל שלה.
import * as THREE from '../../vendor/three.min.js';
import { BONES, BI, PARENT, REST, LEN, ARM_DIR, J } from './skeleton.js';
import { DEG, clamp } from '../core/math.js';

const V = () => new THREE.Vector3();
const Q = () => new THREE.Quaternion();
const N = BONES.length;
const REL = REST.map((p, i) => new THREE.Vector3(...p).sub(PARENT[i] >= 0 ? new THREE.Vector3(...REST[PARENT[i]]) : new THREE.Vector3()));

const _e = new THREE.Euler();
const _q = Q();
const _q2 = Q();
const _m = new THREE.Matrix4();
const _a = V();
const _b = V();
const _c = V();
const _n = V();
const _h = V();
const _u = V();
const _l = V();
const _p = V();
const _t = V();

// סיבוב שממפה מסגרת (כיוון, ציר) למסגרת אחרת
const frameQ = (dir, axis, out) => {
  _c.crossVectors(dir, axis).normalize();
  _m.makeBasis(dir, axis, _c);
  return out.setFromRotationMatrix(_m);
};
const invFrame = (d, h) => frameQ(d, h, Q()).invert();

const dL = new THREE.Vector3(...ARM_DIR);
const dR = new THREE.Vector3(-ARM_DIR[0], ARM_DIR[1], 0);
const Z = new THREE.Vector3(0, 0, 1);
const hingeL = V().crossVectors(dL, Z).normalize();
const hingeR = V().crossVectors(dR, Z).normalize();
const thighD = { L: V().subVectors(new THREE.Vector3(...J.shin), new THREE.Vector3(...J.thigh)).normalize() };
thighD.R = thighD.L.clone();
thighD.R.x *= -1;
const shinD = { L: V().subVectors(new THREE.Vector3(...J.foot), new THREE.Vector3(...J.shin)).normalize() };
shinD.R = shinD.L.clone();
shinD.R.x *= -1;
const X = new THREE.Vector3(1, 0, 0);
const orth = (h, d) => h.clone().addScaledVector(d, -h.dot(d)).normalize();

const SIDE = {
  L: { s: 1, d: dL, h: hingeL, palm: hingeL.clone(), iA: invFrame(dL, hingeL), iH: invFrame(dL, hingeL), iT: invFrame(thighD.L, orth(X, thighD.L)), iS: invFrame(shinD.L, orth(X, shinD.L)) },
  R: { s: -1, d: dR, h: hingeR, palm: hingeR.clone().negate(), iA: invFrame(dR, hingeR), iH: invFrame(dR, hingeR.clone().negate()), iT: invFrame(thighD.R, orth(X, thighD.R)), iS: invFrame(shinD.R, orth(X, shinD.R)) },
};

export class Rig {
  constructor() {
    this.lq = Array.from({ length: N }, Q); // סיבוב מקומי
    this.cq = Array.from({ length: N }, Q); // סיבוב במרחב הדמות
    this.cp = Array.from({ length: N }, V); // מיקום מפרק במרחב הדמות
    this.hip = V(); // היסט האגן ממיקום המנוחה
    this.reset();
  }

  reset() {
    for (const q of this.lq) q.identity();
    this.hip.set(0, 0, 0);
    this.fk();
  }

  fk(from = 0) {
    for (let i = from; i < N; i++) {
      const p = PARENT[i];
      if (p < 0) {
        this.cq[i].copy(this.lq[i]);
        this.cp[i].copy(REL[i]).add(this.hip);
      } else {
        this.cq[i].multiplyQuaternions(this.cq[p], this.lq[i]);
        this.cp[i].copy(REL[i]).applyQuaternion(this.cq[p]).add(this.cp[p]);
      }
    }
  }

  // זוויות אוילר במעלות. x: כפיפה קדימה, y: סיבוב שמאלה, z: הטיה ימינה
  rot(name, x = 0, y = 0, z = 0) {
    this.lq[BI[name]].setFromEuler(_e.set(x * DEG, y * DEG, z * DEG, 'YXZ'));
  }
  addRot(name, x = 0, y = 0, z = 0) {
    this.lq[BI[name]].multiply(_q.setFromEuler(_e.set(x * DEG, y * DEG, z * DEG, 'YXZ')));
  }
  // סיבוב עצם במרחב הדמות
  setChar(i, q) {
    const p = PARENT[i];
    if (p < 0) this.lq[i].copy(q);
    else this.lq[i].copy(this.cq[p]).invert().multiply(q);
    this.cq[i].copy(q);
  }
  childPos(i) {
    const p = PARENT[i];
    this.cp[i].copy(REL[i]).applyQuaternion(this.cq[p]).add(this.cp[p]);
    return this.cp[i];
  }
  pos(name) {
    return this.cp[BI[name]];
  }
  quat(name) {
    return this.cq[BI[name]];
  }

  // עדכון הגו בלבד, לפני פתרון גפיים
  torso() {
    for (const n of ['hips', 'spine', 'chest', 'neck', 'head', 'clavL', 'armL', 'clavR', 'armR', 'thighL', 'thighR']) {
      const i = BI[n];
      const p = PARENT[i];
      if (p < 0) {
        this.cq[i].copy(this.lq[i]);
        this.cp[i].copy(REL[i]).add(this.hip);
      } else {
        this.cq[i].multiplyQuaternions(this.cq[p], this.lq[i]);
        this.cp[i].copy(REL[i]).applyQuaternion(this.cq[p]).add(this.cp[p]);
      }
    }
  }

  _ik(S, T, pole, la, lb, outU, outL, outAxis) {
    _n.subVectors(T, S);
    let d = _n.length();
    if (d < 1e-5) {
      _n.set(0, -1, 0);
      d = 1e-5;
    } else _n.divideScalar(d);
    const max = (la + lb) * 0.9985;
    const min = Math.abs(la - lb) + 0.03;
    d = clamp(d, min, max);
    _b.copy(pole).addScaledVector(_n, -pole.dot(_n));
    if (_b.lengthSq() < 1e-6) _b.set(0, 0, 1).addScaledVector(_n, -_n.z);
    _b.normalize();
    const ca = clamp((la * la + d * d - lb * lb) / (2 * la * d), -1, 1);
    const sa = Math.sqrt(1 - ca * ca);
    outU.copy(_n).multiplyScalar(ca).addScaledVector(_b, sa).normalize();
    // כיוון הקטע השני מהמפרק אל היעד
    outL.copy(_n).multiplyScalar(d).addScaledVector(outU, -la).normalize();
    outAxis.crossVectors(_b, _n).normalize();
  }

  // רגל: מיקום קרסול, סיבוב כף רגל (מרחב הדמות), כיוון ברך
  leg(side, ankle, footQ, pole) {
    const s = SIDE[side];
    const iT = BI['thigh' + side];
    const iS = BI['shin' + side];
    const iF = BI['foot' + side];
    this._ik(this.cp[iT], ankle, pole, LEN.thigh, LEN.shin, _u, _l, _h);
    frameQ(_u, _h, _q).multiply(s.iT);
    this.setChar(iT, _q);
    this.childPos(iS);
    frameQ(_l, _h, _q).multiply(s.iS);
    this.setChar(iS, _q);
    this.childPos(iF);
    if (footQ) this.setChar(iF, footQ);
    else {
      this.cq[iF].copy(this.cq[iS]);
      this.lq[iF].identity();
    }
    this.childPos(BI['toe' + side]);
  }

  // רגל בקינמטיקה ישרה: כפיפת ירך קדימה, הרחקה הצידה, סיבוב, כפיפת ברך, זווית כף רגל
  legFK(side, flex, abd, twist, knee, ankle = 0) {
    const s = SIDE[side].s;
    this.lq[BI['thigh' + side]].setFromEuler(_e.set(-flex * DEG, twist * s * DEG, abd * s * DEG, 'YXZ'));
    this.lq[BI['shin' + side]].setFromAxisAngle(X, knee * DEG);
    this.lq[BI['foot' + side]].setFromEuler(_e.set(ankle * DEG, 0, 0));
  }

  // זרוע אל נקודת שורש כף היד. pole: כיוון המרפק. handQ: סיבוב כף היד במרחב הדמות
  arm(side, wrist, pole, handQ = null) {
    const s = SIDE[side];
    const iA = BI['arm' + side];
    const iF = BI['fore' + side];
    const iH = BI['hand' + side];
    this._ik(this.cp[iA], wrist, pole, LEN.arm, LEN.fore, _u, _l, _h);
    frameQ(_u, _h, _q).multiply(s.iA);
    this.setChar(iA, _q);
    this.childPos(iF);
    frameQ(_l, _h, _q).multiply(s.iA);
    // פיתול האמה לכיוון כף היד, כדי שהפיתול לא יתרכז בשורש
    if (handQ) {
      _q2.copy(_q).invert().premultiply(handQ); // handQ * inv(fore)
      const tw = 2 * Math.atan2(_q2.x * _l.x + _q2.y * _l.y + _q2.z * _l.z, _q2.w);
      const t = Math.atan2(Math.sin(tw), Math.cos(tw));
      _q2.setFromAxisAngle(_l, t * 0.55);
      _q.premultiply(_q2);
    }
    this.setChar(iF, _q);
    this.childPos(iH);
    if (handQ) this.setChar(iH, handQ);
    else {
      this.cq[iH].copy(this.cq[iF]);
      this.lq[iH].identity();
    }
  }

  // זרוע בזוויות: fwd הנפה קדימה, out הרחקה הצידה, twist סיבוב פנימה, elbow כפיפה, wrist כפיפת שורש
  armFK(side, fwd, out, twist, elbow, wrist = 0) {
    const s = SIDE[side];
    const iA = BI['arm' + side];
    const iF = BI['fore' + side];
    const iH = BI['hand' + side];
    // כיוון הזרוע במרחב החזה: תלויה למטה, מונפת קדימה ואז הצידה
    const f = fwd * DEG;
    const o = out * DEG;
    _u.set(Math.sin(o) * s.s, -Math.cos(o) * Math.cos(f), Math.cos(o) * Math.sin(f)).normalize();
    _a.set(0, Math.sin(f), Math.cos(f)); // כיוון קדימה המקומי
    _h.crossVectors(_u, _a).normalize();
    _q.setFromAxisAngle(_u, -twist * DEG * s.s);
    _h.applyQuaternion(_q);
    frameQ(_u, _h, _q).multiply(s.iA);
    const pq = this.cq[PARENT[iA]];
    _q2.multiplyQuaternions(this.cq[BI.chest], _q);
    this.lq[iA].copy(pq).invert().multiply(_q2);
    this.cq[iA].copy(_q2);
    this.lq[iF].setFromAxisAngle(s.h, elbow * DEG);
    this.lq[iH].setFromAxisAngle(s.h, wrist * DEG);
    this.cq[iF].multiplyQuaternions(this.cq[iA], this.lq[iF]);
    this.childPos(iF);
    this.childPos(iH);
    this.cq[iH].multiplyQuaternions(this.cq[iF], this.lq[iH]);
  }

  // סיבוב כף יד לפי כיוון אצבעות וכיוון כף (מרחב הדמות)
  handQ(side, fingers, palm, out = Q()) {
    _t.copy(fingers).normalize();
    _p.copy(palm).addScaledVector(_t, -palm.dot(_t)).normalize();
    return frameQ(_t, _p, out).multiply(SIDE[side].iH);
  }

  // אחיזה במוט: point מרכז המוט, bar כיוון האגודל, palm הכיוון שאליו פונה כף היד
  grip(side, point, bar, palm, pole, curl = 1) {
    const s = SIDE[side];
    _a.copy(bar).normalize();
    _p.copy(palm).addScaledVector(_a, -palm.dot(_a)).normalize();
    // אצבעות = bar x palm בצד שמאל, ומראה בימין: בתנוחת מנוחה האגודל ב-z+
    const f = V().crossVectors(_a, _p).multiplyScalar(s.s).normalize();
    const pn = _p.clone();
    const hq = this.handQ(side, f, pn);
    const w = V().copy(point).addScaledVector(f, -0.082).addScaledVector(pn, -0.026);
    this.arm(side, w, pole, hq);
    this.fingers(side, 78 * curl, 92 * curl);
    return w;
  }

  fingers(side, a, b) {
    const s = SIDE[side];
    // ציר הכפיפה הוא רוחב כף היד (קו האגודל), כך שהאצבעות נסגרות אל כף היד
    this.lq[BI['fin' + side]].setFromAxisAngle(Z, -a * DEG * s.s);
    this.lq[BI['finb' + side]].setFromAxisAngle(Z, -b * DEG * s.s);
  }

  // מבט הראש אל כיוון במרחב הדמות, במגבלות טבעיות
  look(dir, k = 1, maxYaw = 70, maxPitch = 40) {
    const iN = BI.neck;
    const iH = BI.head;
    _q.copy(this.cq[PARENT[iN]]).invert();
    _a.copy(dir).applyQuaternion(_q).normalize();
    const yaw = clamp(Math.atan2(_a.x, _a.z), -maxYaw * DEG, maxYaw * DEG) * k;
    const pitch = clamp(-Math.asin(clamp(_a.y, -1, 1)), -maxPitch * DEG, maxPitch * DEG) * k;
    this.lq[iN].setFromEuler(_e.set(pitch * 0.42, yaw * 0.42, 0, 'YXZ'));
    this.lq[iH].setFromEuler(_e.set(pitch * 0.58, yaw * 0.58, 0, 'YXZ'));
    this.cq[iN].multiplyQuaternions(this.cq[PARENT[iN]], this.lq[iN]);
    this.childPos(iH);
    this.cq[iH].multiplyQuaternions(this.cq[iN], this.lq[iH]);
  }
}

export const eq = (x, y, z, out = Q(), order = 'YXZ') => out.setFromEuler(new THREE.Euler(x * DEG, y * DEG, z * DEG, order));
export { BI, BONES, PARENT, REL, REST, SIDE, N as BONE_COUNT };
