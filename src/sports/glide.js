// מערכת הגלישה בשלג: קצוות, חריתה, החלקה לבלימה, מעוף, סלטות והתזת שלג. משותפת לסנובורד ולסקי.
import * as THREE from '../../vendor/three.min.js';
import { WheelSport } from './wheels.js';
import { mountH, RUN } from '../world/slopes.js';
import { G, clamp, damp, lerp, smooth, Spring } from '../core/math.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class GlideSport extends WheelSport {
  // minR: רדיוס חריתה, latG: תאוצה צידית מבוקשת, grip: אחיזת הקצה, edge: מהירות החלפת קצה
  spec = { minR: 5.5, latG: 12.5, grip: 11.5, edge: 5, crr: 0.045, cd: 0.0072, tuck: 0.0048, scrub: 6.2 };

  initGlide() {
    this.initMotion({ eps: 0.16, stick: 1.55 });
    this.cr = new Spring(0.25, 2.8, 0.7);
    this.ln = new Spring(0, 2.2, 0.85);
    this.edge = 0;
    this.skid = 0;
    this.charge = 0;
    this.flipA = 0;
    this.flipV = 0;
    this.spinV = 0;
    this.lat = 0;
    this.spr = 0;
  }
  height(x, z) {
    return mountH(x, z);
  }
  // מרחק במורד מקצה הרמה
  get d() {
    return this.m.p.z - RUN.z0;
  }

  // צעד על השלג. steer: ‎-1..1 (חיובי ימינה על המסך), tuck, brake 0..1, push: דחיפה בהתחלה
  slide(h, { steer = 0, tuck = 0, brake = 0, push = 0, soft = 0 }) {
    const m = this.m;
    const s = this.spec;
    const v = m.speed;
    this.edge = damp(this.edge, steer, s.edge, h);
    this.skid = damp(this.skid, brake, brake > this.skid ? 7 : 5, h);
    const k = Math.min(1 / s.minR, (s.latG * (1 - 0.35 * this.skid)) / Math.max(1, v * v));
    // כמעט בעמידה הפנייה היא סיבוב במקום
    const tr = -this.edge * (v * k + 1.5 * clamp(1 - v / 2.5));
    const lat = tr * v;
    const res = Math.abs(lat) * 0.05 + this.skid * s.scrub * smooth(0, 2.5, v) + soft * (1.4 + v * 0.42);
    const ev = m.ground(h, { crr: s.crr, cd: lerp(s.cd, s.tuck, tuck), grip: s.grip * (1 - 0.45 * this.skid), carve: 0.25, turn: tr, drive: push * 2.2 * clamp(1 - v / 5), brake: res });
    this.lat = lat;
    this.scr = clamp((Math.abs(lat) / s.latG) * 0.65 + this.skid * 0.9 + Math.abs(m.slip) * 0.5 + soft);
    return ev;
  }

  // ---- התזת שלג ----
  // side: צד הקצה הפעיל, len: אורך הלוח
  spray(dt, { len = 1.3, k = this.scr, pos = this.m.p } = {}) {
    const m = this.m;
    const v = m.speed;
    const rate = k * k * smooth(1.5, 12, v) * 210 * (0.4 + 0.6 * this.e.q.detail);
    this.spr += rate * dt;
    const side = Math.sign(this.edge || 1) * (this.skid > 0.3 ? 0.3 : 1);
    const sx = -m.f.z * side; // ימינה על המסך = הצד של הפנייה
    const sz = m.f.x * side;
    while (this.spr > 1) {
      this.spr -= 1;
      const t = (Math.random() - 0.65) * len;
      const o = -0.12;
      const sp = 0.8 + Math.random() * 2.6 * k;
      const fw = this.skid > 0.3 ? 0.75 : 0.42;
      const puff = Math.random() < 0.4;
      this.fx.emit({
        p: [pos.x + m.f.x * t - sx * o, pos.y + 0.03, pos.z + m.f.z * t - sz * o],
        v: [m.v.x * fw - sx * sp + (Math.random() - 0.5) * 0.9, m.v.y * fw + 0.6 + Math.random() * 1.7 * k, m.v.z * fw - sz * sp + (Math.random() - 0.5) * 0.9],
        size: puff ? 0.16 : 0.035 + Math.random() * 0.03, grow: puff ? 4.2 : 0.8, life: puff ? 0.7 + Math.random() * 0.5 : 0.55 + Math.random() * 0.3, alpha: puff ? 0.17 : 0.8, color: [0.93, 0.96, 1], kind: puff ? 0 : 2, gravity: puff ? 1.6 : 9.4, drag: puff ? 1.9 : 0.5,
      });
    }
  }
  puffLand(k) {
    const m = this.m;
    this.fx.burst(Math.round(10 + 22 * k), { p: [m.p.x, m.p.y + 0.05, m.p.z], v: [m.v.x * 0.45, 0.5 + k, m.v.z * 0.45], size: 0.26, grow: 3.4, life: 0.8, alpha: 0.28, color: [0.94, 0.97, 1], kind: 0, gravity: 1.8, drag: 2 }, 2.2 * k + 0.5, 0.9);
    this.fx.burst(Math.round(16 * k), { p: [m.p.x, m.p.y + 0.05, m.p.z], v: [m.v.x * 0.5, 1.4, m.v.z * 0.5], size: 0.04, grow: 0.8, life: 0.6, alpha: 0.85, color: [0.95, 0.98, 1], kind: 2, gravity: 9.6, drag: 0.5 }, 2.4, 1.4);
  }

  glideSound() {
    const m = this.m;
    const on = !this.bail && !m.air ? smooth(0.5, 8, m.speed) : 0;
    this.au.loop('snow', on * (0.22 + 0.55 * (this.scr ?? 0)), 0.3 + 0.35 * smooth(4, 20, m.speed) + 0.35 * (this.scr ?? 0));
    this.au.loop('wind', 0.06 + smooth(6, 24, m.speed) * 0.42, 0.35 + 0.4 * smooth(8, 24, m.speed));
    this.e.post.fx.speed = damp(this.e.post.fx.speed, smooth(11, 23, m.speed) * 0.55, 4, 1 / 60);
  }
  // מצלמה מאחור שנוטה עם המדרון, כדי לראות את ההמשך
  glideCam(dt, { dist = 4.3, stiff = 3.2, up = 1.0, ahead = 1.6, roll = 0.09, follow = 0.85 } = {}) {
    const m = this.m;
    const t = this.bail > 0 ? V().copy(this.rag.pel).setY(this.rag.pel.y - 0.5) : m.p;
    const h = Math.hypot(m.v.x, m.v.z);
    if (h > 1.2 && this.bail <= 0) this.cy = Math.atan2(m.v.x, m.v.z) * follow;
    this.cy ??= 0;
    const s = Math.sin(this.cy);
    const c = Math.cos(this.cy);
    // שיפוע ממוצע לפנים, במקום הגלישה
    const gr = Math.atan((mountH(t.x - s * 3, t.z - c * 3) - mountH(t.x + s * 9, t.z + c * 9)) / 12);
    this.gr = damp(this.gr ?? gr, m.air ? Math.max(gr, 0.3) : gr, 2.4, dt);
    const hi = m.air ? smooth(0, 3.5, m.p.y - mountH(m.p.x, m.p.z)) : 0;
    this.hi = damp(this.hi ?? 0, hi, 3, dt);
    this.cam.chase(dt, t, {
      yaw: this.cy, dist: (this.bail > 0 ? 5 : dist) + this.hi * 0.9, height: 0.2, lookUp: up - this.gr * ahead * 0.7, lookAhead: this.bail > 0 ? 0 : ahead, speed: m.speed, stretch: 0.05, fov: 57, fovK: 13, stiff,
      pitch: this.bail > 0 ? 0.55 : 0.13 + this.gr * 0.92 + this.hi * 0.05, followY: 13, roll: -(this.ln.x ?? 0) * roll, input: this.in, clear: 0.7,
    });
  }
  respawn() {
    super.respawn();
    this.edge = this.skid = this.charge = this.flipA = this.flipV = this.spinV = this.lat = this.scr = 0;
    this.cy = this.safe.yaw;
  }
}
export { V, G };
