// הפיכת שדות מרחק (SDF) לרשת משולשים חלקה, בשיטת surface nets על רשת דלילה.
import { smin } from '../core/math.js';

// Math.hypot איטי מאוד במנועי JS, לכן שורש מפורש
const H = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

// ---- צורות יסוד. כל צורה: { d(x,y,z), k } ----
export const sph = (c, r, k = 0.02) => ({ k, d: (x, y, z) => H(x - c[0], y - c[1], z - c[2]) - r });

export const ell = (c, r, k = 0.03, R = null) => {
  const ia = 1 / r[0];
  const ib = 1 / r[1];
  const ie = 1 / r[2];
  const mr = Math.min(r[0], r[1], r[2]);
  const f = (x, y, z) => {
    x *= ia;
    y *= ib;
    z *= ie;
    const k0 = Math.sqrt(x * x + y * y + z * z);
    x *= ia;
    y *= ib;
    z *= ie;
    const k1 = Math.sqrt(x * x + y * y + z * z);
    return k1 < 1e-6 ? -mr : (k0 * (k0 - 1)) / k1;
  };
  if (!R) return { k, d: (x, y, z) => f(x - c[0], y - c[1], z - c[2]) };
  // R: שלושה צירים אורתוגונליים (ציר x, y, z מקומיים)
  const [X, Y, Z] = R;
  return {
    k,
    d: (x, y, z) => {
      x -= c[0];
      y -= c[1];
      z -= c[2];
      return f(x * X[0] + y * X[1] + z * X[2], x * Y[0] + y * Y[1] + z * Y[2], x * Z[0] + y * Z[1] + z * Z[2]);
    },
  };
};

// חרוט מעוגל בין שתי נקודות
export const cone = (a, b, ra, rb, k = 0.02) => {
  const bx = b[0] - a[0];
  const by = b[1] - a[1];
  const bz = b[2] - a[2];
  const l2 = bx * bx + by * by + bz * bz;
  const rr = ra - rb;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const sr = Math.sign(rr) * rr * rr;
  return {
    k,
    d: (x, y, z) => {
      const px = x - a[0];
      const py = y - a[1];
      const pz = z - a[2];
      const yy = px * bx + py * by + pz * bz;
      const zz = yy - l2;
      const cx = px * l2 - bx * yy;
      const cy = py * l2 - by * yy;
      const cz = pz * l2 - bz * yy;
      const x2 = cx * cx + cy * cy + cz * cz;
      const y2 = yy * yy * l2;
      const z2 = zz * zz * l2;
      const kk = sr * x2;
      if (Math.sign(zz) * a2 * z2 > kk) return Math.sqrt(x2 + z2) * il2 - rb;
      if (Math.sign(yy) * a2 * y2 < kk) return Math.sqrt(x2 + y2) * il2 - ra;
      return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - ra;
    },
  };
};

// תיבה מעוגלת עם צירים
export const box = (c, h, r, k = 0.01, R = null) => {
  const f = (x, y, z) => {
    const qx = Math.abs(x) - h[0] + r;
    const qy = Math.abs(y) - h[1] + r;
    const qz = Math.abs(z) - h[2] + r;
    return H(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
  };
  if (!R) return { k, d: (x, y, z) => f(x - c[0], y - c[1], z - c[2]) };
  const [X, Y, Z] = R;
  return {
    k,
    d: (x, y, z) => {
      x -= c[0];
      y -= c[1];
      z -= c[2];
      return f(x * X[0] + y * X[1] + z * X[2], x * Y[0] + y * Y[1] + z * Y[2], x * Z[0] + y * Z[1] + z * Z[2]);
    },
  };
};

export const grow = (p, a, k = p.k) => ({ k, d: (x, y, z) => p.d(x, y, z) - a });
export const carve = (p, k = p.k) => ({ ...p, k, cut: true });

const union = (list, X, y, z) => {
  let d = 1e3;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    const e = p.d(X, y, z);
    if (p.cut) d = -smin(-d, e, p.k);
    else if (e < d + p.k) d = d > 1e2 ? e : smin(d, e, p.k);
  }
  return d;
};

// איחוד חלק של רשימת צורות, עם פעולת סיום אופציונלית (חיתוכים, קפלים).
// לבגד: over = { fold, skin }. קודם קפלי הבד, ואז איחוד עם הגוף המוגדל, כך שקפל לעולם לא חושף את העור
export const field = (prims, post = null, mirror = true, over = null) => {
  const make = (list, skin) => (x, y, z) => {
    const X = mirror ? Math.abs(x) : x;
    let d = union(list, X, y, z);
    if (over) d = Math.min(over.fold(d, x, y, z), union(skin, X, y, z));
    return post ? post(d, x, y, z) : d;
  };
  const all = make(prims, over?.skin);
  // גרסה מקומית: רק צורות שיכולות להשפיע בתוך כדור נתון
  all.local = (x, y, z, r) => {
    const X = mirror ? Math.abs(x) : x;
    const near = (p) => p.d(X, y, z) < r * 1.9 + p.k + 0.03;
    const list = prims.filter(near);
    const skin = over?.skin.filter(near);
    return list.length || skin?.length ? make(list, skin) : all;
  };
  return all;
};

// רשת מ-SDF. מחזיר { pos, nor, idx }
export function polygonize(f, min, max, h, opts = {}) {
  const nx = Math.ceil((max[0] - min[0]) / h) + 1;
  const ny = Math.ceil((max[1] - min[1]) / h) + 1;
  const nz = Math.ceil((max[2] - min[2]) / h) + 1;
  const V = new Float32Array(nx * ny * nz).fill(1);
  const sx = 1;
  const sy = nx;
  const sz = nx * ny;
  const B = 8;
  const R = Math.sqrt(3) * (B / 2 + 0.5) * h;
  const blocks = [];
  for (let bz = 0; bz < nz - 1; bz += B)
    for (let by = 0; by < ny - 1; by += B)
      for (let bx = 0; bx < nx - 1; bx += B) {
        const cx = min[0] + (bx + B / 2) * h;
        const cy = min[1] + (by + B / 2) * h;
        const cz = min[2] + (bz + B / 2) * h;
        const d = f(cx, cy, cz);
        const x1 = Math.min(bx + B, nx - 1);
        const y1 = Math.min(by + B, ny - 1);
        const z1 = Math.min(bz + B, nz - 1);
        if (Math.abs(d) > R * 1.35 + 0.02) {
          const v = d > 0 ? 1 : -1;
          for (let k = bz; k <= z1; k++) for (let j = by; j <= y1; j++) V.fill(v, bx + j * sy + k * sz, x1 + 1 + j * sy + k * sz);
          continue;
        }
        const g = f.local ? f.local(cx, cy, cz, R) : f;
        blocks.push([bx, by, bz, x1, y1, z1, g]);
      }
  for (const [bx, by, bz, x1, y1, z1, g] of blocks)
    for (let k = bz; k <= z1; k++)
      for (let j = by; j <= y1; j++)
        for (let i = bx; i <= x1; i++) V[i + j * sy + k * sz] = g(min[0] + i * h, min[1] + j * h, min[2] + k * h);

  const cell = new Int32Array(nx * ny * nz).fill(-1);
  const pos = [];
  const nor = [];
  const O = [0, sx, sy, sx + sy, sz, sx + sz, sy + sz, sx + sy + sz];
  const E = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
  const eps = h * 0.3;
  for (const [bx, by, bz, x1, y1, z1, g] of blocks)
    for (let k = bz; k < z1; k++)
      for (let j = by; j < y1; j++)
        for (let i = bx; i < x1; i++) {
          const b = i + j * sy + k * sz;
          let mask = 0;
          for (let c = 0; c < 8; c++) if (V[b + O[c]] < 0) mask |= 1 << c;
          if (mask === 0 || mask === 255) continue;
          let px = 0;
          let py = 0;
          let pz = 0;
          let n = 0;
          for (let e = 0; e < 24; e += 2) {
            const a0 = E[e];
            const a1 = E[e + 1];
            if (((mask >> a0) & 1) === ((mask >> a1) & 1)) continue;
            const v0 = V[b + O[a0]];
            const v1 = V[b + O[a1]];
            const t = v0 / (v0 - v1);
            px += (a0 & 1) + ((a1 & 1) - (a0 & 1)) * t;
            py += ((a0 >> 1) & 1) + (((a1 >> 1) & 1) - ((a0 >> 1) & 1)) * t;
            pz += ((a0 >> 2) & 1) + (((a1 >> 2) & 1) - ((a0 >> 2) & 1)) * t;
            n++;
          }
          let x = min[0] + (i + px / n) * h;
          let y = min[1] + (j + py / n) * h;
          let z = min[2] + (k + pz / n) * h;
          let gx = 0;
          let gy = 0;
          let gz = 0;
          for (let it = 0; it < 2; it++) {
            const d = g(x, y, z);
            gx = g(x + eps, y, z) - g(x - eps, y, z);
            gy = g(x, y + eps, z) - g(x, y - eps, z);
            gz = g(x, y, z + eps) - g(x, y, z - eps);
            const l = H(gx, gy, gz) || 1;
            gx /= l;
            gy /= l;
            gz /= l;
            if (it === 0) {
              const s = Math.max(-0.6 * h, Math.min(0.6 * h, d));
              x -= gx * s;
              y -= gy * s;
              z -= gz * s;
            }
          }
          cell[b] = pos.length / 3;
          pos.push(x, y, z);
          nor.push(gx, gy, gz);
        }
  // מרובעים סביב כל צלע שחוצה את פני השטח
  const idx = [];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c);
    else idx.push(a, b, c, a, c, d);
  };
  for (const [bx, by, bz, x1, y1, z1] of blocks)
    for (let k = bz; k < z1; k++)
      for (let j = by; j < y1; j++)
        for (let i = bx; i < x1; i++) {
          const b = i + j * sy + k * sz;
          const s0 = V[b] < 0;
          if (j > 0 && k > 0 && s0 !== V[b + sx] < 0) quad(cell[b], cell[b - sy], cell[b - sy - sz], cell[b - sz], !s0);
          if (i > 0 && k > 0 && s0 !== V[b + sy] < 0) quad(cell[b], cell[b - sz], cell[b - sx - sz], cell[b - sx], !s0);
          if (i > 0 && j > 0 && s0 !== V[b + sz] < 0) quad(cell[b], cell[b - sx], cell[b - sx - sy], cell[b - sy], !s0);
        }
  return prune({ pos, nor, idx }, opts.keep);
}

// הסרת משולשים פנימיים וצמצום קודקודים שלא בשימוש
export function prune(m, keep) {
  const { pos, nor, idx } = m;
  let out = idx;
  if (keep) {
    const ok = new Uint8Array(pos.length / 3);
    for (let i = 0; i < ok.length; i++) ok[i] = keep(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]) ? 1 : 0;
    out = [];
    for (let i = 0; i < idx.length; i += 3) if (ok[idx[i]] || ok[idx[i + 1]] || ok[idx[i + 2]]) out.push(idx[i], idx[i + 1], idx[i + 2]);
  }
  const map = new Int32Array(pos.length / 3).fill(-1);
  const P = [];
  const N = [];
  const I = new Array(out.length);
  for (let i = 0; i < out.length; i++) {
    const v = out[i];
    if (map[v] < 0) {
      map[v] = P.length / 3;
      P.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
      N.push(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]);
    }
    I[i] = map[v];
  }
  return { pos: P, nor: N, idx: I };
}
