// כדורים: פיזיקה (גרר, סחרור, ניתור עם חיכוך) ומראה (כדורסל וכדורגל).
import * as THREE from '../../vendor/three.min.js';
import { G, clamp, smooth, noise2 } from '../core/math.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _u = V();
const _t = V();
const _a = V();
const _n = V();
const _q = new THREE.Quaternion();

export class Ball {
  // cd: גרר, cl: הרמה מסחרור (מגנוס)
  constructor(r, mass, { cd = 0.47, cl = 0.9 } = {}) {
    this.r = r;
    this.m = mass;
    const A = Math.PI * r * r;
    this.kd = (0.5 * 1.2 * cd * A) / mass;
    this.kl = (0.5 * 1.2 * cl * A * r) / mass;
    this.p = V();
    this.v = V();
    this.w = V();
    this.q = new THREE.Quaternion();
    this.on = true;
    this.wind = null;
  }
  copy(b) {
    this.p.copy(b.p);
    this.v.copy(b.v);
    this.w.copy(b.w);
    return this;
  }
  step(h) {
    const v = this.v;
    _u.copy(v);
    if (this.wind) _u.sub(this.wind);
    const s = _u.length();
    _a.copy(_u).multiplyScalar(-this.kd * s);
    // מגנוס: w × v
    _t.crossVectors(this.w, _u).multiplyScalar(this.kl);
    v.x += (_a.x + _t.x) * h;
    v.y += (_a.y + _t.y - G) * h;
    v.z += (_a.z + _t.z) * h;
    this.p.addScaledVector(v, h);
    this.w.multiplyScalar(1 - 0.12 * h);
    this.turn(h);
  }
  turn(h) {
    const s = this.w.length();
    if (s > 0.01) {
      _q.setFromAxisAngle(_t.copy(this.w).divideScalar(s), s * h);
      this.q.premultiply(_q).normalize();
    }
  }
  // פגיעה במשטח עם נורמל n ועומק חדירה depth. מחזיר את מהירות הפגיעה
  hit(n, depth, e = 0.6, mu = 0.5) {
    this.p.addScaledVector(n, depth);
    const vn = this.v.dot(n);
    if (vn >= 0) return 0;
    // מהירות המשטח בנקודת המגע
    _u.crossVectors(this.w, _t.copy(n).multiplyScalar(-this.r)).add(this.v);
    _u.addScaledVector(n, -_u.dot(n));
    const ut = _u.length();
    const jn = -(1 + e) * vn;
    this.v.addScaledVector(n, jn);
    if (ut > 1e-4) {
      _u.divideScalar(ut);
      const jt = Math.min(mu * jn, ut * 0.4);
      this.v.addScaledVector(_u, -jt);
      this.w.addScaledVector(_t.crossVectors(n, _u), jt / (0.667 * this.r));
    }
    return -vn;
  }
  // מגע בקרקע שטוחה בגובה y
  ground(y, e, mu, h) {
    const d = y + this.r - this.p.y;
    if (d <= 0) return 0;
    const vy = -this.v.y;
    const hit = this.hit(_n.set(0, 1, 0), d, vy > 0.55 ? e : 0, mu);
    if (vy < 0.7) {
      // גלגול
      const k = Math.exp(-0.55 * h);
      this.v.x *= k;
      this.v.z *= k;
      this.w.set(this.v.z / this.r, this.w.y * k, -this.v.x / this.r);
    }
    return hit;
  }
  // תיבה מיושרת לצירים
  box(cx, cy, cz, hx, hy, hz, e, mu) {
    const p = this.p;
    const qx = clamp(p.x, cx - hx, cx + hx);
    const qy = clamp(p.y, cy - hy, cy + hy);
    const qz = clamp(p.z, cz - hz, cz + hz);
    _n.set(p.x - qx, p.y - qy, p.z - qz);
    const d = _n.length();
    if (d >= this.r || d < 1e-6) return 0;
    _n.divideScalar(d);
    return this.hit(_n, this.r - d, e, mu);
  }
  // גליל: קטע a-b ברדיוס r
  rod(a, b, r, e, mu) {
    _t.subVectors(b, a);
    const L2 = _t.lengthSq();
    const k = clamp(_n.subVectors(this.p, a).dot(_t) / L2);
    _n.copy(a).addScaledVector(_t, k).sub(this.p).negate();
    const d = _n.length();
    if (d >= this.r + r || d < 1e-6) return 0;
    _n.divideScalar(d);
    return this.hit(_n.clone(), this.r + r - d, e, mu);
  }
  // טבעת אופקית
  ring(c, R, r, e, mu) {
    const dx = this.p.x - c.x;
    const dz = this.p.z - c.z;
    const l = Math.hypot(dx, dz) || 1e-5;
    _n.set(this.p.x - (c.x + (dx / l) * R), this.p.y - c.y, this.p.z - (c.z + (dz / l) * R));
    const d = _n.length();
    if (d >= this.r + r || d < 1e-6) return 0;
    _n.divideScalar(d);
    return this.hit(_n.clone(), this.r + r - d, e, mu);
  }
}

const mapDirs = (w, h, fn) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d');
  const im = x.createImageData(w, h);
  for (let j = 0; j < h; j++) {
    const th = ((j + 0.5) / h) * Math.PI;
    for (let i = 0; i < w; i++) {
      const ph = ((i + 0.5) / w) * Math.PI * 2;
      // התאמה למיפוי של SphereGeometry
      const o = fn(-Math.cos(ph) * Math.sin(th), Math.cos(th), Math.sin(ph) * Math.sin(th));
      const k = (j * w + i) * 4;
      im.data[k] = o[0];
      im.data[k + 1] = o[1];
      im.data[k + 2] = o[2];
      im.data[k + 3] = 255;
    }
  }
  x.putImageData(im, 0, 0);
  return c;
};
// מפת נורמלים מפונקציית גובה על הכדור
const bumpFrom = (canvasH, k) => {
  const w = canvasH.width;
  const h = canvasH.height;
  const s = canvasH.getContext('2d').getImageData(0, 0, w, h).data;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d');
  const im = x.createImageData(w, h);
  const H = (i, j) => s[(clamp(j, 0, h - 1) * w + ((i + w) % w)) * 4] / 255;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const dx = (H(i - 1, j) - H(i + 1, j)) * k;
      const dy = (H(i, j + 1) - H(i, j - 1)) * k;
      const l = Math.hypot(dx, dy, 1);
      const q = (j * w + i) * 4;
      im.data[q] = (dx / l) * 127 + 128;
      im.data[q + 1] = (dy / l) * 127 + 128;
      im.data[q + 2] = (1 / l) * 127 + 128;
      im.data[q + 3] = 255;
    }
  x.putImageData(im, 0, 0);
  return new THREE.CanvasTexture(c);
};
const rgb = (hex) => {
  const c = new THREE.Color(hex);
  const o = c.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
  return [o.r * 255, o.g * 255, o.b * 255];
};
const finish = (map, bump, k, props) => {
  const t = new THREE.CanvasTexture(map);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: t, normalMap: bumpFrom(bump, k), ...props });
};

export function basketballMaterial([c1, c2]) {
  const a = rgb(c1);
  const b = rgb(c2 ?? c1); // כדור ליגה: הלוחות הצדדיים בצבע שני
  const line = [30, 24, 22];
  const seam = (x, y) => {
    const d1 = Math.abs(x);
    const d2 = Math.abs(y);
    const d3 = Math.abs(Math.abs(x) - (0.5 + 0.3 * y * y)) * 0.86;
    return Math.min(d1, d2, d3);
  };
  const w = 640;
  const h = 320;
  const map = mapDirs(w, h, (x, y, z) => {
    const s = smooth(0.022, 0.03, seam(x, y));
    const n = 0.9 + 0.12 * noise2(x * 5 + z * 3, y * 5 - z * 2) + 0.05 * noise2(x * 40, y * 40 + z * 40);
    const c = Math.abs(x) > 0.5 + 0.3 * y * y ? b : a;
    return [0, 1, 2].map((i) => line[i] + (c[i] * n - line[i]) * s);
  });
  const bump = mapDirs(w, h, (x, y, z) => {
    const s = smooth(0.012, 0.034, seam(x, y));
    const ph = Math.atan2(z, x);
    const pe = Math.sin(ph * 74) * Math.sin(Math.asin(clamp(y, -1, 1)) * 74);
    const v = s * 200 + Math.max(0, pe) * 40 * s;
    return [v, v, v];
  });
  return finish(map, bump, 1.6, { roughness: 0.62 });
}

export function soccerMaterial([c1, c2]) {
  const a = rgb(c1);
  const b = rgb(c2);
  const f = (1 + Math.sqrt(5)) / 2;
  const P = [];
  for (const s of [-1, 1]) for (const t of [-1, 1]) P.push([0, s, t * f], [s, t * f, 0], [t * f, 0, s]);
  const nP = P.map((p) => new THREE.Vector3(...p).normalize());
  const X = [];
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) if (nP[i].dot(nP[j]) > 0.4 && nP[j].dot(nP[k]) > 0.4 && nP[i].dot(nP[k]) > 0.4) X.push(new THREE.Vector3().add(nP[i]).add(nP[j]).add(nP[k]).normalize());
  const C = [...nP.map((p) => [p.x, p.y, p.z, 0.9395, 1]), ...X.map((p) => [p.x, p.y, p.z, 0.9148, 0])];
  const cell = (x, y, z) => {
    let b1 = 9;
    let b2 = 9;
    let k = 0;
    for (const c of C) {
      const d = c[3] / Math.max(0.05, x * c[0] + y * c[1] + z * c[2]); // קרבה למישור הפאה
      if (d < b1) {
        b2 = b1;
        b1 = d;
        k = c[4];
      } else if (d < b2) b2 = d;
    }
    return [b2 - b1, k];
  };
  const map = mapDirs(512, 256, (x, y, z) => {
    const [e, k] = cell(x, y, z);
    const s = smooth(0.006, 0.02, e);
    const col = k ? b : a;
    const n = 0.97 + 0.04 * noise2(x * 9 + z * 4, y * 9);
    return [0, 1, 2].map((i) => (col[i] * n) * (0.45 + 0.55 * s));
  });
  const bump = mapDirs(512, 256, (x, y, z) => {
    const [e] = cell(x, y, z);
    const v = 210 * smooth(0, 0.035, e);
    return [v, v, v];
  });
  return finish(map, bump, 1.8, { roughness: 0.42 });
}

export function ballMesh(ball, material) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(ball.r, 40, 28), material);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
