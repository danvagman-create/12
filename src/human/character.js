// דמות: רשת עם עור, חומר עם לוח צבעים, ומיזוג חלק בין תנוחות.
import * as THREE from '../../vendor/three.min.js';
import { buildBody } from './body.js';
import { Rig, BONES, PARENT, REL, REST, BONE_COUNT } from './rig.js';
import { clamp } from '../core/math.js';

// ---- עובד רקע ----
let worker = null;
let jobs = 0;
const wait = new Map();
const direct = (outfit, lod) => Promise.resolve(buildBody(outfit, lod));
function requestBody(outfit, lod) {
  if (worker === null) {
    try {
      worker = new Worker(new URL('./bodyworker.js', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => {
        const j = wait.get(e.data.id);
        wait.delete(e.data.id);
        if (e.data.err) j.no(new Error(e.data.err));
        else j.ok(e.data.m);
      };
      worker.onerror = () => {
        worker = false;
        for (const [, j] of wait) direct(j.outfit, j.lod).then(j.ok, j.no);
        wait.clear();
      };
    } catch {
      worker = false;
    }
  }
  if (!worker) return direct(outfit, lod);
  return new Promise((ok, no) => {
    const id = ++jobs;
    wait.set(id, { ok, no, outfit, lod });
    worker.postMessage({ id, outfit, lod });
  });
}

const geoCache = new Map();
export function bodyGeometry(outfit, lod = 1) {
  const key = JSON.stringify([outfit, lod]);
  if (geoCache.has(key)) return geoCache.get(key);
  const p = requestBody(outfit, lod).then((m) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3));
    g.setAttribute('aMat', new THREE.BufferAttribute(m.mat, 1));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(m.skinIndex, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(m.skinWeight, 4));
    g.setIndex(new THREE.BufferAttribute(m.index, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.35);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-0.8, 0, -0.5), new THREE.Vector3(0.8, 1.9, 0.5));
    return g;
  });
  geoCache.set(key, p);
  if (geoCache.size > 16) {
    const k = geoCache.keys().next().value;
    geoCache.get(k).then((g) => !g.userData.inUse && g.dispose());
    geoCache.delete(k);
  }
  return p;
}

// ---- חומר ----
const PARS = /* glsl */ `
  flat varying float vMat; varying vec3 vRest; varying vec3 vRestN;`;
const FRAG_PARS = /* glsl */ `
  ${PARS}
  uniform vec4 uPal[16]; uniform vec4 uPro[16]; uniform vec4 uPat; uniform vec4 uFace; uniform vec3 uIris; uniform float uWet;
  uniform sampler2D tFab; uniform sampler2D tNum;
  float chH = 0.0; float chSkin = 0.0; float chHair = 0.0; vec2 chDir = vec2( 0.0, 1.0 ); vec3 chT = vec3( 0.0, 1.0, 0.0 );
  float hN( vec3 p ) { p = fract( p * 0.3183 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
  float vN( vec3 x ) { vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( mix( hN( i ), hN( i + vec3( 1, 0, 0 ) ), f.x ), mix( hN( i + vec3( 0, 1, 0 ) ), hN( i + vec3( 1, 1, 0 ) ), f.x ), f.y ), mix( mix( hN( i + vec3( 0, 0, 1 ) ), hN( i + vec3( 1, 0, 1 ) ), f.x ), mix( hN( i + vec3( 0, 1, 1 ) ), hN( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }
  float aa( float e, float v ) { float w = fwidth( v ) * 0.7 + 1e-5; return smoothstep( e - w, e + w, v ); }
  float collarD( vec3 p ) { return mix( length( vec3( p.x, ( p.y - 1.49 ) * 0.9, p.z ) ) - 0.0862, max( 1.506 + p.x * p.x * 2.2 - p.y, length( vec2( p.x, p.z + 0.02 ) ) - 0.105 ), smoothstep( 0.005, 0.05, - p.z ) ); }
  float fabH( vec3 p, vec3 n ) { vec3 a = abs( n ); vec2 u = a.x > a.y ? ( a.x > a.z ? p.zy : p.xy ) : ( a.y > a.z ? p.xz : p.xy ); return texture2D( tFab, u * 6.25 ).a; }
  vec4 paint( out float metal ) {
    int m = int( vMat + 0.5 ); vec4 c = uPal[m]; vec4 pr = uPro[m]; metal = pr.x; vec3 p = vRest; float ax = abs( p.x );
    if ( m == 0 ) {
      chSkin = 1.0;
      float n = vN( p * 38.0 ) * 0.6 + vN( p * 95.0 ) * 0.4;
      c.rgb *= 0.93 + 0.14 * n;
      vec3 flush = c.rgb * vec3( 1.13, 0.80, 0.76 );
      if ( p.y > 1.56 ) {
        float cheek = smoothstep( 0.034, 0.008, length( ( p - vec3( sign( p.x ) * 0.043, 1.647, 0.068 ) ) * vec3( 1.0, 1.25, 0.8 ) ) );
        float nose = smoothstep( 0.02, 0.006, length( p - vec3( 0.0, 1.652, 0.108 ) ) );
        float ear = smoothstep( 0.069, 0.078, ax ) * step( p.z, 0.02 );
        c.rgb = mix( c.rgb, flush, cheek * 0.3 + nose * 0.32 + ear * 0.45 );
        if ( p.z > 0.04 ) {
          // שפתיים
          float lw = 0.0225; float lx = ax / lw; float bow = 0.0012 * cos( min( ax * 420.0, 3.14 ) );
          float up = 1.6275 - 0.0045 * lx * lx - bow * 0.5, lo = 1.6093 + 0.0065 * lx * lx;
          float lip = smoothstep( 0.0009, -0.0009, max( p.y - up, lo - p.y ) ) * smoothstep( 1.02, 0.9, lx );
          c.rgb = mix( c.rgb, c.rgb * vec3( 0.92, 0.55, 0.55 ), lip * uFace.y ); c.a = mix( c.a, 0.36, lip );
          c.rgb *= 1.0 - 0.55 * smoothstep( 0.0011, 0.0002, abs( p.y - 1.6192 - 0.0012 * lx * lx ) ) * smoothstep( 1.05, 0.9, lx );
          // גבות
          float t = ( ax - 0.0125 ) / 0.0375; float by = 1.6995 + 0.0062 * sin( clamp( t, 0.0, 1.0 ) * 2.25 ) - 0.0018;
          float th = 0.0042 * ( 1.0 - 0.62 * clamp( t, 0.0, 1.0 ) ) * uFace.z;
          float br = smoothstep( th, th * 0.35, abs( p.y - by ) ) * smoothstep( -0.05, 0.08, t ) * smoothstep( 1.06, 0.9, t );
          br *= 0.72 + 0.28 * sin( p.x * 4200.0 + p.y * 3000.0 * sign( p.x ) );
          c.rgb = mix( c.rgb, uPal[1].rgb * 0.55, br * 0.86 );
          // קו ריסים וצל עפעף
          vec2 e = vec2( ax - 0.0315, p.y - 1.6745 );
          float ring = abs( length( e * vec2( 0.92, 1.75 ) ) - 0.0128 );
          c.rgb *= 1.0 - 0.62 * smoothstep( 0.0024, 0.0005, ring ) * smoothstep( -0.004, 0.003, e.y ) - 0.2 * smoothstep( 0.0035, 0.0005, ring );
        }
        // זיפים
        float beard = smoothstep( 1.642, 1.622, p.y + ax * -0.35 ) * smoothstep( -0.01, 0.03, p.z ) * smoothstep( 1.57, 1.59, p.y );
        beard = max( beard, smoothstep( 0.012, 0.004, abs( p.y - 1.637 ) ) * smoothstep( 0.03, 0.02, ax ) * step( 0.06, p.z ) );
        c.rgb = mix( c.rgb, c.rgb * 0.42 + uPal[1].rgb * 0.16, beard * uFace.x * ( 0.45 + 0.55 * vN( p * 900.0 ) ) );
      } else {
        float kn = smoothstep( 0.06, 0.02, length( p - vec3( sign( p.x ) * 0.102, 0.497, 0.055 ) ) );
        c.rgb = mix( c.rgb, flush, kn * 0.3 );
      }
      chH = ( vN( p * 520.0 ) - 0.5 ) * 0.00022;
      c.a = mix( c.a, 0.26, uWet );
    } else if ( m == 1 ) {
      // קווצות: רעש ארוך בכיוון הצמיחה מהקודקוד, שנמוג כשהוא דק מפיקסל
      chHair = 1.0; chDir = vec2( p.x, p.z + 0.03 ); chDir /= length( chDir ) + 1e-4;
      float w = length( fwidth( chDir ) );
      float s1 = vN( vec3( chDir * 26.0, p.y * 7.0 ) ), s2 = mix( vN( vec3( chDir * 95.0, p.y * 9.0 + 3.0 ) ), 0.5, smoothstep( 0.35, 1.1, w * 95.0 ) );
      float s = s1 * 0.5 + s2 * 0.5;
      c.rgb *= 0.70 + 0.55 * s; chH = s2 * 0.0007; c.a = mix( 0.62, 0.3, uWet ); c.rgb *= 1.0 - 0.45 * uWet;
    } else if ( m == 8 ) {
      vec2 e = vec2( ax - 0.0315, p.y - 1.6745 ); float r = length( e );
      vec3 iris = uIris * ( 0.7 + 0.6 * vN( vec3( atan( e.y, e.x ) * 9.0, r * 700.0, 1.0 ) ) );
      c.rgb = vec3( 0.80, 0.78, 0.76 ) * ( 1.0 - 0.25 * smoothstep( 0.006, 0.0125, r ) ); c.rgb = mix( c.rgb, iris, smoothstep( 0.0061, 0.0055, r ) ); c.rgb = mix( c.rgb, iris * 0.25, smoothstep( 0.0047, 0.006, r ) * step( r, 0.0061 ) );
      c.rgb = mix( c.rgb, vec3( 0.012 ), smoothstep( 0.0028, 0.0023, r ) ); c.rgb *= 0.55 + 0.45 * smoothstep( 0.0085, 0.003, e.y ); c.a = 0.06;
    } else {
      vec3 b = m == 2 ? uPal[3].rgb : uPal[5].rgb; float k = 0.0; int pt = m == 2 ? int( uPat.x + 0.5 ) : m == 4 ? int( uPat.y + 0.5 ) : 0;
      if ( m == 2 ) {
        float arm = ( ax - 0.15 ) * 0.934 + ( p.y - 1.33 ) * 0.358 > 0.028 && ax > 0.17 ? ( ax - 0.176 ) * 0.669 - ( p.y - 1.432 ) * 0.743 : -1.0;
        if ( pt == 1 ) k = aa( 1.232, p.y ) * ( 1.0 - aa( 1.312, p.y ) ) * step( arm, 0.0 );
        else if ( pt == 2 ) k = max( aa( 0.112, ax + max( 0.0, 1.36 - p.y ) * 0.02 ) * ( 1.0 - aa( 1.385, p.y ) ) * step( arm, 0.02 ), aa( 0.0, arm ) * ( 1.0 - aa( 0.02, abs( p.z + 0.012 ) ) ) );
        else if ( pt == 3 ) { float d = p.x * 0.8 + p.y; k = aa( 1.19, d ) * ( 1.0 - aa( 1.27, d ) ) * step( arm, 0.0 ); k = max( k, aa( 1.285, d ) * ( 1.0 - aa( 1.30, d ) ) * step( arm, 0.0 ) ); }
        else if ( pt == 4 ) k = max( aa( 1.375, p.y + p.z * 0.3 ), step( 0.0, arm ) );
        else if ( pt == 5 ) k = aa( 0.0, sin( p.x * 78.0 + 1.5708 ) ) * step( arm, 0.0 );
        else if ( pt == 6 ) { float z = abs( fract( ( p.y + abs( fract( ( p.x + 0.5 ) * 9.0 ) - 0.5 ) * 0.07 ) * 9.0 ) - 0.5 ); k = 1.0 - aa( 0.2, z ); k *= aa( 1.06, p.y ) * ( 1.0 - aa( 1.36, p.y ) ); }
        else if ( pt == 7 ) { float n = vN( p * 11.0 + 3.0 ) * 0.6 + vN( p * 23.0 ) * 0.4; k = aa( 0.52, n ); }
        if ( arm > 0.0 ) k = max( k, aa( uPat.z - 0.018, arm ) );
        k = max( k, ( 1.0 - uFace.w ) * ( 1.0 - aa( 0.0123, collarD( p ) ) ) * step( arm, 0.0 ) * step( 1.4, p.y ) * 0.9 );
        // מספר בגב ובחזה
        if ( uPat.w > 0.5 && arm < 0.0 ) {
          vec2 u = p.z < 0.0 ? vec2( ( 0.105 - p.x ) / 0.21, ( p.y - 1.13 ) / 0.21 ) : vec2( ( p.x + 0.05 ) / 0.1, ( p.y - 1.265 ) / 0.1 );
          if ( u.x > 0.0 && u.x < 1.0 && u.y > 0.0 && u.y < 1.0 ) { float q = texture2D( tNum, u ).r; c.rgb = mix( c.rgb, b, k ); k = 0.0; c.rgb = mix( c.rgb, uPat.w > 1.5 ? vec3( 0.02 ) : vec3( 0.93 ), q ); }
        }
      } else if ( m == 4 ) {
        if ( pt == 1 ) k = 1.0 - aa( 0.016, abs( p.z - 0.002 ) + ( ax < 0.09 ? 1.0 : 0.0 ) );
        else if ( pt == 2 ) k = 1.0 - aa( uPat.z > 0.0 ? 0.56 : 0.56, p.y );
        else if ( pt == 3 ) k = aa( 0.52, vN( p * 13.0 + 8.0 ) * 0.6 + vN( p * 27.0 ) * 0.4 );
      } else if ( m == 6 ) {
        b = uPal[7].rgb; float d = p.z * 0.9 + p.y * 1.2; k = ( aa( 0.075, d ) * ( 1.0 - aa( 0.092, d ) ) + aa( 0.108, d ) * ( 1.0 - aa( 0.125, d ) ) ) * step( p.z, 0.06 ) * step( p.y, 0.09 );
      } else if ( m == 9 ) { b = uPal[10].rgb; k = 1.0 - aa( 0.012, abs( ax - 0.022 ) ); k *= step( 1.70, p.y ) * uPro[9].z; }
      c.rgb = mix( c.rgb, b, k );
      if ( pr.y > 0.0 ) { float f = fabH( p, vRestN ); chH = ( f - 0.5 ) * 0.0011 * pr.y; c.rgb *= 0.86 + 0.28 * f * pr.y + 0.14 * ( 1.0 - pr.y ); }
      c.rgb *= 0.94 + 0.12 * vN( p * 17.0 );
      if ( pr.y > 0.0 ) { c.a = mix( c.a, 0.34, uWet ); c.rgb *= 1.0 - 0.3 * uWet; }
    }
    return c;
  }
  vec3 bumpN( vec3 sp, vec3 n, float h ) { vec3 sx = dFdx( sp ), sy = dFdy( sp ); vec3 r1 = cross( sy, n ), r2 = cross( n, sx ); float det = dot( sx, r1 ); vec3 g = sign( det ) * ( dFdx( h ) * r1 + dFdy( h ) * r2 ); return normalize( abs( det ) * n - g ); }`;

let dummyNum = null;
export function characterMaterial(fabricTex, uniforms) {
  if (!dummyNum) {
    dummyNum = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    dummyNum.needsUpdate = true;
  }
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, { tFab: { value: fabricTex } });
    if (!s.uniforms.tNum.value) s.uniforms.tNum.value = dummyNum;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aMat; ${PARS}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vMat = aMat; vRest = position; vRestN = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <map_fragment>', 'float chMetal; vec4 chC = paint( chMetal ); diffuseColor.rgb = chC.rgb;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = chC.a;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = chMetal;')
      .replace('#include <normal_fragment_maps>', 'if ( chHair > 0.5 ) { vec3 sx = dFdx( - vViewPosition ), sy = dFdy( - vViewPosition ); vec3 r1 = cross( sy, normal ), r2 = cross( normal, sx ); vec2 dx = dFdx( chDir ), dy = dFdy( chDir ); vec3 g = ( dx.x * chDir.y - dx.y * chDir.x ) * r1 + ( dy.x * chDir.y - dy.y * chDir.x ) * r2; vec3 t = cross( normal, g ); float l = length( t ); if ( l > 1e-12 ) chT = t / l; }\n{ float nd = length( vViewPosition ); if ( nd < 9.0 ) normal = bumpN( - vViewPosition, normal, chH * ( 1.0 - nd / 9.0 ) ); }')
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          if ( chHair > 0.5 ) {
            // ברק של שערות: פס אור לרוחב הקווצות
            vec3 hv = normalize( directLight.direction + normalize( vViewPosition ) );
            float a1 = dot( normalize( chT + normal * 0.12 ), hv ), a2 = dot( normalize( chT - normal * 0.1 ), hv );
            float lit = smoothstep( -0.15, 0.5, dot( normal, directLight.direction ) );
            reflectedLight.directSpecular += directLight.color * lit * ( vec3( 0.035 ) * pow( max( 0.0, 1.0 - a1 * a1 ), 70.0 ) + diffuseColor.rgb * 0.22 * pow( max( 0.0, 1.0 - a2 * a2 ), 22.0 ) );
          }
        #endif
        #ifdef USE_FOG
          if ( chSkin > 0.5 ) {
            float nl = dot( transpose( mat3( viewMatrix ) ) * normal, uAtmA.xyz );
            reflectedLight.directDiffuse += diffuseColor.rgb * vec3( 0.42, 0.10, 0.045 ) * smoothstep( -0.4, 0.12, nl ) * ( 1.0 - smoothstep( 0.05, 0.5, nl ) ) * 0.3;
          }
        #endif`,
      );
  };
  m.customProgramCacheKey = () => 'human';
  return m;
}

export const numberTexture = (n) => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#000';
  x.fillRect(0, 0, 128, 128);
  x.fillStyle = '#fff';
  x.font = '700 124px Karantina, Impact, sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(String(n), 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
};

// ברירות מחדל לחספוס/מתכת/מרקם בד לפי חומר: [rough, metal, weave, stripe]
const PROPS = [
  [0.52, 0, 0, 0], [0.5, 0, 0, 0], [0.82, 0, 1, 0], [0.82, 0, 1, 0], [0.84, 0, 1, 0], [0.84, 0, 1, 0], [0.55, 0, 0.35, 0], [0.7, 0, 0, 0],
  [0.06, 0, 0, 0], [0.28, 0, 0, 1], [0.5, 0, 0.2, 0], [0.05, 0.85, 0, 0], [0.8, 0, 0.7, 0], [0.9, 0, 1, 0], [0.3, 0.9, 0, 0], [0.55, 0, 0.2, 0],
];


export class Character {
  constructor(engine, { outfit, colors = {}, lod = 1, shadow = true } = {}) {
    this.engine = engine;
    this.group = new THREE.Group();
    this.rig = new Rig();
    this.lod = lod;
    this.bones = BONES.map(([name]) => {
      const b = new THREE.Bone();
      b.name = name;
      return b;
    });
    this.bones.forEach((b, i) => {
      b.position.copy(REL[i]);
      if (PARENT[i] >= 0) this.bones[PARENT[i]].add(b);
    });
    const inv = REST.map((p) => new THREE.Matrix4().makeTranslation(-p[0], -p[1], -p[2]));
    this.skeleton = new THREE.Skeleton(this.bones, inv);
    // הראש מעט גדול והצוואר מעט קצר מהפיסול המקורי
    const head = this.bones[BONES.findIndex((b) => b[0] === 'head')];
    head.scale.set(1.02, 1.045, 1.045);
    head.position.y -= 0.013;
    this.u = {
      uPal: { value: Array.from({ length: 16 }, () => new THREE.Vector4(0.5, 0.5, 0.5, 0.8)) },
      uPro: { value: Array.from({ length: 16 }, () => new THREE.Vector4()) },
      uPat: { value: new THREE.Vector4(0, 0, 0.165, 0) },
      uFace: { value: new THREE.Vector4(0, 1, 1, 0) },
      uIris: { value: new THREE.Color('#5b3f27') },
      uWet: { value: 0 },
      tNum: { value: null },
    };
    this.material = characterMaterial(engine.tex.get('fabric').normalMap, this.u);
    this.mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), this.material);
    this.mesh.castShadow = this.mesh.receiveShadow = shadow;
    this.mesh.add(this.bones[0]);
    this.mesh.bind(this.skeleton, new THREE.Matrix4());
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.6);
    this.group.add(this.mesh);
    this.from = Array.from({ length: BONE_COUNT }, () => new THREE.Quaternion());
    this.fromHip = new THREE.Vector3();
    this.blendT = 1;
    this.blendD = 0.0001;
    this.shown = Array.from({ length: BONE_COUNT }, () => new THREE.Quaternion());
    this.shownHip = new THREE.Vector3();
    this.setColors(colors);
    this.ready = outfit ? this.dress(outfit) : Promise.resolve();
  }

  async dress(outfit) {
    this.outfit = outfit;
    const tag = (this._tag = {});
    const g = await bodyGeometry(outfit, this.lod);
    if (this._tag !== tag || this.dead) return;
    g.userData.inUse = true;
    this.mesh.geometry = g;
    this.u.uPat.value.z = outfit.top ? outfit.top.sleeve ?? 0.165 : 9;
    this.u.uFace.value.w = outfit.top?.collar || outfit.suit ? 1 : 0;
  }

  // colors: { skin, hair, top, topB, ... } בקודי צבע. ערך יכול להיות [צבע, חספוס, מתכת, מרקם]
  setColors(c) {
    const names = ['skin', 'hair', 'top', 'topB', 'bottom', 'bottomB', 'shoe', 'sole', 'eye', 'gear', 'gearB', 'lens', 'glove', 'sock', 'metal', 'dark'];
    const def = { skin: '#c98f6b', hair: '#2a1a10', top: '#d8d8d4', topB: '#1d4e63', bottom: '#22282e', bottomB: '#d8d8d4', shoe: '#e9e6df', sole: '#f2f0ea', eye: '#ffffff', gear: '#22282e', gearB: '#e0482a', lens: '#20262c', glove: '#1c1f22', sock: '#efece6', metal: '#c8ccd0', dark: '#15181b' };
    const col = new THREE.Color();
    names.forEach((n, i) => {
      const v = c[n] ?? def[n];
      const a = Array.isArray(v) ? v : [v];
      col.set(a[0]);
      const p = PROPS[i];
      this.u.uPal.value[i].set(col.r, col.g, col.b, a[1] ?? p[0]);
      this.u.uPro.value[i].set(a[2] ?? p[1], a[3] ?? p[2], p[3], 0);
    });
    if (c.iris) this.u.uIris.value.set(c.iris);
    this.u.uPat.value.x = c.topPattern ?? 0;
    this.u.uPat.value.y = c.bottomPattern ?? 0;
    this.u.uFace.value.set(c.beard ?? 0, c.lips ?? 0.75, c.brow ?? 1, this.u.uFace.value.w);
    if (c.number != null) {
      this.u.tNum.value?.dispose?.();
      this.u.tNum.value = numberTexture(c.number);
      this.u.uPat.value.w = c.numberDark ? 2 : 1;
    } else this.u.uPat.value.w = 0;
  }

  // התחלת מיזוג מהתנוחה המוצגת אל התנוחה הבאה
  blend(t = 0.18) {
    for (let i = 0; i < BONE_COUNT; i++) this.from[i].copy(this.shown[i]);
    this.fromHip.copy(this.shownHip);
    this.blendT = 0;
    this.blendD = Math.max(t, 0.0001);
  }

  // העתקת תנוחת ה-rig אל העצמות
  apply(dt) {
    let k = 1;
    if (this.blendT < 1) {
      this.blendT = clamp(this.blendT + dt / this.blendD);
      k = this.blendT * this.blendT * (3 - 2 * this.blendT);
    }
    for (let i = 0; i < BONE_COUNT; i++) {
      const s = this.shown[i];
      if (k < 1) s.slerpQuaternions(this.from[i], this.rig.lq[i], k);
      else s.copy(this.rig.lq[i]);
      this.bones[i].quaternion.copy(s);
    }
    if (k < 1) this.shownHip.lerpVectors(this.fromHip, this.rig.hip, k);
    else this.shownHip.copy(this.rig.hip);
    this.bones[0].position.copy(REL[0]).add(this.shownHip);
  }

  // מיקום עולם של עצם אחרי עדכון מטריצות
  boneWorld(name, out = new THREE.Vector3(), offset = null) {
    const i = BONES.findIndex((b) => b[0] === name);
    this.group.updateWorldMatrix(true, true);
    if (offset) out.copy(offset);
    else out.set(0, 0, 0);
    return out.applyMatrix4(this.bones[i].matrixWorld);
  }

  dispose() {
    this.dead = true;
    this.group.removeFromParent();
    this.material.dispose();
    this.skeleton.dispose();
    this.u.tNum.value?.dispose?.();
  }
}
