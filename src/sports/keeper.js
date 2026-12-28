// שוער: עמידת מוצא, ניחוש או תגובה, זינוק, הדיפה ותפיסה, נפילה וקימה.
import * as THREE from '../../vendor/three.min.js';
import { Character } from '../human/character.js';
import { eq } from '../human/rig.js';
import { outfitFor } from '../human/outfits.js';
import { G, DEG, clamp, damp, lerp, smooth, Spring } from '../core/math.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const LB = 1.14; // מהאגן עד כפות הידיים במתיחה
const HIP = 0.965;
const YQ = Q().setFromAxisAngle(V(0, 1, 0), Math.PI / 2); // פונה ל-+x
const _p = V();
const _a = V();
const _b = V();
const _n = V();

export class Keeper {
  // x: קו העמידה. z הוא הציר לאורך השער
  constructor(engine, { x, lod = 1.6 }) {
    this.x = x;
    const of = outfitFor('soccer', { body: 'A', skin: 3, hair: 'short', hairC: 0, kit: 'island', head: 'none' });
    this.ch = new Character(engine, { lod, colors: { ...of.colors, top: '#f2b431', topB: '#15242b', bottom: '#15242b', bottomB: '#f2b431', sock: '#15242b', shoe: '#e5482d', number: 1, numberDark: true, topPattern: 4, glove: '#f3efe4' } });
    this.ready = this.ch.dress({ ...of.outfit, top: { sleeve: 0.5, loose: 0.013, hem: 0.88 }, gloves: 1 });
    this.cr = new Spring(0.2, 3, 0.7);
    this.caps = [];
    this.v = V();
    this.p = V();
    this.want = V();
    this.reset();
  }
  reset() {
    this.st = 'set';
    this.t = 0;
    this.time = Math.random() * 9;
    this.p.set(this.x, 0.86, 0);
    this.v.set(0, 0, 0);
    this.phi = 0;
    this.phiV = 0;
    this.side = 1; // כיוון הזינוק בציר z של העולם
    this.shift = 0;
    this.lean = 0;
    this.foot = 0;
    this.has = false;
    this.touched = false;
    this.plan = null;
    this.see = null;
    this.cr.x = 0.2;
    this.ch.blend(0);
  }
  // רמז קטן לפני ניחוש: העברת משקל לצד
  tell(side) {
    this.lean = side;
  }
  // זינוק אל נקודה בקו השער. T: הזמן עד שהכדור מגיע
  go(z, y, T, vmax = 4.4) {
    if (this.st !== 'set') return;
    const d = z - this.p.z;
    this.side = Math.sign(d) || 1;
    const a = Math.abs(d);
    this.want.set(this.x + 0.3, y, z);
    this.near = a < 0.62;
    this.st = 'load';
    this.t = 0;
    const load = this.near ? 0.02 : clamp(T * 0.3, 0.05, 0.13);
    const tau = clamp(T - load, 0.2, 0.62);
    // זווית הגוף: אופקית לכדור נמוך, זקופה יותר לכדור גבוה
    let ph = lerp(98, 34, smooth(0.25, 2.25, y)) * DEG;
    ph *= smooth(0.45, 1.45, a);
    const pz = a - LB * Math.sin(ph);
    const py = clamp(y - LB * Math.cos(ph), 0.3, 1.26);
    this.plan = {
      load, tau, ph,
      vz: clamp(pz / tau, 0, vmax) * this.side,
      vy: this.near ? (y > 2.1 ? 2.4 : 0) : clamp((py - 0.8 + 0.5 * G * tau * tau) / tau, 0.4, 3.75),
    };
  }
  // הכדור נראה: מתקנים את הידיים אל הנקודה האמיתית
  read(z, y) {
    this.see = { z, y };
  }

  update(dt, ball = null) {
    this.t += dt;
    this.time += dt;
    const p = this.p;
    const pl = this.plan;
    if (this.st === 'set') {
      this.shift = damp(this.shift, this.lean * 0.26, 5, dt);
      p.z = this.shift;
      this.foot = damp(this.foot, this.shift, 7, dt);
      const b = Math.abs(Math.sin(this.time * 6.4));
      p.y = 0.83 + b * 0.025;
      this.phi = damp(this.phi, this.lean * 0.1, 5, dt);
    } else if (this.st === 'load') {
      const k = clamp(this.t / pl.load);
      p.y = damp(p.y, this.near ? 0.84 : 0.66, 16, dt);
      p.z += this.side * k * 1.5 * dt;
      this.phi = damp(this.phi, this.side * (this.near ? 0.05 : 0.38), 14, dt);
      if (this.t >= pl.load) {
        this.st = 'fly';
        this.t = 0;
        this.v.set(this.near ? 0 : 0.4, pl.vy, pl.vz);
        this.phi0 = Math.abs(this.phi);
        if (!this.near) this.ch.blend(0.07);
      }
    } else if (this.st === 'fly') {
      if (this.near && !pl.vy) {
        p.z += clamp((this.see?.z ?? this.want.z) - p.z, -1, 1) * Math.min(1, 7 * dt);
        this.phi = damp(this.phi, 0, 8, dt);
        p.y = damp(p.y, clamp((this.see?.y ?? this.want.y) * 0.4 + 0.45, 0.5, 0.92), 9, dt);
        if (this.t > 1.3) this.rest();
      } else {
        this.v.y -= G * dt;
        p.addScaledVector(this.v, dt);
        const end = this.near ? 0 : lerp(pl.ph, 1.52, smooth(pl.tau, pl.tau + 0.32, this.t));
        this.phi = this.side * lerp(this.phi0, end, smooth(0, pl.tau * 0.9, this.t));
        const low = lerp(0.84, 0.185, smooth(0.35, 1.45, Math.abs(this.phi)));
        if (p.y < low && this.v.y < 0) {
          p.y = low;
          this.hitV = -this.v.y;
          this.st = this.near ? 'rest' : 'ground';
          this.t = 0;
          this.landed = true;
          this.v.y = 0;
        }
      }
    } else if (this.st === 'ground') {
      p.addScaledVector(this.v, dt);
      this.v.multiplyScalar(Math.max(0, 1 - 6.5 * dt));
      this.phi = damp(this.phi, this.side * 1.5, 11, dt);
      p.y = damp(p.y, 0.185 + 0.05 * Math.max(0, Math.sin(this.t * 13)) * Math.exp(-this.t * 9), 16, dt);
      if (this.t > (this.has ? 1.5 : 0.85)) {
        this.st = 'up';
        this.t = 0;
        this.ch.blend(0.3);
      }
    } else if (this.st === 'up') {
      const k = clamp(this.t / 0.95);
      this.phi = this.side * lerp(1.5, 0, smooth(0.1, 0.85, k));
      p.y = lerp(0.185, 0.9, smooth(0.08, 1, k));
      this.foot = p.z;
      if (k >= 1) this.rest();
    } else {
      p.y = damp(p.y, 0.92, 5, dt);
      this.phi = damp(this.phi, 0, 7, dt);
      this.foot = p.z;
    }
    this.pose(dt, ball);
  }
  rest() {
    this.st = 'rest';
    this.t = 0;
    this.foot = this.p.z;
  }

  pose(dt, ball) {
    const { ch, p } = this;
    const rig = ch.rig;
    const sc = -this.side; // הצד בגוף: x+ שמאל
    const dive = !this.near && (this.st === 'fly' || this.st === 'ground');
    const crouch = clamp((0.95 - p.y) / 0.5);
    rig.reset();
    rig.hip.set(0, 0, 0);
    const t = this.t;
    const up = this.st === 'up' ? 1 - smooth(0.2, 0.95, t / 0.95) : 0;
    const beaten = this.st === 'rest' && this.lost;
    if (dive) {
      rig.rot('hips', 4, sc * -10, sc * -2);
      rig.rot('spine', -7, 0, sc * 7);
      rig.rot('chest', -7, sc * 8, sc * 9);
    } else {
      const br = Math.sin(this.time * 2.1) * 0.6;
      rig.rot('hips', 16 * crouch + 8 + up * 20, 0, 0);
      rig.rot('spine', 12 * crouch + 5 + br + up * 14 + (beaten ? 6 : 0), 0, 0);
      rig.rot('chest', 7 * crouch + 3, 0, 0);
    }
    rig.torso();
    // מהגוף לעולם: סיבוב סביב ציר הקדימה, סביב האגן
    const g = ch.group;
    g.quaternion.copy(YQ).multiply(Q().setFromAxisAngle(V(0, 0, 1), this.phi));
    _p.set(0, HIP, 0).applyQuaternion(g.quaternion);
    g.position.copy(p).sub(_p);
    const inv = g.quaternion.clone().invert();
    const loc = (v) => v.sub(g.position).applyQuaternion(inv);

    // מבט
    if (ball) {
      _a.copy(ball.p).sub(_b.copy(p).setY(p.y + 0.6)).applyQuaternion(inv).normalize();
      rig.look(beaten ? V(0, -0.6, 1) : _a, 1, 75, 60);
    }
    // רגליים
    if (dive) {
      const k = this.st === 'fly' ? smooth(0, 0.2, t) : 1;
      const rel = this.st === 'ground' ? smooth(0, 0.35, t) : 0;
      const nr = sc > 0 ? 'L' : 'R';
      const fr = sc > 0 ? 'R' : 'L';
      rig.leg(nr, V(sc * 0.12, lerp(0.1, 0.24, rel), lerp(-0.1, -0.16, rel) * k), eq(38 - rel * 10, 0, 0), V(sc * 0.2, 0, 1));
      rig.leg(fr, V(-sc * lerp(0.14, 0.1, rel), lerp(0.1, lerp(0.5, 0.34, rel), k), lerp(-0.05, lerp(0.02, -0.14, rel), k)), eq(34, 0, 0), V(-sc * 0.45, 0.35, 1));
    } else {
      const w = this.st === 'rest' ? 0.16 : 0.24;
      for (const [s, k] of [['L', 1], ['R', -1]]) {
        const hop = this.st === 'set' ? Math.max(0, Math.sin(this.time * 6.4 + (k > 0 ? 0 : 0.9))) * 0.018 : 0;
        const a = loc(V(p.x + (this.st === 'up' ? (k * sc > 0 ? 0.12 : -0.16) : -0.02), 0.085 + hop + Math.max(0, p.y - 0.95), this.foot - k * w));
        rig.leg(s, a, inv.clone().multiply(YQ).multiply(eq(this.st === 'set' ? 6 : 0, k * 14, 0)), V(k * 0.5, 0.1, 1));
      }
    }
    // ידיים
    for (const [s, k] of [['L', 1], ['R', -1]]) {
      if (this.has) {
        const c = this.hold;
        const n = V(-k * 0.9, 0, -0.35);
        rig.arm(s, V(k * 0.13 + c.x, c.y - 0.05, c.z + 0.02), V(k * 0.7, -0.6, -0.4), rig.handQ(s, V(-k * 0.35, 0.8, 0.4), n));
        rig.fingers(s, 22, 26);
      } else if (this.st === 'load' || this.st === 'fly' || (this.st === 'ground' && t < 0.45)) {
        // הושטת ידיים אל הכדור
        const T = this.see ?? this.want;
        _a.set(this.x + 0.32, T.y, T.z);
        if (ball && ball.p.x < this.x + 1.6 && ball.p.x > this.x - 0.2) _a.lerp(ball.p, 0.7);
        loc(_a);
        const base = this.near ? V(0, 1.35, 0.4) : V(sc * 0.05, 2.06, 0.2);
        _b.subVectors(_a, base);
        const L = _b.length();
        const mx = this.near ? 0.95 : 0.46;
        if (L > mx) _b.multiplyScalar(mx / L);
        const h = base.add(_b);
        h.x += k * 0.085;
        const e = this.st === 'load' ? smooth(0, 1, t / (this.plan.load + 0.02)) * 0.5 : this.st === 'fly' ? lerp(0.5, 1, smooth(0, 0.16, t)) : 1 - smooth(0.2, 0.45, t) * 0.4;
        const w = V(k * 0.34, 1.05, 0.34).lerp(h, this.near ? smooth(0, 0.14, t + (this.st === 'fly' ? 0.1 : 0)) : e);
        const f = V(0, 1, 0.1);
        if (this.near && h.y < 0.75) f.set(0, -0.8, 0.5);
        rig.arm(s, w, V(k * 0.8, -0.2, 0.1), rig.handQ(s, f, V(-k * 0.12, 0, 1)));
        rig.fingers(s, 6, 8);
      } else if (this.st === 'ground') {
        rig.arm(s, V(sc * 0.1 + k * 0.1, 1.75, 0.34), V(k * 0.7, -0.3, 0.3), rig.handQ(s, V(0, 0.8, 0.5), V(0, -0.5, 0.8)));
        rig.fingers(s, 20, 24);
      } else if (this.st === 'up') {
        const a = loc(V(p.x + 0.42, lerp(0.06, 0.75, smooth(0.3, 0.8, t)), p.z - k * 0.28));
        rig.arm(s, a, V(k * 0.6, 0.2, -0.6), null);
        rig.fingers(s, 12, 14);
      } else if (this.st === 'set') {
        const b = Math.sin(this.time * 3.1 + k) * 0.02;
        rig.arm(s, V(k * 0.4, 1.0 + b, 0.36), V(k * 0.8, -0.35, -0.5), rig.handQ(s, V(k * 0.12, 0.35, 0.9), V(-k * 0.35, 0.3, 0.75)));
        rig.fingers(s, 10, 14);
      } else if (beaten) rig.arm(s, V(k * 0.2, 1.02, 0.1), V(k * 1, 0, -0.5), null);
      else rig.armFK(s, 8, 16, 0, 26, 0);
    }
    ch.apply(dt);
    this.capsules();
  }
  capsules() {
    const { rig, group: g } = this.ch;
    const W = (n, o = null) => {
      const v = rig.pos(n).clone();
      if (o) v.add(o.applyQuaternion(rig.quat(n)));
      return v.applyQuaternion(g.quaternion).add(g.position);
    };
    const tip = (s) => {
      const h = rig.pos('hand' + s);
      const f = rig.pos('fin' + s);
      return f.clone().sub(h).multiplyScalar(1.9).add(h).applyQuaternion(g.quaternion).add(g.position);
    };
    this.caps = [
      [W('handL'), tip('L'), 0.085, 'hand'], [W('handR'), tip('R'), 0.085, 'hand'],
      [W('foreL'), W('handL'), 0.05, 'arm'], [W('foreR'), W('handR'), 0.05, 'arm'], [W('armL'), W('foreL'), 0.055, 'arm'], [W('armR'), W('foreR'), 0.055, 'arm'],
      [W('hips'), W('chest'), 0.15, 'body'], [W('chest'), W('head'), 0.13, 'body'],
      [W('thighL'), W('shinL'), 0.085, 'leg'], [W('thighR'), W('shinR'), 0.085, 'leg'], [W('shinL'), W('footL'), 0.06, 'leg'], [W('shinR'), W('footR'), 0.06, 'leg'],
    ];
    this.mid = this.caps[0][1].clone().add(this.caps[1][1]).multiplyScalar(0.5);
  }
  // מגע בין הכדור לגוף. מחזיר { part, v } או null
  touch(ball) {
    if (this.has) return null;
    for (const [a, b, r, part] of this.caps) {
      _a.subVectors(b, a);
      const k = clamp(_n.subVectors(ball.p, a).dot(_a) / (_a.lengthSq() || 1e-6));
      _n.copy(a).addScaledVector(_a, k).sub(ball.p).negate();
      const d = _n.length();
      if (d >= ball.r + r || d < 1e-5) continue;
      _n.divideScalar(d);
      const s = ball.v.length();
      if (part === 'hand' && s < 21.5 && ball.p.distanceTo(this.mid) < 0.24 && Math.random() < 0.75) {
        this.has = true;
        this.hold = V(0, 1.24, 0.3);
        this.grabT = 0;
        return { part: 'catch', v: s };
      }
      const v = ball.hit(_n.clone(), ball.r + r - d, part === 'hand' ? 0.3 : 0.42, 0.3);
      if (part === 'hand') {
        // הדיפה: הכדור נדחף הצידה והחוצה
        ball.v.multiplyScalar(0.55);
        ball.v.x = Math.abs(ball.v.x) * 0.5 + 1.6;
        ball.v.z += this.side * (1.5 + Math.random() * 2);
        ball.v.y += 0.8 + Math.random();
      } else ball.v.x = Math.max(ball.v.x, 0.6);
      return { part, v: v || s };
    }
    return null;
  }
  // מיקום הכדור בידיים אחרי תפיסה
  carry(ball, dt) {
    this.grabT += dt;
    const g = this.ch.group;
    _a.copy(this.hold).applyQuaternion(g.quaternion).add(g.position);
    ball.p.lerp(_a, 1 - Math.exp(-(6 + this.grabT * 40) * dt));
    ball.v.set(0, 0, 0);
  }
  dispose() {
    this.ch.dispose();
  }
}
