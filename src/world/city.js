// העיר: כל בניין מורכב מכמה תיבות (מסד, מגדל, גרעין, מתקני גג), והחזית מצוירת בשיידר עם עומק אמיתי:
// חלונות שקועים, מרפסות, קירות מסך וחנויות ברחוב, כולל צל השמש בתוך השקע.
import * as THREE from '../../vendor/three.min.js';
import { rng, smooth } from '../core/math.js';
import { ZONES, islandHeight } from './island.js';

const WALLS = ['#d9d0c1', '#e4dccd', '#cfc6b8', '#c9bda8', '#d8d6d0', '#bfb3a2', '#e8e4da', '#c7a88c', '#b9b7b0'];
const T = { flat: 0, glass: 1, punch: 2, band: 3, plain: 4 };

const FRAG = /* glsl */ `
  varying vec3 vB, vBn, vSz, vCam, vSunL; varying vec4 vK; uniform float uNight;
  float bGlass, bSun, bLit, bJit;
  float bh( vec2 p ) { p = fract( p * vec2( 0.1031, 0.11369 ) + 0.071 ); p += dot( p, p.yx + 19.19 ); return fract( ( p.x + p.y ) * p.x * 7.13 ); }
  // כיסוי מדויק של פס מחזורי בתוך פיקסל, כך שחלונות רחוקים לא מהבהבים
  float pint( float t, float a, float b ) { return floor( t ) * ( b - a ) + clamp( fract( t ) - a, 0.0, b - a ); }
  float pulse( float x, float a, float b, float w ) { w = max( w, 2e-3 ); return ( pint( x + 0.5 * w, a, b ) - pint( x - 0.5 * w, a, b ) ) / w; }
  float rect2( vec2 p, vec4 r, vec2 w ) { return pulse( p.x, r.x, r.z, w.x ) * pulse( p.y, r.y, r.w, w.y ); }`;

const FACADE = /* glsl */ `
  {
    bGlass = 0.0; bSun = 1.0; bLit = 0.0; bJit = 0.0;
    vec3 wall = diffuseColor.rgb;
    float ty = vK.x, seed = vK.y;
    if ( abs( vBn.y ) > 0.5 ) diffuseColor.rgb = vec3( 0.34, 0.33, 0.31 ) * ( 0.8 + 0.3 * bh( floor( vB.xz * 0.5 ) + seed * 9.0 ) );
    else {
      bool ex = abs( vBn.x ) > 0.5;
      float u = ex ? vB.z : vB.x; float W = ex ? vSz.z : vSz.x;
      vec3 rd = normalize( vB - vCam ); float rn = max( - dot( rd, vBn ), 0.08 ), sn = max( dot( vSunL, vBn ), 0.12 );
      vec2 ru = vec2( ex ? rd.z : rd.x, rd.y ) / rn, su = vec2( ex ? vSunL.z : vSunL.x, vSunL.y ) / sn;
      float fl = 3.2, y = vB.y;
      float n = max( 1.0, floor( W / ( ty < 0.5 ? 3.9 : ty < 1.5 ? 1.7 : ty < 2.5 ? 2.7 : 1.9 ) + 0.5 ) ); float cw = W / n;
      vec2 cs = vec2( cw, fl ); vec2 p = vec2( ( u + W * 0.5 ) / cw, y / fl ); vec2 w = max( fwidth( vec2( u, y ) ), 1e-4 ) / cs; vec2 id = floor( p );
      float far = smoothstep( 0.35, 1.1, max( w.x, w.y ) );
      float body = step( vK.z * 4.4, y ) * step( y, vSz.y - 1.15 );
      float r1 = mix( bh( id + seed * 37.0 ), 0.5, far ), r2 = mix( bh( id.yx + seed * 71.0 + 3.0 ), 0.5, far );
      float grime = 0.88 + 0.12 * bh( floor( vec2( u * 1.3, 1.0 ) ) + seed ) * smoothstep( vSz.y, vSz.y * 0.3, y );
      wall *= mix( grime, 0.94, far );
      vec3 col = wall; vec3 glass = vec3( 0.018, 0.026, 0.032 );
      if ( ty > 3.5 ) { col = wall * ( 0.9 + 0.1 * step( 0.5, fract( y * 0.9 ) ) ); }
      else if ( ty > 0.5 && ty < 1.5 ) {
        // קיר מסך: לוחות זכוכית בתוך רשת אלומיניום
        float pane = rect2( p, vec4( 0.035, 0.03, 0.965, 0.97 ), w ); float sp = pulse( p.y, 0.0, 0.24, w.y );
        vec3 tint = mix( vec3( 0.02, 0.05, 0.062 ), vec3( 0.03, 0.042, 0.05 ), step( 0.5, fract( seed * 7.7 ) ) );
        col = mix( vec3( 0.33, 0.35, 0.36 ), mix( tint * ( 0.8 + 0.5 * r1 ), tint * 2.4, sp ), pane );
        bGlass = pane * ( 1.0 - 0.45 * sp ) * body; bJit = ( 1.0 - far ) * 0.012; bLit = step( 0.72, r2 ) * bGlass * ( 1.0 - sp );
        col = mix( wall * 0.8, col, body );
      } else {
        bool flatT = ty < 0.5; float colH = bh( vec2( id.x + seed * 13.0, 4.0 ) );
        bool bal = flatT && colH > 0.42;
        float e = bal ? 1.35 : ty > 2.5 ? 0.32 : 0.24;
        vec4 R = bal ? vec4( 0.05, 0.0, 0.95, 0.86 ) : flatT ? vec4( 0.26, 0.3, 0.74, 0.78 ) : ty > 2.5 ? vec4( 0.0, 0.3, 1.0, 0.82 ) : vec4( 0.2, 0.26, 0.8, 0.84 );
        vec2 g = p + ru * e / cs, s = g + su * e / cs;
        float open = rect2( p, R, w ); vec2 idg = floor( g );
        float back = ( bal ? step( id.y * fl, g.y * fl ) * step( g.y, id.y + R.w ) * step( id.x + R.x, g.x ) * step( g.x, id.x + R.z ) : rect2( g, R, w ) * step( abs( idg.y - id.y ), 0.5 ) );
        back = mix( back, 0.7, far );
        float sunIn = mix( ( ty > 2.5 ? 1.0 : step( id.x + R.x, s.x ) * step( s.x, id.x + R.z ) ) * step( s.y, id.y + R.w ) * step( id.y + R.y, s.y ), 0.35, far );
        float door = bal ? pulse( g.x, 0.2, 0.8, w.x ) * pulse( g.y, 0.02, 0.72, w.y ) : 1.0;
        if ( ! bal ) door *= ty > 2.5 ? 1.0 - pulse( g.x, 0.0, 0.07, w.x ) : 1.0 - pulse( g.x, 0.47, 0.53, w.x );
        float blind = step( 0.68, r1 ) * step( fract( g.y ), 0.9 ) * step( 0.35 + 0.3 * r2, fract( g.y ) ); blind = mix( blind, 0.16, far );
        vec3 inside = mix( bal ? wall * 0.85 : vec3( 0.5, 0.5, 0.48 ), mix( glass, vec3( 0.42, 0.4, 0.36 ), blind ), door );
        vec3 hole = mix( wall * 0.62, inside, back );
        float gl = open * back * door * ( 1.0 - blind ) * body;
        float rail = bal ? pulse( p.y, 0.0, 0.33, w.y ) * pulse( p.x, R.x, R.z, w.x ) : 0.0;
        bool rg = fract( seed * 5.3 ) > 0.45;
        col = mix( wall, hole, open * body );
        bSun = mix( 1.0, sunIn * back, open * body ); 
        vec3 rc = rg ? vec3( 0.2, 0.27, 0.28 ) : wall * 1.06;
        col = mix( col, rc, rail * body * ( rg ? 0.72 : 1.0 ) ); bSun = mix( bSun, 1.0, rail * body );
        bGlass = gl * ( 1.0 - rail * ( rg ? 0.3 : 1.0 ) ); bJit = ( 1.0 - far ) * 0.006;
        float slab = pulse( p.y, 0.94, 1.0, w.y ); col = mix( col, wall * 1.1, slab * body * ( flatT ? 1.0 : 0.4 ) );
        col *= mix( 1.0, 0.72 + 0.28 * smoothstep( 0.0, 0.5, abs( g.y - id.y - R.w ) ), open * ( 1.0 - far ) * body );
        bLit = step( 0.66, r2 ) * open * back * door * body * ( 1.0 - rail );
      }
      // קומת רחוב: ויטרינות ושלטים
      if ( vK.z > 0.5 && ty < 3.5 ) {
        float sw = 5.2; float q = ( u + W * 0.5 ) / sw; float qw = fwidth( u ) / sw; float sid = floor( q ); float yw = fwidth( y );
        float str = 1.0 - smoothstep( 4.0, 4.0 + yw, y );
        float shop = pulse( q, 0.05, 0.95, qw ) * smoothstep( 0.45 - yw, 0.45, y ) * ( 1.0 - smoothstep( 2.9, 2.9 + yw, y ) );
        float sign = pulse( q, 0.05, 0.95, qw ) * smoothstep( 3.0 - yw, 3.0, y ) * ( 1.0 - smoothstep( 3.75, 3.75 + yw, y ) );
        float sh = bh( vec2( sid, seed * 50.0 ) );
        vec3 sc = sh < 0.2 ? vec3( 0.62, 0.07, 0.03 ) : sh < 0.4 ? vec3( 0.02, 0.16, 0.18 ) : sh < 0.6 ? vec3( 0.75, 0.47, 0.06 ) : sh < 0.8 ? vec3( 0.75, 0.73, 0.68 ) : vec3( 0.05, 0.12, 0.3 );
        vec3 gc = mix( mix( wall * 0.8, vec3( 0.03, 0.035, 0.04 ), shop ), sc, sign );
        col = mix( col, gc, str ); bGlass = mix( bGlass, shop, str ); bSun = mix( bSun, 1.0, str ); bLit = mix( bLit, shop, str );
      }
      diffuseColor.rgb = col * ( 0.8 + 0.2 * smoothstep( 0.0, 9.0, y ) );
    }
  }`;

function facadeMaterial(night) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.86 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNight = { value: night };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aK; uniform vec4 uAtmA; varying vec3 vB, vBn, vSz, vCam, vSunL; varying vec4 vK;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec3 ax = instanceMatrix[0].xyz, ay = instanceMatrix[1].xyz, az = instanceMatrix[2].xyz; vSz = vec3( length( ax ), length( ay ), length( az ) );
          mat3 rt = transpose( mat3( ax / vSz.x, ay / vSz.y, az / vSz.z ) );
          vB = position * vSz; vBn = normal; vK = aK; vCam = rt * ( cameraPosition - ( modelMatrix * instanceMatrix[3] ).xyz ); vSunL = rt * uAtmA.xyz; }`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FACADE}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( roughness, 0.07, bGlass );')
      .replace('#include <normal_fragment_maps>', `if ( bJit > 0.0 ) { vec2 c = floor( vec2( abs( vBn.x ) > 0.5 ? vB.z : vB.x, vB.y ) / vec2( 1.7, 3.2 ) );
          normal = normalize( normal + ( vec3( bh( c ), bh( c + 7.0 ), bh( c + 13.0 ) ) - 0.5 ) * bJit * 2.0 * bGlass ); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += mix( vec3( 1.0, 0.66, 0.34 ), vec3( 0.95, 0.85, 0.7 ), fract( vK.y * 3.0 ) ) * bLit * uNight;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.directDiffuse *= bSun; reflectedLight.directSpecular *= bSun; reflectedLight.indirectDiffuse *= 0.55 + 0.45 * bSun;');
  };
  m.customProgramCacheKey = () => 'facade';
  return m;
}

// מרכיב תיבות לבניין אחד. מוחזר כרשימה של [x, y, z, w, h, d, סיבוב, סוג, זרע, רחוב, צבע]
function massing(out, { x, y, z, w, h, d, yaw = 0, seed }) {
  const r = rng(Math.floor(seed * 1e6) + 7);
  const wall = new THREE.Color(r.pick(WALLS));
  wall.offsetHSL(0, 0, r.range(-0.05, 0.03));
  const s = r();
  const c = Math.cos(yaw);
  const n = Math.sin(yaw);
  const add = (dx, dy, dz, bw, bh, bd, type, street = 0, col = wall) => out.push([x + dx * c + dz * n, y + dy, z - dx * n + dz * c, bw, bh, bd, yaw, type, (s + type * 0.13) % 1, street, col]);
  const grey = wall.clone().lerp(new THREE.Color('#8d9092'), 0.55);
  const roof = (bw, bd, top, k) => {
    for (let i = 0; i < k; i++) add(r.range(-0.36, 0.36) * bw, top, r.range(-0.36, 0.36) * bd, r.range(1.4, 3.4), r.range(1, 2.2), r.range(1.4, 3), T.plain, 0, grey);
  };
  if (h > 44) {
    const t = r() < 0.5 ? T.glass : r() < 0.6 ? T.flat : T.band;
    const pod = r() < 0.7 ? r.range(8, 14) : 0;
    if (pod) add(0, 0, 0, w * 1.32, pod, d * 1.32, r() < 0.5 ? T.band : T.punch, 1);
    const cut = r();
    if (cut < 0.4) {
      add(0, pod ? pod - 1 : 0, 0, w, h * 0.62 - pod, d, t, pod ? 0 : 1);
      add(w * 0.08, h * 0.62 - 1.2, 0, w * 0.8, h * 0.38, d * 0.86, t);
    } else if (cut < 0.7) {
      add(-w * 0.24, pod ? pod - 1 : 0, 0, w * 0.52, h - pod, d, t, pod ? 0 : 1);
      add(w * 0.24, pod ? pod - 1 : 0, d * 0.06, w * 0.5, h * 0.86 - pod, d * 0.88, t, pod ? 0 : 1);
    } else add(0, pod ? pod - 1 : 0, 0, w, h - pod, d, t, pod ? 0 : 1);
    add(-w * 0.1, h - 2, 0, w * 0.42, 6, d * 0.5, T.plain, 0, grey);
    roof(w * 0.5, d * 0.6, h - 1.4, 3);
    if (r() < 0.45) add(-w * 0.1, h + 3, 0, 0.5, r.range(8, 16), 0.5, T.plain, 0, grey);
  } else {
    const t = h > 20 ? r.pick([T.flat, T.flat, T.punch, T.band]) : r.pick([T.flat, T.flat, T.punch]);
    add(0, 0, 0, w, h, d, t, 1);
    if (r() < 0.6) add((r() < 0.5 ? -1 : 1) * w * r.range(0.1, 0.36), 0, 0, Math.min(5, w * 0.24), h + 3.4, d * 1.05, T.plain, 0, r() < 0.4 ? new THREE.Color(r.pick(['#a5593b', '#8f9a94', '#b98a55'])) : grey);
    else add(w * 0.1, h - 1, 0, w * 0.3, 4, d * 0.4, T.plain, 0, grey);
    if (w > 24 && r() < 0.5) add(-w * 0.32, h - 1.2, 0, w * 0.34, 7.6, d * 0.8, t);
    roof(w, d, h - 1.2, 5);
  }
}

// buildings: [{ x, y, z, w, h, d, yaw, seed }] בקואורדינטות האזור
export function cityMesh(buildings, night = 0) {
  const list = [];
  for (const b of buildings) massing(list, b);
  const g = new THREE.BoxGeometry(1, 1, 1);
  g.translate(0, 0.5, 0);
  const k = new Float32Array(list.length * 4);
  const im = new THREE.InstancedMesh(g, facadeMaterial(night), list.length);
  const M = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const Y = new THREE.Vector3(0, 1, 0);
  list.forEach(([x, y, z, w, h, d, yaw, type, seed, street, col], i) => {
    M.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(Y, yaw), new THREE.Vector3(w, h, d));
    im.setMatrixAt(i, M);
    im.setColorAt(i, col);
    k.set([type, seed, street, 0], i * 4);
  });
  g.setAttribute('aK', new THREE.InstancedBufferAttribute(k, 4));
  im.computeBoundingSphere();
  return im;
}

// שאר העיר, מחוץ לשטח הפארק: קואורדינטות של האי
let plan = null;
export function cityPlan() {
  if (plan) return plan;
  plan = [];
  const r = rng(77);
  const [cx, cz] = ZONES.park.origin;
  for (let i = 0; i < 900 && plan.length < 190; i++) {
    const a = r() * 6.283;
    const d = 205 + Math.pow(r(), 0.85) * 270;
    const x = 870 + Math.cos(a) * d;
    const z = 60 + Math.sin(a) * d * 0.9;
    const y = islandHeight(x, z);
    if (y < 6 || y > 40) continue;
    const near = smooth(470, 230, d);
    const w = r.range(14, 30);
    const b = { x, z, y: y - 2, w, d: r.range(12, 24), h: r.range(10, 26) + near * Math.pow(r(), 2) * 84, yaw: r() < 0.8 ? r.range(-0.12, 0.12) : r.range(0.4, 1.1), seed: r() };
    // לא נכנסים לפארק עצמו ולא זה בזה
    if (Math.abs(x - cx) < 175 && Math.abs(z - cz) < 175) continue;
    if (plan.some((q) => Math.hypot(q.x - x, q.z - z) < (Math.max(q.w, q.d) + Math.max(b.w, b.d)) * 0.62)) continue;
    plan.push(b);
  }
  return plan;
}
