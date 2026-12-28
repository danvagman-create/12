// קיאק: סירה, משוט, חותר ופיזיקה. אותה מחלקה לשחקן וליריבים.
// מערכת הסירה: z קדימה, x לשמאל, y למעלה. y = 0 הוא קו המים.
import * as THREE from '../../vendor/three.min.js';
import { Builder, loftGeo } from '../core/geo.js';
import { propMats, INK } from '../world/props.js';
import { DEG, clamp, damp, lerp, smooth, spline, wrapAngle } from '../core/math.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const LEN = 4.9;
const W = 0.6;
const LIFT = 0.045;
const SEAT = V(0, 0.035, -0.17);

// חתך הסירה בנקודה t (‎-1 ירכתיים, 1 חרטום)
const cut = (t) => {
  const k = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.5)), 0.66);
  const sheer = (t > 0 ? 0.2 : 0.13) * Math.pow(Math.abs(t), 2.7);
  const fore = Math.exp(-Math.pow((t - 0.3) / 0.26, 2)) * 0.075;
  return { w: (W / 2) * k + 0.004, top: (0.085 + fore) * Math.pow(k, 0.8), bot: 0.165 * Math.pow(k, 0.85), sheer };
};
const deckY = (z, x = 0) => {
  const c = cut(z / (LEN / 2));
  const s = Math.sqrt(Math.max(0, 1 - Math.pow(x / c.w, 2)));
  return LIFT + c.sheer + c.top * Math.pow(s, 1.25);
};

function hullGeo(low) {
  const n = low ? 22 : 34;
  const m = low ? 14 : 22;
  const rings = [];
  for (let i = 0; i <= n; i++) {
    const t = Math.sin(((i / n) * 2 - 1) * 1.5708 * 0.985) / Math.sin(1.5708 * 0.985);
    const c = cut(t);
    const r = [];
    for (let j = 0; j < m; j++) {
      const a = (j / m) * Math.PI * 2;
      const cx = Math.cos(a);
      const cy = Math.sin(a);
      const y = cy >= 0 ? c.top * Math.pow(cy, 1.25) : -c.bot * Math.pow(-cy, 0.72);
      r.push([Math.sign(cx) * Math.pow(Math.abs(cx), 0.86) * c.w, LIFT + y + c.sheer, (t * LEN) / 2]);
    }
    rings.push(r.reverse());
  }
  return loftGeo(rings, { capStart: true, capEnd: true });
}

export function buildKayak(engine, [c1, c2, c3], low = false) {
  const g = new THREE.Group();
  const mats = propMats(engine);
  const b = new Builder();
  const A = new THREE.Color(c1);
  const B = new THREE.Color(c2);
  const C = new THREE.Color(c3);
  b.add('paint', hullGeo(low), null, null, (x, y, z) => {
    // סיפון בצבע הראשי, פס בצד ותחתית בהירה
    const c = cut(z / (LEN / 2));
    const s = y - LIFT - c.sheer;
    if (s < -0.012) return B;
    if (s < 0.018) return C;
    return Math.abs(Math.abs(z) - 1.78) < 0.13 ? C : A;
  });
  // מסגרת תא הישיבה וכיסוי הבד סביב המותניים
  const el = (a, w, l, z0) => [Math.sin(a) * w, 0, z0 + Math.cos(a) * l];
  const rim = [];
  for (let i = 0; i < 24; i++) {
    const p = el((i / 24) * Math.PI * 2, 0.225, 0.43, 0.02);
    p[1] = Math.max(deckY(p[2], p[0]), LIFT + 0.075) + 0.018;
    rim.push(p);
  }
  b.tube('rubber', rim, 0.017, '#16191b', 6, true);
  const rows = [];
  for (const [k, h] of [[1, 0], [0.86, 0.02], [0.6, 0.045], [0.42, 0.09], [0.36, 0.2]]) {
    rows.push(rim.map((p) => [lerp(SEAT.x, p[0], k) * (k < 0.7 ? 1.32 : 1.0), p[1] + h, lerp(SEAT.z + 0.015, p[2], k < 0.7 ? k * 0.78 : k)]));
  }
  b.add('fabric', loftGeo(rows), null, '#1c2226');
  // חבלי סיפון, ידיות ומכסה תא
  const line = (pts) => b.tube('rubber', pts.map(([x, z]) => [x, deckY(z, x) + 0.007, z]), 0.0045, '#22282b', 5);
  if (!low) {
    for (const s of [1, -1]) {
      line([[0.13 * s, 0.62], [0.02 * s, 0.86], [-0.1 * s, 1.1]]);
      line([[0.1 * s, 1.1], [0.0, 1.32]]);
      line([[0.14 * s, -0.62], [-0.12 * s, -1.0]]);
      line([[0.21 * s, -0.75], [0.17 * s, -1.4], [0.02 * s, -2.1]]);
      line([[0.2 * s, 0.75], [0.14 * s, 1.5], [0.02 * s, 2.12]]);
    }
    for (const z of [-1.32]) b.add('rubber', loftGeo([0, 1].map((k) => Array.from({ length: 20 }, (_, i) => { const a = (-i / 20) * 6.2832; const r = k ? 0.082 : 0.1; const x = Math.cos(a) * r; const zz = z + Math.sin(a) * r * 1.5; return [x, deckY(zz, x) + (k ? 0.026 : 0.0), zz]; })), { capEnd: true }), null, '#1d2225');
  }
  for (const s of [1, -1]) {
    const z = s * (LEN / 2 - 0.1);
    b.tube('rubber', [[0, deckY(z) - 0.01, z], [0, deckY(z) + 0.05, z + s * 0.07], [0, deckY(z) - 0.02, z + s * 0.1]], 0.008, '#22282b', 6);
  }
  g.add(b.build(mats));
  return g;
}

// משוט: ציר x לאורך המוט, הלהב השמאלי ב-x חיובי, פני הלהב מול z
export const SHAFT = 1.08;
export function buildPaddle(engine, color, low = false) {
  const g = new THREE.Group();
  const b = new Builder();
  b.rod('metal', [-0.66, 0, 0], [0.66, 0, 0], 0.0148, '#23282b', 10);
  for (const s of [1, -1]) {
    b.rod('rubber', [s * 0.27, 0, 0], [s * 0.41, 0, 0], 0.0168, '#111415', 10);
    const n = low ? 8 : 14;
    const rows = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const w = 0.086 * Math.pow(Math.sin(Math.PI * clamp(0.07 + t * 0.86)), 0.55) * lerp(0.82, 1.06, t);
      const x = 0.62 + t * (SHAFT - 0.62);
      const bend = 0.03 * t * t;
      const row = [];
      for (let j = 0; j < 10; j++) {
        const a = (j / 10) * Math.PI * 2;
        const y = Math.cos(a) * w;
        row.push([x * s, y, bend + Math.sin(a) * 0.007 * (1 - 0.6 * t) + Math.pow(Math.abs(y) / 0.09, 2) * 0.012]);
      }
      rows.push(s > 0 ? row : row.reverse());
    }
    const geo = loftGeo(rows, { capStart: true, capEnd: true });
    b.add('paint', geo, null, null, (x) => new THREE.Color(Math.abs(x) > 0.96 ? INK.foam : color));
  }
  g.add(b.build(propMats(engine)));
  return g;
}

// תנוחת המשוט במשיכה שמאלית: כיוון הלהב השמאלי ומרכז המוט, לפי שלב המשיכה
const DX = [[0, 0.58], [0.12, 0.54], [0.35, 0.65], [0.6, 0.76], [0.8, 0.88], [1, 0.8]];
const DY = [[0, -0.3], [0.12, -0.67], [0.35, -0.76], [0.6, -0.56], [0.8, -0.02], [1, 0.34]];
const DZ = [[0, 0.7], [0.12, 0.52], [0.35, 0.08], [0.6, -0.34], [0.8, -0.46], [1, -0.46]];
const CX = [[0, 0.02], [0.35, 0.0], [0.6, -0.03], [1, -0.02]];
const CY = [[0, 0.5], [0.12, 0.42], [0.35, 0.41], [0.6, 0.44], [0.8, 0.5], [1, 0.51]];
const CZ = [[0, 0.33], [0.12, 0.35], [0.35, 0.31], [0.6, 0.27], [1, 0.31]];
const TW = [[0, -44], [0.12, -40], [0.35, -6], [0.6, 34], [0.8, 42], [1, 42]];
export const PULL = 0.6;

export class Kayaker {
  constructor(engine, ch, colors, { low = false, power = 1 } = {}) {
    this.e = engine;
    this.ch = ch;
    this.power = power;
    this.root = new THREE.Group();
    this.boat = buildKayak(engine, colors, low);
    this.root.add(this.boat);
    this.pad = buildPaddle(engine, colors[0], low);
    this.root.add(this.pad);
    this.p = V();
    this.blade = V();
    this.reset(0, 0, 0);
  }
  reset(x, z, yaw) {
    this.p.set(x, 0, z);
    this.yaw = yaw;
    this.vx = this.vz = this.w = 0;
    this.pitch = this.vp = 0;
    this.roll = this.vr = 0;
    this.y = 0;
    this.vy = 0;
    this.sk = null; // משיכה פעילה
    this.since = 9;
    this.rep = 0;
    this.last = -1;
    this.C = V(0, 0.42, 0.36);
    this.D = V(1, 0, 0);
    this.tw = 0;
    this.time = Math.random() * 9;
    this.cap = null;
    this.over = 0;
    this.lean = 0;
    this.joy = 0;
    this.cut = 0;
    this.brk = 0;
    this.drip = 0;
    this.F = V(Math.sin(yaw), 0, Math.cos(yaw));
    this.wet = null;
    this._first = true;
  }
  get v() {
    return this.vx * Math.sin(this.yaw) + this.vz * Math.cos(this.yaw);
  }
  // side: 1 שמאל, ‎-1 ימין. q: איכות, T: משך
  stroke(side, q = 1, T = 0.64, boost = false) {
    // משיכה שנייה ברצף באותו צד מסובבת יותר. לסירוגין הסירה שומרת על קו ישר
    this.rep = side === this.last && this.since < 1.6 ? this.rep + 1 : 0;
    this.sk = { side, q, T, t: 0, boost, in: false, out: false, turn: [0.72, 1.45, 1.7][Math.min(2, this.rep)] };
    this.last = side;
    this.since = 0;
  }
  // התקדמות המשיכה. מעל 1: ממתין לבאה
  get u() {
    return this.sk ? this.sk.t / this.sk.T : 9;
  }

  step(dt, { brake = 0, assist = 0 } = {}, water) {
    this.time += dt;
    this.since += dt;
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    let vf = this.vx * s + this.vz * c;
    let vl = this.vx * c - this.vz * s;
    let thrust = 0;
    let tq = 0;
    let dip = 0;
    this.brk = damp(this.brk, brake ? 1 : 0, 9, dt);
    if (brake) this.bside = brake;
    if (this.sk) {
      const k = this.sk;
      k.t += dt;
      const u = k.t / k.T;
      if (u < PULL + 0.06 && u > 0.08) {
        const f = Math.sin((Math.PI * (u - 0.08)) / (PULL - 0.02));
        thrust = f * k.q * this.power * (k.boost ? 6.75 : 4.95) * (1 - this.over);
        tq = -k.side * f * k.turn * lerp(2.5, 2.1, smooth(1, 5, vf)) * (0.75 + 0.25 * k.q);
        dip = k.side * f * (k.boost ? 4.2 : 2.6);
      }
      if (u > 1.5) this.sk = null;
    }
    if (brake && !this.cap) {
      thrust -= vf > 0 ? 1.1 + vf * 1.15 : vf > -1.1 ? 1.2 : 0;
      tq += brake * (1.7 + 0.3 * Math.abs(vf));
      dip -= brake * 2;
    }
    // גרר: לאורך הסירה מעט, לרוחבה הרבה. השדרית הופכת החלקה הצידה לפנייה
    vf += (thrust - 0.1 * vf - 0.086 * vf * Math.abs(vf)) * dt;
    const l0 = vl;
    vl *= Math.exp(-(2.1 + 1.3 * Math.abs(vl)) * dt);
    vf = Math.sign(vf || 1) * Math.sqrt(vf * vf + 0.72 * (l0 * l0 - vl * vl));
    this.w += (tq + assist - (1.45 + 0.16 * Math.abs(vf)) * this.w) * dt;
    this.yaw = wrapAngle(this.yaw + this.w * dt);
    const s2 = Math.sin(this.yaw);
    const c2 = Math.cos(this.yaw);
    // המהירות נשמרת בעולם, והסירה מסתובבת תחתיה
    this.vx = vf * s + vl * c;
    this.vz = vf * c - vl * s;
    this.p.x += this.vx * dt;
    this.p.z += this.vz * dt;
    this.F.set(s2, 0, c2);
    // ציפה: גובה, שיפוע לאורך והטיה לרוחב לפי פני המים בארבע נקודות
    const h = (f, l) => water(this.p.x + s2 * f + c2 * l, this.p.z + c2 * f - s2 * l);
    const hb = h(1.5, 0);
    const hs = h(-1.5, 0);
    const hl = h(0, 0.42);
    const hr = h(0, -0.42);
    const ty = (hb + hs + hl + hr) / 4;
    const tp = -Math.atan((hb - hs) / 3) / DEG - thrust * 0.16;
    const tr = (Math.atan((hl - hr) / 0.84) / DEG) * 0.85 - dip - this.w * vf * 1.2;
    if (this._first) {
      this._first = false;
      this.y = ty;
      this.pitch = tp;
      this.roll = tr;
    }
    this.vy += ((ty - this.y) * 95 - this.vy * 13) * dt;
    this.y += this.vy * dt;
    this.vp += ((tp - this.pitch) * 60 - this.vp * 10) * dt;
    this.pitch += this.vp * dt;
    this.vr += ((tr - this.roll) * 42 - this.vr * 6.2) * dt;
    if (!this.cap) this.roll += this.vr * dt;
    this.root.position.set(this.p.x, this.y - this.over * 0.02, this.p.z);
    this.root.rotation.set(this.pitch * DEG, this.yaw, (this.roll + (this.cap?.a ?? 0)) * DEG, 'YXZ');
    this.root.updateMatrixWorld();
  }

  // תנוחת הגוף והמשוט, במערכת הסירה
  pose(dt, { look = null } = {}) {
    const { ch } = this;
    const rig = ch.rig;
    const C = V(0, 0.4, 0.31);
    const D = V(1, 0, 0);
    let tw = 0;
    let bend = 6;
    const u = this.u;
    if (this.sk && u < 1.35) {
      const k = this.sk.side;
      const t = clamp(u);
      // המשיכה הימנית היא תמונת ראי: הלהב השמאלי נמצא בכיוון ההפוך
      D.set(spline(DX, t), k * spline(DY, t), k * spline(DZ, t));
      C.set(k * spline(CX, t), spline(CY, t), spline(CZ, t));
      tw = k * spline(TW, t);
      bend = 13 + 4 * Math.cos(clamp(t / PULL) * Math.PI) + (this.sk.boost ? 4 : 0);
      const idle = smooth(1.0, 1.35, u);
      if (idle > 0) {
        D.lerp(V(1, 0, 0), idle);
        C.lerp(V(0, 0.4, 0.31), idle);
        tw *= 1 - idle;
      }
    } else {
      D.set(1, 0.05 * Math.sin(this.time * 1.3), 0.06 * Math.sin(this.time * 0.9));
      C.y += 0.008 * Math.sin(this.time * 1.8);
    }
    if (this.brk > 0.01) {
      const k = this.bside || 1;
      const f = 0.5 + 0.5 * Math.sin(this.time * 9);
      D.lerp(V(0.72, -k * 0.6, -k * (0.42 - 0.5 * f)), this.brk);
      C.lerp(V(-k * 0.03, 0.42, 0.33), this.brk);
      tw = lerp(tw, k * (26 - 16 * f), this.brk);
    }
    if (this.cap) {
      // הגוף צמוד לסירה, המשוט מקביל לצידה ואז נסחף לעומק
      const k = this.cap.side;
      const f = smooth(0, 1, this.cap.up ?? 0);
      D.lerp(V(0.35, -0.2, k * 0.92).lerp(V(0.9, -0.25 * k, k * 0.35), f), 1 - smooth(0.85, 1, f));
      C.lerp(V(k * 0.22, 0.36, 0.3).lerp(V(k * 0.04, 0.44, 0.36), f), 1 - smooth(0.85, 1, f));
      tw = lerp(k * 40, -k * 20, f);
      bend = lerp(26, 6, f);
    }
    if (this.joy > 0) {
      // המשוט מעל הראש
      const j = this.joy;
      D.lerp(V(1, 0.12 * Math.sin(this.time * 5), 0), j);
      C.lerp(V(0, 0.98 + 0.05 * Math.sin(this.time * 10), 0.05), j);
      tw *= 1 - j;
      bend = lerp(bend, -6, j);
    }
    const r = this.sk && u < 0.2 ? 20 : 26;
    this.D.lerp(D, 1 - Math.exp(-r * dt)).normalize();
    this.C.lerp(C, 1 - Math.exp(-r * dt));
    this.tw = damp(this.tw, tw, 16, dt);
    this.lean = damp(this.lean, clamp(-this.w * this.v * 3 - this.roll * 0.55, -20, 20), 8, dt);

    rig.reset();
    rig.hip.set(SEAT.x, SEAT.y - 0.965, SEAT.z);
    rig.rot('hips', -3, this.tw * 0.1, -this.lean * 0.1);
    rig.rot('spine', bend, this.tw * 0.44, -this.lean * 0.5);
    rig.rot('chest', bend * 0.5, this.tw * 0.48, -this.lean * 0.4);
    rig.torso();
    rig.look(look ? V().copy(look).applyQuaternion(this.root.quaternion.clone().invert()) : V(0, -0.08, 1), 1, 75, 35);
    for (const s of ['L', 'R']) rig.legFK(s, 91, 8, 0, 9, 48);
    const G = 0.35;
    for (const [s, k] of [['L', 1], ['R', -1]]) {
      const h = V().copy(this.C).addScaledVector(this.D, k * G);
      const bar = V().copy(this.D).multiplyScalar(-k);
      rig.grip(s, h, bar, V(0, -0.45, 0.9), V(k * 0.75, -0.75, -0.25), 1);
    }
    // מסגרת המשוט: x לאורך המוט, z קדימה
    const Z = V(0, 0, 1).addScaledVector(this.D, -this.D.z).normalize();
    const Y = V().crossVectors(Z, this.D);
    this.pad.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(this.D, Y, Z));
    this.pad.position.copy(this.C);
    ch.group.position.copy(this.root.position);
    ch.group.quaternion.copy(this.root.quaternion);
    ch.apply(dt);
    // קצה הלהב הפעיל בעולם
    const k = this.sk?.side ?? this.last;
    this.blade.copy(this.C).addScaledVector(this.D, k * 0.9).applyQuaternion(this.root.quaternion).add(this.root.position);
  }

  // ---- התהפכות וגלגול חזרה ----
  capsize(side) {
    if (this.cap) return;
    this.cap = { side, t: 0, a: 0, up: null };
    this.sk = null;
  }
  righting() {
    if (this.cap && this.cap.up == null && this.cap.t > 0.75) this.cap.up = 0;
  }
  // מחזיר 'in' בכניסה למים ו-'up' ביציאה
  capStep(dt) {
    const c = this.cap;
    if (!c) return null;
    const t0 = c.t;
    c.t += dt;
    let ev = null;
    if (c.up == null) {
      c.a = c.side * -180 * smooth(0, 0.72, c.t);
      this.over = smooth(0.2, 0.6, c.t);
      if (t0 < 0.3 && c.t >= 0.3) ev = 'in';
    } else {
      c.up += dt / 0.95;
      // ממשיכים את הסיבוב עד שהסירה מתיישרת, עם מעט תנופה עודפת
      const k = smooth(0, 1, c.up);
      c.a = c.side * (-180 - 180 * k - 9 * Math.sin(clamp((c.up - 0.75) / 0.25) * Math.PI));
      this.over = 1 - smooth(0.35, 0.9, c.up);
      if (c.up >= 1) {
        this.cap = null;
        this.over = 0;
        this.roll = 0;
        this.vr = -c.side * 30;
        ev = 'up';
      }
    }
    return ev;
  }
}
