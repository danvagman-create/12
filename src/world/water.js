// מים: אוקיינוס עם גלים שנשברים, גל גלישה מתקפל, וקו חוף עם קצף. גם בריכה ואגם.
import * as THREE from '../../vendor/three.min.js';
import { ATM, ATMOS_GLSL } from '../core/atmos.js';
import { TILE } from '../core/textures.js';
import { clamp, lerp, smooth } from '../core/math.js';

// ---- אדוות: אותה נוסחה במעבד ובכרטיס המסך ----
const RIP = [[17.0, 0.085, 0.35, 0.94], [9.4, 0.05, -0.55, 0.83], [5.9, 0.03, 0.8, 0.6], [3.7, 0.017, -0.2, 0.98]];
const RW = RIP.map(([L, a, x, z]) => {
  const k = 6.2832 / L;
  return [k * x, k * z, a, Math.sqrt(9.8 * k)];
});
const ripGLSL = `
  float rip( vec2 p, float t ) { return ${RW.map(([kx, kz, a, w]) => `${a.toFixed(4)} * sin( p.x * ${kx.toFixed(4)} + p.y * ${kz.toFixed(4)} + t * ${w.toFixed(4)} )`).join(' + ')}; }`;
export const ripple = (x, z, t) => {
  let h = 0;
  for (const [kx, kz, a, w] of RW) h += a * Math.sin(x * kx + z * kz + t * w);
  return h;
};

// ---- סדרות גלים קבועות שמגיעות לחוף ----
export const SWELL = { gap: 36, c: 3.7, z0: 150 };
const swellGLSL = /* glsl */ `
  // x: גובה, y: קצף
  vec2 swell( vec2 p, float t ) {
    float bend = p.x * p.x * 0.00062 - 6.0 * sin( p.x * 0.011 + 1.0 );
    float s = p.y + bend; float q = ( s + t * ${SWELL.c.toFixed(2)} ) / ${SWELL.gap.toFixed(1)};
    float id = floor( q ); float f = ( fract( q ) - 0.5 ) * ${SWELL.gap.toFixed(1)};
    float vary = 0.72 + 0.28 * sin( id * 2.4 ) + 0.2 * sin( p.x * 0.021 + id * 1.7 );
    float amp = vary * mix( 0.62, 0.20, smoothstep( 40.0, 170.0, s ) ) * smoothstep( 1.0, 26.0, s ) * ( 1.0 - smoothstep( 170.0, 330.0, s ) );
    float brk = smoothstep( 46.0, 26.0, s + 9.0 * sin( p.x * 0.045 + id * 2.1 ) );
    float w = f < 0.0 ? mix( 3.4, 1.9, brk ) : 6.4;
    float y = exp( - f * f / ( w * w ) );
    float foam = brk * smoothstep( 7.0, 0.0, f ) * smoothstep( -4.6, -2.2, f ) * ( 0.72 + 0.28 * sin( p.x * 0.31 + id * 3.0 ) ) + brk * 0.34 * smoothstep( 15.0, 0.0, f ) * step( 0.0, f );
    return vec2( y * amp * mix( 1.0, 0.72, brk ), foam * smoothstep( 0.0, 5.0, s ) );
  }`;
export function swellHeight(x, z, t) {
  const bend = x * x * 0.00062 - 6 * Math.sin(x * 0.011 + 1);
  const s = z + bend;
  const q = (s + t * SWELL.c) / SWELL.gap;
  const id = Math.floor(q);
  const f = (q - id - 0.5) * SWELL.gap;
  const vary = 0.72 + 0.28 * Math.sin(id * 2.4) + 0.2 * Math.sin(x * 0.021 + id * 1.7);
  const amp = vary * lerp(0.62, 0.2, smooth(40, 170, s)) * smooth(1, 26, s) * (1 - smooth(170, 330, s));
  const brk = smooth(46, 26, s + 9 * Math.sin(x * 0.045 + id * 2.1));
  const w = f < 0 ? lerp(3.4, 1.9, brk) : 6.4;
  return Math.exp((-f * f) / (w * w)) * amp * lerp(1, 0.72, brk);
}

// ---- גל הגלישה: חתך מתפתח לאורך הגל, מ"נפוח" ועד צינור וקצף ----
// כל שורה היא שלב. כל נקודה: מרחק קדימה (לכיוון החוף), גובה. ביחידות של גובה הגל
const STAGES = [
  [[-9, 0], [-6, 0.1], [-3.8, 0.34], [-2, 0.7], [-0.7, 0.95], [0, 1], [0.5, 0.975], [0.9, 0.92], [1.35, 0.82], [2, 0.62], [3, 0.34], [4.3, 0.1], [6, 0], [8, 0]],
  [[-9, 0], [-5.5, 0.1], [-3.2, 0.4], [-1.5, 0.8], [-0.4, 0.985], [0, 1], [0.2, 0.985], [0.38, 0.93], [0.56, 0.82], [0.8, 0.6], [1.2, 0.3], [1.95, 0.07], [3.4, 0], [8, 0]],
  [[-9, 0], [-5.4, 0.1], [-3, 0.42], [-1.35, 0.82], [-0.3, 1], [0.22, 1.05], [0.58, 1.02], [0.78, 0.92], [0.66, 0.82], [0.56, 0.58], [0.84, 0.24], [1.6, 0.03], [3.2, -0.02], [8, 0]],
  [[-9, 0], [-5.2, 0.1], [-2.8, 0.42], [-1.2, 0.8], [-0.1, 1], [0.7, 1.07], [1.38, 0.9], [1.78, 0.46], [1.2, 0.82], [0.36, 0.76], [0.26, 0.22], [1.1, -0.02], [3, 0], [8, 0]],
  [[-9, 0], [-5.2, 0.08], [-2.8, 0.36], [-1.2, 0.7], [0, 0.92], [0.85, 0.98], [1.6, 0.72], [2.15, 0.1], [1.75, 0.42], [1.0, 0.6], [0.95, 0.24], [1.6, 0.02], [3.2, 0.02], [8, 0]],
  [[-9, 0], [-5.5, 0.04], [-3.4, 0.15], [-1.8, 0.33], [-0.5, 0.52], [0.5, 0.64], [1.2, 0.68], [1.75, 0.6], [2.1, 0.46], [2.4, 0.3], [2.7, 0.15], [3.05, 0.04], [3.9, 0], [8, 0]],
  [[-9, 0], [-5.5, 0.02], [-3.4, 0.08], [-1.8, 0.16], [-0.5, 0.25], [0.5, 0.31], [1.2, 0.33], [1.75, 0.29], [2.1, 0.22], [2.4, 0.14], [2.7, 0.07], [3.05, 0.02], [3.9, 0], [8, 0]],
];
const NP = 14;
const NS = STAGES.length;
// נקודות המעבר בין השלבים, במטרים מנורמלים קדימה מהקצף
const BREAKS = [[26, 0], [9, 1], [3.2, 2], [-1.5, 3], [-6, 4], [-10.5, 5], [-44, 6]];
const stageOf = (an) => {
  if (an >= BREAKS[0][0]) return 0;
  for (let i = 0; i < BREAKS.length - 1; i++) {
    const [a0, s0] = BREAKS[i];
    const [a1] = BREAKS[i + 1];
    if (an >= a1) return s0 + (a0 - an) / (a0 - a1);
  }
  return NS - 1;
};
const ARC = STAGES.map((st) => {
  const s = new Array(NP);
  s[NP - 1] = st[NP - 1][0];
  for (let i = NP - 2; i >= 0; i--) s[i] = s[i + 1] - Math.hypot(st[i + 1][0] - st[i][0], st[i + 1][1] - st[i][1]);
  return s;
});
const profile = (v, st, out) => {
  const i = Math.min(NP - 2, Math.max(0, Math.floor(v)));
  const f = v - i;
  const s0 = Math.min(NS - 2, Math.max(0, Math.floor(st)));
  const sf = clamp(st - s0);
  const b0 = ((1 - f) * (1 - f) * (1 - f)) / 6;
  const b1 = (3 * f * f * f - 6 * f * f + 4) / 6;
  const b2 = (-3 * f * f * f + 3 * f * f + 3 * f + 1) / 6;
  const b3 = (f * f * f) / 6;
  let x = 0;
  let y = 0;
  for (let k = -1; k <= 2; k++) {
    const j = Math.min(NP - 1, Math.max(0, i + k));
    const w = k < 0 ? b0 : k === 0 ? b1 : k === 1 ? b2 : b3;
    const p = STAGES[s0][j];
    const q = STAGES[s0 + 1][j];
    x += w * (p[0] + (q[0] - p[0]) * sf);
    y += w * (p[1] + (q[1] - p[1]) * sf);
  }
  out.x = x;
  out.y = y;
  return out;
};
const WX = 1.22; // יחס רוחב לגובה
const A_LO = -84;
const A_HI = 104;

const waveGLSL = /* glsl */ `
  uniform sampler2D tProf; uniform vec4 uWave; uniform vec4 uWave2; // xCurl, zCrest, כיוון, גובה | חוזק
  float wStage( float an ) {
    ${BREAKS.slice(0, -1).map(([a0, s0], i) => `if ( an >= ${BREAKS[i + 1][0].toFixed(1)} ) return clamp( ${s0.toFixed(1)} + ( ${a0.toFixed(1)} - an ) / ${(a0 - BREAKS[i + 1][0]).toFixed(1)}, ${s0.toFixed(1)}, ${(s0 + 1).toFixed(1)} );`).join('\n    ')}
    return ${(NS - 1).toFixed(1)};
  }
  float wEnv( float an ) { return mix( 1.0, 0.42, smoothstep( 14.0, 72.0, an ) ) * ( 1.0 - smoothstep( 72.0, 100.0, an ) ) * ( 1.0 - 0.3 * smoothstep( 10.0, 34.0, - an ) ) * ( 1.0 - smoothstep( 44.0, 80.0, - an ) ); }
  vec3 wProf( float v, float st ) {
    float i = clamp( floor( v ), 0.0, ${(NP - 2).toFixed(1)} ); float f = v - i; float g = 1.0 - f;
    vec4 b = vec4( g * g * g, 3.0 * f * f * f - 6.0 * f * f + 4.0, -3.0 * f * f * f + 3.0 * f * f + 3.0 * f + 1.0, f * f * f ) / 6.0;
    float y = ( st + 0.5 ) / ${NS.toFixed(1)}; vec3 r = vec3( 0.0 );
    for ( int k = 0; k < 4; k ++ ) { float j = clamp( i + float( k ) - 1.0, 0.0, ${(NP - 1).toFixed(1)} ); r += b[ k ] * textureLod( tProf, vec2( ( j + 0.5 ) / ${NP.toFixed(1)}, y ), 0.0 ).xyz; }
    return r;
  }`;

export class SurfWave {
  constructor() {
    this.H = 2.2;
    this.x = -70;
    this.z = 140;
    this.dir = 1;
    this.peel = 5.6;
    this.c = 3.7;
    this.power = 0;
    this.on = false;
    this.t = 0;
    this._p = { x: 0, y: 0 };
  }
  start({ H = 2.2, x = -70, z = 140, dir = 1, peel = 5.6 }) {
    Object.assign(this, { H, x, z, dir, peel, on: true, t: 0, power: 0 });
  }
  get hs() {
    return this.H / 2.2;
  }
  stage(a) {
    return stageOf(a / this.hs);
  }
  env(a) {
    const n = a / this.hs;
    return lerp(1, 0.42, smooth(14, 72, n)) * (1 - smooth(72, 100, n)) * (1 - 0.3 * smooth(10, 34, -n)) * (1 - smooth(44, 80, -n));
  }
  update(dt) {
    if (!this.on) return;
    this.t += dt;
    this.power = clamp(this.power + dt * 0.5);
    // מהירות ההתקלפות משתנה קצת, כדי שכל גל ירגיש אחר
    const v = this.peel * (1 + 0.16 * Math.sin(this.t * 0.7 + this.H * 5));
    this.x += this.dir * v * dt;
    this.z -= this.c * dt;
    if (this.z < 26) {
      this.power = Math.max(0, this.power - dt * 1.4);
      this.fading = true;
    }
  }
  // נקודה על הגל: a מטרים לפני הקצף, v מקום על החתך
  point(a, v, t, out) {
    const st = this.stage(a);
    const p = profile(v, st, this._p);
    const x = this.x + this.dir * a;
    const k = this.power;
    const z = this.z - p.x * this.H * WX;
    out.x = x;
    out.y = p.y * this.H * this.env(a) * k + this.base(x, z, t);
    out.z = z;
    return out;
  }
  base(x, z, t) {
    return ripple(x, z, t) * 0.8;
  }
  crestV() {
    return 5;
  }
}

export function profileTexture() {
  const d = new Uint16Array(NP * NS * 4);
  const h = THREE.DataUtils.toHalfFloat;
  STAGES.forEach((st, s) =>
    st.forEach((p, i) => {
      const k = (s * NP + i) * 4;
      d[k] = h(p[0]);
      d[k + 1] = h(p[1]);
      d[k + 2] = h(ARC[s][i]);
      d[k + 3] = h(1);
    }),
  );
  const t = new THREE.DataTexture(d, NP, NS, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

// ---- הצללת מים משותפת ----
const WATER_FRAG = /* glsl */ `
  uniform sampler2D tSky, tWaves, tFoam, tBed; uniform vec4 uBedR; uniform vec3 uSunCol, uDeep, uShallow, uScatter, uSkyAmb; uniform float uTime, uClear, uRough, uChop;
  varying vec3 vW; varying vec3 vN; varying vec3 vRay; varying vec4 vF; // קצף, גובה גל, זרימה xy
  ${ATMOS_GLSL}
  vec3 skyAt( vec3 d, float lod ) { d.y = abs( d.y ); vec2 uv = vec2( atan( d.x, d.z ) / 6.2831853 + 0.5, sqrt( asin( clamp( d.y, 0.0, 1.0 ) ) / 1.5707963 ) ); return min( textureLod( tSky, uv, lod ).rgb, vec3( 6.0 ) ); }
  vec3 shadeWater( vec3 P, vec3 geoN, vec2 flow, float foamAmt, float lift, float depth, out float alpha ) {
    vec3 V = - normalize( vRay ); float dist = length( vRay ); float t = uTime;
    vec2 n1 = texture2D( tWaves, flow * 0.071 + vec2( 0.013, 0.021 ) * t ).xy + texture2D( tWaves, flow.yx * vec2( 0.17, -0.17 ) + vec2( -0.031, 0.024 ) * t ).xy - 1.0;
    vec2 n2 = texture2D( tWaves, flow * 0.43 + vec2( 0.06, -0.045 ) * t ).xy + texture2D( tWaves, flow * 0.019 - vec2( 0.004, 0.006 ) * t ).xy - 1.0;
    float far = smoothstep( 20.0, 420.0, dist );
    vec2 d = ( n1 * 0.72 + n2 * 0.62 * ( 1.0 - far * 0.6 ) ) * uChop * mix( 1.0, 0.62, far );
    vec3 T1 = normalize( cross( vec3( 0.0, 0.0, 1.0 ), geoN ) + vec3( 1e-5, 0.0, 0.0 ) ), T2 = cross( geoN, T1 );
    vec3 N = normalize( geoN - T1 * d.x + T2 * d.y );
    float nv = clamp( dot( N, V ), 0.0, 1.0 ); if ( dot( N, V ) < 0.02 ) { N = normalize( N + V * ( 0.05 - dot( N, V ) ) ); nv = 0.05; }
    float F = 0.02 + 0.98 * pow( 1.0 - max( nv, mix( 0.0, 0.16, far ) ), 5.0 );
    vec3 R = reflect( - V, N ); R.y = R.y < 0.0 ? - R.y * 0.35 : R.y; R = normalize( R );
    vec3 refl = skyAt( R, mix( 0.6, 2.6, far ) );
    vec3 L = uAtmA.xyz; vec3 Hh = normalize( L + V ); float rgh = mix( uRough, uRough * 2.6, far ); float a2 = rgh * rgh; a2 *= a2; float nh = max( dot( N, Hh ), 0.0 ); float dd = nh * nh * ( a2 - 1.0 ) + 1.0;
    float spec = a2 / ( 3.1416 * dd * dd ) * ( 0.02 + 0.98 * pow( 1.0 - max( dot( V, Hh ), 0.0 ), 5.0 ) ) * 0.25 / max( 0.12, nv );
    float nl = max( dot( N, L ), 0.0 );
    // צבע הגוף: בליעה לפי עומק ופיזור אור
    vec3 sunN = mix( uSunCol, vec3( dot( uSunCol, vec3( 0.3, 0.5, 0.2 ) ) ), 0.72 );
    vec3 absorb = exp( - vec3( 0.42, 0.122, 0.072 ) * uClear * max( depth, 0.0 ) * ( 1.0 + 0.55 / max( V.y, 0.18 ) ) );
    float back = pow( max( dot( - V, normalize( vec3( L.x, L.y * 0.4, L.z ) ) ), 0.0 ), 3.0 );
    vec3 body = uDeep * ( 0.6 + 0.5 * nl ) + uScatter * ( 0.18 + lift * ( 0.35 + 1.9 * back ) ) * ( 0.35 + 0.65 * sunN );
    vec3 bed = vec3( 0.0 );
    #ifdef BED
      vec2 rf = P.xz + d * depth * 0.4 - V.xz / max( V.y, 0.25 ) * depth * 0.26;
      vec3 sand = texture2D( tBed, rf * ${(1 / TILE.sand).toFixed(4)} ).rgb; float ca = pow( texture2D( tFoam, rf * 0.16 + d * 0.3 + t * 0.012 ).r, 2.0 );
      bed = sand * uShallow * ( sunN * 0.22 * ( 0.82 + 0.6 * ca * smoothstep( 0.05, 0.6, depth ) * ( 1.0 - smoothstep( 8.0, 40.0, dist ) * 0.7 ) ) + uSkyAmb * 0.36 );
    #endif
    vec3 col = mix( body, bed, absorb );
    col = mix( col, refl, F ) + uSunCol * min( spec, 30.0 ) * smoothstep( -0.02, 0.08, L.y );
    // קצף
    float fo = clamp( foamAmt, 0.0, 1.35 );
    if ( fo > 0.004 ) {
      vec4 f1 = texture2D( tFoam, flow * 0.12 + d * 0.05 ), f2 = texture2D( tFoam, flow * 0.41 - d * 0.04 + 0.3 );
      float net = max( f1.r, f2.r * 0.75 ); float sol = f1.g * 0.6 + f2.g * 0.4;
      float m = smoothstep( 1.0 - fo, 1.28 - fo * 0.75, mix( net, sol, smoothstep( 0.35, 0.95, fo ) ) );
      float bump = f2.b * 0.55 + f1.a * 0.55 + f2.g * 0.3 + 0.18; float wrap = max( ( dot( normalize( geoN + vec3( d.x, 0.0, d.y ) * 1.2 ), L ) + 0.45 ) / 1.45, 0.0 );
      vec3 fc = vec3( 0.93, 0.96, 0.98 ) * ( uSunCol * 0.27 * wrap * bump + uSkyAmb * ( 0.42 + 0.4 * bump ) + uSunCol * 0.10 * back );
      col = mix( col, fc, m * 0.96 );
    }
    alpha = 1.0;
    return applyAtmos( col, vRay );
  }`;

export class Water {
  // bed: { fn, rect: [x0, z0, x1, z1], res } קרקעית, לשקיפות ולקצף חוף
  constructor(engine, { bed = null, surf = false, colors = {}, chop = 1, rough = 0.09, clear = 1, level = 0, shoreFoam = true }) {
    this.engine = engine;
    this.level = level;
    this.group = new THREE.Group();
    this.wave = surf ? new SurfWave() : null;
    const tex = engine.tex;
    const u = (this.u = {
      ...ATM,
      tSky: { value: engine.sky.tex.texture }, tWaves: { value: tex.get('waves') }, tFoam: { value: tex.get('foam') }, tBed: { value: tex.get('sand').map },
      uSunCol: { value: new THREE.Color() }, uDeep: { value: new THREE.Color(colors.deep ?? '#04303d') }, uShallow: { value: new THREE.Color(colors.shallow ?? '#ffffff') }, uScatter: { value: new THREE.Color(colors.scatter ?? '#0f8a86') }, uSkyAmb: { value: new THREE.Color(colors.amb ?? '#9fb6cf') },
      uTime: { value: 0 }, uClear: { value: clear }, uRough: { value: rough }, uChop: { value: chop },
      uBedR: { value: new THREE.Vector4(0, 0, 1, 1) }, tDepth: { value: null }, tProf: { value: null }, uWave: { value: new THREE.Vector4(0, 9999, 1, 1) }, uWave2: { value: new THREE.Vector4() }, uC: { value: new THREE.Vector3() }, tWake: { value: null }, uWakeR: { value: new THREE.Vector4(0, 0, 0, 1) },
    });
    u.uSunCol.value.copy(engine.sun.color).multiplyScalar(engine.sun.intensity);
    if (surf) u.tProf.value = profileTexture();
    if (bed) {
      const [x0, z0, x1, z1] = bed.rect;
      const nx = Math.round((x1 - x0) / bed.res) + 1;
      const nz = Math.round((z1 - z0) / bed.res) + 1;
      const d = new Uint16Array(nx * nz);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) d[j * nx + i] = THREE.DataUtils.toHalfFloat(bed.fn(x0 + ((x1 - x0) * i) / (nx - 1), z0 + ((z1 - z0) * j) / (nz - 1)));
      const t = new THREE.DataTexture(d, nx, nz, THREE.RedFormat, THREE.HalfFloatType);
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.needsUpdate = true;
      u.tDepth.value = t;
      u.uBedR.value.set(x0, z0, x1 - x0, z1 - z0);
      this.bedTex = t;
    }
    const defs = {};
    if (bed) defs.BED = 1;
    if (surf) defs.SWELL = 1;
    if (surf || bed) defs.SHORE = shoreFoam ? 1 : 0;

    // רשת פולארית סביב המצלמה: צפופה קרוב, דלילה באופק
    const rings = 92;
    const seg = 144;
    const pos = [0, 0, 0];
    for (let i = 1; i <= rings; i++) {
      const r = 0.55 * i + Math.pow(i / rings, 5.2) * 5200;
      for (let j = 0; j < seg; j++) {
        const a = ((j + (i % 2) * 0.5) / seg) * 6.28318;
        pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      }
    }
    const idx = [];
    for (let j = 0; j < seg; j++) idx.push(0, 1 + ((j + 1) % seg), 1 + j);
    for (let i = 0; i < rings - 1; i++)
      for (let j = 0; j < seg; j++) {
        const a = 1 + i * seg + j;
        const b = 1 + i * seg + ((j + 1) % seg);
        idx.push(a, b, a + seg, b, b + seg, a + seg);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const common = {
      uniforms: u, defines: defs, transparent: !!bed, fog: false, toneMapped: false, side: THREE.DoubleSide,
    };
    this.mat = new THREE.ShaderMaterial({
      ...common,
      side: THREE.FrontSide,
      vertexShader: /* glsl */ `
        uniform float uTime; uniform vec3 uC; varying vec3 vW; varying vec3 vN; varying vec3 vRay; varying vec4 vF;
        ${ripGLSL}
        ${surf ? swellGLSL : ''}
        float H( vec2 p, float k, out float fo ) { fo = 0.0; float h = rip( p, uTime ) * k;
          #ifdef SWELL
            vec2 s = swell( p, uTime ); h += s.x; fo = s.y;
          #endif
          return h; }
        void main() {
          vec3 p = position + vec3( uC.x, uC.y, uC.z ); float d = length( position.xz ); float k = 1.0 - smoothstep( 60.0, 260.0, d ); float fo, f2;
          float h = H( p.xz, k, fo ); float e = 0.35 + d * 0.012;
          float hx = H( p.xz + vec2( e, 0.0 ), k, f2 ), hz = H( p.xz + vec2( 0.0, e ), k, f2 );
          p.y += h; vN = normalize( vec3( h - hx, e, h - hz ) ); vW = p; vF = vec4( fo, clamp( h * 1.4, 0.0, 1.0 ), p.xz );
          vRay = p - cameraPosition; gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
        }`,
      fragmentShader: /* glsl */ `
        ${WATER_FRAG}
        uniform sampler2D tDepth; uniform vec4 uWave; uniform vec4 uWave2; uniform vec3 uC;
        #ifdef WAKE
          uniform sampler2D tWake; uniform vec4 uWakeR;
        #endif
        ${surf ? swellGLSL : ''}
        void main() {
          #ifdef SWELL
            // כאן נמצא יריעת הגל, ולכן פותחים לה חור
            if ( uWave2.x > 0.001 ) { float hs = uWave.w / 2.2; float a = ( vW.x - uWave.x ) * uWave.z; float xi = ( uWave.y - vW.z ) / ( uWave.w * ${WX.toFixed(2)} ); if ( a > ${A_LO.toFixed(1)} * hs && a < ${A_HI.toFixed(1)} * hs && xi > -8.25 && xi < 7.45 ) discard; }
          #endif
          float depth = 40.0; float foam = vF.x; vec2 flow = vF.zw;
          #ifdef SWELL
            foam = swell( vW.xz, uTime ).y;
          #endif
          #ifdef BED
            vec2 buv = ( vW.xz - uBedR.xy ) / uBedR.zw;
            float inb = step( 0.0, buv.x ) * step( buv.x, 1.0 ) * step( 0.0, buv.y ) * step( buv.y, 1.0 );
            depth = mix( 40.0, vW.y - uC.y - texture2D( tDepth, buv ).r, inb );
            #if SHORE == 1
              // קצה המים מתקדם ונסוג עם הגלים
              float run = 0.16 * sin( uTime * 0.62 + sin( vW.x * 0.05 ) * 1.4 + vW.x * 0.013 ) + 0.07 * sin( uTime * 1.13 + vW.x * 0.09 );
              depth += run - 0.02; if ( depth < 0.0 ) discard;
              foam += ( 1.0 - smoothstep( 0.0, 0.10, depth ) ) * 0.95 + ( 1.0 - smoothstep( 0.05, 0.62, depth ) ) * 0.42 * ( 0.6 + 0.4 * sin( uTime * 0.62 + vW.x * 0.013 + 1.4 ) );
            #endif
          #endif
          vec3 gN = normalize( vN ); float wl = 0.0;
          #ifdef WAKE
            vec2 wuv = ( vW.xz - uWakeR.xy ) * uWakeR.z; vec2 we = min( wuv, 1.0 - wuv );
            if ( min( we.x, we.y ) > 0.004 ) {
              float e = uWakeR.w, eu = e * uWakeR.z; vec4 w0 = textureLod( tWake, wuv, 0.0 );
              vec2 wg = vec2( textureLod( tWake, wuv + vec2( eu, 0.0 ), 0.0 ).r - textureLod( tWake, wuv - vec2( eu, 0.0 ), 0.0 ).r, textureLod( tWake, wuv + vec2( 0.0, eu ), 0.0 ).r - textureLod( tWake, wuv - vec2( 0.0, eu ), 0.0 ).r ) / ( 2.0 * e );
              float wk = smoothstep( 0.004, 0.06, min( we.x, we.y ) ); gN = normalize( gN - vec3( wg.x, 0.0, wg.y ) * wk ); foam += w0.g * wk; wl = w0.r * wk;
            }
          #endif
          float al; vec3 c = shadeWater( vW, gN, flow, foam, vF.y + max( wl, 0.0 ) * 7.0, depth, al ); c *= 1.0 + wl * 2.6;
          #ifdef BED
            al = smoothstep( 0.0, 0.05, depth ) * mix( 0.72, 1.0, smoothstep( 0.02, 0.4, depth ) );
          #endif
          gl_FragColor = vec4( c, al );
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.group.add(this.mesh);

    if (surf) {
      // יריעת הגל: עמודות צפופות סביב הקצף, שורות לאורך החתך
      const as = [];
      for (let a = A_LO - 0.6; a < -16; a += 1.9) as.push(a);
      for (let a = -16; a < 16; a += 0.42) as.push(a);
      for (let a = 16; a < A_HI + 0.6; a += 1.3 + (a - 16) * 0.018) as.push(a);
      as.push(A_HI + 0.8);
      const vs = [];
      for (let v = 0; v < 3; v += 0.34) vs.push(v);
      for (let v = 3; v < 12.01; v += 0.155) vs.push(v);
      vs.push(12.35, 12.7, 13);
      const P = [];
      for (const v of vs) for (const a of as) P.push(a, v, 0);
      const I = [];
      const w = as.length;
      for (let j = 0; j < vs.length - 1; j++)
        for (let i = 0; i < w - 1; i++) {
          const a = j * w + i;
          I.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
        }
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      sg.setIndex(I);
      this.sheetMat = new THREE.ShaderMaterial({
        ...common,
        transparent: false,
        vertexShader: /* glsl */ `
          uniform float uTime; varying vec3 vW; varying vec3 vN; varying vec3 vRay; varying vec4 vF; varying vec3 vS;
          ${ripGLSL}
          ${swellGLSL}
          ${waveGLSL}
          float h2( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
          float vn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h2( i ), h2( i + vec2( 1, 0 ) ), f.x ), mix( h2( i + vec2( 0, 1 ) ), h2( i + 1.0 ), f.x ), f.y ); }
          vec3 at( float an, float v, out float st, out float arc ) {
            float hs = uWave.w / 2.2; st = wStage( an ); vec3 p = wProf( v, st ); float x = uWave.x + uWave.z * an * hs; float z = uWave.y - p.x * uWave.w * ${WX.toFixed(2)};
            float k = uWave2.x; arc = uWave.y - p.z * uWave.w * ${WX.toFixed(2)};
            float edge = smoothstep( ${A_LO.toFixed(1)}, ${(A_LO + 10).toFixed(1)}, an ) * ( 1.0 - smoothstep( ${(A_HI - 10).toFixed(1)}, ${A_HI.toFixed(1)}, an ) ) * smoothstep( 0.0, 2.4, v ) * ( 1.0 - smoothstep( 11.6, 12.8, v ) );
            float y = p.y * uWave.w * wEnv( an ) * k;
            // ערבול הקצף
            float tb = smoothstep( 3.9, 4.8, st ) * smoothstep( 2.0, 4.0, v ) * ( 1.0 - smoothstep( 10.6, 11.8, v ) ) * k;
            y += tb * ( vn( vec2( x * 1.25, z * 1.25 + uTime * 3.2 ) ) + 0.5 * vn( vec2( x * 2.9 + uTime, z * 2.7 ) ) - 0.55 ) * 0.46 * uWave.w * 0.45 * wEnv( an );
            z -= tb * ( vn( vec2( x * 1.6, uTime * 1.6 ) ) - 0.5 ) * 0.7;
            y += rip( vec2( x, z ), uTime ) * mix( 1.0, 0.8, edge ) + swell( vec2( x, z ), uTime ).x * ( 1.0 - edge );
            return vec3( x, y, z );
          }
          void main() {
            float an = position.x, v = position.y; float st, arc, s2, a2; vec3 p = at( an, v, st, arc );
            vec3 px = at( an + 0.32, v, s2, a2 ) - at( an - 0.32, v, s2, a2 ); vec3 pv = at( an, min( v + 0.11, 13.0 ), s2, a2 ) - at( an, max( v - 0.11, 0.0 ), s2, a2 );
            vN = normalize( cross( px, pv ) * uWave.z ); vW = p; vS = vec3( an, v, st );
            float blend = smoothstep( 1.0, 4.0, v ); vF = vec4( 0.0, clamp( p.y / uWave.w, 0.0, 1.2 ), p.x, mix( p.z, arc, blend ) );
            vRay = p - cameraPosition; gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
          }`,
        fragmentShader: /* glsl */ `
          ${WATER_FRAG}
          uniform sampler2D tDepth; uniform vec4 uWave; uniform vec4 uWave2; varying vec3 vS;
          void main() {
            float an = vS.x, v = vS.y, st = vS.z; vec3 N = normalize( vN );
            // כיוון הנורמל לפי הצד שפונה למצלמה
            vec3 gN = cross( dFdx( vW ), dFdy( vW ) ); if ( dot( gN, vRay ) > 0.0 ) gN = - gN; if ( dot( N, gN ) < 0.0 ) N = - N;
            float k = uWave2.x; vec2 fl = vF.zw; vec4 fx = texture2D( tFoam, vec2( fl.x * 0.085, fl.y * 0.03 ) );
            // קצף: גלגול, שפת הגל, אזור הפגיעה ושובל
            float roll = smoothstep( 3.7, 4.5, st ) * smoothstep( 3.2, 4.6, v ) * ( 1.0 - smoothstep( 11.7, 12.5, v ) );
            float lip = smoothstep( 1.55, 2.6, st ) * ( 1.0 - smoothstep( 4.0, 5.0, st ) ) * smoothstep( 5.1, 6.4, v ) * ( 1.0 - smoothstep( 7.2, 8.1, v ) );
            float imp = smoothstep( 2.9, 3.9, st ) * smoothstep( 10.4, 11.3, v ) * ( 1.0 - smoothstep( 11.9, 12.7, v ) );
            float trail = smoothstep( 3.2, 4.4, st ) * ( 1.0 - smoothstep( 3.0, 4.4, v ) ) * smoothstep( 0.4, 2.0, v ) * ( 1.0 - 0.55 * smoothstep( 20.0, 70.0, - an ) );
            float streak = ( 1.0 - smoothstep( 3.0, 4.0, st ) ) * smoothstep( 8.2, 10.0, v ) * ( 1.0 - smoothstep( 11.6, 13.0, v ) ) * 0.30 * smoothstep( 0.42, 0.7, fx.a );
            float foam = ( roll * 1.35 + lip * ( 0.62 + 0.4 * fx.a ) + imp * 1.1 + trail * 0.72 + streak ) * k;
            float thin = smoothstep( 0.35, 1.0, vF.y ) * ( 0.65 + 0.5 * smoothstep( 1.0, 3.0, st ) );
            float depth = 30.0;
            #ifdef BED
              vec2 buv = ( vW.xz - uBedR.xy ) / uBedR.zw; if ( buv.x > 0.0 && buv.x < 1.0 && buv.y > 0.0 && buv.y < 1.0 ) depth = max( vW.y - texture2D( tDepth, buv ).r, 0.4 ) + thin * 6.0;
            #endif
            float al; vec3 c = shadeWater( vW, N, fl, foam, thin * k, depth, al );
            gl_FragColor = vec4( c, 1.0 );
          }`,
      });
      this.sheet = new THREE.Mesh(sg, this.sheetMat);
      this.sheet.frustumCulled = false;
      this.sheet.renderOrder = 4;
      this.sheet.visible = false;
      this.group.add(this.sheet);
    }
  }

  // חיבור מפת שובלים של סירות (או ניתוק שלה)
  setWake(tex, rect = null) {
    this.u.tWake.value = tex;
    if (rect) this.u.uWakeR.value = rect;
    if (tex) this.mat.defines.WAKE = 1;
    else delete this.mat.defines.WAKE;
    this.mat.needsUpdate = true;
  }

  // גובה המים בנקודה, לצפים, לקיאק ולשחיינים
  height(x, z, t = this.u.uTime.value) {
    let h = ripple(x, z, t);
    if (this.wave) h += swellHeight(x, z, t);
    return this.level + h;
  }

  update(dt, focus) {
    this.u.uTime.value += dt;
    this.u.uC.value.set(focus.x, this.level, focus.z);
    if (this.wave) {
      const w = this.wave;
      w.update(dt);
      const vis = w.on && w.power > 0.002;
      this.sheet.visible = vis;
      this.u.uWave.value.set(w.x, w.z, w.dir, w.H);
      this.u.uWave2.value.x = vis ? w.power : 0;
      if (w.fading && w.power <= 0) w.on = w.fading = false;
    }
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.sheet?.geometry.dispose();
    this.sheetMat?.dispose();
    this.bedTex?.dispose();
    this.u.tProf.value?.dispose();
  }
}
export { WATER_FRAG };
