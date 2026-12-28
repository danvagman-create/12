// כלי עזר מתמטיים: החלקה, קפיצים, אקראיות ורעש.
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const G = 9.81;

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => clamp((v - a) / (b - a));
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const sign = (v) => (v < 0 ? -1 : 1);

// החלקה שאינה תלויה בקצב הפריימים
export const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
export const wrapAngle = (a) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};
export const dampAngle = (a, b, rate, dt) => a + wrapAngle(b - a) * (1 - Math.exp(-rate * dt));

// מינימום ומקסימום רכים, לחיבור צורות
export const smin = (a, b, k) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k);
  return lerp(b, a, h) - k * h * (1 - h);
};
export const smax = (a, b, k) => -smin(-a, -b, k);

export class Spring {
  constructor(value = 0, freq = 4, damping = 1) {
    this.x = value;
    this.v = 0;
    this.f = freq;
    this.z = damping;
  }
  // פתרון סמי-מרומז, יציב גם בקפיצות זמן
  step(target, dt) {
    const w = this.f * TAU;
    const n = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      const a = w * w * (target - this.x) - 2 * this.z * w * this.v;
      this.v += a * h;
      this.x += this.v * h;
    }
    return this.x;
  }
  kick(v) {
    this.v += v;
  }
  set(x) {
    this.x = x;
    this.v = 0;
  }
}

export const rng = (seed = 1) => {
  let s = seed >>> 0;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (a, b) => a + (b - a) * f();
  f.int = (a, b) => Math.floor(a + (b - a + 1) * f());
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  f.sign = () => (f() < 0.5 ? -1 : 1);
  return f;
};

export const shuffle = (arr, r = Math.random) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// רעש ערכים דו-ממדי מהיר עם טבלת ערבול
const PERM = new Uint8Array(512);
const VAL = new Float32Array(256);
{
  const r = rng(90210);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
  for (let i = 0; i < 256; i++) VAL[i] = r() * 2 - 1;
}
export const noise2 = (x, y) => {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
  const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const X = xi & 255;
  const Y = yi & 255;
  const a = PERM[X] + Y;
  const b = PERM[X + 1] + Y;
  const v00 = VAL[PERM[a]];
  const v10 = VAL[PERM[b]];
  const v01 = VAL[PERM[a + 1]];
  const v11 = VAL[PERM[b + 1]];
  return v00 + (v10 - v00) * u + (v01 - v00) * v + (v00 - v10 - v01 + v11) * u * v;
};
export const fbm2 = (x, y, oct = 4, lac = 2.03, gain = 0.5) => {
  let s = 0;
  let a = 0.5;
  for (let i = 0; i < oct; i++) {
    s += a * noise2(x, y);
    x = x * lac + 17.17;
    y = y * lac - 9.31;
    a *= gain;
  }
  return s;
};
export const ridged2 = (x, y, oct = 5, lac = 2.07, gain = 0.5) => {
  let s = 0;
  let a = 0.5;
  let prev = 1;
  for (let i = 0; i < oct; i++) {
    let n = 1 - Math.abs(noise2(x, y));
    n *= n;
    s += a * n * prev;
    prev = n;
    x = x * lac + 5.7;
    y = y * lac + 11.3;
    a *= gain;
  }
  return s;
};

// עקומת מפתחות מחזורית או פתוחה: [[t, v], ...]
export const keys = (arr, t, loop = false) => {
  const n = arr.length;
  if (loop) {
    const T = 1;
    t = ((t % T) + T) % T;
    for (let i = 0; i < n; i++) {
      const a = arr[i];
      const b = arr[(i + 1) % n];
      const t1 = b[0] <= a[0] ? b[0] + T : b[0];
      let tt = t;
      if (tt < a[0]) tt += T;
      if (tt >= a[0] && tt <= t1) {
        const k = (tt - a[0]) / (t1 - a[0] || 1);
        return a[1] + (b[1] - a[1]) * (k * k * (3 - 2 * k));
      }
    }
    return arr[0][1];
  }
  if (t <= arr[0][0]) return arr[0][1];
  for (let i = 0; i < n - 1; i++) {
    const a = arr[i];
    const b = arr[i + 1];
    if (t <= b[0]) {
      const k = (t - a[0]) / (b[0] - a[0] || 1);
      return a[1] + (b[1] - a[1]) * (k * k * (3 - 2 * k));
    }
  }
  return arr[n - 1][1];
};

// עקומה חלקה דרך נקודות מפתח [t, ערך], בלי עצירה בכל נקודה
export const spline = (arr, t) => {
  const n = arr.length;
  if (t <= arr[0][0]) return arr[0][1];
  if (t >= arr[n - 1][0]) return arr[n - 1][1];
  let i = 0;
  while (t > arr[i + 1][0]) i++;
  const [t0, a] = arr[i];
  const [t1, b] = arr[i + 1];
  const h = t1 - t0;
  const m = (j) => (j <= 0 || j >= n - 1 ? 0 : (arr[j + 1][1] - arr[j - 1][1]) / (arr[j + 1][0] - arr[j - 1][0]));
  const k = (t - t0) / h;
  const k2 = k * k;
  const k3 = k2 * k;
  return (2 * k3 - 3 * k2 + 1) * a + (k3 - 2 * k2 + k) * h * m(i) + (3 * k2 - 2 * k3) * b + (k3 - k2) * h * m(i + 1);
};

export const fmtTime = (s, d = 2) => {
  if (!isFinite(s)) return '--';
  if (d < 2) s = d ? Math.ceil(s * 10 - 1e-6) / 10 : Math.ceil(s - 1e-6);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return m > 0 ? `${m}:${r.toFixed(d).padStart(d ? 3 + d : 2, '0')}` : r.toFixed(d);
};
