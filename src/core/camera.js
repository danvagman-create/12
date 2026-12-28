// מצלמה בגוף שלישי: מסלול חופשי בהליכה, מרדף בענפי מהירות, וצילומים קבועים מראש.
import * as THREE from '../../vendor/three.min.js';
import { clamp, damp, dampAngle, lerp, smooth, wrapAngle, noise2, DEG } from './math.js';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();

export class CameraRig {
  constructor(engine) {
    this.e = engine;
    this.cam = engine.camera;
    this.yaw = 0;
    this.pitch = 0.16;
    this.pos = new THREE.Vector3(0, 3, -6);
    this.look = new THREE.Vector3(0, 1.4, 0);
    this.fov = 58;
    this.dist = 4;
    this.roll = 0;
    this.shakeT = 0;
    this.shakeA = 0;
    this.t = 0;
    this.idle = 0;
    this.floor = null; // פונקציה (x, z) => גובה מינימלי
    this.shakeOn = true;
    this._from = null;
    this._k = 1;
  }

  // מעבר חלק מהמצב הנוכחי אל המצב הבא
  ease(t = 0.8) {
    this._from = { p: this.pos.clone(), l: this.look.clone(), f: this.fov, r: this.roll };
    this._k = 0;
    this._kt = t;
  }
  snap() {
    this._from = null;
    this._k = 1;
    this._snap = true;
  }
  shake(a, t = 0.35) {
    if (!this.shakeOn) return;
    this.shakeA = Math.max(this.shakeA, a);
    this.shakeT = Math.max(this.shakeT, t);
  }

  // חלון פתוח מכסה חלק מהמסך: מרכז התמונה זז אל החלק הפנוי. ערכים כחלק מהמסך
  shift(x = 0, y = 0, now = false) {
    this._tx = x;
    this._ty = y;
    if (now) {
      this._sx = x;
      this._sy = y;
    }
  }

  _clear(p, min = 0.35) {
    if (!this.floor) return;
    const h = this.floor(p.x, p.z);
    if (p.y < h + min) p.y = h + min;
  }

  // מסלול סביב נקודה, עם שליטת עכבר. auto: כיוון שהמצלמה נגררת אליו כשהשחקן זז
  orbit(dt, target, input, { dist = 4.2, height = 1.5, side = 0.0, auto = null, autoK = 0, fov = 58, minPitch = -0.35, maxPitch = 1.15, follow = 14 } = {}) {
    const l = input.look;
    if (l.x || l.y) this.idle = 0;
    else this.idle += dt;
    this.yaw = wrapAngle(this.yaw - l.x);
    this.pitch = clamp(this.pitch + l.y, minPitch, maxPitch);
    if (auto !== null && this.idle > 0.9 && autoK > 0) this.yaw = dampAngle(this.yaw, auto, autoK, dt);
    this._look = this._look ?? this.look.clone();
    _a.copy(target);
    _a.y += height;
    const s = this._snap;
    this.look.x = s ? _a.x : damp(this.look.x, _a.x, follow, dt);
    this.look.y = s ? _a.y : damp(this.look.y, _a.y, follow * 0.6, dt);
    this.look.z = s ? _a.z : damp(this.look.z, _a.z, follow, dt);
    this.dist = s ? dist : damp(this.dist, dist, 5, dt);
    const cp = Math.cos(this.pitch);
    // yaw = הכיוון שאליו המצלמה מסתכלת
    this.pos.set(this.look.x - Math.sin(this.yaw) * cp * this.dist, this.look.y + Math.sin(this.pitch) * this.dist, this.look.z - Math.cos(this.yaw) * cp * this.dist);
    if (side) {
      this.pos.x += -Math.cos(this.yaw) * side;
      this.pos.z += Math.sin(this.yaw) * side;
      this.offX = -Math.cos(this.yaw) * side;
      this.offZ = Math.sin(this.yaw) * side;
    } else this.offX = this.offZ = 0;
    this._clear(this.pos);
    this.fov = s ? fov : damp(this.fov, fov, 4, dt);
    this.roll = damp(this.roll, 0, 6, dt);
    this._snap = false;
  }

  // מרדף: אחרי כיוון התנועה. o: { yaw, dist, height, lookUp, lookAhead, speed, fov, roll, stiff, input }
  chase(dt, target, o) {
    const s = this._snap;
    const sp = o.speed ?? 0;
    const st = o.stiff ?? 4.2;
    const l = o.input?.look;
    this.offYaw ??= 0;
    this.offPitch ??= 0;
    if (l) {
      this.offYaw = clamp(this.offYaw - l.x, -2.6, 2.6);
      this.offPitch = clamp(this.offPitch + l.y, -0.3, 0.8);
      if (l.x || l.y) this.idle = 0;
      else this.idle += dt;
      if (this.idle > 1.1) {
        this.offYaw = damp(this.offYaw, 0, 2.2, dt);
        this.offPitch = damp(this.offPitch, 0, 2.2, dt);
      }
    }
    this.yaw = s ? o.yaw : dampAngle(this.yaw, o.yaw, st, dt);
    this.pitch = s ? o.pitch ?? 0.2 : damp(this.pitch, o.pitch ?? 0.2, 3, dt);
    const y = this.yaw + this.offYaw;
    const p = clamp(this.pitch + this.offPitch, -0.2, 1.3);
    const dist = o.dist + (o.stretch ?? 0.045) * sp;
    this.dist = s ? dist : damp(this.dist, dist, 3.2, dt);
    this._fy = s || this._fy === undefined ? target.y : damp(this._fy, target.y, o.followY ?? 9, dt);
    _a.set(target.x, this._fy + (o.lookUp ?? 1.1), target.z);
    const ah = o.lookAhead ?? 0;
    this.look.set(_a.x + Math.sin(o.yaw) * ah, _a.y, _a.z + Math.cos(o.yaw) * ah);
    const cp = Math.cos(p);
    this.pos.set(_a.x - Math.sin(y) * cp * this.dist, _a.y + (o.height ?? 0.3) + Math.sin(p) * this.dist, _a.z - Math.cos(y) * cp * this.dist);
    this._clear(this.pos, o.clear ?? 0.5);
    const f = (o.fov ?? 60) + smooth(4, 26, sp) * (o.fovK ?? 14);
    this.fov = s ? f : damp(this.fov, f, 3, dt);
    this.roll = damp(this.roll, o.roll ?? 0, 4, dt);
    this.offX = this.offZ = 0;
    this._snap = false;
  }

  // מיקום ישיר עם החלקה
  shot(dt, pos, look, { fov = 50, rate = 6, roll = 0 } = {}) {
    const s = this._snap;
    const k = s ? 1 : 1 - Math.exp(-rate * dt);
    this.pos.lerp(pos, k);
    this.look.lerp(look, k);
    this.fov = s ? fov : damp(this.fov, fov, rate * 0.7, dt);
    this.roll = damp(this.roll, roll, 5, dt);
    this.offX = this.offZ = 0;
    this._clear(this.pos, 0.2);
    this._snap = false;
  }

  apply(dt) {
    this.t += dt;
    const c = this.cam;
    let p = _a.copy(this.pos);
    let l = _b.copy(this.look);
    l.x += this.offX || 0;
    l.z += this.offZ || 0;
    let f = this.fov;
    let r = this.roll;
    if (this._from && this._k < 1) {
      this._k = Math.min(1, this._k + dt / this._kt);
      const k = this._k * this._k * this._k * (this._k * (this._k * 6 - 15) + 10);
      p = p.lerpVectors(this._from.p, p, k);
      l = l.lerpVectors(this._from.l, l, k);
      f = lerp(this._from.f, f, k);
      r = lerp(this._from.r, r, k);
      this._clear(p);
      if (this._k >= 1) this._from = null;
    }
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const a = this.shakeA * clamp(this.shakeT / 0.35);
      p.x += noise2(this.t * 31, 1) * a;
      p.y += noise2(this.t * 33, 5) * a;
      p.z += noise2(this.t * 29, 9) * a;
      r += noise2(this.t * 27, 3) * a * 0.12;
      if (this.shakeT <= 0) this.shakeA = 0;
    }
    c.position.copy(p);
    c.up.set(0, 1, 0);
    c.lookAt(l);
    if (r) c.rotateZ(r);
    // במסך לאורך מרחיבים את הזווית, כדי שהדמות לא תמלא את הרוחב
    const asp = c.aspect;
    const ff = asp < 1 ? Math.min(92, 2 * Math.atan(Math.tan((f * DEG) / 2) * lerp(1, 1.42, smooth(1, 0.5, asp))) / DEG) : f;
    if (Math.abs(c.fov - ff) > 0.01) {
      c.fov = ff;
      c.updateProjectionMatrix();
    }
    this._sx = damp(this._sx ?? 0, this._tx ?? 0, 4.5, dt);
    this._sy = damp(this._sy ?? 0, this._ty ?? 0, 4.5, dt);
    if (Math.abs(this._sx) + Math.abs(this._sy) > 0.002) {
      const w = Math.round(asp * 1000);
      c.setViewOffset(w, 1000, this._sx * w, this._sy * 1000, w, 1000);
    } else if (c.view?.enabled) c.clearViewOffset();
    c.updateMatrixWorld();
  }
  get forward() {
    return _d.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }
}
