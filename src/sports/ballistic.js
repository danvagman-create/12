// מערכת כדור ומטרה: כיוון, עוצמה ומסלול מעוף. משותפת לכדורסל, לכדורגל ולחץ וקשת.
import * as THREE from '../../vendor/three.min.js';
import { Sport } from './base.js';
import { clamp, damp, wrapAngle, noise2 } from '../core/math.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// מהירות התחלתית שמביאה גוף אל המטרה, בזווית נתונה, כולל גרר וסחרור.
// sim: גוף עם step(h), p, v, w. backspin: מהירות סחרור לאחור
export function solveLaunch(sim, p0, target, angle, { spin = 0, h = 1 / 120, down = true } = {}) {
  const dx = target.x - p0.x;
  const dz = target.z - p0.z;
  const D = Math.hypot(dx, dz) || 1e-4;
  const ux = dx / D;
  const uz = dz / D;
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const run = (s) => {
    sim.p.copy(p0);
    sim.v.set(ux * ca * s, sa * s, uz * ca * s);
    sim.w.set(-uz * spin, 0, ux * spin);
    let t = 0;
    let py = p0.y;
    let pd = 0;
    while (t < 4) {
      sim.step(h);
      t += h;
      const d = (sim.p.x - p0.x) * ux + (sim.p.z - p0.z) * uz;
      if (down ? sim.v.y < 0 && sim.p.y <= target.y : d >= D) {
        const k = down ? (py - target.y) / Math.max(1e-6, py - sim.p.y) : 1;
        return { d: pd + (d - pd) * k, y: sim.p.y, t };
      }
      py = sim.p.y;
      pd = d;
    }
    return { d: pd, y: py, t };
  };
  // ניחוש ראשון בלי גרר, ואז תיקון
  const dy = target.y - p0.y;
  const q = D * Math.tan(angle) - dy;
  let s = q > 0.01 ? Math.sqrt((4.905 * D * D) / (ca * ca * q)) : 12;
  let r = null;
  let s0 = 0;
  let e0 = 0;
  for (let i = 0; i < 9; i++) {
    r = run(s);
    const e = r.d - D;
    if (Math.abs(e) < 0.002) break;
    let n;
    if (i === 0) n = s * (1 - (0.5 * e) / D);
    else n = s - (e * (s - s0)) / (e - e0 || 1e-6);
    s0 = s;
    e0 = e;
    s = clamp(n, 1, 60);
  }
  return { speed: s, t: r.t, v: V(ux * ca * s, sa * s, uz * ca * s), w: V(-uz * spin, 0, ux * spin) };
}

// כיוון שמעביר גוף דרך נקודה, במהירות ובסחרור נתונים. מחזיר { v, t } עם זמן ההגעה
export function solveDir(sim, p0, target, speed, spin, { h = 1 / 120, n = 7 } = {}) {
  const dx = target.x - p0.x;
  const dz = target.z - p0.z;
  const D = Math.hypot(dx, dz) || 1e-4;
  const ux = dx / D;
  const uz = dz / D;
  let up = Math.atan2(target.y - p0.y, D) + (4.9 * D) / (speed * speed);
  let side = 0;
  let T = D / speed;
  const v = V();
  const dir = () => {
    const c = Math.cos(up);
    const f = c * Math.cos(side);
    const l = c * Math.sin(side);
    return v.set(ux * f - uz * l, Math.sin(up), uz * f + ux * l).multiplyScalar(speed);
  };
  for (let i = 0; i < n; i++) {
    sim.p.copy(p0);
    sim.v.copy(dir());
    sim.w.copy(spin);
    let t = 0;
    let d = 0;
    let pd = 0;
    let py = p0.y;
    let pl = 0;
    let l = 0;
    while (t < 3.5) {
      pd = d;
      py = sim.p.y;
      pl = l;
      sim.step(h);
      t += h;
      const rx = sim.p.x - p0.x;
      const rz = sim.p.z - p0.z;
      d = rx * ux + rz * uz;
      l = -rx * uz + rz * ux;
      if (d >= D) break;
    }
    const k = clamp((D - pd) / Math.max(1e-6, d - pd));
    const ey = py + (sim.p.y - py) * k - target.y;
    const el = pl + (l - pl) * k;
    T = t - h * (1 - k);
    up = clamp(up - ey / D, -0.6, 0.75);
    side = clamp(side - el / D, -0.7, 0.7);
    if (Math.abs(ey) + Math.abs(el) < 0.004) break;
  }
  return { v: dir().clone(), t: T };
}

export class AimSport extends Sport {
  // עוצמה: מחזיקים רווח (או לחצן עכבר) ומשחררים. מחזיר null | 'start' | 'hold' | 'release'
  initPower() {
    this.pw = { on: false, v: 0, t: 0 };
  }
  power(dt, { time = 0.95, hold = 0.22, enabled = true, back = false } = {}) {
    const p = this.pw;
    const i = this.in;
    const down = i.held('jump') || (!i.touch && i.held('fire'));
    // לחיצה מוקדמת נשמרת עד שאפשר להתחיל
    if (i.pressed('jump') || (!i.touch && i.pressed('fire'))) p.armed = true;
    if (!p.on) {
      if (!down && !i.pressed('jump')) p.armed = false;
      if (enabled && p.armed) {
        p.armed = false;
        p.on = true;
        p.v = 0;
        p.t = 0;
        return 'start';
      }
      return null;
    }
    p.t += dt;
    const k = p.t / time;
    if (back && k > 1) {
      // המד יורד חזרה אם מחזיקים יותר מדי
      const q = (k - 1) % 2;
      p.v = q < 1 ? 1 - q : q - 1;
    } else p.v = clamp(k);
    if (!down || (!back && hold !== Infinity && p.t > time + hold)) {
      p.on = false;
      return 'release';
    }
    return 'hold';
  }
  // שגיאת עוצמה יחסית לאזור המטרה: 0 במרכז, 1 בקצה האזור
  static err(v, c, w) {
    return (v - c) / w;
  }
  // רעד יד חלק
  sway(t, amp, seed = 0) {
    return { x: (noise2(t * 0.62 + seed, 3.1) + 0.45 * noise2(t * 1.9 + seed, 7.7)) * amp, y: (noise2(t * 0.55 + seed, 19.4) + 0.45 * noise2(t * 1.7 + seed, 33.2)) * amp };
  }
  // זווית אופקית מהמצלמה אל נקודה, ביחס למרכז המסך. חיובי: הנקודה משמאל
  offCenter(p) {
    const c = this.cam;
    return wrapAngle(Math.atan2(p.x - c.pos.x, p.z - c.pos.z) - Math.atan2(c.look.x + (c.offX || 0) - c.pos.x, c.look.z + (c.offZ || 0) - c.pos.z));
  }
  smoothLook(dt, k = 18) {
    const l = this.in.look;
    this._lx = damp(this._lx ?? 0, l.x, k, dt);
    this._ly = damp(this._ly ?? 0, l.y, k, dt);
    return { x: this._lx, y: this._ly };
  }
}
