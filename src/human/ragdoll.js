// נפילה: גוף של נקודות וקשרים (Verlet) שמתחיל מהתנוחה הנוכחית ומהמהירות של הגולש.
import * as THREE from '../../vendor/three.min.js';
import { BI, REL } from './rig.js';
import { clamp } from '../core/math.js';

const NAMES = ['pel', 'chest', 'head', 'shL', 'elL', 'wrL', 'shR', 'elR', 'wrR', 'hpL', 'knL', 'anL', 'hpR', 'knR', 'anR', 'toL', 'toR'];
const I = Object.fromEntries(NAMES.map((n, i) => [n, i]));
const BONE = { pel: 'hips', chest: 'chest', head: 'head', shL: 'armL', elL: 'foreL', wrL: 'handL', shR: 'armR', elR: 'foreR', wrR: 'handR', hpL: 'thighL', knL: 'shinL', anL: 'footL', hpR: 'thighR', knR: 'shinR', anR: 'footR', toL: 'toeL', toR: 'toeR' };
const RAD = [0.13, 0.14, 0.12, 0.07, 0.05, 0.05, 0.07, 0.05, 0.05, 0.1, 0.07, 0.06, 0.1, 0.07, 0.06, 0.04, 0.04];
const W = [0.5, 0.6, 1.1, 1, 1.6, 2.2, 1, 1.6, 2.2, 0.7, 1.1, 1.7, 0.7, 1.1, 1.7, 2.4, 2.4]; // מסה הפוכה
const LINKS = [
  ['pel', 'chest'], ['chest', 'head'], ['chest', 'shL'], ['chest', 'shR'], ['shL', 'shR'], ['shL', 'elL'], ['elL', 'wrL'], ['shR', 'elR'], ['elR', 'wrR'],
  ['pel', 'hpL'], ['pel', 'hpR'], ['hpL', 'hpR'], ['hpL', 'knL'], ['knL', 'anL'], ['hpR', 'knR'], ['knR', 'anR'], ['shL', 'pel'], ['shR', 'pel'], ['hpL', 'chest'], ['hpR', 'chest'],
  ['shL', 'hpL'], ['shR', 'hpR'], ['shL', 'hpR'], ['shR', 'hpL'], ['head', 'shL'], ['head', 'shR'], ['anL', 'toL'], ['anR', 'toR'], ['knL', 'toL'], ['knR', 'toR'],
];
// מרחקים מזעריים ומרביים, למניעת קיפול לא אנושי
const LIMITS = [['anL', 'hpL', 0.32, 9], ['anR', 'hpR', 0.32, 9], ['wrL', 'shL', 0.2, 9], ['wrR', 'shR', 0.2, 9], ['head', 'pel', 0.42, 9], ['knL', 'chest', 0.36, 0.95], ['knR', 'chest', 0.36, 0.95], ['knL', 'knR', 0.12, 0.8], ['elL', 'pel', 0.2, 9], ['elR', 'pel', 0.2, 9], ['anL', 'anR', 0.12, 1.25], ['wrL', 'head', 0.16, 9], ['wrR', 'head', 0.16, 9]];

const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _t = new THREE.Vector3();
const _w = new THREE.Vector3();

export class Ragdoll {
  constructor() {
    this.n = NAMES.length;
    this.p = NAMES.map(() => new THREE.Vector3());
    this.o = NAMES.map(() => new THREE.Vector3());
    this.on = false;
  }

  // vel: מהירות עולם, spin: מהירות זוויתית, ground(x, z) => גובה
  start(char, vel, spin, ground, { friction = 0.35, bounce = 0.12, water = null } = {}) {
    char.group.updateWorldMatrix(true, true);
    const c = _w.setFromMatrixPosition(char.bones[BI.hips].matrixWorld).clone();
    const h = 1 / 120;
    NAMES.forEach((n, i) => {
      this.p[i].setFromMatrixPosition(char.bones[BI[BONE[n]]].matrixWorld);
      if (n === 'head') this.p[i].y += 0.09;
      _t.copy(this.p[i]).sub(c);
      _x.crossVectors(spin, _t).add(vel);
      // רעש קטן שובר סימטריה
      _x.x += (Math.random() - 0.5) * 0.5;
      _x.z += (Math.random() - 0.5) * 0.5;
      this.o[i].copy(this.p[i]).addScaledVector(_x, -h);
    });
    this.links = LINKS.map(([a, b]) => [I[a], I[b], 0]);
    // אורכי מנוחה מהשלד עצמו
    const rest = NAMES.map((n) => {
      const v = new THREE.Vector3();
      let b = BI[BONE[n]];
      const par = char.skeleton.bones;
      while (b >= 0) {
        v.add(REL[b]);
        b = par.indexOf(par[b].parent);
      }
      if (n === 'head') v.y += 0.09;
      return v;
    });
    for (const l of this.links) l[2] = rest[l[0]].distanceTo(rest[l[1]]);
    this.lim = LIMITS.map(([a, b, lo, hi]) => [I[a], I[b], lo, hi]);
    this.ground = ground;
    this.mu = friction;
    this.bn = bounce;
    this.water = water;
    this.t = 0;
    this.acc = 0;
    this.hits = 0;
    this.on = true;
    this.rest = 0;
    this.onHit = null;
  }

  step(dt) {
    if (!this.on) return;
    this.acc = Math.min(this.acc + dt, 0.06);
    const h = 1 / 120;
    while (this.acc >= h) {
      this.acc -= h;
      this.t += h;
      this._sub(h);
    }
  }
  _sub(h) {
    const { p, o } = this;
    let e = 0;
    for (let i = 0; i < this.n; i++) {
      const a = p[i];
      const b = o[i];
      let vx = a.x - b.x;
      let vy = a.y - b.y;
      let vz = a.z - b.z;
      const wl = this.water ? this.water(a.x, a.z) : -1e9;
      let g = -9.81;
      let dr = 0.9993;
      if (a.y < wl + 0.05) {
        g = clamp((wl - a.y) * 26, 0, 14) - 3;
        dr = 0.965;
      }
      vx *= dr;
      vy *= dr;
      vz *= dr;
      // תקרת מהירות מונעת התפוצצות של המערכת
      const l = Math.hypot(vx, vy, vz);
      const mx = 34 * h;
      if (l > mx) {
        vx *= mx / l;
        vy *= mx / l;
        vz *= mx / l;
      }
      b.copy(a);
      a.x += vx;
      a.y += vy + g * h * h;
      a.z += vz;
      e += l;
    }
    this.speed = e / this.n / h;
    for (let k = 0; k < 7; k++) {
      for (const [i, j, d] of this.links) this._pull(i, j, d, 1);
      for (const [i, j, lo, hi] of this.lim) {
        const d = p[i].distanceTo(p[j]);
        if (d < lo) this._pull(i, j, lo, 0.6);
        else if (d > hi) this._pull(i, j, hi, 0.6);
      }
      if (k % 2 === 0) this._knees();
      this._contact(k === 6, h);
    }
  }
  _pull(i, j, d, k) {
    const a = this.p[i];
    const b = this.p[j];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-5;
    const w = W[i] + W[j];
    const s = ((l - d) / l / w) * k;
    a.x += dx * s * W[i];
    a.y += dy * s * W[i];
    a.z += dz * s * W[i];
    b.x -= dx * s * W[j];
    b.y -= dy * s * W[j];
    b.z -= dz * s * W[j];
  }
  // ברכיים מתכופפות רק קדימה ומרפקים רק אחורה
  _knees() {
    const p = this.p;
    _x.subVectors(p[I.hpL], p[I.hpR]);
    _y.subVectors(p[I.chest], p[I.pel]);
    _z.crossVectors(_x, _y).normalize();
    for (const [a, b, c, s] of [['hpL', 'knL', 'anL', 1], ['hpR', 'knR', 'anR', 1], ['shL', 'elL', 'wrL', -1], ['shR', 'elR', 'wrR', -1]]) {
      const A = p[I[a]];
      const B = p[I[b]];
      const C = p[I[c]];
      _t.addVectors(A, C).multiplyScalar(0.5);
      _w.subVectors(B, _t);
      const d = _w.dot(_z) * s;
      const m = s > 0 ? 0.03 : 0.015;
      if (d < m) {
        const f = (m - d) * 0.4 * s;
        B.addScaledVector(_z, f);
        A.addScaledVector(_z, -f * 0.3);
        C.addScaledVector(_z, -f * 0.5);
      }
    }
  }
  _contact(last, h) {
    const { p, o } = this;
    const e = 0.08;
    for (let i = 0; i < this.n; i++) {
      const a = p[i];
      const g = this.ground(a.x, a.z);
      const pen = g + RAD[i] - a.y;
      if (pen <= 0) continue;
      const nx = (this.ground(a.x - e, a.z) - this.ground(a.x + e, a.z)) / (2 * e);
      const nz = (this.ground(a.x, a.z - e) - this.ground(a.x, a.z + e)) / (2 * e);
      const l = Math.hypot(nx, 1, nz);
      const k = Math.min(pen, 0.25) / l;
      a.x += (nx / l) * k;
      a.y += (1 / l) * k;
      a.z += (nz / l) * k;
      if (!last) continue;
      // חיכוך וריסון בפגיעה
      const b = o[i];
      let vx = a.x - b.x;
      let vy = a.y - b.y;
      let vz = a.z - b.z;
      const vn = (vx * nx + vy + vz * nz) / l;
      const ux = vx - (vn * nx) / l;
      const uy = vy - vn / l;
      const uz = vz - (vn * nz) / l;
      const f = 1 - clamp(this.mu * 0.1);
      const out = vn < 0 ? -vn * this.bn : vn * 0.4;
      vx = ux * f + (out * nx) / l;
      vy = uy * f + out / l;
      vz = uz * f + (out * nz) / l;
      b.set(a.x - vx, a.y - vy, a.z - vz);
      if (vn / h < -2.2 && i < 3) this.onHit?.(-vn / h);
    }
  }

  // העברת הנקודות אל השלד
  pose(char) {
    const { p } = this;
    const rig = char.rig;
    char.group.rotation.set(0, 0, 0);
    char.group.quaternion.identity();
    rig.reset();
    const frame = (l, r, up, out) => {
      _x.subVectors(l, r).normalize();
      _y.copy(up).addScaledVector(_x, -up.dot(_x)).normalize();
      _z.crossVectors(_x, _y);
      return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    };
    _t.subVectors(p[I.chest], p[I.pel]);
    const qh = frame(p[I.hpL], p[I.hpR], _t, new THREE.Quaternion());
    const qc = frame(p[I.shL], p[I.shR], _t, new THREE.Quaternion());
    char.group.position.copy(p[I.pel]).sub(REL[BI.hips]);
    rig.lq[BI.hips].copy(qh);
    rig.cq[BI.hips].copy(qh);
    _q.slerpQuaternions(qh, qc, 0.5);
    rig.setChar(BI.spine, _q);
    rig.setChar(BI.chest, qc);
    // ראש
    _y.subVectors(p[I.head], p[I.chest]).normalize();
    _x.set(1, 0, 0).applyQuaternion(qc);
    _x.addScaledVector(_y, -_x.dot(_y)).normalize();
    _z.crossVectors(_x, _y);
    _q2.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    _q.slerpQuaternions(qc, _q2, 0.55);
    rig.setChar(BI.neck, _q);
    rig.setChar(BI.head, _q2);
    rig.torso();
    const off = char.group.position;
    const loc = (n) => _p.copy(p[I[n]]).sub(off);
    for (const s of ['L', 'R']) {
      const kn = p[I['kn' + s]];
      const pole = new THREE.Vector3().addVectors(p[I['hp' + s]], p[I['an' + s]]).multiplyScalar(-0.5).add(kn);
      _w.set(0, 0, 1).applyQuaternion(qh);
      pole.addScaledVector(_w, 0.04);
      rig.leg(s, loc('an' + s), null, pole);
      const el = p[I['el' + s]];
      const pa = new THREE.Vector3().addVectors(p[I['sh' + s]], p[I['wr' + s]]).multiplyScalar(-0.5).add(el);
      _w.set(0, 0, -1).applyQuaternion(qc);
      pa.addScaledVector(_w, 0.03);
      rig.arm(s, loc('wr' + s), pa);
      rig.fingers(s, 30, 34);
      rig.rot('foot' + s, 24, 0, 0);
    }
  }
  get pel() {
    return this.p[0];
  }
  get still() {
    return this.speed < 0.55;
  }
}
