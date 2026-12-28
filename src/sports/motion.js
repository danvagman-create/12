// תנועה על משטח גובה: מגע עם הקרקע, ניתוק, מעוף ונחיתה.
// משותף לגלגלים (סקייט, BMX, אופני הרים) ולשלג (סנובורד, סקי). H(x, z) הוא אותה פונקציה שבונה את הרשת.
import * as THREE from '../../vendor/three.min.js';
import { G, clamp, damp } from '../core/math.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const _s = V();
const _n = V();
const _t = V();
const _m = new THREE.Matrix4();
export const SUB = 1 / 120;

export class Motion {
  constructor(H, { eps = 0.1, stick = 1.5, wall = true } = {}) {
    this.H = H;
    this.eps = eps;
    this.stick = stick;
    this.wall = wall;
    this.p = V();
    this.v = V();
    this.f = V(0, 0, 1); // כיוון החרטום
    this.n = V(0, 1, 0); // נורמל הקרקע
    this.up = V(0, 1, 0); // נורמל חלק, לתצוגה ולאוויר
    this.air = false;
    this.airT = 0;
    this.slip = 0;
    this.load = 1;
    this.impact = 0;
    this.spin = 0; // סיבוב מצטבר באוויר, ברדיאנים
    this.target = V(0, 1, 0);
  }
  normal(x, z, out = _n, e = this.eps) {
    const H = this.H;
    out.set(H(x - e, z) - H(x + e, z), 2 * e, H(x, z - e) - H(x, z + e));
    return out.normalize();
  }
  place(x, z, yaw, speed = 0) {
    this.p.set(x, this.H(x, z), z);
    this.normal(x, z, this.n);
    this.up.copy(this.n);
    this.f.set(Math.sin(yaw), 0, Math.cos(yaw));
    this.f.addScaledVector(this.n, -this.f.dot(this.n)).normalize();
    this.v.copy(this.f).multiplyScalar(speed);
    this.air = false;
    this.airT = 0;
    this.spin = 0;
    this.slip = 0;
  }
  get speed() {
    return this.v.length();
  }
  get vf() {
    return this.v.dot(this.f);
  }
  get yaw() {
    return Math.atan2(this.f.x, this.f.z);
  }
  // o: { drive, brake, crr, cd, grip, turn (רדיאן לשנייה), slide }
  ground(dt, o) {
    const { p, v, f, n } = this;
    const gn = G * n.y;
    v.x += gn * n.x * dt;
    v.y += (gn * n.y - G) * dt;
    v.z += gn * n.z * dt;
    f.addScaledVector(n, -f.dot(n)).normalize();
    if (o.turn) f.applyAxisAngle(n, o.turn * dt);
    const s = _s.crossVectors(n, f);
    let vf = v.dot(f);
    let vs = v.dot(s);
    vf += (o.drive ?? 0) * dt;
    const res = ((o.crr ?? 0.01) * gn * this.load + (o.cd ?? 0.004) * vf * vf + (o.brake ?? 0)) * dt;
    vf = Math.abs(vf) <= res ? 0 : vf - Math.sign(vf) * res;
    this.slip = vs;
    const lat = (o.grip ?? 14) * Math.max(0.25, this.load) * dt;
    const cut = Math.abs(vs) <= lat ? vs : Math.sign(vs) * lat;
    vs -= cut;
    // חלק מהמהירות הצידית חוזר לכיוון הנסיעה, כמו קצה שחותך
    if (o.carve && vf > 0) vf += Math.abs(cut) * o.carve * clamp(Math.abs(cut) / Math.max(vf, 1)) ;
    v.copy(f).multiplyScalar(vf).addScaledVector(s, vs);
    const ox = p.x;
    const oy = p.y;
    const oz = p.z;
    p.addScaledVector(v, dt);
    const h = this.H(p.x, p.z);
    const dx = Math.hypot(p.x - ox, p.z - oz);
    const rise = h - oy;
    if (this.wall && rise > 0.09 && rise > 4.2 * dx + 0.02) {
      // קיר: מוצאים את כיוון הפגיעה
      const q = this.normal(ox, oz, _t, 0.22);
      _t.y = 0;
      if (q.lengthSq() < 1e-6) _t.copy(v).setY(0).multiplyScalar(-1);
      _t.normalize();
      const into = -v.dot(_t);
      p.set(ox, oy, oz);
      if (into > 0) v.addScaledVector(_t, into * 1.12);
      v.y = Math.min(v.y, 0);
      this.impact = Math.max(0, into);
      return 'wall';
    }
    const n1 = this.normal(p.x, p.z, _n);
    const vn = v.dot(n1);
    const need = vn / dt;
    const gap = p.y - h;
    this.load = damp(this.load, clamp(n1.y - (need / G) * 0.5, 0.1, 3), 30, dt);
    if (gap > 0.09 || (vn > 0 && need > G * n1.y * this.stick + 1.2)) {
      this.air = true;
      this.airT = 0;
      this.spin = 0;
      p.y = Math.max(p.y, h);
      this.from = p.clone();
      this.fromN = n.clone();
      return 'air';
    }
    p.y = h;
    const sp = v.length();
    v.addScaledVector(n1, -vn);
    this.impact = Math.max(0, -vn);
    if (-vn < 0.2 * sp && v.lengthSq() > 1e-8) v.setLength(sp);
    n.copy(n1);
    this.up.lerp(n1, 1 - Math.exp(-26 * dt)).normalize();
    return null;
  }
  // o: { spin (רדיאן לשנייה), cd, level (קצב יישור), g }
  fly(dt, o = {}) {
    const { p, v, f, up } = this;
    v.y -= (o.g ?? G) * dt;
    if (o.cd) v.multiplyScalar(Math.max(0, 1 - o.cd * v.length() * dt));
    p.addScaledVector(v, dt);
    this.airT += dt;
    // הגוף נוטה בהדרגה אל המשטח שעליו ינחתו
    const k = 1 - Math.exp(-(o.level ?? 3) * dt);
    up.lerp(this.target, k).normalize();
    f.addScaledVector(up, -f.dot(up));
    if (f.lengthSq() < 1e-6) f.copy(v).setY(0);
    f.normalize();
    if (o.spin) {
      f.applyAxisAngle(up, o.spin * dt);
      this.spin += o.spin * dt;
    }
    const h = this.H(p.x, p.z);
    if (p.y > h) return null;
    const n1 = this.normal(p.x, p.z, _n);
    const vn = v.dot(n1);
    if (this.wall && h - p.y > 0.4 && this.airT > 0.05) {
      // פגיעה בצד של מכשול
      p.addScaledVector(v, -dt);
      const q = this.normal(p.x, p.z, _t, 0.3);
      q.y = 0;
      q.normalize();
      const into = -v.dot(q);
      this.impact = Math.max(0, into);
      if (into > 0) v.addScaledVector(q, into * 1.25);
      return 'wall';
    }
    if (vn >= 0 && h - p.y < 0.05) return null;
    p.y = h;
    this.impact = Math.max(0, -vn);
    v.addScaledVector(n1, -Math.min(0, vn));
    this.n.copy(n1);
    this.air = false;
    this.load = 1.4;
    return 'land';
  }
  // ניתוק יזום מהקרקע (אולי, קפיצה)
  leave() {
    this.air = true;
    this.airT = 0;
    this.spin = 0;
    this.from = this.p.clone();
    this.fromN = this.n.clone();
  }
  // חיזוי נחיתה: זמן, מקום ונורמל
  predict(g = G) {
    const st = 1 / 40;
    let { x, y, z } = this.p;
    let vy = this.v.y;
    for (let t = 0; t < 5; t += st) {
      vy -= g * st;
      x += this.v.x * st;
      y += vy * st;
      z += this.v.z * st;
      const h = this.H(x, z);
      if (y <= h && vy < 2) return { t: t + st, x, y: h, z, n: this.normal(x, z, V(), 0.25), vy };
    }
    return { t: 5, x, y, z, n: V(0, 1, 0), vy };
  }
  // זווית בין החרטום לכיוון התנועה במישור הקרקע, ברדיאנים עם סימן
  align(n = this.n) {
    const a = _s.copy(this.v).addScaledVector(n, -this.v.dot(n));
    if (a.lengthSq() < 0.04) return 0;
    a.normalize();
    const b = _t.copy(this.f).addScaledVector(n, -this.f.dot(n)).normalize();
    return Math.atan2(_n.crossVectors(b, a).dot(n), b.dot(a));
  }
  // סיבוב הגוף: y = up, z = f
  quat(out, up = this.up, f = this.f) {
    const z = _t.copy(f).addScaledVector(up, -f.dot(up)).normalize();
    const x = _s.crossVectors(up, z).normalize();
    return out.setFromRotationMatrix(_m.makeBasis(x, up, z));
  }
}
export { UP };
