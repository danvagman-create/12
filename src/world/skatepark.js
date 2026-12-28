// הסקייטפארק ומסלול ה-BMX: אותן פונקציות גובה בונות את הרשת ומשמשות לפיזיקה.
import * as THREE from '../../vendor/three.min.js';
import { loftGeo, patchGeo, mat4 } from '../core/geo.js';
import { clamp, lerp, smooth } from '../core/math.js';

// ---- סקייטפארק ----
export const SP = { x: -32, z: 0, hx: 26, hz: 17, r: 5.2, H: 1.95, R: 2.65, deck: 2.5, gate: 6 };
SP.L = Math.sqrt(SP.R * SP.R - (SP.R - SP.H) * (SP.R - SP.H)); // רוחב הקשת
const FUN = { x: 0, z: 0, tx: 2.3, tz: 1.7, bx: 3.2, bz: 2.1, h: 0.95 };
export const LEDGE = { x: 3.5, z: 8.4, hx: 4.6, hz: 0.42, h: 0.42 };
// קיקרים: x מרכז השפה, כיוון, אורך, גובה, חצי רוחב
const KICK = [
  { x: -11.5, z: 8.4, d: 1, l: 2.3, h: 0.62, hw: 1.5 },
  { x: 12.5, z: -8.6, d: -1, l: 2.3, h: 0.62, hw: 1.5 },
];
export const LEDGE2 = { x: -15, z: -1, hx: 0.42, hz: 3.4, h: 0.36 };

export const sdRound = (u, w) => {
  const qx = Math.abs(u) - (SP.hx - SP.r);
  const qz = Math.abs(w) - (SP.hz - SP.r);
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - SP.r;
};
const qp = (d) => {
  if (d <= 0) return SP.H;
  if (d >= SP.L) return 0;
  const t = SP.L - d;
  return SP.R - Math.sqrt(SP.R * SP.R - t * t);
};
const kick = (k, u, w) => {
  if (Math.abs(w - k.z) > k.hw) return 0;
  const t = 1 - ((k.x - u) * k.d) / k.l; // 0 בתחילת הרמפה, 1 בשפה
  if (t <= 0 || t > 1) return 0;
  return k.h * t * (0.45 + 0.55 * t);
};
const inBox = (b, u, w) => Math.abs(u - b.x) <= b.hx && Math.abs(w - b.z) <= b.hz;

// גובה בפארק, בקואורדינטות העולם של האזור
export function skateH(x, z) {
  const u = x - SP.x;
  const w = z - SP.z;
  const s = sdRound(u, w);
  let h = 0;
  if (!(w > 8 && Math.abs(u) < SP.gate)) {
    if (s > SP.deck) return 0;
    h = qp(-s);
  }
  if (s < -3) {
    const a = clamp((FUN.tx + FUN.bx - Math.abs(u - FUN.x)) / FUN.bx);
    const b = clamp((FUN.tz + FUN.bz - Math.abs(w - FUN.z)) / FUN.bz);
    h = Math.max(h, FUN.h * Math.min(a, b));
    for (const k of KICK) h = Math.max(h, kick(k, u, w));
    if (inBox(LEDGE, u, w)) h = Math.max(h, LEDGE.h);
    if (inBox(LEDGE2, u, w)) h = Math.max(h, LEDGE2.h);
  }
  return h;
}
const wpt = (u, y, w) => new THREE.Vector3(u + SP.x, y, w + SP.z);
// קווי גריינד: [התחלה, סוף, סוג]
export const RAILS = [
  { a: wpt(-8, 0.43, -8.6), b: wpt(3, 0.43, -8.6), kind: 'rail' },
  { a: wpt(-2.9, FUN.h + 0.4, 0.95), b: wpt(2.9, FUN.h + 0.4, 0.95), kind: 'rail' },
  { a: wpt(LEDGE.x - LEDGE.hx, LEDGE.h, LEDGE.z - LEDGE.hz), b: wpt(LEDGE.x + LEDGE.hx, LEDGE.h, LEDGE.z - LEDGE.hz), kind: 'ledge' },
  { a: wpt(LEDGE.x - LEDGE.hx, LEDGE.h, LEDGE.z + LEDGE.hz), b: wpt(LEDGE.x + LEDGE.hx, LEDGE.h, LEDGE.z + LEDGE.hz), kind: 'ledge' },
  { a: wpt(LEDGE2.x - LEDGE2.hx, LEDGE2.h, LEDGE2.z - LEDGE2.hz), b: wpt(LEDGE2.x - LEDGE2.hx, LEDGE2.h, LEDGE2.z + LEDGE2.hz), kind: 'ledge' },
  { a: wpt(LEDGE2.x + LEDGE2.hx, LEDGE2.h, LEDGE2.z - LEDGE2.hz), b: wpt(LEDGE2.x + LEDGE2.hx, LEDGE2.h, LEDGE2.z + LEDGE2.hz), kind: 'ledge' },
];
for (const r of RAILS) {
  r.len = r.a.distanceTo(r.b);
  r.dir = r.b.clone().sub(r.a).normalize();
}

// נקודות על שפת הקערה: [u, w, nx, nz, אורך מצטבר], הנורמל פנימה
function lipLoop() {
  const out = [];
  const { hx, hz, r } = SP;
  const arc = (cx, cz, a0) => {
    for (let i = 0; i <= 14; i++) {
      const a = a0 + (i / 14) * (Math.PI / 2);
      out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r, -Math.cos(a), -Math.sin(a)]);
    }
  };
  const line = (x0, z0, x1, z1, nx, nz, n) => {
    for (let i = 1; i < n; i++) out.push([lerp(x0, x1, i / n), lerp(z0, z1, i / n), nx, nz]);
  };
  // מתחילים מהשער (דרום), עם כיוון השעון במבט מלמעלה
  out.push([-SP.gate, hz, 0, -1]);
  line(-SP.gate, hz, -(hx - r), hz, 0, -1, 7);
  arc(-(hx - r), hz - r, Math.PI / 2);
  line(-hx, hz - r, -hx, -(hz - r), 1, 0, 11);
  arc(-(hx - r), -(hz - r), Math.PI);
  line(-(hx - r), -hz, hx - r, -hz, 0, 1, 20);
  arc(hx - r, -(hz - r), Math.PI * 1.5);
  line(hx, -(hz - r), hx, hz - r, -1, 0, 11);
  arc(hx - r, hz - r, 0);
  line(hx - r, hz, SP.gate, hz, 0, -1, 7);
  out.push([SP.gate, hz, 0, -1]);
  let s = 0;
  out.forEach((p, i) => {
    if (i) s += Math.hypot(p[0] - out[i - 1][0], p[1] - out[i - 1][1]);
    p.push(s);
  });
  return out;
}

export function buildSkatepark(b, { accent = '#0d4a58', accent2 = '#f4b73f' } = {}) {
  const lip = lipLoop();
  const base = mat4([SP.x, 0, SP.z]);
  const geo = (pos, nor, uv, idx) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  };
  // משטח הקשת
  const prof = [];
  const th = Math.asin(SP.L / SP.R);
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * th; // 0 בתחתית
    prof.push([SP.L - Math.sin(a) * SP.R, SP.R - Math.cos(a) * SP.R, Math.sin(a), Math.cos(a), a * SP.R]);
  }
  const sweep = (rows) => {
    const pos = [];
    const nor = [];
    const uv = [];
    const idx = [];
    const n = rows.length;
    lip.forEach(([u, w, nx, nz, s], i) => {
      rows.forEach(([d, y, nh, ny, v]) => {
        pos.push(u + nx * d, y, w + nz * d);
        nor.push(nx * nh, ny, nz * nh);
        uv.push(s, v);
      });
      if (i)
        for (let k = 0; k < n - 1; k++) {
          const a = (i - 1) * n + k;
          idx.push(a, a + 1, a + n, a + n, a + 1, a + n + 1);
        }
    });
    return geo(pos, nor, uv, idx);
  };
  const cQ = new THREE.Color('#c9c7c0');
  const cL = new THREE.Color(accent);
  const cS = new THREE.Color(accent2);
  b.add('concrete', sweep([[SP.L + 0.25, 0, 0, 1, -0.25], ...prof]), base, null, (x, y) => (y > SP.H - 0.34 ? cL : y > SP.H - 0.42 ? cS : cQ));
  b.add('concrete', sweep([[0, SP.H, 0, 1, 0], [-SP.deck, SP.H, 0, 1, SP.deck]]), base, '#b9b7b0');
  b.add('concrete', sweep([[-SP.deck, SP.H, -1, 0, 0], [-SP.deck, -0.4, -1, 0, SP.H + 0.4]]), base, '#a9a7a1');
  // שפת מתכת
  const ring = [];
  for (const [u, w] of lip) {
    const q = ring[ring.length - 1];
    if (!q || Math.hypot(q[0] - u - SP.x, q[2] - w - SP.z) > 0.4) ring.push([u + SP.x, SP.H + 0.005, w + SP.z]);
  }
  b.tube('metal', ring, 0.032, '#c8ccce', 8);
  // קירות הצד בשער
  for (const s of [-1, 1]) {
    const pts = [[-SP.deck, -0.05], [-SP.deck, SP.H], [0, SP.H], ...prof.slice(0, -1).reverse().map((p) => [p[0], p[1]]), [SP.L + 0.25, -0.05]];
    const pos = [];
    const nor = [];
    const uv = [];
    const idx = [];
    pts.forEach(([d, y]) => {
      pos.push(s * SP.gate, y, SP.hz - d);
      nor.push(-s, 0, 0);
      uv.push(d, y);
    });
    const n = pts.length;
    // מניפה ממרכז תחתון
    pos.push(s * SP.gate, -0.05, SP.hz - 0.1);
    nor.push(-s, 0, 0);
    uv.push(0.1, -0.05);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (s > 0) idx.push(n, i, j);
      else idx.push(n, j, i);
    }
    b.add('concrete', geo(pos, nor, uv, idx), base, accent);
  }
  // מעקה על המשטח
  for (let i = 2; i < lip.length - 2; i++) {
    const [u, w, nx, nz] = lip[i];
    const p = [u - nx * (SP.deck - 0.12) + SP.x, w - nz * (SP.deck - 0.12) + SP.z];
    if (i % 3 === 0) b.rod('metal', [p[0], SP.H, p[1]], [p[0], SP.H + 1.05, p[1]], 0.022, '#30383b', 8);
    if (i > 2) {
      const [u0, w0, nx0, nz0] = lip[i - 1];
      const q = [u0 - nx0 * (SP.deck - 0.12) + SP.x, w0 - nz0 * (SP.deck - 0.12) + SP.z];
      for (const y of [1.05, 0.58]) b.rod('metal', [q[0], SP.H + y, q[1]], [p[0], SP.H + y, p[1]], 0.018, '#30383b', 6);
    }
  }
  // רצפה: לוחות בטון עם מישקים
  const nx = 9;
  const nz = 6;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const w = (SP.hx * 2 + 0.4) / nx;
      const d = (SP.hz * 2 + 0.4) / nz;
      const x = SP.x - SP.hx - 0.2 + (i + 0.5) * w;
      const z = SP.z - SP.hz - 0.2 + (j + 0.5) * d;
      const u = x - SP.x;
      const q = z - SP.z;
      if (sdRound(Math.abs(u) - w / 2, Math.abs(q) - d / 2) > -0.4) continue;
      const t = ((i * 7 + j * 13) % 5) / 5;
      const g = new THREE.PlaneGeometry(w - 0.012, d - 0.012);
      g.rotateX(-Math.PI / 2);
      const uv = g.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * w + i * 3.7, uv.getY(k) * d + j * 2.9);
      b.add('concrete', g, mat4([x, -0.004, z]), new THREE.Color('#cfccc4').multiplyScalar(0.92 + 0.12 * t));
    }
  for (let i = 0; i < 3; i++) {
    // רחבת הכניסה
    const g = new THREE.PlaneGeometry(4.02, 5.6);
    g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 4 + i * 5.1, uv.getY(k) * 5.6 + 2);
    b.add('concrete', g, mat4([SP.x - 4.02 + i * 4.035, -0.003, SP.z + 16.95]), new THREE.Color('#c9c6be').multiplyScalar(0.95 + 0.05 * i));
  }
  const under = new THREE.PlaneGeometry(SP.hx * 2 + 1, SP.hz * 2 + 1);
  under.rotateX(-Math.PI / 2);
  b.add('matte', under, mat4([SP.x, -0.022, SP.z]), '#5d5c58');

  // פאן-בוקס
  const P = (tx, tz, y) => [[-tx, y, -tz], [-tx, y, tz], [tx, y, tz], [tx, y, -tz]];
  b.add('concrete', loftGeo([P(FUN.tx + FUN.bx, FUN.tz + FUN.bz, 0), P(FUN.tx, FUN.tz, FUN.h)], { smooth: false }), mat4([SP.x + FUN.x, 0, SP.z + FUN.z]), '#bfbdb6');
  b.box('concrete', FUN.tx * 2, 0.1, FUN.tz * 2, [SP.x + FUN.x, FUN.h - 0.05, SP.z + FUN.z], 0, accent2, 0.001);
  for (const s of [-1, 1]) b.rod('metal', [SP.x - s * FUN.tx, FUN.h, SP.z - FUN.tz], [SP.x - s * FUN.tx, FUN.h, SP.z + FUN.tz], 0.02, '#b9bdbf', 6);
  // קיקרים
  for (const k of KICK) {
    const g = patchGeo((x, z) => kick(k, x, z), k.d > 0 ? k.x - k.l : k.x, k.z - k.hw, k.d > 0 ? k.x : k.x + k.l, k.z + k.hw, 0.19, {});
    b.add('plank', g, base, '#c8a878');
    const s = k.d;
    b.box('plank', 0.04, k.h, k.hw * 2, [SP.x + k.x - s * 0.02, k.h / 2 - 0.004, SP.z + k.z], 0, '#8a6a45', 0.002);
    // דפנות
    for (const q of [-1, 1]) {
      const pos = [];
      const nor = [];
      const uv = [];
      const idx = [];
      const n = 10;
      for (let i = 0; i <= n; i++) {
        const u = k.x - s * k.l * (1 - i / n);
        const y = kick(k, clamp(u, Math.min(k.x, k.x - s * k.l) + 1e-4, Math.max(k.x, k.x - s * k.l) - 1e-4), k.z);
        pos.push(u, 0, k.z + q * k.hw, u, y, k.z + q * k.hw);
        nor.push(0, 0, q, 0, 0, q);
        uv.push(u, 0, u, y);
        if (i) {
          const c = i * 2;
          if (q * s > 0) idx.push(c - 2, c, c - 1, c - 1, c, c + 1);
          else idx.push(c - 2, c - 1, c, c - 1, c + 1, c);
        }
      }
      b.add('plank', geo(pos, nor, uv, idx), base, '#9a7850');
    }
    b.box('metal', 0.22, 0.006, k.hw * 2, [SP.x + k.x - s * k.l + s * 0.05, 0.004, SP.z + k.z], 0, '#aeb3b5', 0.001);
  }
  // ספסלי גרניט עם פינות מתכת
  for (const l of [LEDGE, LEDGE2]) {
    b.box('concrete', l.hx * 2, l.h, l.hz * 2, [SP.x + l.x, l.h / 2, SP.z + l.z], 0, '#8f8d88', 0.014);
    const alongX = l.hx > l.hz;
    for (const s of [-1, 1]) {
      if (alongX) b.box('metal', l.hx * 2 + 0.005, 0.05, 0.05, [SP.x + l.x, l.h - 0.022, SP.z + l.z + s * (l.hz - 0.022)], 0, '#c3c7c9', 0.006);
      else b.box('metal', 0.05, 0.05, l.hz * 2 + 0.005, [SP.x + l.x + s * (l.hx - 0.022), l.h - 0.022, SP.z + l.z], 0, '#c3c7c9', 0.006);
    }
  }
  // מעקות
  for (const r of RAILS.filter((q) => q.kind === 'rail')) {
    b.rod('metal', r.a.toArray(), r.b.toArray(), 0.03, '#d8493a', 12);
    const n = Math.round(r.len / 2.4) + 1;
    for (let i = 0; i < n; i++) {
      const p = r.a.clone().lerp(r.b, (i + 0.12) / (n - 0.76));
      const g = skateH(p.x, p.z);
      b.rod('metal', [p.x, g, p.z], [p.x, p.y - 0.02, p.z], 0.022, '#d8493a', 10);
      b.box('metal', 0.16, 0.01, 0.12, [p.x, g + 0.005, p.z], 0, '#d8493a', 0.002);
    }
  }
}

// ---- מסלול BMX: רוכבים לכיוון x שלילי ----
export const BX = { x0: 68, z: -53, hw: 3.4, len: 154 };
// נקודות פרופיל: [מרחק, גובה, חדות פינה] עם מעברים קמורים
// קפיצות: s0 תחילת העלייה, lip שפה, gap תחילת הנחיתה, end סוף הנחיתה, h גובה השפה, l גובה הנחיתה
export const JUMPS = [
  { s0: 22, lip: 26.6, gap: 34, end: 42.5, h: 1.45, l: 1.45, table: true },
  { s0: 50, lip: 55.6, gap: 63.4, end: 72.5, h: 1.95, l: 1.85 },
  { s0: 80, lip: 86.2, gap: 94.4, end: 104.5, h: 2.35, l: 2.2 },
  { s0: 112, lip: 119, gap: 127.6, end: 139.5, h: 2.95, l: 2.6 },
];
const arcUp = (t) => 1 - Math.cos(Math.asin(clamp(t) * 0.86)) ; // קשת עולה, תלולה בסוף
const ARC1 = arcUp(1);
export function bmxProfile(s) {
  if (s < 2.4) return s < -5 ? 0 : 4.4;
  if (s < 14) {
    const t = (s - 2.4) / 11.6;
    return 4.4 * (1 - t * t * (3 - 2 * t));
  }
  for (const j of JUMPS) {
    if (s < j.s0) return 0;
    if (s <= j.lip) return (j.h * arcUp((s - j.s0) / (j.lip - j.s0))) / ARC1;
    if (s < j.gap) {
      if (j.table) return j.h;
      // תעלה בין השפה לנחיתה
      const t = (s - j.lip) / (j.gap - j.lip);
      const w = 1.1 / (j.gap - j.lip);
      return Math.max(j.h * (1 - smooth(0.02, w * 1.4, t)), j.l * smooth(1 - w * 1.6, 0.995, t), 0.05);
    }
    if (s < j.end) {
      const t = (s - j.gap) / (j.end - j.gap);
      return j.l * (1 - t) * (1 - t * 0.25 * (1 - t)) * (1 - smooth(0.86, 1, t) * 0.25);
    }
  }
  if (s > 145) return 1.7 * smooth(145, 153, s);
  return 0;
}
export const bmxS = (x) => BX.x0 - x;
export function bmxH(x, z) {
  const s = bmxS(x);
  if (s < -6 || s > BX.len + 3) return 0;
  const d = Math.abs(z - BX.z);
  if (d > BX.hw + 5) return 0;
  const h = s > BX.len ? 1.7 * (1 - smooth(BX.len, BX.len + 3, s)) : bmxProfile(s);
  return h * smooth(BX.hw + 0.35 + h * 0.95, BX.hw - 0.2, d) ;
}
