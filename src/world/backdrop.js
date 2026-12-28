// הנוף הרחוק: האי כולו כפי שהוא נראה מתוך אזור אחד. הגאומטריה והמפות נוצרות פעם אחת ומשותפות לכל האזורים.
import * as THREE from '../../vendor/three.min.js';
import { smooth, clamp, lerp, rng } from '../core/math.js';
import { N, SIZE } from './relief.js';
import { ZONES, islandHeight, landCover, groundColor } from './island.js';
import { cityMesh, cityPlan } from './city.js';

const W = N + 1;
const DX = SIZE / N;
const CH = 30; // תאים בגוש
const at = (i) => -SIZE / 2 + i * DX;

const mapTex = (data, format, filter = THREE.LinearFilter) => {
  const t = new THREE.DataTexture(data, W, W, format);
  t.magFilter = filter;
  t.minFilter = filter;
  t.needsUpdate = true;
  return t;
};
const FROST = new THREE.Color(0.52, 0.6, 0.66);
let D = null;
function islandData() {
  if (D) return D;
  const H = new Float32Array(W * W);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) H[j * W + i] = islandHeight(at(i), at(j));
  const pos = new Float32Array(W * W * 3);
  const col = new Uint8Array(W * W * 4);
  const rel = new Uint8Array(W * W * 4);
  const msk = new Uint8Array(W * W * 4);
  const c = new THREE.Color();
  const m = {};
  const h = (i, j) => H[clamp(j, 0, N) * W + clamp(i, 0, N)];
  for (let j = 0; j < W; j++)
    for (let i = 0; i < W; i++) {
      const q = j * W + i;
      const x = at(i);
      const z = at(j);
      const y = H[q];
      pos.set([x, y, z], q * 3);
      if (y < -12) continue;
      const dx = (h(i + 1, j) - h(i - 1, j)) / (2 * DX);
      const dz = (h(i, j + 1) - h(i, j - 1)) / (2 * DX);
      const l = Math.hypot(dx, 1, dz);
      // קמירות בשני קני מידה: רכסים בהירים, ערוצים מוצלים
      const c1 = y - (h(i - 2, j) + h(i + 2, j) + h(i, j - 2) + h(i, j + 2)) / 4;
      const c2 = y - (h(i - 7, j) + h(i + 7, j) + h(i, j - 7) + h(i, j + 7)) / 4;
      rel[q * 4] = (0.5 - (dx / l) * 0.5) * 255;
      rel[q * 4 + 1] = (0.5 - (dz / l) * 0.5) * 255;
      rel[q * 4 + 2] = clamp(0.5 + c1 * 0.018 + c2 * 0.009) * 255;
      rel[q * 4 + 3] = 255;
      landCover(x, z, y, 1 - 1 / l, m);
      msk[q * 4] = m.forest * 255;
      msk[q * 4 + 1] = m.snow * 255;
      msk[q * 4 + 2] = m.rock * 255;
      msk[q * 4 + 3] = 255;
      groundColor(x, z, y, m.n, m.city, c);
      col.set([c.r * 255, c.g * 255, c.b * 255, 255], q * 4);
    }
  D = { H, msk, pos: new THREE.BufferAttribute(pos, 3), col: new THREE.BufferAttribute(col, 4, true), rel: mapTex(rel, THREE.RGBAFormat), mask: mapTex(msk, THREE.RGBAFormat) };
  return D;
}

// צל שהרכסים מטילים זה על זה: סריקה אחת בכיוון השמש
function ridgeShadow(H, dir) {
  const out = new Uint8Array(W * W).fill(255);
  const [sx, sy, sz] = dir;
  const alongX = Math.abs(sx) >= Math.abs(sz);
  const a = alongX ? sx : sz;
  const b = (alongX ? sz : sx) / Math.abs(a);
  const drop = (sy / Math.abs(a)) * DX;
  const step = Math.sign(a);
  const R = new Float32Array(W * W).fill(-1e4);
  const id = (u, v) => (alongX ? v * W + u : u * W + v);
  for (let k = 1; k < W; k++) {
    const u = step > 0 ? N - k : k;
    for (let v = 0; v < W; v++) {
      const f = v + b;
      const v0 = Math.floor(f);
      const t = f - v0;
      if (v0 < 0 || v0 + 1 > N) continue;
      const p = id(u + step, v0);
      const p1 = id(u + step, v0 + 1);
      const r = lerp(Math.max(R[p], H[p]), Math.max(R[p1], H[p1]), t) - drop;
      const q = id(u, v);
      R[q] = r;
      out[q] = clamp(1 - (r - H[q]) / 9) * 255;
    }
  }
  return out;
}

const GLSL = /* glsl */ `
  varying vec3 vWp; varying float vTree;
  uniform sampler2D tNoise, tRel, tMask, tShade; uniform vec4 uHole; uniform vec4 uDusk; uniform vec3 uDuskDir;
  vec2 ruv() { return ( vWp.xz / ${SIZE.toFixed(1)} + 0.5 ) * ${(N / W).toFixed(6)} + ${(0.5 / W).toFixed(6)}; }
  vec3 bN; float bAo; float bSh;`;
// אור השמש על הנוף: צל רכסים, ובשקיעה אור שמגיע רק אל הפסגות
const LIGHT = /* glsl */ `
  reflectedLight.directDiffuse *= bSh; reflectedLight.directSpecular *= bSh; reflectedLight.indirectDiffuse *= bAo;
  if ( uDusk.w > 0.5 ) {
    reflectedLight.directSpecular = vec3( 0.0 );
    reflectedLight.directDiffuse = diffuseColor.rgb * uDusk.rgb * max( dot( bN, uDuskDir ) * 0.9 + 0.1, 0.0 ) * bSh * smoothstep( 90.0, 420.0, vWp.y );
  }`;

function uniforms(engine, zone, hole, shade) {
  const [ox, oz] = ZONES[zone.key].origin;
  const d = zone.mood.dusk;
  return {
    tNoise: { value: engine.tex.get('noise') }, tRel: { value: D.rel }, tMask: { value: D.mask }, tShade: { value: shade },
    uHole: { value: new THREE.Vector4(hole[0] + ox, hole[1] + oz, hole[2] + ox, hole[3] + oz) },
    uDusk: { value: d ? new THREE.Vector4(...new THREE.Color(d.color).multiplyScalar(d.power).toArray(), 1) : new THREE.Vector4() },
    uDuskDir: { value: new THREE.Vector3(...(d?.dir ?? [0, 1, 0])).normalize() },
  };
}

function landMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL.replace('varying float vTree;', '')}
        float bH; vec4 tri( sampler2D t, vec3 p, vec3 w, float k ) { return texture2D( t, p.zy * k ) * w.x + texture2D( t, p.xy * k ) * w.z + texture2D( t, p.xz * k ) * w.y; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if ( vWp.x > uHole.x && vWp.x < uHole.z && vWp.z > uHole.y && vWp.z < uHole.w ) discard;
        {
          vec4 R = texture2D( tRel, ruv() ), M = texture2D( tMask, ruv() );
          bN.xz = R.xy * 2.0 - 1.0; bN.y = sqrt( max( 0.02, 1.0 - dot( bN.xz, bN.xz ) ) );
          vec3 w = pow( abs( bN ), vec3( 4.0 ) ); w /= w.x + w.y + w.z;
          vec4 na = texture2D( tNoise, vWp.xz * 0.0063 ), nb = texture2D( tNoise, vWp.zx * 0.027 );
          vec4 r1 = tri( tNoise, vWp * vec3( 1.0, 1.7, 1.0 ), w, 0.013 ), r2 = tri( tNoise, vWp * vec3( 1.0, 1.5, 1.0 ), w, 0.071 );
          vec4 cr = texture2D( tNoise, vWp.xz * 0.043 );
          float steep = 1.0 - bN.y;
          float rock = smoothstep( 0.4, 0.62, M.z + ( r1.z - 0.5 ) * 0.7 + ( nb.x - 0.5 ) * 0.4 );
          float wood = smoothstep( 0.4, 0.56, M.x + ( na.y - 0.5 ) * 0.7 + ( nb.x - 0.5 ) * 0.6 );
          float snow = smoothstep( 0.42, 0.6, M.y + ( nb.y - 0.5 ) * 0.6 + ( r1.x - 0.5 ) * 0.7 + ( R.z - 0.5 ) * -0.5 - ( r2.z - 0.5 ) * steep * 1.6 );
          vec3 g = diffuseColor.rgb * ( 0.7 + 0.6 * nb.x ) * mix( vec3( 0.8, 0.86, 0.72 ), vec3( 1.12, 1.06, 0.92 ), smoothstep( 0.4, 0.62, na.x ) );
          // סלע: סדקים אנכיים, מדפים שבורים וכתמי מים כהים. לא פסים אחידים
          vec4 fs = texture2D( tNoise, vWp.zy * vec2( 0.026, 0.0052 ) ) * w.x + texture2D( tNoise, vWp.xy * vec2( 0.026, 0.0052 ) ) * w.z + na * w.y;
          vec4 fd = texture2D( tNoise, vWp.zy * vec2( 0.0081, 0.0032 ) + 0.4 ) * w.x + texture2D( tNoise, vWp.xy * vec2( 0.0081, 0.0032 ) + 0.4 ) * w.z + nb * w.y;
          float crack = smoothstep( 0.52, 0.8, fs.z );
          float ledge = smoothstep( 0.35, 0.85, 0.5 + 0.5 * sin( vWp.y * 0.21 + r1.x * 21.0 + fd.x * 14.0 ) ) * smoothstep( 0.42, 0.62, fd.y );
          float str = ledge;
          float tone = smoothstep( 0.3, 0.7, r1.z * 0.4 + r2.x * 0.3 + fd.x * 0.42 );
          vec3 rc = mix( vec3( 0.07, 0.066, 0.064 ), vec3( 0.3, 0.27, 0.238 ), tone ) * ( 0.78 + 0.44 * r2.y );
          rc = mix( rc, vec3( 0.23, 0.17, 0.125 ), smoothstep( 0.55, 0.75, fd.w ) * 0.5 ) * ( 1.0 - 0.42 * crack ) * ( 1.0 + 0.2 * ledge );
          rc = mix( rc, vec3( 0.045, 0.062, 0.026 ), smoothstep( 0.6, 0.85, ledge * 0.7 + r2.x * 0.5 ) * smoothstep( 380.0, 180.0, vWp.y ) * 0.6 );
          vec3 tc = mix( vec3( 0.011, 0.021, 0.009 ), vec3( 0.062, 0.088, 0.03 ), smoothstep( 0.36, 0.66, cr.x ) ) * ( 0.75 + 0.5 * na.x );
          vec3 sc = vec3( 0.8, 0.85, 0.92 ) * ( 0.86 + 0.2 * nb.x );
          vec3 col = mix( g, rc, rock );
          col = mix( col, tc, wood );
          float dust = smoothstep( 0.35, 0.8, M.y ) * wood * smoothstep( 0.45, 0.62, cr.x ) * 0.55;
          diffuseColor.rgb = mix( mix( col, sc, dust ), sc, snow * ( 1.0 - wood * 0.9 ) );
          bH = mix( nb.x * 2.0, r1.z * 8.0 + r2.z * 3.2 + str * 1.6 - crack * 5.0 + fd.x * 9.0, rock );
          bH = mix( bH, cr.x * 9.5 + nb.x * 2.0, wood );
          bH = mix( bH, r1.x * 5.0 * steep + nb.x * 1.6, snow * ( 1.0 - wood ) );
          bAo = mix( 0.55, 1.16, smoothstep( 0.22, 0.72, R.z ) ) * mix( 1.0, 0.72 + 0.5 * cr.x, wood );
          bSh = smoothstep( 0.32, 0.68, texture2D( tShade, ruv() ).r + ( nb.x - 0.5 ) * 0.3 );
        }`)
      .replace('#include <normal_fragment_maps>', `{
          vec3 px = dFdx( vWp ), py = dFdy( vWp ); vec3 r1 = cross( py, bN ), r2 = cross( bN, px ); float det = dot( px, r1 );
          bN = normalize( abs( det ) * bN - sign( det ) * ( dFdx( bH ) * r1 + dFdy( bH ) * r2 ) );
          normal = normalize( mat3( viewMatrix ) * bN ); }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${LIGHT}`);
  };
  m.customProgramCacheKey = () => 'backdrop4';
  return m;
}

// בוחר לכל גוש רזולוציה לפי מרחק מהאזור, ומהדק תפרים בין גושים שכנים
function landIndex(H, zoneKey, hole) {
  const [ox, oz] = ZONES[zoneKey].origin;
  const n = N / CH;
  const lod = new Uint8Array(n * n);
  for (let b = 0; b < n; b++)
    for (let a = 0; a < n; a++) {
      let lo = 1e9;
      let hi = -1e9;
      for (let j = 0; j <= CH; j += 3) for (let i = 0; i <= CH; i += 3) {
        const h = H[(b * CH + j) * W + a * CH + i];
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
      const d = Math.hypot(at((a + 0.5) * CH) - ox, at((b + 0.5) * CH) - oz);
      lod[b * n + a] = hi < -8 ? 0 : hi - lo > 26 && d < 1150 ? 1 : 2;
    }
  const L = (a, b) => (a < 0 || b < 0 || a >= n || b >= n ? 2 : lod[b * n + a] || 2);
  const idx = [];
  const inside = (i, j) => at(i) > hole[0] + ox + 2 && at(i) < hole[2] + ox - 2 && at(j) > hole[1] + oz + 2 && at(j) < hole[3] + oz - 2;
  for (let b = 0; b < n; b++)
    for (let a = 0; a < n; a++) {
      const s = lod[b * n + a];
      if (!s) continue;
      const i0 = a * CH;
      const j0 = b * CH;
      const e = s === 1 ? [L(a - 1, b), L(a + 1, b), L(a, b - 1), L(a, b + 1)] : [0, 0, 0, 0];
      const V = (i, j) => {
        if ((i === i0 && e[0] === 2) || (i === i0 + CH && e[1] === 2)) j -= j % 2;
        if ((j === j0 && e[2] === 2) || (j === j0 + CH && e[3] === 2)) i -= i % 2;
        return j * W + i;
      };
      for (let j = j0; j < j0 + CH; j += s)
        for (let i = i0; i < i0 + CH; i += s) {
          if (inside(i, j) && inside(i + s, j) && inside(i, j + s) && inside(i + s, j + s)) continue;
          const p = V(i, j);
          const q = V(i + s, j);
          const r = V(i, j + s);
          const t = V(i + s, j + s);
          if (H[p] < -9 && H[q] < -9 && H[r] < -9 && H[t] < -9) continue;
          // האלכסון שמתאים לרכס
          if (Math.abs(H[p] - H[t]) < Math.abs(H[q] - H[r])) idx.push(p, r, t, p, t, q);
          else idx.push(p, r, q, q, r, t);
        }
    }
  return new THREE.BufferAttribute(new Uint32Array(idx), 1);
}

// עצים אמיתיים על המדרונות הקרובים, כדי שלקו היער תהיה צללית
function slopeTrees(zone, hole, U, shade, amount) {
  const [ox, oz] = ZONES[zone.key].origin;
  const oy = ZONES[zone.key].y;
  const r = rng(414);
  const list = [];
  const want = Math.round(5200 * (0.4 + 0.6 * amount));
  for (let t = 0; t < 90000 && list.length < want; t++) {
    const a = r() * 6.2832;
    const d = 150 + Math.pow(r(), 0.8) * 720;
    const x = ox + Math.cos(a) * d;
    const z = oz + Math.sin(a) * d;
    if (x - ox > hole[0] - 3 && x - ox < hole[2] + 3 && z - oz > hole[1] - 3 && z - oz < hole[3] + 3) continue;
    const i = Math.round((x + SIZE / 2) / DX);
    const j = Math.round((z + SIZE / 2) / DX);
    if (i < 1 || j < 1 || i >= N || j >= N) continue;
    const q = j * W + i;
    const f = D.msk[q * 4] / 255;
    const h = islandHeight(x, z);
    // בעיר: עצי רחוב בין הבניינים
    const town = h > 10 && h < 22 && Math.hypot(x - 870, z - 60) < 430 && r() < 0.16 && !cityPlan().some((b) => Math.hypot(b.x - x, b.z - z) < Math.max(b.w, b.d) * 0.82);
    if (!town && f * f < 0.12 + r() * 0.8) continue;
    list.push({ x, z, h, s: r.range(0.75, 1.35), fir: r() < smooth(40, 190, h), sh: shade[q] / 255, a, v: r() });
  }
  const cone = new THREE.ConeGeometry(1, 1, 6, 1, true).toNonIndexed();
  const fir = [];
  for (const [y, w, hh] of [[0.36, 0.25, 0.62], [0.68, 0.165, 0.62]]) fir.push(cone.clone().scale(w, hh, w).translate(0, y, 0).rotateY(y * 3));
  const crown = new THREE.IcosahedronGeometry(1, 0);
  const geo = (parts, H) => {
    const p = [];
    const n = [];
    for (const g of parts) {
      const P = g.attributes.position;
      for (let i = 0; i < P.count; i++) {
        p.push(P.getX(i) * H, P.getY(i) * H, P.getZ(i) * H);
        const l = Math.hypot(P.getX(i), 0.3, P.getZ(i));
        n.push(P.getX(i) / l, 0.3 / l + 0.2, P.getZ(i) / l);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    return g;
  };
  const G = [geo(fir, 11.5), geo([crown.clone().scale(0.44, 0.4, 0.44).translate(0, 0.5, 0), crown.clone().scale(0.3, 0.3, 0.3).translate(0.26, 0.36, 0.12)], 8.5)];
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying float vTree;').replace('#include <begin_vertex>', `#include <begin_vertex>\n vTree = position.y; vWp = ( instanceMatrix * vec4( position, 1.0 ) ).xyz + vec3( ${ox.toFixed(1)}, ${oy.toFixed(1)}, ${oz.toFixed(1)} );`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { float k = smoothstep( 0.0, 9.0, vTree ); float n = texture2D( tNoise, vWp.xz * 0.21 + vWp.y * 0.13 ).x; diffuseColor.rgb *= ( 0.35 + 0.75 * k ) * ( 0.55 + 0.9 * n );
          bSh = smoothstep( 0.3, 0.7, texture2D( tShade, ruv() ).r ) * ( 0.45 + 0.55 * k ); bAo = 0.45 + 0.6 * k; bN = normalize( transpose( mat3( viewMatrix ) ) * normalize( vNormal ) ); }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${LIGHT}`);
  };
  mat.customProgramCacheKey = () => `slopetrees${zone.key}`;
  const group = new THREE.Group();
  const M = new THREE.Matrix4();
  const Qt = new THREE.Quaternion();
  const Y = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  const SEC = 6;
  for (let k = 0; k < 2; k++)
    for (let s = 0; s < SEC; s++) {
      const it = list.filter((t) => t.fir === !k && Math.floor((t.a / 6.2832) * SEC) === s);
      if (!it.length) continue;
      const im = new THREE.InstancedMesh(G[k], mat, it.length);
      it.forEach((t, i) => {
        M.compose(new THREE.Vector3(t.x - ox, t.h - oy - 0.5, t.z - oz), Qt.setFromAxisAngle(Y, t.v * 9), new THREE.Vector3(t.s, t.s * lerp(0.9, 1.15, t.v), t.s));
        im.setMatrixAt(i, M);
        if (k) col.setRGB(0.05 + 0.035 * t.v, 0.078 + 0.03 * t.v, 0.026);
        else col.setRGB(0.026 + 0.014 * t.v, 0.047 + 0.016 * t.v, 0.024);
        col.lerp(FROST, smooth(250, 370, t.h) * (0.35 + 0.35 * t.v)); // בגובה העצים מושלגים
        im.setColorAt(i, col);
      });
      im.computeBoundingSphere();
      group.add(im);
    }
  return group;
}

// hole: המלבן שהאזור הפעיל בונה בעצמו, בקואורדינטות שלו
export function buildBackdrop(engine, zone, hole) {
  const { H, pos, col } = islandData();
  const Z = ZONES[zone.key];
  const sh = ridgeShadow(H, zone.mood.dusk?.dir ?? zone.mood.sunDir);
  const shade = mapTex(sh, THREE.RedFormat);
  shade.unpackAlignment = 1;
  zone.onDispose(() => shade.dispose());
  const U = uniforms(engine, zone, hole, shade);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', pos);
  g.setAttribute('normal', pos); // הנורמל מגיע מהמפה
  g.setAttribute('color', col);
  g.setIndex(landIndex(H, zone.key, hole));
  const mesh = new THREE.Mesh(g, landMaterial(U));
  mesh.position.set(-Z.origin[0], -Z.y, -Z.origin[1]);
  mesh.updateMatrix();
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  const group = new THREE.Group();
  group.add(mesh, slopeTrees(zone, hole, U, sh, engine.q.detail ?? 1), skyline(zone, hole));
  return group;
}

// העיר כפי שהיא נראית מכל אזור
function skyline(zone, hole) {
  const Z = ZONES[zone.key];
  const list = [];
  for (const b of cityPlan()) {
    const x = b.x - Z.origin[0];
    const z = b.z - Z.origin[1];
    if (x > hole[0] && x < hole[2] && z > hole[1] && z < hole[3]) continue;
    list.push({ ...b, x, z, y: b.y - Z.y });
  }
  return cityMesh(list, zone.mood.dusk ? 0.85 : 0);
}

// ים רחוק, לאזורים שרואים את האופק מלמעלה
export function farSea(engine, y, size = 52000) {
  const noise = engine.tex.get('noise');
  const m = new THREE.MeshStandardMaterial({ color: '#0c4460', roughness: 0.3 });
  m.onBeforeCompile = (s) => {
    s.uniforms.tNoise = { value: noise };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSp;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vSp = position.xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSp; uniform sampler2D tNoise;')
      .replace('#include <normal_fragment_maps>', `{ vec4 a = texture2D( tNoise, vSp * 0.0061 + uAtmT.x * 0.0009 ), b = texture2D( tNoise, vSp.yx * 0.0017 - uAtmT.x * 0.0004 );
        normal = normalize( mat3( viewMatrix ) * normalize( vec3( ( a.x + b.y - 1.0 ) * 0.32, 1.0, ( a.y + b.x - 1.0 ) * 0.32 ) ) ); diffuseColor.rgb *= 0.8 + 0.5 * b.z; }`);
  };
  m.customProgramCacheKey = () => 'farsea';
  // טבעות שהולכות ומתרחבות, כדי שהאובך יחושב היטב עד קו האופק
  const g = new THREE.RingGeometry(1, size, 72, 14);
  const gp = g.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i);
    const y2 = gp.getY(i);
    const l = Math.hypot(x, y2);
    const k = (size * Math.pow((l - 1) / (size - 1), 3) + 1) / l;
    gp.setXY(i, x * k, y2 * k);
  }
  g.rotateX(-Math.PI / 2);
  const me = new THREE.Mesh(g, m);
  me.position.y = y;
  me.frustumCulled = false;
  return me;
}
