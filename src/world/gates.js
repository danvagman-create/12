// שערי סלאלום: מוטות גמישים עם יריעות, שמתכופפים כשפוגעים בהם.
import * as THREE from '../../vendor/three.min.js';
import { cylGeo, mergeGeos } from '../core/geo.js';
import { zOf } from './slopes.js';

const RED = '#e02f1c';
const BLUE = '#1760c4';

export class Gates {
  constructor(engine, gates, H) {
    this.group = new THREE.Group();
    this.poles = [];
    gates.forEach((g, i) => {
      const z = zOf(g.d);
      for (const [k, x] of [[0, g.x], [1, g.out]]) this.poles.push({ gate: i, inner: k === 0, x, z, y: H(x, z), red: g.red, a: 0, v: 0, dx: 0, dz: 1, k: 1 });
    });
    const n = this.poles.length;
    const pole = cylGeo(0.022, 0.026, 1.85, 10);
    pole.translate(0, 0.9, 0);
    const base = cylGeo(0.05, 0.06, 0.1, 10);
    base.translate(0, 0.03, 0);
    const m = new THREE.MeshStandardMaterial({ roughness: 0.45 });
    this.im = new THREE.InstancedMesh(mergeGeos([{ g: pole }, { g: base }]), m, n);
    this.im.castShadow = true;
    this.im.frustumCulled = false;
    // יריעה בין שני המוטות של כל שער
    const f = new THREE.PlaneGeometry(1, 0.46, 6, 1);
    this.fl = new THREE.InstancedMesh(f, new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide }), gates.length);
    this.fl.castShadow = true;
    this.fl.frustumCulled = false;
    const c = new THREE.Color();
    this.poles.forEach((p, i) => this.im.setColorAt(i, c.set(p.red ? RED : BLUE)));
    gates.forEach((g, i) => this.fl.setColorAt(i, c.set(g.red ? RED : BLUE)));
    this.group.add(this.im, this.fl);
    this.n = gates.length;
    this.awake = 2;
    this.mark = -1;
    this.write();
  }
  // פגיעה במוט: כיוון המכה ועוצמה
  hit(i, vx, vz) {
    const p = this.poles[i];
    const s = Math.hypot(vx, vz) || 1;
    p.dx = vx / s;
    p.dz = vz / s;
    p.v = Math.min(16, 5 + s * 0.7);
    this.awake = 3;
  }
  update(dt) {
    if (this.awake <= 0) return;
    this.awake -= dt;
    const h = Math.min(dt, 0.03);
    for (const p of this.poles) {
      if (!p.v && !p.a) continue;
      p.v += (-p.a * 95 - p.v * 3.4) * h;
      p.a += p.v * h;
      if (p.a > 1.45) {
        p.a = 1.45;
        p.v *= -0.3;
      }
      if (Math.abs(p.a) < 0.002 && Math.abs(p.v) < 0.02) p.a = p.v = 0;
    }
    this.write();
  }
  write() {
    const M = new THREE.Matrix4();
    const Q = new THREE.Quaternion();
    const A = new THREE.Vector3();
    const P = new THREE.Vector3();
    const S = new THREE.Vector3(1, 1, 1);
    const top = [];
    this.poles.forEach((p, i) => {
      A.set(p.dz, 0, -p.dx);
      Q.setFromAxisAngle(A, p.a);
      M.compose(P.set(p.x, p.y, p.z), Q, S);
      this.im.setMatrixAt(i, M);
      top.push(new THREE.Vector3(0, 1.45, 0).applyQuaternion(Q).add(P));
    });
    const X = new THREE.Vector3();
    const Y = new THREE.Vector3();
    const Z = new THREE.Vector3();
    for (let i = 0; i < this.n; i++) {
      const a = top[i * 2];
      const b = top[i * 2 + 1];
      const pa = this.poles[i * 2];
      // היריעה צמודה למוט הפנימי, ורוחבה 0.75 מטר
      X.copy(b).sub(a).normalize();
      Y.copy(a).sub(P.set(pa.x, pa.y, pa.z)).normalize();
      Z.crossVectors(X, Y).normalize();
      Y.crossVectors(Z, X);
      const w = 0.78;
      P.copy(a).addScaledVector(X, w / 2 + 0.02).addScaledVector(Y, -0.14);
      M.makeBasis(X.multiplyScalar(w), Y, Z).setPosition(P);
      this.fl.setMatrixAt(i, M);
    }
    this.im.instanceMatrix.needsUpdate = true;
    this.fl.instanceMatrix.needsUpdate = true;
  }
  reset() {
    for (const p of this.poles) p.a = p.v = 0;
    this.awake = 0.1;
  }
  dispose() {
    this.im.dispose();
    this.fl.dispose();
  }
}
