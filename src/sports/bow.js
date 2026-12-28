// קשת וחצים. הזרועות מתכופפות לפי אורך המיתר, כך שהצורה תמיד מתאימה למתיחה.
// מרחב הקשת: z קדימה אל המטרה, y למעלה, x לשמאל היורה. קו החץ עובר בראשית.
import * as THREE from '../../vendor/three.min.js';
import { Builder } from '../core/geo.js';
import { propMats } from '../world/props.js';
import { DEG, clamp, lerp, smooth } from '../core/math.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const N = 14; // חתכים לאורך זרוע
const L = 0.52;
const Y0 = 0.3;
export const FULL = 0.68; // מרחק המיתר מהקשת במתיחה מלאה
export const ARROW = 0.74;

// עקומת זרוע: זווית הנטייה אל היורה לאורך הזרוע. f: כפיפה נוספת מהמתיחה
const curve = (f, out) => {
  let y = Y0;
  let z = 0.012;
  const ds = L / N;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const a = 13 * DEG + 27 * DEG * smooth(0, 0.6, u) - 58 * DEG * smooth(0.6, 1, u) + f * smooth(0, 0.8, u);
    out[i * 3] = y;
    out[i * 3 + 1] = z;
    out[i * 3 + 2] = a;
    y += Math.cos(a) * ds;
    z -= Math.sin(a) * ds;
  }
  return out;
};
const C = new Float32Array((N + 1) * 3);
curve(0, C);
const HALF = C[N * 3]; // חצי אורך המיתר
export const BRACE = -C[N * 3 + 1];

export class Bow {
  constructor(engine, eq) {
    const [c1, c2] = eq.c;
    const pro = eq.id !== 'bow0';
    this.group = new THREE.Group();
    const M = propMats(engine);
    const b = new Builder();
    const m = pro ? 'paint' : 'wood';
    const path = new THREE.CatmullRomCurve3([[0, -0.31, 0.012], [0, -0.2, 0.038], [0, -0.12, 0.014], [-0.002, -0.05, -0.002], [-0.016, 0.03, 0.018], [-0.019, 0.13, 0.036], [-0.006, 0.23, 0.036], [0, 0.31, 0.012]].map((p) => V(...p)));
    b.tube(m, path.getPoints(30).map((p) => p.toArray()), pro ? 0.0135 : 0.0165, c1, 10);
    b.cyl(pro ? 'rubber' : 'fabric', 0.0175, 0.0165, 0.1, [0, -0.075, 0.0], [0.12, 0, 0], pro ? '#17191b' : '#3b2a1c', 12);
    b.box(m, 0.02, 0.016, 0.03, [-0.006, -0.012, 0.012], 0, c1, 0.004);
    for (const s of [-1, 1]) b.box(m, 0.042, 0.075, 0.018, [0, s * 0.3, 0.014], 0, c1, 0.005);
    if (pro) {
      b.rod('metal', [0, -0.13, 0.03], [0, -0.16, 0.74], 0.0062, '#22282c', 8);
      b.cyl('metal', 0.014, 0.014, 0.05, [0, -0.161, 0.76], [Math.PI / 2, 0, 0], c1, 12);
      for (const s of [-1, 1]) {
        b.rod('metal', [0, -0.135, 0.05], [s * 0.15, -0.19, -0.2], 0.005, '#22282c', 8);
        b.cyl('metal', 0.012, 0.012, 0.035, [s * 0.155, -0.192, -0.21], [Math.PI / 2, 0, 0], c1, 10);
      }
      b.rod('metal', [-0.02, 0.13, 0.036], [-0.026, 0.13, 0.17], 0.0045, '#2a3135', 6);
      b.rod('metal', [-0.026, 0.05, 0.17], [-0.026, 0.17, 0.17], 0.0045, '#2a3135', 6);
      b.rod('metal', [-0.026, 0.085, 0.17], [0.002, 0.085, 0.17], 0.0022, '#e5482d', 6);
    } else {
      for (const s of [-0.125, -0.03]) b.cyl('fabric', 0.0195, 0.0195, 0.014, [0, s, 0.005], 0, c2, 12);
    }
    const g = b.build(M);
    g.traverse((o) => (o.castShadow = true));
    this.group.add(g);
    // זרועות
    const n = (N + 1) * 8 * 2;
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3);
    this.nor = new Float32Array(n * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3));
    const col = new Float32Array(n * 3);
    const a = new THREE.Color(c2);
    const w = new THREE.Color('#f3efe4');
    const uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const u = (Math.floor(i / 8) % (N + 1)) / N;
      const c = u > 0.52 && u < 0.62 ? w : a;
      c.toArray(col, i * 3);
      uv[i * 2] = u;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const idx = [];
    for (let s = 0; s < 2; s++)
      for (let i = 0; i < N; i++)
        for (let f = 0; f < 4; f++) {
          const o = (s * (N + 1) + i) * 8 + f * 2;
          const q = [o, o + 1, o + 9, o + 8];
          if (s) idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
          else idx.push(q[0], q[2], q[1], q[0], q[3], q[2]);
        }
    geo.setIndex(idx);
    geo.boundingSphere = new THREE.Sphere(V(0, 0, -0.2), 1.3);
    this.limbs = new THREE.Mesh(geo, M.paint);
    this.limbs.castShadow = true;
    this.group.add(this.limbs);
    const sg = new THREE.CylinderGeometry(0.0016, 0.0016, 1, 5, 1, true);
    this.sm = new THREE.MeshStandardMaterial({ color: pro ? '#f1efe8' : '#e9dcc0', roughness: 0.7 });
    this.str = [0, 1].map(() => {
      const s = new THREE.Mesh(sg, this.sm);
      s.castShadow = false;
      this.group.add(s);
      return s;
    });
    this.nock = V();
    this.set(0);
  }
  // k: מתיחה 0..1. vib: סטיית המיתר אחרי השחרור
  set(k, vib = 0) {
    const zn = -lerp(BRACE, FULL, clamp(k)) + vib;
    let f = 0;
    if (k > 0.002) {
      let lo = 0;
      let hi = 1.3;
      for (let i = 0; i < 12; i++) {
        f = (lo + hi) / 2;
        curve(f, C);
        if (Math.hypot(C[N * 3], C[N * 3 + 1] - zn) > HALF) lo = f;
        else hi = f;
      }
    }
    curve(f, C);
    this.nock.set(0, 0, zn);
    const P = this.pos;
    const Q = this.nor;
    let j = 0;
    for (let s = 0; s < 2; s++) {
      const sy = s ? -1 : 1;
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const w = lerp(0.021, 0.008, u * u);
        const h = lerp(0.0055, 0.0032, u);
        const y = C[i * 3];
        const z = C[i * 3 + 1];
        const a = C[i * 3 + 2];
        // ny,nz: הנורמל של פני הזרוע הפונים אל המטרה
        const ny = Math.sin(a);
        const nz = Math.cos(a);
        const c = [[-w, h], [w, h], [w, -h], [-w, -h]];
        const fn = [[0, 1], [1, 0], [0, -1], [-1, 0]];
        for (let e = 0; e < 4; e++)
          for (let q = 0; q < 2; q++) {
            const [x, t] = c[(e + q) % 4];
            P[j] = x;
            P[j + 1] = sy * (y + ny * t);
            P[j + 2] = z + nz * t;
            Q[j] = fn[e][0];
            Q[j + 1] = sy * ny * fn[e][1];
            Q[j + 2] = nz * fn[e][1];
            j += 3;
          }
      }
    }
    this.limbs.geometry.attributes.position.needsUpdate = true;
    this.limbs.geometry.attributes.normal.needsUpdate = true;
    const ty = C[N * 3];
    const tz = C[N * 3 + 1];
    for (let s = 0; s < 2; s++) {
      const m = this.str[s];
      const y = s ? -ty : ty;
      m.position.set(0, y / 2, (tz + zn) / 2);
      m.scale.set(1, Math.hypot(ty, tz - zn), 1);
      m.quaternion.setFromUnitVectors(V(0, 1, 0), V(0, y, tz - zn).normalize());
    }
  }
  // הצבת הקשת: נקודת קו החץ, כיוון, ונטייה הצידה
  place(p, dir, cant = 0) {
    const x = V().crossVectors(V(0, 1, 0), dir).normalize();
    const y = V().crossVectors(dir, x);
    this.group.position.copy(p);
    this.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, dir));
    if (cant) this.group.rotateZ(cant);
  }
  dispose() {
    this.sm.dispose();
  }
}

// חץ: הקצה האחורי (הנוק) בראשית, החוד קדימה ב-z
export function arrowMesh(engine, eq) {
  const b = new Builder();
  const pro = eq.id !== 'bow0';
  const R = 0.0036;
  b.cyl('paint', R, R, ARROW - 0.05, [0, 0, ARROW / 2 + 0.005], [Math.PI / 2, 0, 0], pro ? '#23282b' : '#c79a5e', 7);
  b.cyl('paint', R * 0.2, R * 1.15, 0.045, [0, 0, ARROW - 0.012], [Math.PI / 2, 0, 0], '#9aa3a6', 7);
  b.cyl('paint', R * 1.2, R * 0.8, 0.022, [0, 0, 0.011], [Math.PI / 2, 0, 0], eq.c[1], 7);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    b.box('paint', 0.0014, 0.017, 0.062, [Math.cos(a) * 0.0105, Math.sin(a) * 0.0105, 0.066], [0, 0, a - Math.PI / 2], i ? '#f3efe4' : '#e5482d', 0);
  }
  let me = null;
  b.build(propMats(engine)).traverse((o) => {
    if (o.isMesh) me = o;
  });
  me.removeFromParent();
  me.castShadow = true;
  return me;
}
