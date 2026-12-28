// מעבדת טקסטורות: כל החומרים נאפים בכרטיס המסך מקוד רעש שחוזר על עצמו בלי תפרים.
import * as THREE from '../../vendor/three.min.js';
import { FullScreen, pass } from './post.js';

const LIB = /* glsl */ `
  varying vec2 vUv;
  float h21( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
  vec2 h22( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.xx + q.yz ) * q.zy ); }
  vec2 gr( vec2 c, vec2 per ) { float a = h21( mod( c, per ) + 0.5 ) * 6.2831853; return vec2( cos( a ), sin( a ) ); }
  float gn( vec2 p, vec2 per ) {
    vec2 i = floor( p ), f = fract( p ), u = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 );
    return mix( mix( dot( gr( i, per ), f ), dot( gr( i + vec2( 1, 0 ), per ), f - vec2( 1, 0 ) ), u.x ),
      mix( dot( gr( i + vec2( 0, 1 ), per ), f - vec2( 0, 1 ) ), dot( gr( i + 1.0, per ), f - 1.0 ), u.x ), u.y ) * 1.42;
  }
  float fbm( vec2 uv, vec2 per, int oct ) {
    float s = 0.0, a = 0.5;
    for ( int i = 0; i < 7; i ++ ) { if ( i >= oct ) break; s += a * gn( uv * per + float( i ) * 7.0, per ); per *= 2.0; a *= 0.5; }
    return s;
  }
  float ridge( vec2 uv, vec2 per, int oct ) {
    float s = 0.0, a = 0.5;
    for ( int i = 0; i < 7; i ++ ) { if ( i >= oct ) break; float n = 1.0 - abs( gn( uv * per + float( i ) * 7.0, per ) ); s += a * n * n; per *= 2.0; a *= 0.5; }
    return s;
  }
  vec3 wor( vec2 p, vec2 per ) {
    vec2 i = floor( p ), f = fract( p ); float a = 9.0, b = 9.0, id = 0.0;
    for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) {
      vec2 g = vec2( float( x ), float( y ) ); vec2 c = mod( i + g, per ); vec2 o = h22( c + 3.7 );
      float d = length( g + o - f );
      if ( d < a ) { b = a; a = d; id = h21( c + 11.0 ); } else if ( d < b ) b = d;
    }
    return vec3( a, b, id );
  }
  struct S { vec3 c; float h; float r; float ao; };
  S surf( vec2 uv );`;

// כל חומר: צבע, גובה, חספוס, הצללה. bump: עומק ביחס לרוחב האריח
const DEFS = {
  sand: { bump: 0.020, src: `
    S surf( vec2 uv ) { S s;
      float rp = uv.y * 13.0 + 1.6 * fbm( uv, vec2( 3.0 ), 3 );
      float w = abs( fract( rp ) * 2.0 - 1.0 ); w = smoothstep( 0.0, 1.0, w );
      float m = smoothstep( -0.25, 0.3, fbm( uv + 0.3, vec2( 3.0 ), 3 ) );
      float g = h21( floor( uv * 512.0 ) ), g2 = h21( floor( uv * 256.0 ) + 9.0 );
      float dip = fbm( uv, vec2( 6.0 ), 4 );
      s.h = w * 0.26 * m + dip * 0.65 + ( g - 0.5 ) * 0.045 + ( g2 - 0.5 ) * 0.04;
      s.c = mix( vec3( 0.60, 0.455, 0.29 ), vec3( 0.74, 0.60, 0.42 ), 0.5 + dip * 0.8 + ( w - 0.5 ) * 0.25 * m );
      s.c *= 0.86 + 0.26 * g; s.c = mix( s.c, vec3( 0.32, 0.25, 0.19 ), step( 0.975, g2 ) * 0.45 ); s.c = mix( s.c, vec3( 0.9, 0.84, 0.74 ), step( 0.985, g ) * 0.5 );
      s.r = 0.93; s.ao = 0.8 + 0.2 * w; return s; }` },
  grass: { bump: 0.045, src: `
    S surf( vec2 uv ) { S s; float h = 0.0; vec3 c = vec3( 0.0 ); float best = -1.0;
      for ( int k = 0; k < 3; k ++ ) {
        float per = 26.0 + float( k ) * 11.0; vec2 p = uv * per + float( k ) * 3.3; vec2 i = floor( p ), f = fract( p );
        for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) {
          vec2 g = vec2( float( x ), float( y ) ); vec2 cc = mod( i + g, per ); vec2 o = h22( cc + float( k ) * 17.0 );
          float a = h21( cc + 5.0 + float( k ) ) * 6.283; vec2 d = g + o - f; vec2 q = vec2( dot( d, vec2( cos( a ), sin( a ) ) ), dot( d, vec2( - sin( a ), cos( a ) ) ) );
          float l = 1.0 - smoothstep( 0.0, 1.0, length( q * vec2( 1.05, 6.5 ) ) );
          float hh = l * ( 0.55 + 0.45 * h21( cc + 9.0 ) ) + float( k ) * 0.05;
          if ( l > 0.02 && hh > best ) { best = hh; h = hh; float v = h21( cc + 21.0 ); c = mix( vec3( 0.105, 0.175, 0.035 ), vec3( 0.27, 0.37, 0.09 ), v ); c = mix( c, vec3( 0.42, 0.39, 0.17 ), step( 0.93, v ) * 0.7 ); c *= 0.55 + 0.75 * l; }
        } }
      if ( best < 0.0 ) c = vec3( 0.065, 0.085, 0.028 );
      float m = fbm( uv, vec2( 4.0 ), 4 );
      s.c = c * ( 1.0 + m * 0.5 ); s.h = h * 0.9; s.r = 0.88; s.ao = 0.45 + 0.55 * clamp( h * 1.3, 0.0, 1.0 ); return s; }` },
  rock: { bump: 0.11, src: `
    S surf( vec2 uv ) { S s;
      vec2 w = vec2( fbm( uv, vec2( 4.0 ), 4 ), fbm( uv + 0.37, vec2( 4.0 ), 4 ) ) * 0.12;
      float r = ridge( uv + w, vec2( 4.0 ), 6 ); float n = fbm( uv, vec2( 8.0 ), 6 );
      vec3 c = wor( ( uv + w ) * 7.0, vec2( 7.0 ) ); float cr = smoothstep( 0.0, 0.09, c.y - c.x );
      vec3 c2 = wor( ( uv + w * 0.6 ) * 19.0, vec2( 19.0 ) ); float cr2 = smoothstep( 0.0, 0.12, c2.y - c2.x );
      s.h = r * 0.55 + n * 0.45 + c.z * 0.34 + c2.z * 0.12 - ( 1.0 - cr ) * 0.32 - ( 1.0 - cr2 ) * 0.09;
      s.c = mix( vec3( 0.19, 0.175, 0.16 ), vec3( 0.44, 0.415, 0.38 ), clamp( 0.45 + n * 0.8 + c.z * 0.25, 0.0, 1.0 ) );
      s.c = mix( s.c, vec3( 0.36, 0.29, 0.2 ), smoothstep( 0.1, 0.5, fbm( uv + 0.7, vec2( 3.0 ), 4 ) ) * 0.4 );
      s.c *= 0.6 + 0.4 * cr; s.r = 0.86 + 0.1 * n; s.ao = 0.5 + 0.5 * cr * ( 0.6 + 0.4 * cr2 ); return s; }` },
  snow: { bump: 0.02, src: `
    S surf( vec2 uv ) { S s;
      float a = fbm( uv, vec2( 5.0 ), 5 ), b = fbm( uv + 0.41, vec2( 24.0 ), 4 ); float g = h21( floor( uv * 512.0 ) );
      float wr = 1.0 - abs( gn( vec2( uv.x * 7.0 + a * 2.2, uv.y * 3.0 ) , vec2( 7.0, 3.0 ) ) );
      s.h = a * 0.7 + b * 0.22 + wr * wr * 0.16 + ( g - 0.5 ) * 0.05;
      s.c = vec3( 0.86, 0.895, 0.94 ) * ( 0.965 + 0.05 * a ) + ( g - 0.5 ) * 0.02;
      s.r = 0.62 + 0.25 * g; s.ao = 0.9 + 0.1 * clamp( a + 0.5, 0.0, 1.0 ); return s; }` },
  dirt: { bump: 0.05, src: `
    S surf( vec2 uv ) { S s;
      float n = fbm( uv, vec2( 6.0 ), 6 ); vec3 p = wor( uv * 26.0, vec2( 26.0 ) ); vec3 p2 = wor( uv * 58.0, vec2( 58.0 ) );
      float st = smoothstep( 0.34, 0.12, p.x ) * step( 0.62, p.z ), st2 = smoothstep( 0.36, 0.12, p2.x ) * step( 0.7, p2.z );
      s.h = n * 0.65 + st * 0.42 + st2 * 0.2;
      s.c = mix( vec3( 0.155, 0.10, 0.062 ), vec3( 0.33, 0.232, 0.15 ), clamp( 0.5 + n, 0.0, 1.0 ) );
      s.c = mix( s.c, vec3( 0.40, 0.36, 0.31 ) * ( 0.7 + 0.5 * p.z ), st ); s.c = mix( s.c, vec3( 0.38, 0.33, 0.27 ), st2 * 0.8 );
      s.r = 0.95; s.ao = 0.75 + 0.25 * clamp( 0.5 + n + st, 0.0, 1.0 ); return s; }` },
  asphalt: { bump: 0.0055, src: `
    S surf( vec2 uv ) { S s;
      vec3 p = wor( uv * 170.0, vec2( 170.0 ) ); float n = fbm( uv, vec2( 4.0 ), 5 );
      float ck = ridge( uv + 0.06 * vec2( n ), vec2( 3.0 ), 5 ); ck = smoothstep( 0.93, 0.985, ck );
      float st = smoothstep( 0.55, 0.15, p.x );
      s.h = st * 0.5 - ck * 1.2 + n * 0.3; s.c = mix( vec3( 0.075, 0.077, 0.082 ), vec3( 0.21, 0.21, 0.215 ), st * p.z ) * ( 1.0 + n * 0.35 );
      s.c *= 1.0 - ck * 0.6; s.r = 0.88 - 0.08 * st; s.ao = 0.8 + 0.2 * st; return s; }` },
  concrete: { bump: 0.007, src: `
    S surf( vec2 uv ) { S s;
      float n = fbm( uv, vec2( 3.0 ), 6 ), f = fbm( uv + 0.2, vec2( 40.0 ), 3 ); vec3 p = wor( uv * 62.0, vec2( 62.0 ) );
      float pit = smoothstep( 0.12, 0.04, p.x ) * step( 0.9, p.z );
      float sc = smoothstep( 0.93, 0.99, 1.0 - abs( gn( vec2( uv.x * 3.0 + n, uv.y * 14.0 ), vec2( 3.0, 14.0 ) ) ) ) * smoothstep( 0.0, 0.4, n );
      s.h = n * 0.35 + f * 0.25 - pit * 1.2 - sc * 0.15;
      s.c = mix( vec3( 0.36, 0.352, 0.335 ), vec3( 0.55, 0.54, 0.515 ), clamp( 0.5 + n * 0.95 + f * 0.12, 0.0, 1.0 ) ); s.c *= 1.0 - pit * 0.45; s.c = mix( s.c, vec3( 0.2 ), sc * 0.28 );
      s.r = 0.74 + 0.16 * f - 0.1 * n; s.ao = 1.0 - pit * 0.5; return s; }` },
  wood: { bump: 0.02, src: `
    S surf( vec2 uv ) { S s; float N = 6.0; float px = uv.x * N; float id = floor( px ); float fx = fract( px ); float r = h21( vec2( id, 3.0 ) );
      float y = uv.y + r; float jy = fract( y * 1.0 + r * 7.0 ); float gap = smoothstep( 0.0, 0.025, fx ) * smoothstep( 1.0, 0.975, fx ) * smoothstep( 0.0, 0.004, jy ) * smoothstep( 1.0, 0.996, jy );
      float g = fbm( vec2( uv.x, uv.y ) + vec2( 0.0, r ), vec2( 48.0, 3.0 ), 4 ); float rg = sin( ( uv.x * 60.0 + 3.0 * fbm( uv + r, vec2( 6.0, 2.0 ), 3 ) ) * 6.2831 ) * 0.5 + 0.5;
      s.c = mix( vec3( 0.235, 0.145, 0.08 ), vec3( 0.47, 0.325, 0.2 ), clamp( 0.5 + g * 0.9 + ( rg - 0.5 ) * 0.24, 0.0, 1.0 ) ) * ( 0.78 + 0.42 * h21( vec2( id, 8.0 ) ) ); s.c *= 0.25 + 0.75 * gap;
      s.h = gap * 0.8 + g * 0.3 + rg * 0.05; s.r = 0.72 + 0.15 * g; s.ao = 0.35 + 0.65 * gap; return s; }` },
  bark: { bump: 0.12, src: `
    S surf( vec2 uv ) { S s;
      vec2 w = vec2( fbm( uv, vec2( 5.0, 3.0 ), 4 ) * 0.10, 0.0 ); vec3 c = wor( ( uv + w ) * vec2( 9.0, 3.0 ), vec2( 9.0, 3.0 ) ); float cr = smoothstep( 0.0, 0.26, c.y - c.x );
      float n = fbm( uv, vec2( 22.0, 6.0 ), 5 ); s.h = cr * 0.8 + n * 0.4;
      s.c = mix( vec3( 0.06, 0.043, 0.032 ), vec3( 0.235, 0.18, 0.135 ), clamp( cr * 0.75 + n * 0.7 + c.z * 0.15, 0.0, 1.0 ) ); s.r = 0.94; s.ao = 0.35 + 0.65 * cr; return s; }` },
  tartan: { bump: 0.012, src: `
    S surf( vec2 uv ) { S s; vec3 p = wor( uv * 80.0, vec2( 80.0 ) ); float n = fbm( uv, vec2( 4.0 ), 5 );
      float st = smoothstep( 0.6, 0.15, p.x ); s.h = st * 0.7 + n * 0.25; s.c = vec3( 0.50, 0.085, 0.045 ) * ( 0.82 + 0.3 * p.z * st + n * 0.28 ); s.r = 0.86; s.ao = 0.75 + 0.25 * st; return s; }` },
  fabric: { bump: 0.05, src: `
    S surf( vec2 uv ) { S s; vec2 p = uv * 48.0; vec2 i = floor( p ), f = fract( p ) - 0.5; float ck = mod( i.x + i.y, 2.0 );
      float a = ck > 0.5 ? cos( f.x * 3.1416 ) * ( 0.8 + 0.2 * cos( f.y * 6.283 ) ) : cos( f.y * 3.1416 ) * ( 0.8 + 0.2 * cos( f.x * 6.283 ) );
      float n = fbm( uv, vec2( 6.0 ), 4 ); s.h = a * 0.5 + n * 0.2; s.c = vec3( 0.86 + 0.14 * a ) * ( 1.0 + n * 0.08 ); s.r = 0.9; s.ao = 0.8 + 0.2 * a; return s; }` },
  leafy: { bump: 0.07, src: `
    S surf( vec2 uv ) { S s; float n = fbm( uv, vec2( 5.0 ), 5 ); vec3 a = wor( uv * 30.0, vec2( 30.0 ) ), b = wor( uv * 47.0 + 0.5, vec2( 47.0 ) );
      float l = smoothstep( 0.5, 0.1, a.x ), l2 = smoothstep( 0.45, 0.1, b.x ); s.h = max( l * a.z, l2 * b.z * 0.8 ) + n * 0.3;
      vec3 needles = mix( vec3( 0.14, 0.088, 0.045 ), vec3( 0.31, 0.20, 0.095 ), a.z ); vec3 moss = mix( vec3( 0.075, 0.105, 0.03 ), vec3( 0.17, 0.21, 0.065 ), b.z );
      s.c = mix( needles, moss, smoothstep( -0.05, 0.25, n ) ) * ( 0.6 + 0.6 * max( l, l2 ) ); s.r = 0.95; s.ao = 0.6 + 0.4 * max( l, l2 ); return s; }` },
};

// גודל אריח במטרים
export const TILE = { sand: 2.6, grass: 1.7, rock: 5, snow: 4.5, dirt: 2.4, asphalt: 2.6, concrete: 3.2, wood: 1.05, bark: 1.1, tartan: 1.5, fabric: 0.16, leafy: 2.2 };

const MAP_F = `${LIB} SRC void main() { S s = surf( vUv ); gl_FragColor = vec4( max( s.c, 0.0 ), 1.0 ); }`;
const NRM_F = `${LIB} SRC uniform float uE; uniform float uB;
  void main() { S s = surf( vUv ); float x = surf( vUv + vec2( uE, 0.0 ) ).h - surf( vUv - vec2( uE, 0.0 ) ).h, y = surf( vUv + vec2( 0.0, uE ) ).h - surf( vUv - vec2( 0.0, uE ) ).h;
    vec3 n = normalize( vec3( - x * uB / ( 2.0 * uE ), - y * uB / ( 2.0 * uE ), 1.0 ) ); gl_FragColor = vec4( n * 0.5 + 0.5, clamp( s.h * 0.5 + 0.5, 0.0, 1.0 ) ); }`;
const ORM_F = `${LIB} SRC void main() { S s = surf( vUv ); gl_FragColor = vec4( s.ao, clamp( s.r, 0.04, 1.0 ), 0.0, 1.0 ); }`;

// גלי מים: סכום גלים עם וקטורי גל שלמים, ולכן בלי תפר
const WAVES_F = /* glsl */ `
  varying vec2 vUv; uniform vec4 uW[48];
  void main() { vec2 g = vec2( 0.0 ); float h = 0.0;
    for ( int i = 0; i < 48; i ++ ) { float a = dot( vUv, uW[i].xy ) * 6.2831853 + uW[i].w; float s = sin( a ), c = cos( a ); float e = exp( s - 1.0 ); h += uW[i].z * e; g += uW[i].xy * uW[i].z * e * c; }
    vec3 n = normalize( vec3( - g * 0.42, 1.0 ) ); gl_FragColor = vec4( n * 0.5 + 0.5, clamp( h * 0.55, 0.0, 1.0 ) ); }`;
const FOAM_F = `${LIB} S surf( vec2 uv ) { S s; return s; }
  void main() { vec2 w = 0.05 * vec2( fbm( vUv, vec2( 6.0 ), 4 ), fbm( vUv + 0.5, vec2( 6.0 ), 4 ) );
    vec3 a = wor( ( vUv + w ) * 9.0, vec2( 9.0 ) ), b = wor( ( vUv + w * 0.7 ) * 23.0, vec2( 23.0 ) ), c = wor( vUv * 70.0, vec2( 70.0 ) );
    float web = 1.0 - smoothstep( 0.02, 0.20, a.y - a.x ); float web2 = 1.0 - smoothstep( 0.0, 0.22, b.y - b.x );
    float n = fbm( vUv, vec2( 5.0 ), 6 ); float bub = 1.0 - smoothstep( 0.1, 0.55, c.x );
    float net = clamp( web * 0.85 + web2 * 0.5 * smoothstep( -0.2, 0.3, n ), 0.0, 1.0 );
    float solid = clamp( 0.62 + n * 0.9 + bub * 0.25, 0.0, 1.0 );
    gl_FragColor = vec4( net, solid, bub, clamp( n + 0.5, 0.0, 1.0 ) ); }`;
const NOISE_F = `${LIB} S surf( vec2 uv ) { S s; return s; }
  void main() { gl_FragColor = vec4( fbm( vUv, vec2( 4.0 ), 6 ), fbm( vUv + 0.3, vec2( 9.0 ), 5 ), ridge( vUv, vec2( 5.0 ), 5 ) - 0.5, fbm( vUv + 0.7, vec2( 32.0 ), 3 ) ) * 0.5 + 0.5; }`;

export class TextureLab {
  constructor(renderer) {
    this.r = renderer;
    this.fs = new FullScreen();
    this.cache = new Map();
    this.size = 512;
    this.aniso = 4;
  }

  _rt(size, srgb = false) {
    const t = new THREE.WebGLRenderTarget(size, size, {
      type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, depthBuffer: false,
      colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace, anisotropy: this.aniso,
    });
    return t;
  }

  _draw(frag, uniforms, size, srgb) {
    const t = this._rt(size, srgb);
    const m = pass(frag, uniforms);
    this.fs.render(this.r, m, t);
    this.r.setRenderTarget(null);
    m.dispose();
    return t.texture;
  }

  // { map, normalMap, ormMap }
  get(name) {
    if (this.cache.has(name)) return this.cache.get(name);
    let out;
    if (name === 'waves') {
      const w = [];
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
      for (let i = 0; i < 48; i++) {
        const k = 2 + Math.pow(i / 48, 1.35) * 30;
        const a = (rnd() - 0.5) * 2.6 + 0.4;
        const x = Math.round(Math.cos(a) * k);
        const y = Math.round(Math.sin(a) * k);
        w.push(new THREE.Vector4(x, y, 0.34 / Math.max(1.5, Math.hypot(x, y)), rnd() * 6.283));
      }
      out = this._draw(WAVES_F, { uW: { value: w } }, 512, false);
    } else if (name === 'foam') out = this._draw(FOAM_F, {}, 512, false);
    else if (name === 'noise') out = this._draw(NOISE_F, {}, 256, false);
    else {
      const d = DEFS[name];
      const sub = (f) => f.replace('SRC', d.src);
      out = {
        map: this._draw(sub(MAP_F), {}, this.size, true),
        normalMap: this._draw(sub(NRM_F), { uE: { value: 1 / this.size }, uB: { value: d.bump } }, this.size, false),
        ormMap: this._draw(sub(ORM_F), {}, this.size / 2, false),
      };
      const k = 1 / (TILE[name] ?? 2);
      for (const t of Object.values(out)) t.repeat.set(k, k);
    }
    this.cache.set(name, out);
    return out;
  }

  // חומר סטנדרטי מוכן. קואורדינטות ה-UV של הגאומטריה הן במטרים, וכל טקסטורה יודעת את גודל האריח שלה
  material(name, props = {}) {
    const t = this.get(name);
    return new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.ormMap, aoMap: t.ormMap, roughness: 1, metalness: 0, ...props });
  }
}
