// מערכת הגלגלים: תאוצה, היגוי, קפיצות, מעקות ונחיתה. בסיס לסקייטבורד, BMX ואופני הרים.
import * as THREE from '../../vendor/three.min.js';
import { Sport } from './base.js';
import { Motion, SUB, UP } from './motion.js';
import { Ragdoll } from '../human/ragdoll.js';
import { G, clamp, damp, wrapAngle, noise2 } from '../core/math.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _q = new THREE.Quaternion();

export class WheelSport extends Sport {
  // לדריסה: height(x, z), מפרט הרכב spec
  spec = { maxTurn: 2.6, minR: 1.6, latG: 9, crr: 0.012, cd: 0.006, grip: 16 };

  initMotion(opt) {
    this.m = new Motion((x, z) => this.height(x, z), opt);
    this.rag = new Ragdoll();
    this.focus = this.m.p;
    this.acc = 0;
    this.steer = 0;
    this.q = new THREE.Quaternion();
    this.bail = 0;
    this.safe = { x: 0, z: 0, yaw: 0 };
  }
  // צעדי פיזיקה קבועים
  substeps(dt, fn) {
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= SUB) {
      this.acc -= SUB;
      if (fn(SUB) === false) {
        this.acc = 0;
        break;
      }
    }
  }
  // קצב סיבוב לפי מהירות: רדיוס מינימלי ותאוצה צידית מוגבלת
  turnRate(steer, dt, speed = Math.abs(this.m.vf)) {
    const s = this.spec;
    this.steer = damp(this.steer, steer, s.steerRate ?? 7, dt);
    const k = Math.min(1 / s.minR, s.latG / Math.max(0.5, speed * speed));
    // כמעט בעמידה אפשר לסובב במקום
    const pivot = (s.pivot ?? 2.4) * clamp(1 - speed / 1.4);
    return clamp(this.steer * (speed * k + pivot), -s.maxTurn, s.maxTurn);
  }

  // ---- אוויר: סיבובים וסלטות ----
  // תחילת מעוף
  liftOff(pop, my = 0) {
    this.airV = this.m.speed;
    this.lockY = Math.abs(my) > 0.3 ? Math.sign(my) : 0; // מקש שהוחזק לפני הניתוק לא מתחיל סלטה
    this.flipA = 0;
    this.flipV = 0;
    this.pred = this.m.predict();
    this.predT = 0;
    this.y0 = this.m.p.y;
    this.pl.blend(pop ? 0.12 : 0.18);
  }
  // צעד באוויר. spin, flip: קלט ‎-1..1. מחזיר אירוע נחיתה
  soar(h, { spin = 0, flip = 0, rate = 6.2, flipRate = 5.4 }) {
    const m = this.m;
    this.spinV = damp(this.spinV, -spin * rate, 5.5, h);
    this.flipV = damp(this.flipV, flip * flipRate, flip ? 5 : 3.2, h);
    if (!flip && Math.abs(this.flipA) > 0.05) {
      // עזרה קלה בסיום הסלטה, אם כמעט הושלם סיבוב
      const near = Math.round(this.flipA / (Math.PI * 2)) * Math.PI * 2;
      const e = near - this.flipA;
      if (Math.abs(e) < 0.95) this.flipV += e * 16 * h;
    }
    this.flipA += this.flipV * h;
    this.predT -= h;
    if (this.predT <= 0) {
      this.predT = 0.06;
      this.pred = m.predict();
    }
    m.target.copy(this.pred.n).lerp(UP, 0.2).normalize();
    return m.fly(h, { spin: this.spinV, level: 3.4, cd: 0.0022 });
  }
  // קלט הסלטה, אחרי שחרור המקש שהוחזק על הקרקע
  flipKey(y) {
    if (this.lockY && y * this.lockY < 0.3) this.lockY = 0;
    return this.lockY ? 0 : y;
  }
  // סיבוב הסלטה סביב ציר רוחבי לכיוון התנועה
  flipQ(out = _q) {
    const v = this.m.v;
    const l = Math.hypot(v.x, v.z) || 1;
    return out.setFromAxisAngle(V(v.z / l, 0, -v.x / l), this.flipA);
  }
  get flips() {
    return Math.round(Math.abs(this.flipA) / (Math.PI * 2));
  }
  // סטייה מסלטה שלמה, ברדיאנים
  get flipOff() {
    return Math.abs(wrapAngle(this.flipA));
  }

  // ---- עצים ומכשולים מהאזור ----
  hitTree(r = 0.28) {
    const p = this.m.p;
    for (const [x, z, cr] of this.zone.circles) {
      const dx = p.x - x;
      const dz = p.z - z;
      if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
      if (dx * dx + dz * dz < (cr + r) ** 2 && p.y - this.height(x, z) < 3) return [dx, dz];
    }
    return null;
  }

  // ---- מעקות ----
  findRail(rails, { reach = 0.5, below = 0.3, above = 0.42 } = {}) {
    const { p, v } = this.m;
    if (v.y > 1.4) return null;
    let best = null;
    let bd = reach;
    for (const r of rails) {
      const t = ((p.x - r.a.x) * r.dir.x + (p.z - r.a.z) * r.dir.z) / (r.dir.x ** 2 + r.dir.z ** 2);
      if (t < 0.05 || t > r.len - 0.15) continue;
      const x = r.a.x + r.dir.x * t;
      const y = r.a.y + r.dir.y * t;
      const z = r.a.z + r.dir.z * t;
      const d = Math.hypot(p.x - x, p.z - z);
      const dy = p.y - y;
      if (d < bd && dy < above && dy > -below) {
        const along = v.x * r.dir.x + v.z * r.dir.z;
        if (Math.abs(along) < 1.1) continue;
        bd = d;
        best = { r, t, sign: Math.sign(along), v: Math.abs(along), d };
      }
    }
    return best;
  }
  // שיווי משקל: מטוטלת הפוכה. מחזיר false כשנופלים
  balanceStep(b, dt, input, { gain = 2.4, noise = 0.9, control = 5.2 } = {}) {
    b.t += dt;
    const hard = 1 + b.t * 0.16;
    b.v += (b.x * gain * hard + noise2(b.t * 1.7, b.seed) * noise * hard + input * control) * dt;
    b.v *= 1 - 1.1 * dt;
    b.x += b.v * dt;
    return Math.abs(b.x) < 1;
  }

  // ---- נפילה ----
  crash(why, { vel = null, spin = null, time = 2.1 } = {}) {
    if (this.bail > 0) return;
    this.bail = time;
    this.fallT = 0;
    const v = vel ?? this.m.v.clone();
    this.pl.apply(1);
    this.rag.start(this.pl, v.clone().setY(Math.max(v.y, 0.6)), spin ?? V((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4).add(V(this.m.f.z, 0, -this.m.f.x).multiplyScalar(2 + v.length() * 0.35)), (x, z) => this.height(x, z), { friction: 0.62, bounce: 0.22 });
    this.toast('נפילה', why, 'bad');
    this.au.fall(clamp(v.length() / 9, 0.3, 1));
    this.cam.shake(0.09, 0.4);
    this.onCrash?.(v);
  }
  // מחזיר true בזמן נפילה
  crashStep(dt) {
    if (this.bail <= 0) return false;
    this.bail -= dt;
    this.fallT += dt;
    this.rag.step(dt);
    this.rag.pose(this.pl);
    this.m.p.set(this.rag.pel.x, this.height(this.rag.pel.x, this.rag.pel.z), this.rag.pel.z);
    this.crashProp?.(dt);
    if (this.bail <= 0) {
      this.bail = 0;
      this.rag.on = false;
      this.pl.group.quaternion.identity();
      this.respawn();
    }
    return true;
  }
  // ציוד שמתנתק בנפילה ומחליק על הקרקע. o: אובייקט, v מהירות, w סיבוב, r: גובה המרכז מעל הקרקע
  loosen(list) {
    this.loose = list.map((q) => ({ r: 0.03, fr: 1.6, ...q, v: q.v.clone(), w: q.w ?? V((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 7, (Math.random() - 0.5) * 9) }));
  }
  stepLoose(dt) {
    for (const q of this.loose ?? []) {
      const p = q.o.position;
      q.v.y -= G * dt;
      p.addScaledVector(q.v, dt);
      const h = this.height(p.x, p.z);
      if (p.y < h + q.r) {
        p.y = h + q.r;
        const n = this.m.normal(p.x, p.z, V());
        const vn = q.v.dot(n);
        if (vn < 0) q.v.addScaledVector(n, -vn * (vn < -1.2 ? 1.25 : 1));
        q.v.multiplyScalar(Math.max(0, 1 - q.fr * dt));
        q.w.multiplyScalar(Math.max(0, 1 - 7 * dt));
        // הציוד נשכב על הקרקע
        const up = (q.ax === 'x' ? V(1, 0, 0) : V(0, 1, 0)).applyQuaternion(q.o.quaternion);
        const s = Math.sign(up.dot(n)) || 1;
        q.o.quaternion.premultiply(new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(up.multiplyScalar(s), n), Math.min(1, 6 * dt)));
      }
      q.o.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(q.w.clone().normalize(), q.w.length() * dt)).normalize();
    }
  }
  respawn() {
    this.loose = null;
    const s = this.safe;
    this.m.place(s.x, s.z, s.yaw, 1.5);
    this.pl.blend(0.45);
    this.cam.ease(0.55);
  }
  // קול גלגול לפי מהירות
  rollSound(name, k, pitch) {
    this.au.loop(name, k, pitch);
  }
}
export { G, V, wrapAngle };
