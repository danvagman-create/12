// הליכה חופשית: תאוצה, פנייה, קפיצה, מדרונות ועקבות.
import * as THREE from '../../vendor/three.min.js';
import { Locomotion } from './moves.js';
import { clamp, damp, dampAngle, smooth, wrapAngle, DEG } from '../core/math.js';

export class Walker {
  constructor(game) {
    this.g = game;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.air = false;
    this.loco = new Locomotion();
    this.loco.stepCb = (s, v) => this._step(s, v);
    this.speed = 0;
    this.accel = 0;
    this.turn = 0;
    this.slope = 0;
    this.maxRun = 3.7;
    this.maxSprint = 6.6;
  }
  place(x, z, yaw = 0) {
    const zn = this.g.zone;
    this.pos.set(x, zn.ground(x, z), z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.air = false;
    this.sync();
  }
  sync() {
    const g = this.g.player.group;
    g.position.copy(this.pos);
    g.rotation.set(0, this.yaw, 0);
  }

  // mv: { x, y } ביחס למצלמה. opt: { sprint, jump, camYaw, face }
  update(dt, mv, opt) {
    const zn = this.g.zone;
    const { pos, vel } = this;
    const m = Math.hypot(mv.x, mv.y);
    const s = Math.sin(opt.camYaw);
    const c = Math.cos(opt.camYaw);
    // קדימה = (s, c), ימינה = (-c, s)
    let dx = mv.y * s - mv.x * c;
    let dz = mv.y * c + mv.x * s;
    let max = (opt.sprint ? this.maxSprint : this.maxRun) * (m < 0.55 ? 0.45 : 1);
    const depth = -zn.terrain(pos.x, pos.z);
    const wade = zn.waterHeight ? smooth(0.05, 0.75, depth) : 0;
    max *= 1 - 0.7 * wade;
    const tx = dx * max * (m > 0.05 ? 1 / Math.max(m, 0.001) : 0) * Math.min(1, m * 1.2);
    const tz = dz * max * (m > 0.05 ? 1 / Math.max(m, 0.001) : 0) * Math.min(1, m * 1.2);
    const k = this.air ? 2.4 : m > 0.05 ? 8.5 : 11;
    const v0 = this.speed;
    vel.x = damp(vel.x, tx, k, dt);
    vel.z = damp(vel.z, tz, k, dt);
    this.speed = Math.hypot(vel.x, vel.z);
    this.accel = damp(this.accel, clamp((this.speed - v0) / Math.max(dt, 0.001), -9, 9), 8, dt);
    const want = opt.face ?? (this.speed > 0.25 ? Math.atan2(vel.x, vel.z) : this.yaw);
    const py = this.yaw;
    this.yaw = dampAngle(this.yaw, want, this.air ? 3 : 11, dt);
    this.turn = damp(this.turn, clamp(wrapAngle(this.yaw - py) / Math.max(dt, 0.001), -4, 4), 9, dt);

    const ox = pos.x;
    const oz = pos.z;
    pos.x += vel.x * dt;
    pos.z += vel.z * dt;
    zn.collide(pos, 0.3);
    if (zn.waterHeight && zn.terrain(pos.x, pos.z) < -1.05 && zn.ground(pos.x, pos.z, pos.y) < -1) {
      pos.x = ox;
      pos.z = oz;
      vel.x *= 0.2;
      vel.z *= 0.2;
    }
    const h = zn.ground(pos.x, pos.z, pos.y);
    if (!this.air) {
      const e = 0.35;
      const fx = Math.sin(this.yaw);
      const fz = Math.cos(this.yaw);
      const hf = zn.ground(pos.x + fx * e, pos.z + fz * e, pos.y);
      const hb = zn.ground(pos.x - fx * e, pos.z - fz * e, pos.y);
      const sl = clamp((hf - hb) / (2 * e), -0.9, 0.9);
      this.slope = damp(this.slope, sl, 10, dt);
      // מדרון תלול מאט בעלייה
      if (sl > 0.55 && this.speed > 0.2) {
        const q = 1 - smooth(0.55, 1.2, sl) * 0.9;
        pos.x = ox + (pos.x - ox) * q;
        pos.z = oz + (pos.z - oz) * q;
      }
      if (pos.y - h > 0.42) {
        this.air = true;
        vel.y = 0;
      } else pos.y = damp(pos.y, h, h > pos.y ? 22 : 16, dt);
      if (opt.jump && wade < 0.5) {
        this.air = true;
        vel.y = 4.7;
        this.g.audio.n({ dur: 0.1, f: 800, f1: 1500, q: 0.6, g: 0.08, a: 0.02 });
      }
    }
    if (this.air) {
      vel.y -= (vel.y > 0 ? 12.5 : 17) * dt;
      pos.y += vel.y * dt;
      if (pos.y <= h && vel.y <= 0) {
        pos.y = h;
        this.air = false;
        this.loco.impact(vel.y);
        this.g.audio.step(zn.surf(pos.x, pos.z), 7);
        this._puff(1.4);
        vel.y = 0;
      }
    }
    const pl = this.g.player;
    // גובה כל כף רגל ביחס לקרקע
    const lx = Math.cos(this.yaw) * 0.1;
    const lz = -Math.sin(this.yaw) * 0.1;
    const gl = clamp(zn.ground(pos.x + lx, pos.z + lz, pos.y) - pos.y, -0.16, 0.2);
    const gr = clamp(zn.ground(pos.x - lx, pos.z - lz, pos.y) - pos.y, -0.16, 0.2);
    this.loco.update(pl.rig, { speed: this.speed, accel: this.accel, turn: -this.turn, air: this.air, vy: vel.y, dt, groundL: gl, groundR: gr, look: opt.look, slopePitch: (-Math.atan(this.slope) / DEG) * 0.8 });
    this.sync();
    if (wade > 0.05 && this.speed > 0.5 && Math.random() < dt * 9 * this.speed) {
      const wy = zn.waterHeight(pos.x, pos.z);
      this.g.fx.burst(3, { p: [pos.x, wy, pos.z], v: [vel.x * 0.4, 0.3, vel.z * 0.4], size: 0.14, grow: 2.2, life: 0.55, alpha: 0.5, kind: 1, gravity: 9 }, 0.9, 1.1);
      if (this.g.audio.every('wade', 330)) this.g.audio.n({ dur: 0.3, f: 1200, f1: 500, q: 0.5, g: 0.13, a: 0.04 });
    }
    return h;
  }

  _step(side, v) {
    const zn = this.g.zone;
    const sg = side === 'L' ? 1 : -1;
    const x = this.pos.x + Math.cos(this.yaw) * 0.09 * sg + Math.sin(this.yaw) * v * 0.06;
    const z = this.pos.z - Math.sin(this.yaw) * 0.09 * sg + Math.cos(this.yaw) * v * 0.06;
    zn.ground(this.pos.x, this.pos.z, this.pos.y);
    const s = zn.surf(x, z);
    this.g.audio.step(s, v, sg);
    if (s === 'sand' || s === 'snow' || s === 'wet') {
      zn.tracks?.foot(x, z, this.yaw, s === 'wet' ? 0.55 : s === 'snow' ? 1 : 0.85);
      if (v > 4.5) this._puff(0.4, x, z);
    }
  }
  _puff(k, x = this.pos.x, z = this.pos.z) {
    const s = this.g.zone.surf(x, z);
    const col = { sand: [0.86, 0.72, 0.52], snow: [0.95, 0.97, 1], dirt: [0.55, 0.42, 0.3] }[s];
    if (!col) return;
    this.g.fx.burst(Math.round(5 * k) + 1, { p: [x, this.pos.y + 0.03, z], v: [0, 0.2, 0], size: 0.11, grow: 3, life: 0.6, alpha: 0.3 * Math.min(1, k + 0.3), color: col, gravity: 2.5, drag: 2.4 }, 0.7, 0.5);
  }
}
