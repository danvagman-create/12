// אופניים: דגם, תנוחת רוכב ומערכת נהיגה משותפת ל-BMX ולאופני הרים.
import * as THREE from '../../vendor/three.min.js';
import { WheelSport } from './wheels.js';
import { UP } from './motion.js';
import { Builder, boxGeo } from '../core/geo.js';
import { propMats } from '../world/props.js';
import { eq } from '../human/rig.js';
import { G, DEG, TAU, clamp, damp, lerp, smooth, Spring, wrapAngle } from '../core/math.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const M4 = () => new THREE.Matrix4();
const Z = V(0, 0, 1);
const X = V(1, 0, 0);

// מידות במטרים. הראשית: נקודת המגע בקרקע שמתחת לציר הדוושות, z קדימה
export const BIKE = {
  bmx: { R: 0.255, rt: 0.027, rear: [0, 0.255, -0.368], front: [0, 0.255, 0.578], bb: [0, 0.295, 0], crank: 0.17, px: 0.128, headB: [0, 0.565, 0.456], headT: [0, 0.672, 0.426], grip: [0.318, 0.957, 0.405], bar: [0.97, 0.02, -0.2], hipY: 1.03, hipZ: -0.2, sit: [0.72, -0.2] },
  mtb: { R: 0.36, rt: 0.031, rear: [0, 0.36, -0.44], front: [0, 0.36, 0.755], bb: [0, 0.345, 0], crank: 0.172, px: 0.142, headB: [0, 0.84, 0.497], headT: [0, 0.95, 0.446], grip: [0.352, 1.036, 0.425], bar: [0.985, 0.03, -0.16], hipY: 1.08, hipZ: -0.27, sit: [0.9, -0.27] },
};
for (const s of Object.values(BIKE)) s.axis = V(...s.headT).sub(V(...s.headB)).normalize();

function wheel(engine, S, kind, c) {
  const b = new Builder();
  const T = (r, t, a, n) => new THREE.TorusGeometry(r, t, a, n).rotateY(Math.PI / 2);
  b.add('rubber', T(S.R - S.rt, S.rt, 10, 44), null, '#1a1c1e');
  const mt = kind === 'mtb';
  // בליטות הצמיג
  const kb = boxGeo(0.013, 0.009, 0.016, 0.001);
  const n = mt ? 46 : 36;
  for (let i = 0; i < n; i++)
    for (const [x, d, o] of mt ? [[0, 0, 0], [0.018, -0.005, 0.5], [-0.018, -0.005, 0.5]] : [[0.008, -0.002, 0], [-0.008, -0.002, 0.5]]) {
      const a = ((i + o) / n) * TAU;
      const r = S.R + d - 0.001;
      b.add('rubber', kb, M4().makeRotationX(-a).multiply(M4().makeTranslation(x, r, 0)), '#202326');
    }
  const rr = S.R - S.rt * 2 - 0.006;
  const rim = T(rr, 0.0115, 6, 40);
  b.add('paint', rim, M4().makeScale(1.35, 1, 1), c);
  const sp = mt ? 28 : 36;
  for (let i = 0; i < sp; i++) {
    const a = (i / sp) * TAU;
    const h = a + (i % 4 < 2 ? 0.5 : -0.5);
    const s = i % 2 ? 1 : -1;
    b.rod('metal', [s * 0.027, Math.cos(h) * 0.021, Math.sin(h) * 0.021], [s * 0.004, Math.cos(a) * rr, Math.sin(a) * rr], 0.0014, '#d5dadd', 3);
  }
  b.cyl('metal', 0.017, 0.017, 0.07, [0, 0, 0], [0, 0, Math.PI / 2], '#40484d', 12);
  for (const s of [-1, 1]) b.cyl('metal', 0.024, 0.024, 0.005, [s * 0.028, 0, 0], [0, 0, Math.PI / 2], '#40484d', 14);
  if (mt) b.cyl('metal', 0.09, 0.09, 0.003, [0.047, 0, 0], [0, 0, Math.PI / 2], '#aeb6ba', 30);
  return b.build(propMats(engine));
}

export function buildBike(engine, kind, [c1, c2]) {
  const S = BIKE[kind];
  const mats = propMats(engine);
  const root = new THREE.Group();
  const dk = '#1b1f22';
  const mt = kind === 'mtb';
  const [, by] = S.bb;
  const rx = S.rear;
  // ---- שלדה ----
  const b = new Builder();
  b.rod('paint', V(...S.headB).addScaledVector(S.axis, -0.012).toArray(), V(...S.headT).addScaledVector(S.axis, 0.012).toArray(), mt ? 0.029 : 0.0215, c1, 14);
  for (const [p, q] of [[S.headB, -0.014], [S.headT, 0.014]]) b.rod('metal', V(...p).addScaledVector(S.axis, q - 0.004).toArray(), V(...p).addScaledVector(S.axis, q + 0.004).toArray(), mt ? 0.031 : 0.0235, dk, 14);
  b.cyl('paint', mt ? 0.03 : 0.0245, mt ? 0.03 : 0.0245, 0.078, S.bb, [0, 0, Math.PI / 2], c1, 16);
  if (mt) {
    b.tube('paint', [[0, by + 0.01, 0.02], [0, by + 0.1, 0.11], [0, 0.72, 0.41], [0, 0.862, 0.486]], 0.031, c1, 12);
    b.tube('paint', [[0, 0.7, -0.135], [0, 0.765, 0.06], [0, 0.88, 0.36], [0, 0.93, 0.452]], 0.024, c1, 12);
    b.rod('paint', S.bb, [0, 0.735, -0.147], 0.022, c1, 12);
    b.rod('metal', [0, 0.72, -0.143], [0, 0.856, -0.187], 0.0152, dk, 10);
    b.rod('paint', [0, 0.62, -0.06], [0, 0.74, 0.02], 0.012, c1, 8);
    // בולם אחורי
    b.rod('metal', [0, 0.655, -0.05], [0, 0.545, 0.115], 0.012, '#c9a24a', 10);
    b.rod('matte', [0, 0.625, -0.005], [0, 0.545, 0.115], 0.024, dk, 12);
    for (const s of [-1, 1]) {
      b.tube('paint', [[s * 0.036, by + 0.03, -0.03], [s * 0.05, by + 0.045, -0.13], [s * 0.071, rx[1] + 0.006, rx[2] + 0.02]], 0.0125, c1, 8);
      b.tube('paint', [[s * 0.03, 0.665, -0.07], [s * 0.045, 0.6, -0.17], [s * 0.071, rx[1] + 0.006, rx[2] + 0.02]], 0.0105, c1, 8);
      b.box('paint', 0.012, 0.05, 0.05, [s * 0.071, rx[1], rx[2] + 0.008], 0, dk, 0.005);
    }
    b.box('matte', 0.03, 0.05, 0.05, [0.058, 0.44, rx[2] + 0.045], [0.6, 0, 0], dk, 0.008);
    b.rod('matte', [0.0, 0.62, 0.21], [0.0, 0.76, 0.36], 0.036, '#dfe4e6', 14); // בקבוק
  } else {
    b.rod('paint', [0, by + 0.012, 0.012], [0, 0.584, 0.449], 0.0185, c1, 12);
    b.rod('paint', [0, 0.533, -0.087], [0, 0.652, 0.431], 0.0165, c1, 12);
    b.rod('paint', S.bb, [0, 0.563, -0.098], 0.0158, c1, 12);
    b.rod('metal', [0, 0.55, -0.094], [0, 0.602, -0.111], 0.0125, dk, 10);
    b.cyl('metal', 0.02, 0.02, 0.022, [0, 0.558, -0.097], [-0.33, 0, 0], dk, 12);
    for (const s of [-1, 1]) {
      b.tube('paint', [[s * 0.03, by + 0.003, -0.02], [s * 0.045, by - 0.004, -0.09], [s * 0.061, rx[1] + 0.004, rx[2]]], 0.0092, c1, 8);
      b.tube('paint', [[s * 0.016, 0.528, -0.09], [s * 0.046, 0.46, -0.16], [s * 0.061, rx[1] + 0.004, rx[2]]], 0.0078, c1, 8);
      b.box('paint', 0.009, 0.034, 0.05, [s * 0.061, rx[1], rx[2] - 0.004], 0, c1, 0.004);
      b.cyl('metal', 0.0195, 0.0195, 0.1, [s * 0.122, rx[1], rx[2]], [0, 0, Math.PI / 2], '#8b9499', 14);
    }
  }
  b.cyl('metal', 0.0075, 0.0075, 0.15, rx, [0, 0, Math.PI / 2], '#8b9499', 10);
  // מושב
  const [sy, sz] = mt ? [0.878, -0.2] : [0.622, -0.128];
  b.sphere('matte', 1, [0, sy, sz - 0.055], dk, [0.062, 0.02, 0.085], 16, 10);
  b.sphere('matte', 1, [0, sy + 0.004, sz + 0.035], dk, [0.026, 0.018, 0.115], 14, 10);
  // שרשרת וגלגל שיניים אחורי
  const cog = mt ? 0.055 : 0.022;
  const spr = mt ? 0.062 : 0.05;
  b.cyl('metal', cog, cog, 0.012, [-0.043, rx[1], rx[2]], [0, 0, Math.PI / 2], '#3a4247', 20);
  for (const s of [1, -1]) b.rod('metal', [-0.043, by + s * spr, 0], [-0.043, rx[1] + s * cog, rx[2]], 0.0042, '#3a4247', 4);
  root.add(b.build(mats));

  // ---- ארכובה ודוושות ----
  const crank = new THREE.Group();
  crank.position.set(...S.bb);
  const k = new Builder();
  k.cyl('metal', spr, spr, 0.006, [-0.043, 0, 0], [0, 0, Math.PI / 2], '#565f64', 28);
  k.cyl('paint', spr * 0.62, spr * 0.62, 0.008, [-0.043, 0, 0], [0, 0, Math.PI / 2], c2, 20);
  k.cyl('metal', 0.011, 0.011, 0.15, [0, 0, 0], [0, 0, Math.PI / 2], dk, 10);
  k.rod('metal', [0.07, 0, 0], [0.079, 0, S.crank], 0.0115, dk, 8);
  k.rod('metal', [-0.07, 0, 0], [-0.079, 0, -S.crank], 0.0115, dk, 8);
  crank.add(k.build(mats));
  const pedals = [1, -1].map((s) => {
    const p = new THREE.Group();
    p.position.set(s * S.px, 0, s * S.crank);
    const q = new Builder();
    q.box('paint', 0.098, 0.016, 0.1, [0, 0, 0], 0, c2, 0.005);
    q.box('metal', 0.03, 0.02, 0.05, [0, 0, 0], 0, dk, 0.004);
    p.add(q.build(mats));
    crank.add(p);
    return p;
  });
  root.add(crank);

  // ---- מזלג, כידון וגלגל קדמי. הקבוצה סובבת סביב ציר ההיגוי ----
  const fork = new THREE.Group();
  fork.position.set(...S.headB);
  const rel = (x, y, z) => [x - S.headB[0], y - S.headB[1], z - S.headB[2]];
  const f = new Builder();
  const fr = S.front;
  const top = V(...S.headT);
  if (mt) {
    const ax = S.axis;
    const off = V(...fr).sub(V(...S.headB));
    const along = off.dot(ax);
    const crown = ax.clone().multiplyScalar(-0.035).add(V(0, 0, 0.012));
    f.box('paint', 0.17, 0.045, 0.05, crown.toArray(), [Math.atan2(ax.z, ax.y), 0, 0], dk, 0.012);
    for (const s of [-1, 1]) {
      const a = crown.clone().add(V(s * 0.066, 0, 0));
      const e = a.clone().addScaledVector(ax, along + 0.05);
      f.rod('metal', a.toArray(), a.clone().lerp(e, 0.62).toArray(), 0.0165, '#c9a24a', 12);
      f.rod('paint', a.clone().lerp(e, 0.42).toArray(), e.toArray(), 0.0235, c2, 14);
      const h = rel(s * 0.066, fr[1], fr[2]);
      f.rod('paint', e.toArray(), h, 0.02, c2, 10);
    }
    const ar = ax.clone().multiplyScalar(-0.26).add(V(0, 0, 0.075));
    f.tube('paint', [[-0.066, ar.y - 0.03, ar.z - 0.01], [-0.04, ar.y + 0.03, ar.z + 0.02], [0.04, ar.y + 0.03, ar.z + 0.02], [0.066, ar.y - 0.03, ar.z - 0.01]], 0.0115, c2, 8);
    f.box('matte', 0.03, 0.075, 0.045, rel(0.062, fr[1] + 0.09, fr[2] - 0.055), [0.5, 0, 0], dk, 0.008);
    const cl = top.clone().addScaledVector(ax, 0.045).add(V(0, 0, 0.034));
    f.box('metal', 0.045, 0.04, 0.075, rel(0, cl.y - 0.004, cl.z - 0.018), [-0.1, 0, 0], dk, 0.012);
    f.rod('metal', rel(...top.toArray()), rel(...top.clone().addScaledVector(ax, 0.055).toArray()), 0.018, dk, 12);
    const g = S.grip;
    const bar = (s) => [[0, cl.y, cl.z], [s * 0.05, cl.y, cl.z], [s * 0.15, cl.y + 0.028, cl.z - 0.006], [s * 0.26, g[1] - 0.004, g[2] + 0.018], [s * 0.392, g[1] + 0.004, g[2] - 0.008]];
    for (const s of [-1, 1]) {
      f.tube('metal', bar(s), 0.0118, dk, 10);
      f.cyl('rubber', 0.0165, 0.0165, 0.125, rel(s * g[0] * 0.965, g[1], g[2] + 0.002), [0, s * 0.18, Math.PI / 2 + s * 0.03], '#26292c', 12);
      // בלם: חבק על הכידון, גוף הידית והידית עצמה מול האצבעות
      f.cyl('metal', 0.0165, 0.0165, 0.017, rel(s * 0.236, g[1] - 0.007, g[2] + 0.018), [0, s * 0.18, Math.PI / 2], dk, 10);
      f.rod('metal', rel(s * 0.236, g[1] - 0.01, g[2] + 0.022), rel(s * 0.216, g[1] - 0.019, g[2] + 0.052), 0.0085, dk, 8);
      f.tube('metal', [rel(s * 0.212, g[1] - 0.02, g[2] + 0.05), rel(s * 0.25, g[1] - 0.023, g[2] + 0.063), rel(s * 0.312, g[1] - 0.026, g[2] + 0.064), rel(s * 0.33, g[1] - 0.026, g[2] + 0.055)], 0.0052, '#8b9499', 7);
    }
  } else {
    f.box('paint', 0.126, 0.034, 0.042, rel(0, 0.545, 0.463), [-0.28, 0, 0], c2, 0.012);
    for (const s of [-1, 1]) f.tube('paint', [rel(s * 0.053, 0.545, 0.463), rel(s * 0.055, 0.4, 0.51), rel(s * 0.055, fr[1], fr[2])], 0.0125, c2, 10);
    const cl = [0, 0.732, 0.452];
    f.rod('metal', rel(...top.toArray()), rel(0, 0.735, 0.409), 0.016, dk, 12);
    f.box('metal', 0.05, 0.036, 0.068, rel(0, 0.728, 0.434), [-0.1, 0, 0], dk, 0.012);
    for (const s of [-1, 1]) {
      f.tube('metal', [rel(...cl), rel(s * 0.055, 0.732, 0.452), rel(s * 0.105, 0.765, 0.45), rel(s * 0.2, 0.905, 0.438), rel(s * 0.245, 0.948, 0.426), rel(s * 0.37, 0.96, 0.396)], 0.0112, '#c9d0d3', 10);
      f.cyl('rubber', 0.0165, 0.0165, 0.125, rel(s * 0.312, 0.956, 0.41), [0, s * 0.23, Math.PI / 2 + s * 0.05], c2, 12);
    }
    f.rod('metal', rel(-0.172, 0.866, 0.442), rel(0.172, 0.866, 0.442), 0.0078, '#c9d0d3', 8);
    f.box('paint', 0.2, 0.17, 0.008, rel(0, 0.822, 0.462), [-0.25, 0, 0], '#f3efe4', 0.004);
    f.box('paint', 0.2, 0.034, 0.01, rel(0, 0.893, 0.4435), [-0.25, 0, 0], c1, 0.003);
  }
  f.cyl('metal', 0.0075, 0.0075, 0.145, rel(...fr), [0, 0, Math.PI / 2], '#8b9499', 10);
  fork.add(f.build(mats));
  const wf = new THREE.Group();
  wf.add(wheel(engine, S, kind, mt ? dk : c2));
  wf.position.set(...rel(...fr));
  fork.add(wf);
  root.add(fork);
  const wr = new THREE.Group();
  wr.add(wheel(engine, S, kind, mt ? dk : c2));
  wr.position.set(...rx);
  root.add(wr);
  root.traverse((o) => {
    if (o.isMesh) o.receiveShadow = true;
  });
  return { S, root, fork, wf, wr, crank, pedals };
}

// ---- תנוחת הרוכב ----
// o: { S, M: מטריצת השלדה במרחב הדמות, F: מטריצת הכידון, ca: זווית ארכובה, c: כיווץ 0..1, hx, hz, sit, look, roll, elbow,
//      feet: { k, L, R } ו-hands: { k, L, R } לטריקים, body: { k, y, z, pitch } למתיחה }
const _w = V();
export function poseBike(rig, o) {
  const { S, M, F } = o;
  const c = clamp(o.c ?? 0.3, 0, 1.1);
  const bb = V(...S.bb).applyMatrix4(M);
  const sit = o.sit ?? 0;
  const bd = o.body;
  const hy = lerp(S.hipY + (bb.y - S.bb[1]) * 0.6 - c * 0.4, S.sit[0] + 0.085, sit);
  const hz = lerp(S.hipZ - c * 0.13 + (o.hz ?? 0), S.sit[1] - 0.03, sit) + bb.z * 0.5;
  const gp = { L: V(S.grip[0], S.grip[1], S.grip[2]), R: V(-S.grip[0], S.grip[1], S.grip[2]) };
  const hb = V(...S.headB);
  for (const s of ['L', 'R']) gp[s].sub(hb).applyMatrix4(F);
  const gm = gp.L.clone().add(gp.R).multiplyScalar(0.5);
  rig.reset();
  const y = bd ? lerp(hy, bd.y, bd.k) : hy;
  const z = bd ? lerp(hz, bd.z, bd.k) : hz;
  rig.hip.set((o.hx ?? 0) + bb.x * 0.4, y - 0.965, z);
  // נטיית הגו נקבעת כך שהכתפיים במרחק זרוע נוח מהכידון
  const want = o.reach ?? 0.475 - c * 0.06;
  let p = bd ? lerp(48, bd.pitch, bd.k) : 48;
  const tw = o.tw ?? 0;
  const roll = o.roll ?? 0;
  for (let i = 0; i < (bd && bd.k > 0.6 ? 1 : 5); i++) {
    rig.rot('hips', p * 0.58, tw * 0.3, roll * 0.5);
    rig.rot('spine', p * 0.25, tw * 0.35, roll * 0.25);
    rig.rot('chest', p * 0.17, tw * 0.35, roll * 0.25);
    rig.torso();
    const a = rig.pos('armL');
    const b = rig.pos('armR');
    const d = _w.copy(a).add(b).multiplyScalar(0.5).distanceTo(gm);
    p = clamp(p + (d - want) * 105, 4, 104);
  }
  rig.look(o.look ?? Z, 1, 75, 65);
  // רגליים על הדוושות
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const a = o.ca + (s > 0 ? 0 : Math.PI);
    const pd = V(s * S.px, S.bb[1] - Math.sin(a) * S.crank, S.bb[2] + Math.cos(a) * S.crank).applyMatrix4(M);
    const drop = o.pedal ? 10 + 14 * Math.sin(a + 0.5) : -5;
    const fq = Q().setFromRotationMatrix(M).multiply(eq(drop, s * 5, 0));
    const an = pd.clone().add(V(0, 0.092, -0.105).applyQuaternion(fq));
    if (o.feet) {
      const t = o.feet[side];
      an.lerp(V(...t.p), o.feet.k);
      fq.slerp(eq(...t.r), o.feet.k);
    }
    rig.leg(side, an, fq, V(s * (0.16 + 0.22 * c) * (1 - (o.pedal ? 0.6 : 0)), 0.25, 1));
  }
  // ידיים על הכידון
  const fq = Q().setFromRotationMatrix(F);
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const el = V(s * (o.elbow ?? 0.9), lerp(0.35, -0.3, sit), -0.35);
    if (o.hands && o.hands.k > 0.02) {
      const g0 = gp[side].clone().add(V(0, 0.03, -0.05));
      const h = g0.lerp(V(...o.hands[side]), smooth(0, 1, o.hands.k));
      rig.arm(side, h, el);
      rig.fingers(side, 20, 24);
      continue;
    }
    const bar = V(-s * S.bar[0], -S.bar[1], -S.bar[2]).applyQuaternion(fq);
    const palm = V(0, -0.9, 0.36).applyQuaternion(fq);
    rig.grip(side, gp[side], bar, palm, el, 1);
  }
}

export class BikeSport extends WheelSport {
  kind = 'bmx';

  initBike(colors, opt) {
    this.initMotion(opt);
    this.S = BIKE[this.kind];
    this.model = buildBike(this.e, this.kind, colors);
    // ציר הסיבוב במרכז האופניים, כדי שייפלו באופן טבעי
    this.pc = V(0, 0.5, 0.08);
    this.bike = this.add(new THREE.Group());
    this.model.root.position.copy(this.pc).negate();
    this.bike.add(this.model.root);
    this.cr = new Spring(0.3, 2.9, 0.62);
    this.sus = new Spring(0, 4.2, 0.45);
    this.resetBike();
  }
  resetBike() {
    this.flipA = this.flipV = this.spinV = 0;
    this.ca = 0;
    this.yr = 0;
    this.steerV = 0;
    this.pedal = 0;
    this.whip = this.barspin = 0;
    this.lu = V(0, 1, 0);
    this.dq = null;
    this.sway = 0;
    this.loose = null;
    this.mv = { x: 0, y: 0 };
    this.model.crank.rotation.x = 0;
    this.cr.x = 0.3;
    this.cr.v = this.sus.x = this.sus.v = 0;
  }
  // דיווש: מחזיר כוח נהיגה לפי מהירות
  drive(on, sprint, { top = 9, stop = 12, a = 2.6, b = 3.6 } = {}) {
    const v = this.m.vf;
    this.pedal = on ? (sprint ? 1 : 0.7) : 0;
    if (!on) return 0;
    const lim = sprint ? stop : top;
    return (sprint ? b : a) * (this.eq?.accel ?? 1) * clamp((lim - v) / 2.2) * (0.72 + 0.28 * Math.abs(Math.cos(this.ca)));
  }

  // ---- תצוגה ----
  // o: { c: כיווץ, look, sit, trick, tw, elbow }
  poseRide(dt, o = {}) {
    const m = this.m;
    const S = this.S;
    const air = m.air;
    const f = m.f.clone();
    const p = m.p.clone();
    if (!air) {
      const a = S.front[2];
      const b = -S.rear[2];
      const hf = this.height(p.x + f.x * a, p.z + f.z * a);
      const hr = this.height(p.x - f.x * b, p.z - f.z * b);
      if (Math.abs(hf - hr) < 1.4) {
        f.set(f.x * (a + b), hf - hr, f.z * (a + b)).normalize();
        p.y = hr + ((hf - hr) * b) / (a + b);
      }
    }
    // הטיה: שקול של כוח הכובד והתאוצה הצידית
    const L = V().crossVectors(UP, f).normalize();
    const lat = air ? 0 : clamp(this.yr * m.speed, -14, 14);
    const want = air ? m.up.clone() : V().copy(UP).multiplyScalar(G).addScaledVector(L, lat).normalize().lerp(m.up, 0.12).normalize();
    this.lu.lerp(want, 1 - Math.exp(-(air ? 9 : 10) * dt)).normalize();
    const x = V().crossVectors(this.lu, f).normalize();
    const y = V().crossVectors(f, x);
    const q = Q().setFromRotationMatrix(M4().makeBasis(x, y, f));
    if (this.dq) this.dq.slerp(q, 1 - Math.exp(-(air ? 40 : 24) * dt));
    else this.dq = q;
    const gq = this.dq.clone();
    const sus = this.sus.step(air ? -0.02 : 0, dt);
    let off = V();
    if (this.flipA) {
      const c = V(0, 0.85, 0);
      const w = c.clone().applyQuaternion(gq);
      gq.premultiply(this.flipQ(Q()));
      off = w.sub(c.clone().applyQuaternion(gq));
    }
    const g = this.pl.group;
    g.position.copy(p).add(off);
    if (this.kind === 'mtb') g.position.addScaledVector(m.up, -clamp(sus, 0, 0.09));
    g.quaternion.copy(gq);

    // ארכובה וגלגלים
    const cad = clamp(m.vf / 1.15, 3.2, 12.2);
    if (this.pedal && !air) {
      const a0 = this.ca;
      this.ca += cad * dt;
      if (Math.floor(a0 / Math.PI) !== Math.floor(this.ca / Math.PI)) this.au.chain();
    } else {
      const t = Math.round(this.ca / TAU) * TAU;
      this.ca = damp(this.ca, t, 7, dt);
    }
    const M = this.model;
    const spin = (m.air ? (this.wv ?? 0) * Math.exp(-0.25 * dt) : m.vf) || 0;
    this.wv = spin;
    M.wr.rotation.x += (spin / S.R) * dt;
    M.wf.rotation.x += (spin / S.R) * dt;
    M.crank.rotation.x = this.ca;
    for (const d of M.pedals) d.rotation.x = -this.ca;
    // נענוע השלדה בדיווש בעמידה
    const sw = this.pedal && !air ? Math.sin(this.ca) * (this.pedal > 0.8 ? 0.13 : 0.05) : 0;
    this.sway = damp(this.sway, sw, 14, dt);
    const lean = Math.asin(clamp(x.y, -1, 1)); // חיובי: צד שמאל למעלה, כלומר הטיה ימינה
    const extra = air ? 0 : lean * (o.under ?? 0.18); // האופניים נוטים יותר מהרוכב
    const st = air ? (o.barAir ?? 0) : clamp(-Math.atan((this.yr * -1.05) / Math.max(1.6, m.speed)) * 1.0, -0.6, 0.6);
    this.steerV = damp(this.steerV, st, 12, dt);
    const T = M4().makeRotationZ(this.sway + extra);
    const ph = V(...S.headB);
    const steer = this.steerV + this.barspin;
    if (this.whip) T.multiply(M4().makeTranslation(ph.x, ph.y, ph.z)).multiply(M4().makeRotationAxis(S.axis, this.whip)).multiply(M4().makeTranslation(-ph.x, -ph.y, -ph.z));
    const F = T.clone().multiply(M4().makeTranslation(ph.x, ph.y, ph.z)).multiply(M4().makeRotationAxis(S.axis, steer - this.whip));
    M.fork.quaternion.setFromAxisAngle(S.axis, steer - this.whip);
    if (this.kind === 'mtb') {
      const k = clamp(sus, 0, 0.09);
      M.wf.position.set(...S.front).sub(ph).addScaledVector(S.axis, k);
      M.wr.position.y = S.rear[1] + k;
    }
    const world = M4().compose(g.position, gq, V(1, 1, 1)).multiply(T);
    world.multiply(M4().makeTranslation(this.pc.x, this.pc.y, this.pc.z));
    world.decompose(this.bike.position, this.bike.quaternion, _w);

    // הרוכב
    const inv = gq.clone().invert();
    const look = V().copy(m.v).setY(m.v.y * (air ? 0.7 : 0.9));
    if (look.lengthSq() < 0.6) look.copy(m.f);
    look.normalize();
    if (!air) look.applyAxisAngle(UP, clamp(this.yr * 0.4, -0.6, 0.6));
    look.y -= 0.1;
    look.applyQuaternion(inv);
    const c = clamp(this.cr.step(o.c ?? 0.3, dt), -0.05, 1.05);
    poseBike(this.pl.rig, {
      S, M: T, F, ca: this.ca, c, pedal: this.pedal > 0 && !air, look, sit: o.sit ?? 0, hz: o.hz, elbow: o.elbow,
      hx: Math.sin(this.sway) * -0.25 - extra * 0.12 + (this.pedal && !air ? Math.sin(this.ca) * 0.02 : 0), tw: clamp(-st * 24, -18, 18), roll: (-extra / DEG) * 0.55 - (this.sway / DEG) * 0.25, reach: o.reach,
      feet: o.feet, hands: o.hands, body: o.body,
    });
  }

  onCrash(v) {
    this.whip = this.barspin = 0;
    this.pedal = 0;
    const j = V((Math.random() - 0.5) * 2, 1 + Math.random() * 1.4, (Math.random() - 0.5) * 2);
    this.loosen([{ o: this.bike, ax: 'x', r: 0.1, fr: 2.4, v: v.clone().multiplyScalar(0.8).add(j), w: V((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 7) }]);
    this.dust?.(1);
  }
  crashProp(dt) {
    this.stepLoose(dt);
  }
  respawn() {
    super.respawn();
    this.resetBike();
  }
  // אבק מהגלגלים
  dirt(dt, k, color = [0.45, 0.36, 0.27]) {
    this.dst = (this.dst ?? 0) + k * 60 * dt * (0.4 + 0.6 * this.e.q.detail);
    const m = this.m;
    while (this.dst > 1) {
      this.dst -= 1;
      const b = -this.S.rear[2];
      this.fx.emit({ p: [m.p.x - m.f.x * b + (Math.random() - 0.5) * 0.1, m.p.y + 0.05, m.p.z - m.f.z * b + (Math.random() - 0.5) * 0.1], v: [m.v.x * 0.25 + (Math.random() - 0.5), 0.4 + Math.random() * 0.8, m.v.z * 0.25 + (Math.random() - 0.5)], size: 0.12, grow: 5, life: 0.9 + Math.random() * 0.5, alpha: 0.13, color, kind: 0, gravity: 0.5, drag: 1.8 });
    }
  }
  bikeSound(surf = 1) {
    const m = this.m;
    const on = !this.bail && !m.air ? smooth(0.4, 8, m.speed) : 0;
    this.au.loop('tyre', on * (0.3 + 0.4 * surf), 0.25 + 0.7 * smooth(2, 16, m.speed));
    this.au.loop('freewheel', !this.bail && !this.pedal && m.speed > 1 ? 0.05 + 0.05 * smooth(2, 12, m.speed) : 0, clamp(m.speed / 15));
    this.au.loop('wind', 0.04 + smooth(5, 18, m.speed) * 0.34, 0.35 + 0.35 * smooth(6, 18, m.speed));
  }
}
export { V, Q, X, wrapAngle };
