// שחיין: זינוק מהבלוק, גלישה, חתירה, היפוך בקיר ונגיעה. אותו גוף ואותה פיזיקה לשחקן וליריבים.
// מערכת הגוף: y מהרגליים לראש, z מהגב לבטן, x לצד שמאל. th: הזווית מהאנך קדימה (90 = שכיבה על הבטן).
import * as THREE from '../../vendor/three.min.js';
import { eq } from '../human/rig.js';
import { G, DEG, clamp, damp, lerp, smooth, spline } from '../core/math.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const HIP = 0.965;
const REACH = 1.02; // מהאגן ועד קצות האצבעות בהושטה
const BLOCK = 0.685;
const _m = new THREE.Matrix4();
const _q = Q();

// מסלול כף היד בחתירה, יחסית לכתף שמאל. 0: כניסה, 0.52: יציאה ליד הירך, ואז החזרה מעל המים
const PX = [[0, -0.02], [0.1, -0.03], [0.2, 0.05], [0.32, -0.04], [0.44, 0.03], [0.53, 0.1], [0.65, 0.27], [0.78, 0.28], [0.9, 0.12], [1, -0.02]];
const PY = [[0, 0.52], [0.1, 0.53], [0.2, 0.42], [0.32, 0.03], [0.44, -0.33], [0.53, -0.47], [0.65, -0.21], [0.78, 0.13], [0.9, 0.42], [1, 0.52]];
const PZ = [[0, 0.03], [0.1, 0.07], [0.2, 0.27], [0.32, 0.44], [0.44, 0.27], [0.53, 0.0], [0.65, -0.06], [0.78, -0.05], [0.9, -0.03], [1, 0.03]];
const FY = [[0, 1], [0.1, 0.95], [0.2, 0.45], [0.32, 0.05], [0.44, -0.5], [0.53, -1], [0.65, -0.55], [0.78, 0.15], [0.9, 0.75], [1, 1]];
const FZ = [[0, 0.2], [0.1, 0.3], [0.2, 0.9], [0.32, 1], [0.44, 0.85], [0.53, 0.1], [0.65, 0.8], [0.78, 0.95], [0.9, 0.55], [1, 0.2]];
const NY = [[0, -0.2], [0.1, -0.35], [0.2, -0.9], [0.32, -1], [0.44, -0.85], [0.53, 0], [0.65, -0.5], [0.78, -0.85], [0.9, -0.6], [1, -0.2]];
const NZ = [[0, 1], [0.1, 0.95], [0.2, 0.45], [0.32, 0.1], [0.44, -0.5], [0.53, 0.2], [0.65, -0.3], [0.78, 0.1], [0.9, 0.7], [1, 1]];

export class Swimmer {
  constructor(ch, lane, P) {
    this.ch = ch;
    this.lane = lane;
    this.P = P;
    this.z = P.z0 + (lane + 0.5) * P.lw;
    this.p = V();
    this.hand = { L: V(), R: V() };
    this.feet = V();
    this.reset();
  }
  reset() {
    this.st = 'block';
    this.t = 0;
    this.k = 0; // 0 עומד, 1 היכון
    this.dir = 1;
    this.lap = 0;
    this.x = this.P.x0 - 0.52;
    this.y = BLOCK + HIP;
    this.v = 0;
    this.vy = 0;
    this.th = 0;
    this.ro = 0;
    this.cyc = 0;
    this.br = 0; // נשימה: סיבוב הראש
    this.fx = 0;
    this.time = Math.random() * 9;
    this.fin = null;
    this.s = 0;
    this.yaw = 0;
  }
  get wall() {
    return this.dir > 0 ? this.P.x1 : this.P.x0;
  }
  // מרחק האגן מהקיר שלפנים
  get left() {
    return (this.wall - this.x) * this.dir;
  }
  // התקדמות במטרים, 0 עד 50
  get dist() {
    const L = this.P.x1 - this.P.x0;
    const a = this.dir > 0 ? this.x - this.P.x0 + REACH : L + this.P.x1 - this.x + REACH;
    return clamp(this.st === 'done' ? 50 : a, 0, 50);
  }
  set(st) {
    this.st = st;
    this.t = 0;
  }
  go(q = 1) {
    this.set('dive');
    this.q0 = q;
    this.ch.blend(0.05);
  }
  // היפוך: q איכות התזמון 0..1
  flip(q) {
    this.set('turn');
    this.tq = q;
    this.T = lerp(1.12, 0.74, q);
    this.xs = this.x;
    this.ys = this.y;
    this.v0 = this.v;
    this.ch.blend(0.08);
  }
  // נגיעה בקיר בלי היפוך
  touchTurn() {
    this.flip(0);
    this.T = 1.45;
  }

  // vt: מהירות השיוט שהשחיין מכוון אליה
  step(dt, vt, rate = 0.8) {
    this.t += dt;
    this.time += dt;
    const P = this.P;
    const t = this.t;
    const y0 = P.y;
    if (this.st === 'block') return;
    if (this.st === 'dive') {
      const push = 0.27;
      if (t < push) {
        const k = smooth(0, push, t);
        this.x = lerp(P.x0 - 0.5, P.x0 + 0.42, k * k);
        this.y = lerp(1.22, 1.5, k);
        this.th = lerp(0, 74, k);
        if (t + dt >= push) {
          this.v = lerp(3.9, 4.7, this.q0);
          this.vy = 1.05;
        }
      } else {
        this.vy -= G * dt;
        this.x += this.v * dt;
        this.y += this.vy * dt;
        // הגוף מסתובב קדימה עד כניסה בזווית
        this.th = lerp(74, 128, smooth(push, push + 0.6, t));
        if (this.y < y0 + 0.36) {
          this.set('glide');
          this.first = true;
          this.s = 0;
          this.splash = 1;
        }
      }
    } else if (this.st === 'glide') {
      const S = this.first ? 5.4 : 3.6;
      this.s += this.v * dt;
      const u = clamp(this.s / S);
      const deep = this.first ? 0.92 : 0.5;
      const ty = y0 - lerp(deep, 0.12, smooth(0.35, 1, u));
      this.vy += ((ty - this.y) * 26 - this.vy * 9.5) * dt;
      this.y += this.vy * dt;
      const kick = 1 + 0.22 * Math.sin(this.time * 14);
      this.v += (1.35 * kick - 0.3 * this.v * this.v) * dt;
      this.x += this.v * this.dir * dt;
      const a = 90 - (Math.atan2(this.vy, Math.max(0.6, this.v)) / DEG) * 0.85;
      this.th = damp(this.th, clamp(a, 62, 136), this.first && t < 0.25 ? 5 : 9, dt);
      this.ro = damp(this.ro, 0, 7, dt);
      if (this.s > S || (u > 0.6 && this.v < 1.9)) {
        this.set('swim');
        this.cyc = 0;
        this.ch.blend(0.16);
      }
    } else if (this.st === 'swim') {
      this.cyc += dt * rate;
      // כל משיכה דוחפת, והמים בולמים: המהירות פועמת
      const pulse = 1 + 0.55 * Math.sin(this.cyc * 4 * Math.PI - 0.9);
      this.v += 0.62 * (vt * vt * pulse - this.v * this.v) * dt;
      this.x += this.v * this.dir * dt;
      this.vy = 0;
      this.y = damp(this.y, y0 - 0.115 + 0.012 * Math.sin(this.cyc * 4 * Math.PI), 6, dt);
      this.th = damp(this.th, 92.5, 6, dt);
      this.ro = damp(this.ro, 0, 6, dt);
    } else if (this.st === 'turn') {
      const u = clamp(t / this.T);
      const w = this.wall;
      const plant = 0.6;
      const near = w - this.dir * 0.5;
      if (u < plant) {
        const k = u / plant;
        this.x = lerp(this.xs, near, smooth(0, 0.92, k) * 0.7 + k * 0.3);
        this.y = lerp(this.ys, y0 - 0.45, smooth(0, 1, k));
        this.th = lerp(92, 270, smooth(0.04, 1, k));
      } else {
        const k = smooth(plant, 1, u);
        this.th = 270;
        this.x = near - this.dir * 0.5 * k * k;
        this.y = y0 - 0.45;
        this.pushK = k;
      }
      if (u >= 1) {
        this.dir = -this.dir;
        this.lap++;
        this.th = 90;
        this.ro = 180;
        this.v = lerp(1.9, 3.15, this.tq);
        this.vy = 0;
        this.s = 0;
        this.first = false;
        this.set('glide');
      }
    } else if (this.st === 'done') {
      this.v = 0;
      const k = smooth(0, 0.9, t);
      this.x = damp(this.x, this.wall - this.dir * 0.42, 4, dt);
      this.y = damp(this.y, y0 - 0.52 + 0.02 * Math.sin(this.time * 2.2), 4, dt);
      this.th = lerp(92, 8, k);
      this.ro = 0;
      this.yaw = damp(this.yaw, 150 * smooth(0.9, 1.7, t), 4, dt);
    }
  }
  finish(clock) {
    this.fin = clock;
    this.set('done');
    this.ch.blend(0.3);
  }

  pose(dt, { joy = 0, look = null } = {}) {
    const { ch, dir, P } = this;
    const rig = ch.rig;
    const g = ch.group;
    const st = this.st;
    const t = this.t;
    rig.reset();
    rig.hip.set(0, 0, 0);
    // כיוון הגוף בעולם
    const a = this.th * DEG;
    const u = V(dir * Math.sin(a), Math.cos(a), 0);
    const b = V(dir * Math.cos(a), -Math.sin(a), 0);
    const x = V().crossVectors(u, b);
    const q = g.quaternion.setFromRotationMatrix(_m.makeBasis(x, u, b));
    const c = this.cyc;
    let roll = this.ro;
    if (st === 'swim') roll -= 34 * Math.sin(c * 2 * Math.PI) * smooth(0, 0.4, t);
    q.multiply(_q.setFromAxisAngle(V(0, 1, 0), (roll + this.yaw) * DEG));
    const loc = (w) => w.sub(g.position).applyQuaternion(q.clone().invert());

    if (st === 'block') this._block(rig);
    else if (st === 'swim') this._crawl(rig, c, roll - this.ro);
    else if (st === 'turn') this._turn(rig);
    else if (st === 'done') this._rest(rig, joy);
    else {
      // קו ישר: ידיים צמודות מעל הראש, ובעיטת דולפין מתחת למים
      const fly = st === 'dive';
      const push = fly ? smooth(0, 0.27, t) : 1;
      const w = this.time * 13.5;
      const am = fly ? 0 : smooth(0.08, 0.4, t) * (1 - smooth(0.75, 1, this.s / (this.first ? 5.4 : 3.6)));
      const pike = fly ? 24 * Math.sin(clamp((t - 0.27) / 0.62) * Math.PI) : 0;
      rig.rot('hips', 90 * (1 - push) + pike * 0.4 + 9 * am * Math.sin(w), 0, 0);
      rig.rot('spine', 12 * (1 - push) + pike * 0.35 - 7 * am * Math.sin(w - 0.7), 0, 0);
      rig.rot('chest', -4 * am * Math.sin(w - 1.3) - 3, 0, 0);
      rig.torso();
      rig.rot('neck', 14, 0, 0);
      rig.rot('head', 12, 0, 0);
      if (fly && t < 0.27) {
        _p0.set(this.x, this.y, this.z).sub(V(0, HIP, 0).applyQuaternion(q));
        g.position.copy(_p0);
        for (const [s, k, ax, ay] of [['L', 1, P.x0 - 0.2, BLOCK + 0.075], ['R', -1, P.x0 - 0.62, BLOCK + 0.17]]) {
          rig.leg(s, loc(V(ax, ay, this.z - k * 0.1)), q.clone().invert().multiply(YQ).multiply(eq(lerp(s === 'L' ? 6 : 34, 62, push), 0, 0)), V(k * 0.3, 0, 1));
        }
      } else {
        for (const [s, k] of [['L', 1], ['R', -1]]) rig.legFK(s, -pike * 0.7 + 10 * am * Math.sin(w - 1.6) - 1, 1.5, 0, 4 + am * (16 + 16 * Math.sin(w - 2.3)), 64, k);
      }
      const h = fly ? smooth(0.03, 0.3, t) : 1;
      for (const [s, k] of [['L', 1], ['R', -1]]) {
        const c1 = rig.pos('chest').clone();
        const cq = rig.quat('chest');
        const over = V(k * 0.035, 0.76, 0.05).applyQuaternion(cq).add(c1);
        const low = V(k * 0.2, 0.1, 0.56).applyQuaternion(cq).add(c1);
        rig.arm(s, low.lerp(over, h), V(k * 1, 0.2, h > 0.6 ? -0.4 : 0.2), rig.handQ(s, V(-k * 0.06, 1, 0.02).applyQuaternion(cq), V(-k * 0.12, 0, 1).applyQuaternion(cq)));
        rig.fingers(s, 2, 2);
      }
    }
    if (look && (st === 'block' || st === 'done')) rig.look(V().copy(look).applyQuaternion(q.clone().invert()), 1, 70, 40);
    // האגן נמצא בנקודה (x,y,z)
    if (st === 'block') g.position.set(P.x0 - 0.52, BLOCK, this.z);
    else g.position.copy(V(this.x, this.y, this.z).sub(V(0, HIP, 0).applyQuaternion(q)));
    ch.apply(dt);
    g.updateMatrixWorld();
    for (const s of ['L', 'R']) this.hand[s].copy(rig.pos('fin' + s)).applyQuaternion(q).add(g.position);
    this.feet.copy(rig.pos('footL')).add(rig.pos('footR')).multiplyScalar(0.5).applyQuaternion(q).add(g.position);
    this.p.set(this.x, this.y, this.z);
  }

  _block(rig) {
    const k = this.k;
    const br = Math.sin(this.time * 2.2) * 0.005;
    rig.hip.set(0, lerp(-0.02, -0.25, k) + br, lerp(0, -0.1, k));
    rig.rot('hips', lerp(2, 66, k), 0, 0);
    rig.rot('spine', lerp(2, 26, k), 0, 0);
    rig.rot('chest', lerp(1, 16, k), 0, 0);
    rig.torso();
    rig.rot('neck', 16 * k, 0, 0);
    rig.rot('head', 14 * k, 0, 0);
    rig.leg('L', V(0.09, 0.085, lerp(0.02, 0.24, k)), eq(6 * k, 4, 0), V(0.2, 0, 1));
    rig.leg('R', V(-0.09, lerp(0.085, 0.16, k), lerp(-0.02, -0.18, k)), eq(38 * k, -4, 0), V(-0.2, 0, 1));
    for (const [s, q] of [['L', 1], ['R', -1]]) {
      // ניעור ידיים לפני ההיכון
      const sh = Math.sin(this.time * 17 + q) * 0.012 * (1 - k) * smooth(0.2, 0.6, Math.sin(this.time * 0.9));
      const w = V(q * (0.27 + sh), 0.99, 0.06).lerp(V(q * 0.15, 0.045, 0.31), k);
      rig.arm(s, w, V(q * 0.6, 0, -0.8), k > 0.5 ? rig.handQ(s, V(-q * 0.1, -0.55, 0.8), V(0, -0.8, -0.6)) : null);
      rig.fingers(s, lerp(18, 60, k), lerp(20, 60, k));
    }
  }

  _crawl(rig, c, roll) {
    const k = smooth(0, 0.35, this.t);
    rig.rot('hips', 0, -roll * 0.42, 0);
    rig.rot('spine', -3, roll * 0.2, 0);
    rig.rot('chest', -4, roll * 0.28, 0);
    rig.torso();
    // ראש: מבט למטה וקצת קדימה, או סיבוב לנשימה לצד ימין
    const b = this.br;
    const d = V(-b * 0.96, lerp(0.42, 0.16, b), lerp(1, 0.12, b)).applyAxisAngle(V(0, 1, 0), -roll * DEG * (1 - b * 0.6));
    rig.look(d, 1, 78, 50);
    // בעיטות: שש לכל מחזור
    const w = c * 6 * Math.PI;
    for (const [s, q] of [['L', 0], ['R', Math.PI]]) rig.legFK(s, 6 + 11 * Math.sin(w + q), 3, 6, 6 + 11 * Math.max(0, Math.sin(w + q - 1.9)), 60);
    for (const [s, o, sg] of [['L', 0, 1], ['R', 0.5, -1]]) {
      const t = (((c + o) % 1) + 1) % 1;
      const sh = rig.pos('arm' + s);
      const h = V(sg * spline(PX, t), spline(PY, t), spline(PZ, t));
      const over = t > 0.55;
      const pole = over ? V(sg * 0.45, -0.1, -1) : V(sg * 1, 0.25, -0.55);
      rig.arm(s, V().copy(sh).add(h.lerp(V(-sg * 0.1, 0.53, 0), 1 - k)), pole, rig.handQ(s, V(over ? sg * 0.1 : -sg * 0.12, spline(FY, t), spline(FZ, t)), V(t > 0.48 && t < 0.72 ? -sg * 0.8 : -sg * 0.1, spline(NY, t), spline(NZ, t))));
      rig.fingers(s, over ? 16 : 5, over ? 16 : 6);
    }
  }

  _turn(rig) {
    const u = clamp(this.t / this.T);
    const plant = 0.6;
    const tk = smooth(0.02, 0.3, u) * (1 - smooth(plant, 0.98, u));
    const ext = smooth(plant, 0.98, u);
    rig.rot('hips', 10 * tk, 0, 0);
    rig.rot('spine', 36 * tk, 0, 0);
    rig.rot('chest', 26 * tk, 0, 0);
    rig.torso();
    rig.rot('neck', 24 * tk + 8, 0, 0);
    rig.rot('head', 20 * tk + 6, 0, 0);
    for (const s of ['L', 'R']) rig.legFK(s, lerp(2, 102, tk), 5, 0, lerp(4, lerp(118, 104, smooth(0.35, 0.6, u)), tk), lerp(50, -8, smooth(0.3, 0.6, u) * (1 - ext)));
    for (const [s, k] of [['L', 1], ['R', -1]]) {
      const c1 = rig.pos('chest').clone();
      const cq = rig.quat('chest');
      const side = V(k * 0.3, 0.02, 0.32).applyQuaternion(cq).add(c1);
      const head = V(k * 0.17, 0.5, 0.2).applyQuaternion(cq).add(c1);
      const over = V(k * 0.035, 0.76, 0.05).applyQuaternion(cq).add(c1);
      rig.arm(s, side.lerp(head, smooth(0.25, 0.58, u)).lerp(over, ext), V(k, 0, -0.3), null);
      rig.fingers(s, 4, 4);
    }
  }

  _rest(rig, joy) {
    const t = this.t;
    const br = Math.sin(this.time * 4.4) * 2 * smooth(9, 1, t);
    rig.rot('hips', 6, 0, 0);
    rig.rot('spine', 6 + br, 0, 0);
    rig.rot('chest', 2 + br, 0, 0);
    rig.torso();
    const w = this.time * 3.2;
    rig.legFK('L', 24 + 14 * Math.sin(w), 12, 0, 34 + 16 * Math.sin(w - 1), 40);
    rig.legFK('R', 24 - 14 * Math.sin(w), 12, 0, 34 - 16 * Math.sin(w - 1), 40);
    const f = smooth(0.9, 1.5, t);
    // יד אחת על שפת הבריכה, השנייה מנופפת בניצחון
    rig.arm('L', V(0.2, 1.55, 0.36).lerp(V(0.42, 1.44, -0.26), f), V(0.8, -0.6, 0), null);
    rig.fingers('L', 30, 40);
    const j = joy * smooth(1.1, 1.6, t);
    rig.arm('R', V(-0.24, 1.42, 0.34).lerp(V(-0.34, 1.98 + 0.05 * Math.sin(this.time * 10), 0.05), j), V(-0.8, -0.5, -0.2), null);
    rig.fingers('R', 20 + 60 * j, 24 + 66 * j);
  }
}
const _p0 = V();
const YQ = Q().setFromAxisAngle(V(0, 1, 0), Math.PI / 2);
