// בריכת שחייה: אגן אריחים עם שבירת אור, פני מים שמחזירים את השמיים, שובלי שחיינים וחבלי מסלולים.
import * as THREE from '../../vendor/three.min.js';
import { ATM, ATMOS_GLSL } from '../core/atmos.js';
import { INK } from './props.js';

const f = (v, d = 3) => Number(v).toFixed(d);

// גובה הגלים ושיפוע. משותף לפני המים ולאגן (עיוות האריחים)
const waves = (P) => /* glsl */ `
  uniform float uPT; uniform vec4 uSw[ ${P.lanes} ];
  float wakeH( vec2 p ) {
    int li = clamp( int( floor( ( p.y - ${f(P.z0)} ) / ${f(P.lw)} ) ), 0, ${P.lanes - 1} );
    vec4 s = uSw[ li ]; if ( s.w < 0.01 ) return 0.0;
    float lat = p.y - ( ${f(P.z0)} + ( float( li ) + 0.5 ) * ${f(P.lw)} );
    float a = ( s.x - p.x ) * s.y; // מאחורי השחיין חיובי
    float e = smoothstep( 1.25, 0.95, abs( lat ) );
    float bow = exp( - ( ( a + 0.86 ) * ( a + 0.86 ) * 7.0 + lat * lat * 9.0 ) ) * 0.06 - exp( - ( ( a + 0.35 ) * ( a + 0.35 ) * 6.0 + lat * lat * 16.0 ) ) * 0.045;
    float v = sin( a * 2.9 + abs( lat ) * 4.6 - uPT * 1.2 ) * smoothstep( -0.8, 0.6, a ) * exp( - max( a, 0.0 ) * 0.16 ) * 0.032;
    return ( bow + v ) * s.w * e;
  }
  vec2 poolSlope( vec2 p ) {
    float t = uPT; vec2 g = vec2( 0.0 );
    g += vec2( 0.94, 0.34 ) * cos( dot( p, vec2( 0.94, 0.34 ) ) * 3.1 + t * 1.9 ) * 0.020;
    g += vec2( -0.42, 0.91 ) * cos( dot( p, vec2( -0.42, 0.91 ) ) * 4.3 + t * 2.3 + 1.0 ) * 0.022;
    g += vec2( 0.71, -0.71 ) * cos( dot( p, vec2( 0.71, -0.71 ) ) * 6.7 + t * 2.9 + 2.6 ) * 0.020;
    g += vec2( -0.98, -0.2 ) * cos( dot( p, vec2( -0.98, -0.2 ) ) * 10.3 + t * 3.7 + 0.4 ) * 0.016;
    g += vec2( 0.26, 0.97 ) * cos( dot( p, vec2( 0.26, 0.97 ) ) * 15.1 + t * 4.4 ) * 0.012;
    float h = wakeH( p ); const float e = 0.03;
    g += vec2( wakeH( p + vec2( e, 0.0 ) ) - h, wakeH( p + vec2( 0.0, e ) ) - h ) / e;
    return g;
  }`;

export class Pool {
  constructor(engine, P, tile) {
    this.P = P;
    this.e = engine;
    this.group = new THREE.Group();
    this.sw = Array.from({ length: P.lanes }, () => new THREE.Vector4(0, 1, 0, 0));
    this.t = { value: 0 };
    this._basin(tile);
    this._surface();
    this._ropes();
  }

  _basin(tile) {
    const P = this.P;
    const m = tile('#d8f0f2', '#a9d3d8', 0.25);
    m.roughness = 0.5;
    const base = m.onBeforeCompile;
    m.onBeforeCompile = (s) => {
      base(s);
      s.uniforms.uPT = this.t;
      s.uniforms.uSw = { value: this.sw };
      s.vertexShader = s.vertexShader.replace('varying vec2 vTu;', 'varying vec2 vTu; varying vec3 vPw;').replace('vTu = uv;', 'vTu = uv; vPw = position;');
      s.fragmentShader = s.fragmentShader.replace('varying vec2 vTu;', `varying vec2 vTu; varying vec3 vPw;
        ${waves(P)}
        float cs( vec2 p, float t ) { // קאוסטיקה
          mat2 r = mat2( 0.8, 0.6, -0.6, 0.8 ); float v = 0.0;
          vec2 q = p * 1.5; float w = 1.0;
          for ( int i = 0; i < 3; i ++ ) { q = r * q + 1.7; vec2 o = q + 0.55 * sin( q.yx * 1.7 + t * vec2( 1.1, 0.9 ) + float( i ) * 2.0 ); v += w * ( 1.0 - abs( sin( o.x ) * cos( o.y ) + 0.35 * sin( o.x * 1.9 + o.y * 1.4 - t ) ) ); w *= 0.72; q *= 1.28; }
          return pow( clamp( v / 2.1, 0.0, 1.0 ), 7.0 ); }`)
        .replace('vec2 tp = vTu /', `vec2 rfo = vec2( 0.0 ); float dUnder = max( ${f(P.y)} - vPw.y, 0.0 );
          if ( cameraPosition.y > ${f(P.y)} ) { // הקרן נשברת בפני המים, ולכן האריחים מתנועעים עם הגלים
            vec3 ry = vPw - cameraPosition; float k = ( ${f(P.y)} - cameraPosition.y ) / min( ry.y, -0.001 );
            vec2 sp = cameraPosition.xz + ry.xz * clamp( k, 0.0, 1.0 ); float ds = length( ry );
            rfo = - poolSlope( sp ) * dUnder * 0.55 * smoothstep( 60.0, 12.0, ds );
          }
          vec2 tp = ( vTu + rfo ) /`)
        .replace('uQ, max( tl.x, tl.y ) );', `uQ, max( tl.x, tl.y ) );
          vec3 Pw = vPw + vec3( rfo.x, 0.0, rfo.y );
          float lz = mod( Pw.z - ${f(P.z0)}, ${f(P.lw)} ) - ${f(P.lw / 2)};
          float fl = step( vPw.y, ${f(P.y - P.depth + 0.02)} );
          float la = max( fwidth( Pw.z ), 0.004 ), lx = max( fwidth( Pw.x ), 0.004 );
          float ex = min( Pw.x - ${f(P.x0)}, ${f(P.x1)} - Pw.x );
          float ml = fl * clamp( ( 0.125 - abs( lz ) ) / la + 0.5, 0.0, 1.0 ) * step( 2.0, ex );
          ml = max( ml, fl * clamp( ( 0.5 - abs( lz ) ) / la + 0.5, 0.0, 1.0 ) * clamp( ( 0.125 - abs( ex - 2.0 ) ) / lx + 0.5, 0.0, 1.0 ) );
          ml = max( ml, ( 1.0 - fl ) * step( min( vPw.x - ${f(P.x0)}, ${f(P.x1)} - vPw.x ), 0.05 ) * ( clamp( ( 0.125 - abs( lz ) ) / la + 0.5, 0.0, 1.0 ) * step( vPw.y, -0.3 ) ) );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.03, 0.12, 0.22 ), ml * 0.94 );
          float dp = clamp( dUnder / ${f(P.depth)}, 0.0, 1.0 );
          float ca = cs( Pw.xz + vPw.y * vec2( 0.6, 0.35 ), uPT * 0.9 );
          diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.42, 0.8, 0.9 ) * ( 0.72 + 1.5 * ca ), smoothstep( 0.0, 0.06, dp ) );`);
    };
    m.customProgramCacheKey = () => 'basin2';
    const pos = [];
    const nor = [];
    const uv = [];
    const idx = [];
    const quad = (pts, n, uvf) => {
      const k = pos.length / 3;
      for (const p of pts) {
        pos.push(...p);
        nor.push(...n);
        uv.push(...uvf(p));
      }
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    };
    const y0 = P.y - P.depth;
    const y1 = y0 + P.depth + 0.14;
    const { x0, x1, z0, z1 } = P;
    quad([[x0, y0, z0], [x0, y0, z1], [x1, y0, z1], [x1, y0, z0]], [0, 1, 0], (p) => [p[0], p[2]]);
    quad([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], [1, 0, 0], (p) => [p[2], p[1]]);
    quad([[x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [x1, y0, z0]], [-1, 0, 0], (p) => [p[2], p[1]]);
    quad([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, 1], (p) => [p[0], p[1]]);
    quad([[x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1]], [0, 0, -1], (p) => [p[0], p[1]]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const me = new THREE.Mesh(geo, m);
    me.receiveShadow = true;
    this.group.add(me);
  }

  _surface() {
    const P = this.P;
    const e = this.e;
    const u = (this.u = {
      ...ATM, uPT: this.t, uSw: { value: this.sw }, tSky: { value: e.sky.tex.texture }, tFoam: { value: e.tex.get('foam') }, uSunCol: { value: new THREE.Color() },
    });
    const m = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
      vertexShader: `varying vec3 vW; void main() { vec4 w = modelMatrix * vec4( position, 1.0 ); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `precision highp float; varying vec3 vW; uniform sampler2D tSky, tFoam; uniform vec3 uSunCol;
        ${ATMOS_GLSL}
        ${waves(P)}
        vec3 skyAt( vec3 d, float lod ) { d.y = abs( d.y ); vec2 uv = vec2( atan( d.x, d.z ) / 6.2831853 + 0.5, sqrt( asin( clamp( d.y, 0.0, 1.0 ) ) / 1.5707963 ) ); return min( textureLod( tSky, uv, lod ).rgb, vec3( 5.0 ) ); }
        void main() {
          vec3 ray = vW - cameraPosition; float dist = length( ray ); vec3 V = - ray / dist;
          vec2 g = poolSlope( vW.xz ) * mix( 1.0, 0.45, smoothstep( 6.0, 45.0, dist ) );
          vec3 N = normalize( vec3( - g.x, 1.0, - g.y ) ); vec3 L = uAtmA.xyz;
          int li = clamp( int( floor( ( vW.z - ${f(P.z0)} ) / ${f(P.lw)} ) ), 0, ${P.lanes - 1} ); vec4 s = uSw[ li ];
          float lat = vW.z - ( ${f(P.z0)} + ( float( li ) + 0.5 ) * ${f(P.lw)} ); float a = ( s.x - vW.x ) * s.y;
          // קצף מאחורי הרגליים ולאורך הגוף
          float fo = s.z * smoothstep( 0.35, 0.8, a ) * exp( - max( a - 0.8, 0.0 ) * 0.42 ) * smoothstep( 0.30 + 0.11 * a, 0.08, abs( lat ) );
          fo += s.z * 0.55 * smoothstep( -1.0, -0.4, a ) * smoothstep( 1.1, 0.5, a ) * smoothstep( 0.42, 0.24, abs( lat ) );
          vec4 ft = texture2D( tFoam, vW.xz * 0.23 + g * 0.5 ), ft2 = texture2D( tFoam, vW.zx * 0.71 - g * 0.3 );
          float m = smoothstep( 1.0 - fo, 1.3 - fo * 0.8, max( ft.r, ft2.r * 0.8 ) * 0.55 + ( ft.g + ft2.g ) * 0.3 ) * step( 0.004, fo );
          float day = clamp( L.y * 3.0, 0.15, 1.0 );
          vec3 amb = skyAt( vec3( 0.0, 1.0, 0.0 ), 5.0 );
          if ( cameraPosition.y > ${f(P.y)} ) {
            float nv = max( dot( N, V ), 0.03 ); float F = 0.02 + 0.98 * pow( 1.0 - nv, 5.0 );
            vec3 R = reflect( - V, N ); R.y = max( abs( R.y ), 0.01 ); R = normalize( R );
            vec3 H = normalize( L + V ); float nh = max( dot( N, H ), 0.0 ); const float a2 = 0.0011; float dd = nh * nh * ( a2 - 1.0 ) + 1.0;
            float spec = min( a2 / ( 3.1416 * dd * dd ) * ( 0.02 + 0.98 * pow( 1.0 - max( dot( V, H ), 0.0 ), 5.0 ) ) * 0.25 / max( 0.12, nv ), 18.0 );
            float veil = mix( 0.10, 0.42, pow( 1.0 - nv, 2.0 ) ) * ( 1.0 - F );
            vec3 col = skyAt( R, 0.8 ) * F + uSunCol * spec + vec3( 0.03, 0.33, 0.40 ) * veil * ( amb * 0.8 + uSunCol * 0.12 * day );
            float al = 1.0 - ( 1.0 - F ) * ( 1.0 - veil );
            vec3 sw = mix( uSunCol, vec3( dot( uSunCol, vec3( 0.3, 0.5, 0.2 ) ) ), 0.7 ), aw = mix( amb, vec3( dot( amb, vec3( 0.3, 0.5, 0.2 ) ) ), 0.6 );
            vec3 fc = vec3( 0.93, 0.98, 1.0 ) * ( sw * 0.24 * ( 0.5 + 0.5 * ft.b + 0.4 * ft2.a ) * day + aw * 0.95 );
            col = mix( col, fc, m * 0.92 ); al = mix( al, 1.0, m * 0.92 );
            gl_FragColor = vec4( applyAtmos( col, ray ) * 1.0, al );
          } else {
            // מבט מלמטה: חלון סנל בכיוון למעלה, והחזרה פנימית מלאה בזוויות נמוכות
            float nv = abs( dot( N, V ) ); float win = smoothstep( 0.60, 0.72, nv );
            vec3 up = normalize( vec3( - V.x * 1.33 + g.x * 2.0, sqrt( max( 0.02, 1.0 - 1.77 * ( 1.0 - V.y * V.y ) ) ), - V.z * 1.33 + g.y * 2.0 ) );
            vec3 inn = vec3( 0.05, 0.42, 0.50 ) * ( amb * 0.8 + uSunCol * 0.10 * day ) * ( 0.75 + 5.0 * abs( g.x + g.y ) );
            vec3 col = mix( inn, skyAt( up, 1.0 ) * vec3( 0.8, 0.98, 1.0 ), win );
            col = mix( col, vec3( 0.72, 0.9, 0.94 ) * ( amb + uSunCol * 0.1 ), m * 0.7 );
            gl_FragColor = vec4( col, 1.0 );
          }
        }`,
    });
    const g = new THREE.PlaneGeometry(P.x1 - P.x0, P.z1 - P.z0);
    g.rotateX(-Math.PI / 2);
    const me = new THREE.Mesh(g, m);
    me.position.set((P.x0 + P.x1) / 2, P.y, (P.z0 + P.z1) / 2);
    me.renderOrder = 3;
    this.surface = me;
    this.group.add(me);
  }

  // חבלי מסלולים: טבעות צפות
  _ropes() {
    const P = this.P;
    const L = P.x1 - P.x0;
    const step = this.e.q.detail < 0.6 ? 0.2 : 0.125;
    const n = Math.floor((L - 0.5) / step);
    const g = new THREE.CylinderGeometry(0.052, 0.052, step * 0.74, 9, 1);
    g.rotateZ(Math.PI / 2);
    const m = new THREE.MeshStandardMaterial({ roughness: 0.38 });
    m.onBeforeCompile = (s) => {
      s.uniforms.uPT = this.t;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uPT;').replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec3 o = instanceMatrix[ 3 ].xyz; transformed.y += 0.014 * sin( o.x * 1.9 + uPT * 1.8 + o.z ) + 0.007 * sin( o.x * 5.3 - uPT * 2.9 ); transformed.z += 0.012 * sin( o.x * 0.9 + uPT * 0.8 + o.z * 2.0 ); }`);
    };
    m.customProgramCacheKey = () => 'rope';
    const im = new THREE.InstancedMesh(g, m, n * (P.lanes - 1));
    const o = new THREE.Matrix4();
    const cs = [INK.signal, INK.foam, '#17899a', INK.sun].map((c) => new THREE.Color(c));
    let k = 0;
    for (let i = 1; i < P.lanes; i++)
      for (let j = 0; j < n; j++) {
        const d = 0.25 + (j + 0.5) * step;
        o.makeTranslation(P.x0 + d, P.y + 0.018, P.z0 + i * P.lw);
        im.setMatrixAt(k, o);
        const end = Math.min(d, L - d) < 5;
        im.setColorAt(k++, end ? cs[0] : Math.floor(d / 1.25) % 2 ? cs[1] : i % 2 ? cs[2] : cs[3]);
      }
    im.castShadow = false;
    im.receiveShadow = true;
    im.frustumCulled = false;
    this.ropes = im;
    this.group.add(im);
  }

  // foam: קצף רגליים 0..1, wake: גל 0..1
  swimmer(lane, x, dir, foam, wake) {
    this.sw[lane].set(x, dir, foam, wake);
  }
  clear() {
    for (const s of this.sw) s.set(0, 1, 0, 0);
  }
  update(dt) {
    this.t.value += dt;
    const s = this.e.sun ?? this.e.sunLight;
    if (s) this.u.uSunCol.value.copy(s.color).multiplyScalar(s.intensity);
  }
}
