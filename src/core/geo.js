// בנאי גאומטריה: מרכיב נוף סטטי מהרבה חלקים ומאחד אותם לרשת אחת לכל חומר.
// קואורדינטות UV הן תמיד במטרים.
import * as THREE from '../../vendor/three.min.js';

const V3 = THREE.Vector3;
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _n3 = new THREE.Matrix3();

export const mat4 = (p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) =>
  new THREE.Matrix4().compose(new V3(...p), _q.setFromEuler(_e.set(r[0], r[1], r[2], 'YXZ')).clone(), typeof s === 'number' ? new V3(s, s, s) : new V3(...s));

const geom = (pos, nor, uv, idx) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
};

// תיבה עם שיפוע קצה קטן. הנורמלים משותפים לפאות, ולכן הקצה מחזיר אור כמו קצה אמיתי
export function boxGeo(w, h, d, b = 0.012) {
  b = Math.min(b, w * 0.45, h * 0.45, d * 0.45);
  const H = [w / 2, h / 2, d / 2];
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  const at = {};
  for (let ax = 0; ax < 3; ax++)
    for (const s of [1, -1]) {
      const u = (ax + 1) % 3;
      const v = (ax + 2) % 3;
      const base = pos.length / 3;
      for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = [0, 0, 0];
        p[ax] = s * H[ax];
        p[u] = su * (H[u] - b);
        p[v] = sv * (H[v] - b);
        const n = [0, 0, 0];
        n[ax] = s;
        const key = [ax, s, ...[0, 1, 2].map((i) => (i === ax ? s : i === u ? su : sv))].join();
        at[key] = pos.length / 3;
        pos.push(...p);
        nor.push(...n);
        // מיפוי מישורי: צירי הפאה במטרים
        if (ax === 0) uv.push(p[2] * -s, p[1]);
        else if (ax === 1) uv.push(p[0], p[2] * -s);
        else uv.push(p[0] * s, p[1]);
      }
      if (s > 0) idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      else idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
  if (b > 0) {
    const get = (ax, c) => at[[ax, c[ax], ...c].join()];
    const c = new V3();
    const A = new V3();
    const B = new V3();
    const tri = (i, j, k) => {
      // כיוון המשולש נקבע כך שיפנה החוצה
      A.fromArray(pos, j * 3).sub(c.fromArray(pos, i * 3));
      B.fromArray(pos, k * 3).sub(c);
      A.cross(B);
      if (A.dot(c) >= 0) idx.push(i, j, k);
      else idx.push(i, k, j);
    };
    for (let e = 0; e < 3; e++) {
      const u = (e + 1) % 3;
      const v = (e + 2) % 3;
      for (const su of [1, -1])
        for (const sv of [1, -1]) {
          const c0 = [0, 0, 0];
          const c1 = [0, 0, 0];
          c0[e] = -1;
          c1[e] = 1;
          c0[u] = c1[u] = su;
          c0[v] = c1[v] = sv;
          tri(get(u, c0), get(u, c1), get(v, c1));
          tri(get(u, c0), get(v, c1), get(v, c0));
        }
    }
    for (const x of [1, -1]) for (const y of [1, -1]) for (const z of [1, -1]) tri(get(0, [x, y, z]), get(1, [x, y, z]), get(2, [x, y, z]));
  }
  return geom(pos, nor, uv, idx);
}

export function cylGeo(r0, r1, h, seg = 16, cap = true) {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1, !cap);
  const uv = g.attributes.uv;
  const n = g.attributes.normal;
  const p = g.attributes.position;
  const c = Math.PI * 2 * Math.max(r0, r1);
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(n.getY(i)) > 0.9 && cap) uv.setXY(i, p.getX(i), p.getZ(i));
    else uv.setXY(i, uv.getX(i) * c, uv.getY(i) * h);
  }
  return g;
}

export function sphereGeo(r, a = 20, b = 14) {
  const g = new THREE.SphereGeometry(r, a, b);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * r * 6.283, uv.getY(i) * r * 3.1416);
  return g;
}

// צינור לאורך נקודות. radius יכול להיות פונקציה של t
export function tubeGeo(points, radius, seg = 8, cap = true, closed = false) {
  const P = points.map((p) => (p.isVector3 ? p : new V3(...p)));
  const n = P.length;
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  const T = new V3();
  const N = new V3();
  const B = new V3();
  const prevT = new V3();
  let len = 0;
  for (let i = 0; i < n; i++) {
    const a = P[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const b = P[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    T.subVectors(b, a).normalize();
    if (i === 0) {
      N.set(0, 1, 0);
      if (Math.abs(T.y) > 0.9) N.set(1, 0, 0);
      N.addScaledVector(T, -N.dot(T)).normalize();
    } else {
      _q.setFromUnitVectors(prevT, T);
      N.applyQuaternion(_q).addScaledVector(T, -N.dot(T)).normalize();
      len += P[i].distanceTo(P[i - 1]);
    }
    prevT.copy(T);
    B.crossVectors(T, N);
    const r = typeof radius === 'function' ? radius(i / (n - 1)) : radius;
    for (let j = 0; j <= seg; j++) {
      const t = (j / seg) * Math.PI * 2;
      const x = Math.cos(t);
      const y = Math.sin(t);
      const nx = N.x * x + B.x * y;
      const ny = N.y * x + B.y * y;
      const nz = N.z * x + B.z * y;
      pos.push(P[i].x + nx * r, P[i].y + ny * r, P[i].z + nz * r);
      nor.push(nx, ny, nz);
      uv.push((j / seg) * 6.283 * r, len);
    }
  }
  const w = seg + 1;
  for (let i = 0; i < n - 1; i++)
    for (let j = 0; j < seg; j++) {
      const a = i * w + j;
      idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
  if (closed)
    for (let j = 0; j < seg; j++) {
      const a = (n - 1) * w + j;
      idx.push(a, a + 1, j, a + 1, j + 1, j);
    }
  else if (cap)
    for (const e of [0, n - 1]) {
      const c = pos.length / 3;
      const s = e ? 1 : -1;
      T.subVectors(P[e ? n - 1 : 1], P[e ? n - 2 : 0]).normalize().multiplyScalar(s);
      pos.push(P[e].x, P[e].y, P[e].z);
      nor.push(T.x, T.y, T.z);
      uv.push(0, 0);
      for (let j = 0; j <= seg; j++) {
        const k = (e * w + j) * 3;
        pos.push(pos[k], pos[k + 1], pos[k + 2]);
        nor.push(T.x, T.y, T.z);
        uv.push(nor[k] * 0.05, nor[k + 2] * 0.05);
      }
      for (let j = 0; j < seg; j++) e ? idx.push(c, c + 1 + j, c + 2 + j) : idx.push(c, c + 2 + j, c + 1 + j);
    }
  return geom(pos, nor, uv, idx);
}

// שרוול בין חתכים: כל חתך הוא מערך נקודות באותו אורך
export function loftGeo(rings, { closed = true, capStart = false, capEnd = false, smooth = true } = {}) {
  const n = rings.length;
  const m = rings[0].length;
  const w = closed ? m + 1 : m;
  const pos = [];
  const uv = [];
  const idx = [];
  let L = 0;
  for (let i = 0; i < n; i++) {
    let u = 0;
    if (i) L += new V3(...rings[i][0]).distanceTo(new V3(...rings[i - 1][0]));
    for (let j = 0; j < w; j++) {
      const p = rings[i][j % m];
      if (j) {
        const q = rings[i][(j - 1) % m];
        u += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      }
      pos.push(p[0], p[1], p[2]);
      uv.push(u, L);
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let j = 0; j < w - 1; j++) {
      const a = i * w + j;
      idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
  const cap = (r, flip) => {
    const c = pos.length / 3;
    const mid = [0, 0, 0];
    for (const p of r) for (let k = 0; k < 3; k++) mid[k] += p[k] / m;
    pos.push(...mid);
    uv.push(0, 0);
    for (const p of r) {
      pos.push(...p);
      uv.push(p[0], p[2]);
    }
    for (let j = 0; j < m; j++) flip ? idx.push(c, c + 1 + ((j + 1) % m), c + 1 + j) : idx.push(c, c + 1 + j, c + 1 + ((j + 1) % m));
  };
  if (capStart) cap(rings[0], true);
  if (capEnd) cap(rings[n - 1], false);
  if (closed && capStart && capEnd) {
    // גוף סגור: מוודאים שהפאות פונות החוצה, בלי תלות בסדר הנקודות
    let vol = 0;
    for (let k = 0; k < idx.length; k += 3) {
      const a = idx[k] * 3;
      const b = idx[k + 1] * 3;
      const c = idx[k + 2] * 3;
      vol += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) + pos[a + 1] * (pos[b + 2] * pos[c] - pos[b] * pos[c + 2]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
    }
    if (vol < 0) for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  if (!smooth) g = g.toNonIndexed();
  g.computeVertexNormals();
  if (closed && smooth) {
    // איחוי הנורמלים בתפר
    const nn = g.attributes.normal;
    for (let i = 0; i < n; i++) {
      const a = i * w;
      const b = a + w - 1;
      const x = nn.getX(a) + nn.getX(b);
      const y = nn.getY(a) + nn.getY(b);
      const z = nn.getZ(a) + nn.getZ(b);
      const l = Math.hypot(x, y, z) || 1;
      nn.setXYZ(a, x / l, y / l, z / l);
      nn.setXYZ(b, x / l, y / l, z / l);
    }
  }
  if (!smooth) {
    const k = g.attributes.position.count;
    g.setIndex(Array.from({ length: k }, (_, i) => i));
  }
  return g;
}

// משטח גובה: fn(x, z) => y, על רשת צפופה. לרמפות ולמשטחי סקייט
export function patchGeo(fn, x0, z0, x1, z1, step, { skirt = 0, mask = null } = {}) {
  const nx = Math.max(1, Math.round((x1 - x0) / step));
  const nz = Math.max(1, Math.round((z1 - z0) / step));
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  const e = step * 0.4;
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = x0 + ((x1 - x0) * i) / nx;
      const z = z0 + ((z1 - z0) * j) / nz;
      const y = fn(x, z);
      pos.push(x, y, z);
      const dx = (fn(x + e, z) - fn(x - e, z)) / (2 * e);
      const dz = (fn(x, z + e) - fn(x, z - e)) / (2 * e);
      const l = Math.hypot(dx, 1, dz);
      nor.push(-dx / l, 1 / l, -dz / l);
      uv.push(x, z);
    }
  const w = nx + 1;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * w + i;
      if (mask && !mask(x0 + ((i + 0.5) / nx) * (x1 - x0), z0 + ((j + 0.5) / nz) * (z1 - z0))) continue;
      idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
    }
  if (skirt) {
    const side = (list, n) => {
      const b = pos.length / 3;
      list.forEach((a, k) => {
        for (const d of [0, skirt]) {
          pos.push(pos[a * 3], pos[a * 3 + 1] - d, pos[a * 3 + 2]);
          nor.push(...n);
          uv.push(n[0] ? pos[a * 3 + 2] : pos[a * 3], pos[a * 3 + 1] - d);
        }
        if (k) {
          const c = b + k * 2;
          idx.push(c - 2, c - 1, c, c, c - 1, c + 1);
        }
      });
    };
    const R = (n, f) => Array.from({ length: n }, (_, i) => f(i));
    side(R(w, (i) => (nz) * w + i), [0, 0, 1]);
    side(R(w, (i) => w - 1 - i), [0, 0, -1]);
    side(R(nz + 1, (j) => (nz - j) * w + nx), [1, 0, 0]);
    side(R(nz + 1, (j) => j * w), [-1, 0, 0]);
  }
  return geom(pos, nor, uv, idx);
}

// ---- מאחד גאומטריות ----
export function mergeGeos(list) {
  let nv = 0;
  let ni = 0;
  const color = list.some((o) => o.color || o.colors);
  for (const { g } of list) {
    nv += g.attributes.position.count;
    ni += g.index ? g.index.count : g.attributes.position.count;
  }
  const P = new Float32Array(nv * 3);
  const N = new Float32Array(nv * 3);
  const U = new Float32Array(nv * 2);
  const C = color ? new Float32Array(nv * 3) : null;
  const I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v = 0;
  let q = 0;
  const p = new V3();
  for (const { g, m, color: c, colors } of list) {
    const a = g.attributes;
    const k = a.position.count;
    const flip = m && m.determinant() < 0;
    if (m) _n3.getNormalMatrix(m);
    for (let i = 0; i < k; i++) {
      p.fromBufferAttribute(a.position, i);
      if (m) p.applyMatrix4(m);
      p.toArray(P, (v + i) * 3);
      p.fromBufferAttribute(a.normal, i);
      if (m) p.applyMatrix3(_n3).normalize();
      p.toArray(N, (v + i) * 3);
      if (a.uv) {
        U[(v + i) * 2] = a.uv.getX(i);
        U[(v + i) * 2 + 1] = a.uv.getY(i);
      }
      if (C) {
        const cc = colors ? colors(P[(v + i) * 3], P[(v + i) * 3 + 1], P[(v + i) * 3 + 2]) : c;
        C[(v + i) * 3] = cc ? cc.r : 1;
        C[(v + i) * 3 + 1] = cc ? cc.g : 1;
        C[(v + i) * 3 + 2] = cc ? cc.b : 1;
      }
    }
    const src = g.index;
    const cnt = src ? src.count : k;
    for (let i = 0; i < cnt; i += 3) {
      const x = src ? src.getX(i) : i;
      const y = src ? src.getX(i + 1) : i + 1;
      const z = src ? src.getX(i + 2) : i + 2;
      I[q + i] = v + x;
      I[q + i + 1] = v + (flip ? z : y);
      I[q + i + 2] = v + (flip ? y : z);
    }
    v += k;
    q += cnt;
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.BufferAttribute(P, 3));
  o.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  o.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  if (C) o.setAttribute('color', new THREE.BufferAttribute(C, 3));
  o.setIndex(new THREE.BufferAttribute(I, 1));
  o.computeBoundingSphere();
  o.computeBoundingBox();
  return o;
}

const colCache = new Map();
export const hex = (c) => {
  if (c?.isColor) return c;
  if (!colCache.has(c)) colCache.set(c, new THREE.Color(c));
  return colCache.get(c);
};

// ---- בנאי נוף ----
// b.box('wood', w, h, d, [x, y, z], ry) מוסיף חלק. b.build(mats) מחזיר קבוצה עם רשת אחת לחומר
export class Builder {
  constructor(cell = 0) {
    this.parts = new Map();
    this.base = new THREE.Matrix4();
    this.cell = cell; // חלוקה מרחבית לטובת סינון מצלמה
  }
  at(p, ry = 0, s = 1) {
    this.base = mat4(p, [0, ry, 0], s);
    return this;
  }
  add(mat, g, m = null, color = null, colors = null) {
    const mm = m ? new THREE.Matrix4().multiplyMatrices(this.base, m) : this.base.clone();
    let key = mat;
    if (this.cell) {
      const e = mm.elements;
      key = `${mat}|${Math.floor(e[12] / this.cell)}|${Math.floor(e[14] / this.cell)}`;
    }
    if (!this.parts.has(key)) this.parts.set(key, []);
    this.parts.get(key).push({ g, m: mm, color: color ? hex(color) : null, colors });
    return this;
  }
  // rot: מספר (סביב y) או [x, y, z]
  _m(p, rot) {
    return mat4(p, typeof rot === 'number' ? [0, rot, 0] : rot || [0, 0, 0]);
  }
  box(mat, w, h, d, p, rot = 0, color = null, bevel = 0.012) {
    return this.add(mat, boxGeo(w, h, d, bevel), this._m(p, rot), color);
  }
  cyl(mat, r0, r1, h, p, rot = 0, color = null, seg = 16, cap = true) {
    return this.add(mat, cylGeo(r0, r1, h, seg, cap), this._m(p, rot), color);
  }
  sphere(mat, r, p, color = null, scale = null, a = 18, b = 12) {
    const m = this._m(p, 0);
    if (scale) m.scale(new V3(...scale));
    return this.add(mat, sphereGeo(r, a, b), m, color);
  }
  tube(mat, pts, r, color = null, seg = 8, closed = false) {
    return this.add(mat, tubeGeo(pts, r, seg, true, closed), null, color);
  }
  // מוט ישר בין שתי נקודות
  rod(mat, a, b, r, color = null, seg = 8) {
    return this.add(mat, tubeGeo([a, b], r, seg), null, color);
  }
  build(mats, { cast = true, receive = true } = {}) {
    const out = new THREE.Group();
    for (const [key, list] of this.parts) {
      const name = key.split('|')[0];
      const material = typeof mats === 'function' ? mats(name) : mats[name];
      if (!material) throw new Error(`חומר חסר: ${name}`);
      const me = new THREE.Mesh(mergeGeos(list), material);
      me.name = key;
      me.castShadow = cast && !material.userData.noCast;
      me.receiveShadow = receive;
      me.matrixAutoUpdate = false;
      out.add(me);
    }
    this.parts.clear();
    return out;
  }
}
