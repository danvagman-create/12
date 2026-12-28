// תנועות: הליכה וריצה עם רגליים שננעלות לקרקע, עמידה, קפיצה ותנוחות בסיס לענפים.
import * as THREE from '../../vendor/three.min.js';
import { eq } from './rig.js';
import { DEG, TAU, clamp, lerp, smooth, damp, Spring } from '../core/math.js';

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const _t = v(0, 0, 0);
const _p = v(0, 0, 0);
const _q = new THREE.Quaternion();
const ANKLE = 0.085;
const TOE = 0.125; // מרחק מהקרסול לכרית כף הרגל

// מסלול כף רגל אחת במחזור צעד. מחזיר { z, y, pitch, toe } ביחס לאגן
const footPath = (ph, stance, stride, g, out) => {
  if (ph < stance) {
    // מגע: הרגל נעה אחורה במהירות הקרקע
    const t = ph / stance;
    out.z = lerp(stride * 0.5, -stride * 0.5, t) + g.reach;
    const strike = g.strike * (1 - smooth(0, 0.22, t));
    const off = g.off * smooth(0.55, 1, t);
    out.pitch = -strike + off;
    out.y = 0;
    out.toe = off * 0.55;
    out.load = Math.sin(Math.PI * t);
  } else {
    const t = (ph - stance) / (1 - stance);
    // מעוף: אחורה-למעלה, ברך מתקפלת, ושליחה קדימה
    const e = t * t * (3 - 2 * t);
    out.z = lerp(-stride * 0.5, stride * 0.5, lerp(t, e, 0.65)) + g.reach + Math.sin(Math.PI * t) * g.swingFwd;
    const l1 = Math.sin(Math.PI * Math.pow(t, 0.72));
    out.y = g.lift * l1;
    out.pitch = lerp(g.off, -g.strike, smooth(0.0, 0.92, t)) + g.kick * Math.sin(Math.PI * clamp(t * 1.35)) * (1 - t);
    out.toe = g.off * 0.55 * (1 - smooth(0, 0.3, t));
    out.load = 0;
  }
  return out;
};

const fL = {};
const fR = {};

// פרמטרי צעד לפי מהירות
export function gait(speed) {
  const w = clamp(speed / 1.6); // הליכה
  const r = smooth(1.9, 3.6, speed); // ריצה
  const s = smooth(5.2, 9.5, speed); // ספרינט
  const cadence = lerp(lerp(0.72 + 0.28 * w, 1.42, r), 2.25, s); // מחזורים לשנייה
  const stance = lerp(lerp(0.62, 0.37, r), 0.25, s);
  return {
    w, r, s, cadence, stance,
    stride: (speed / cadence) * stance,
    lift: lerp(lerp(0.085 * w, 0.27, r), 0.47, s),
    strike: lerp(lerp(20 * w, 8, r), -8, s),
    off: lerp(lerp(34 * w, 46, r), 44, s),
    kick: lerp(lerp(4, 34, r), 62, s),
    swingFwd: lerp(lerp(0.0, 0.03, r), 0.12, s),
    reach: lerp(lerp(0.0, 0.0, r), 0.02, s),
    crouch: lerp(lerp(0.012, 0.058, r), 0.05, s),
    bob: lerp(lerp(0.018 * w, 0.042, r), 0.03, s),
    lean: lerp(lerp(2 * w, 8, r), 9, s),
    arm: lerp(lerp(24 * w, 44, r), 62, s),
    elbow: lerp(lerp(14, 82, r), 95, s),
    twist: lerp(lerp(5 * w, 8, r), 9, s),
    width: lerp(lerp(0.085, 0.055, r), 0.045, s),
  };
}

export class Locomotion {
  constructor() {
    this.ph = 0;
    this.sp = 0;
    this.lean = new Spring(0, 1.6, 0.9);
    this.bank = 0;
    this.land = new Spring(0, 2.6, 0.62);
    this.air = 0;
    this.idle = Math.random() * 9;
    this.stepCb = null;
    this.slope = [0, 0];
  }

  // st: { speed, accel, turn, air, vy, dt, groundL, groundR, look }
  update(rig, st) {
    const { dt } = st;
    this.sp = damp(this.sp, st.speed, 11, dt);
    const sp = this.sp;
    const g = gait(sp);
    const moving = st.moving ?? smooth(0.08, 0.7, sp);
    const prev = this.ph;
    if (st.ph != null) {
      // הקצב מוכתב מבחוץ (מרוצים)
      this.ph = ((st.ph % 1) + 1) % 1;
      g.stance = lerp(g.stance, 0.21, smooth(7, 10, sp));
      g.stride = Math.min(1.12, (sp / st.cad) * g.stance);
    } else this.ph = (this.ph + g.cadence * dt * (moving > 0.01 ? 1 : 0)) % 1;
    if (st.reach) g.reach += st.reach;
    if (this.stepCb && st.ph == null && !st.air && moving > 0.3) {
      for (const o of [0, 0.5]) if ((prev + 1 - o) % 1 > (this.ph + 1 - o) % 1) this.stepCb(o ? 'R' : 'L', sp);
    }
    this.idle += dt;
    this.air = damp(this.air, st.air ? 1 : 0, st.air ? 14 : 18, dt);
    const land = this.land.step(0, dt);
    const lean = this.lean.step(clamp((st.accel ?? 0) * 1.7, -14, 16), dt);
    this.bank = damp(this.bank, clamp((st.turn ?? 0) * (2 + sp * 1.1), -16, 16), 7, dt);
    rig.reset();
    const br = Math.sin(this.idle * 1.5);
    const sway = Math.sin(this.idle * 0.55);

    // מסלולי כפות הרגליים
    footPath(this.ph, g.stance, g.stride, g, fL);
    footPath((this.ph + 0.5) % 1, g.stance, g.stride, g, fR);
    const c = Math.cos(TAU * (this.ph * 2 - g.stance)); // שיא תנודת האגן באמצע הדריכה (הליכה)
    const run = g.r;
    const bob = lerp(c, -c, run) * g.bob * moving;
    const s1 = Math.sin(TAU * (this.ph - g.stance * 0.5 + 0.25)); // 1 כשרגל שמאל קדימה
    const support = Math.cos(TAU * (this.ph - g.stance * 0.5));
    const crouch = lerp(0.008, g.crouch, moving) + Math.max(0, -land) + this.air * 0.02;
    rig.hip.set(support * lerp(0.018, 0.008, run) * moving + sway * 0.012 * (1 - moving), bob - crouch + br * 0.002, 0);
    const ln = g.lean * moving + lean + (st.lean ?? 0);
    rig.rot('hips', ln * 0.55 + run * 3, -s1 * g.twist * moving, -support * lerp(3.4, 2.2, run) * moving + this.bank * 0.55 + sway * 1.2 * (1 - moving));
    rig.rot('spine', ln * 0.25 + 1.5 + Math.max(0, -land) * 60, s1 * g.twist * 0.8 * moving, support * 2.4 * moving + this.bank * 0.1 - sway * 0.8 * (1 - moving));
    rig.rot('chest', ln * 0.2 + br * 0.8 * (1 - moving) + 1, s1 * g.twist * 1.0 * moving, support * 1.4 * moving);
    rig.torso();
    if (st.look) rig.look(st.look, 0.8);
    else {
      rig.rot('neck', -ln * 0.45 + 2, 0, 0);
      rig.rot('head', -ln * 0.4 - 1, sway * 6 * (1 - moving), -this.bank * 0.35);
    }

    // רגליים
    for (const [side, f, sg] of [['L', fL, 1], ['R', fR, -1]]) {
      const idleZ = sg > 0 ? 0.035 : -0.045;
      const hx = lerp(sg * 0.125, sg * g.width, moving);
      let z = lerp(idleZ, f.z, moving);
      let y = f.y * moving;
      let pitch = f.pitch * moving;
      // באוויר: ברך אחת מורמת והשנייה נגררת
      if (this.air > 0.01) {
        const up = clamp((st.vy ?? 0) * 0.12 + 0.2, -0.2, 1);
        const a = this.air;
        z = lerp(z, sg > 0 ? 0.24 : -0.26, a);
        y = lerp(y, sg > 0 ? 0.3 + up * 0.14 : 0.14 + up * 0.16, a);
        pitch = lerp(pitch, sg > 0 ? 8 : 46, a);
      }
      const gnd = (side === 'L' ? st.groundL : st.groundR) ?? 0;
      const pr = pitch * DEG;
      // כשהעקב עולה הכרית נשארת על הקרקע
      const lift = pitch > 0 ? Math.sin(pr) * TOE : Math.sin(-pr) * 0.055;
      const fwd = pitch > 0 ? (1 - Math.cos(pr)) * TOE : 0;
      _t.set(hx, ANKLE + y + lift + gnd * (1 - this.air), z + fwd - 0.02);
      eq(pitch + (st.slopePitch ?? 0), lerp(sg * 11, sg * 4, moving), 0, _q);
      _p.set(sg * 0.14, 0, 1);
      rig.leg(side, _t, _q, _p);
      const toe = Math.max(0, f.toe * moving) * (1 - this.air);
      if (toe > 0.5) rig.rot('toe' + side, -toe, 0, 0);
    }

    // זרועות: מנוגדות לרגליים
    for (const [side, sg] of [['L', 1], ['R', -1]]) {
      const sw = -sg * s1 * moving;
      const fwd = sw * g.arm * (sw > 0 ? 0.85 : 1) + lerp(3, 6, run) - ln * 0.3;
      const el = lerp(lerp(13, g.elbow, moving), g.elbow, run) + sw * lerp(8 * moving, 14, run);
      let f2 = fwd;
      let o2 = lerp(7, 9, moving) + br * 0.5;
      let e2 = el;
      if (this.air > 0.01) {
        f2 = lerp(f2, sg > 0 ? -18 : 34, this.air);
        o2 = lerp(o2, 38, this.air);
        e2 = lerp(e2, 42, this.air);
      }
      rig.armFK(side, f2, o2, lerp(14, 26, run), e2, 0);
      rig.fingers(side, lerp(20, 52, run), lerp(26, 60, run));
    }
    return g;
  }

  impact(vy) {
    this.land.kick(-clamp(Math.abs(vy) * 0.28, 0, 2.4));
  }
}
