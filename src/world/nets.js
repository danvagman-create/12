// רשתות שזזות באמת: רשת סל ורשת שער. נקודות וחוטים (Verlet), מדומים רק כשמשהו פוגע בהן.
import * as THREE from '../../vendor/three.min.js';
import { clamp } from '../core/math.js';

const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _m = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

// חוטים כגלילים דקים. pairs: זוגות אינדקסים של נקודות
class Cords {
  constructor(engine, n, r, color, material = null) {
    const g = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
    this.mat = material ?? new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
    this.mesh = new THREE.InstancedMesh(g, this.mat, n);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.r = r;
  }
  set(i, a, b) {
    _d.subVectors(b, a);
    const l = _d.length() || 1e-5;
    _q.setFromUnitVectors(UP, _d.divideScalar(l));
    _p.addVectors(a, b).multiplyScalar(0.5);
    this.mesh.setMatrixAt(i, _m.compose(_p, _q, _s.set(this.r, l, this.r)));
  }
  done() {
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export class HoopNet {
  // c: מרכז הטבעת, r: רדיוס
  constructor(engine, c, r, { color = '#f4f1e8', n = 12, rows = 6, len = 0.43 } = {}) {
    this.c = c.clone();
    this.r = r;
    this.n = n;
    this.rows = rows;
    this.len = len;
    this.p = [];
    this.o = [];
    this.home = [];
    this.links = [];
    const id = (i, j) => j * n + ((i + n) % n);
    for (let j = 0; j <= rows; j++) {
      const t = j / rows;
      const rr = r * (0.97 - 0.42 * Math.pow(t, 0.75) + 0.05 * t * t);
      for (let i = 0; i < n; i++) {
        const a = ((i + (j % 2) * 0.5) / n) * Math.PI * 2;
        const v = new THREE.Vector3(c.x + Math.cos(a) * rr, c.y - 0.012 - len * t, c.z + Math.sin(a) * rr);
        this.p.push(v);
        this.o.push(v.clone());
        this.home.push(v.clone());
      }
    }
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < n; i++) {
        const k = j % 2 ? 1 : -1;
        for (const b of [id(i, j + 1), id(i + k, j + 1)]) {
          const a = id(i, j);
          this.links.push([a, b, this.p[a].distanceTo(this.p[b]) * 1.02]);
        }
      }
    // טבעת החוט התחתונה
    for (let i = 0; i < n; i++) this.links.push([id(i, rows), id(i + 1, rows), this.p[id(i, rows)].distanceTo(this.p[id(i + 1, rows)]) * 1.25]);
    this.cords = new Cords(engine, this.links.length, 0.0042, color);
    this.mesh = this.cords.mesh;
    this.awake = 0.4;
    this.balls = [];
    this.draw();
  }
  // כדור שנוגע ברשת. מחזיר את עוצמת המגע
  touch(ball) {
    const dy = this.c.y - ball.p.y;
    if (dy < -ball.r || dy > this.len + ball.r * 1.2) return 0;
    const dx = ball.p.x - this.c.x;
    const dz = ball.p.z - this.c.z;
    if (Math.hypot(dx, dz) > this.r + ball.r + 0.12) return 0;
    if (!this.balls.includes(ball)) this.balls.push(ball);
    this.awake = 2.2;
    return 1;
  }
  step(dt) {
    if (this.awake <= 0) return;
    this.awake -= dt;
    const h = 1 / 120;
    let steps = Math.min(4, Math.max(1, Math.round(dt / h)));
    while (steps-- > 0) {
      const { p, o, n } = this;
      for (let i = n; i < p.length; i++) {
        const a = p[i];
        const b = o[i];
        const vx = (a.x - b.x) * 0.985;
        const vy = (a.y - b.y) * 0.985;
        const vz = (a.z - b.z) * 0.985;
        b.copy(a);
        a.x += vx + (this.home[i].x - a.x) * 0.004;
        a.y += vy - 9.81 * h * h;
        a.z += vz + (this.home[i].z - a.z) * 0.004;
      }
      for (let k = 0; k < 4; k++) {
        for (const [i, j, l] of this.links) {
          const a = p[i];
          const b = p[j];
          _d.subVectors(b, a);
          const d = _d.length() || 1e-5;
          if (d <= l && k) continue; // חוט לא דוחף
          const s = (d - l) / d;
          const wa = i < n ? 0 : 1;
          const wb = j < n ? 0 : 1;
          const w = s / Math.max(1, wa + wb);
          if (d > l || k === 0) {
            const q = d > l ? 1 : 0.12;
            if (wa) a.addScaledVector(_d, w * q);
            if (wb) b.addScaledVector(_d, -w * q);
          }
        }
        for (const ball of this.balls) {
          const R = ball.r + 0.006;
          for (let i = n; i < p.length; i++) {
            _d.subVectors(p[i], ball.p);
            const d = _d.length();
            if (d < R && d > 1e-5) p[i].addScaledVector(_d, (R - d) / d);
          }
        }
      }
    }
    this.balls = this.balls.filter((b) => {
      const dy = this.c.y - b.p.y;
      return b.on !== false && dy > -b.r && dy < this.len + b.r * 1.4 && Math.hypot(b.p.x - this.c.x, b.p.z - this.c.z) < this.r + b.r + 0.14;
    });
    this.draw();
  }
  draw() {
    this.links.forEach(([a, b], i) => this.cords.set(i, this.p[a], this.p[b]));
    this.cords.done();
  }
}

// מפת אלפא של רשת, במטרים
function netTexture(cell = 0.12, line = 0.012) {
  const n = 128;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const x = c.getContext('2d');
  x.clearRect(0, 0, n, n);
  x.strokeStyle = '#fff';
  x.lineWidth = (line / cell) * n;
  x.beginPath();
  for (const [a, b, d, e] of [[0, 0, n, 0], [0, n, n, n], [0, 0, 0, n], [n, 0, n, n]]) {
    x.moveTo(a, b);
    x.lineTo(d, e);
  }
  x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / cell, 1 / cell);
  t.anisotropy = 8;
  t.generateMipmaps = true;
  return t;
}

// רשת שער: יריעה שמורכבת מגג, גב ושני צדדים. השער פונה ל-+z, רוחב w, גובה h, עומק d
export class GoalNet {
  constructor(engine, { w = 7.32, h = 2.44, d = 1.9, top = 0.9, color = '#eef2f0' } = {}) {
    this.w = w;
    this.h = h;
    this.group = new THREE.Group();
    this.mat = new THREE.MeshStandardMaterial({ map: netTexture(), color, transparent: true, alphaTest: 0.0, side: THREE.DoubleSide, roughness: 0.9, depthWrite: false });
    this.sheets = [];
    // גג וגב כיריעה אחת: מהמשקוף אחורה ואז למטה עד הקרקע
    const NX = 24;
    const NY = 14;
    const path = (t) => {
      // t 0..1 לאורך: גג, ירידה אחורית
      const L1 = top;
      const L2 = Math.hypot(h, d - top);
      const s = t * (L1 + L2);
      if (s < L1) return [h - 0.02 - 0.03 * Math.sin((s / L1) * Math.PI), -s];
      const k = (s - L1) / L2;
      return [h * (1 - k) - 0.05 * Math.sin(k * Math.PI), -top - (d - top) * k - 0.1 * Math.sin(k * Math.PI)];
    };
    this._sheet(NX, NY, (u, v) => {
      const [y, z] = path(v);
      return [(u - 0.5) * w, y, z];
    }, (u, v) => v === 0 || v === 1 || u === 0 || u === 1);
    for (const s of [-1, 1])
      this._sheet(8, 10, (u, v) => {
        const back = top + (d - top) * v;
        return [(s * w) / 2, h * (1 - v), -u * back];
      }, (u, v) => u === 0 || u === 1 || v === 1 || v === 0);
    this.awake = 0;
  }
  _sheet(nx, ny, fn, pin) {
    const g = new THREE.BufferGeometry();
    const P = [];
    const uv = [];
    const idx = [];
    const pts = [];
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const v = new THREE.Vector3(...fn(i / nx, j / ny));
        pts.push({ p: v, o: v.clone(), h: v.clone(), fix: pin(i / nx, j / ny) });
        P.push(v.x, v.y, v.z);
        const a = new THREE.Vector3(...fn(0, j / ny));
        let len = 0;
        for (let k = 1; k <= j; k++) len += new THREE.Vector3(...fn(i / nx, k / ny)).distanceTo(new THREE.Vector3(...fn(i / nx, (k - 1) / ny)));
        uv.push(v.distanceTo(a), len);
      }
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i;
        idx.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1);
      }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const links = [];
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const a = j * (nx + 1) + i;
        if (i < nx) links.push([a, a + 1]);
        if (j < ny) links.push([a, a + nx + 1]);
      }
    for (const l of links) l.push(pts[l[0]].p.distanceTo(pts[l[1]].p) * 1.03);
    const mesh = new THREE.Mesh(g, this.mat);
    mesh.renderOrder = 4;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.sheets.push({ pts, links, mesh });
  }
  // כדור במרחב השער. pushes: מחזיר את הכדור אחורה ומאט אותו
  step(dt, ball = null) {
    if (ball) this.awake = Math.max(this.awake, 1.8);
    if (this.awake <= 0) return 0;
    this.awake -= dt;
    let hit = 0;
    const h = 1 / 120;
    let steps = clamp(Math.round(dt / h), 1, 4);
    while (steps-- > 0) {
      for (const s of this.sheets) {
        for (const q of s.pts) {
          if (q.fix) continue;
          const { p, o } = q;
          const vx = (p.x - o.x) * 0.975;
          const vy = (p.y - o.y) * 0.975;
          const vz = (p.z - o.z) * 0.975;
          o.copy(p);
          p.x += vx + (q.h.x - p.x) * 0.006;
          p.y += vy + (q.h.y - p.y) * 0.006;
          p.z += vz + (q.h.z - p.z) * 0.006;
        }
        for (let k = 0; k < 3; k++) {
          for (const [i, j, l] of s.links) {
            const a = s.pts[i];
            const b = s.pts[j];
            _d.subVectors(b.p, a.p);
            const d = _d.length() || 1e-5;
            if (d <= l) continue;
            const wa = a.fix ? 0 : 1;
            const wb = b.fix ? 0 : 1;
            if (!wa && !wb) continue;
            const w = (d - l) / d / (wa + wb);
            if (wa) a.p.addScaledVector(_d, w);
            if (wb) b.p.addScaledVector(_d, -w);
          }
          if (ball)
            for (const q of s.pts) {
              if (q.fix) continue;
              _d.subVectors(q.p, ball.p);
              const d = _d.length();
              const R = ball.r + 0.09;
              if (d < R && d > 1e-5) {
                q.p.addScaledVector(_d, (R - d) / d);
                hit++;
              }
            }
        }
      }
    }
    for (const s of this.sheets) {
      const a = s.mesh.geometry.attributes.position;
      s.pts.forEach((q, i) => a.setXYZ(i, q.p.x, q.p.y, q.p.z));
      a.needsUpdate = true;
    }
    return hit;
  }
}
