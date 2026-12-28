// צמחייה: דקלים, אשוחים מושלגים, עצי עלים, שיחים, סלעים ודשא. כל הטקסטורות מצוירות בקוד.
import * as THREE from '../../vendor/three.min.js';
import { mergeGeos, tubeGeo, mat4 } from '../core/geo.js';
import { rng, noise2, fbm2, clamp, lerp } from '../core/math.js';

const cache = new Map();
const once = (k, f) => {
  if (!cache.has(k)) cache.set(k, f());
  return cache.get(k);
};

// ציור כפול: צבע אטום ומסכת שקיפות נפרדת, כדי שלא יופיעו שוליים כהים
function cutout(w, h, bg, draw) {
  const mk = (mask) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d');
    x.fillStyle = mask ? '#000' : bg;
    x.fillRect(0, 0, w, h);
    draw(x, (col) => (mask ? '#fff' : col), mask);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = mask ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  return { map: mk(false), alphaMap: mk(true) };
}

const hsl = (h, s, l) => `hsl(${h.toFixed(0)} ${s.toFixed(0)}% ${l.toFixed(0)}%)`;

// ---- חומר עלווה ----
// sway: תנודה לפי גובה, flutter: רטט עלים, trans: אור שעובר דרך העלה, snow: שלג על הצד העליון
export function foliageMaterial(tex, { sway = 0.02, flutter = 0.02, trans = 0.6, rough = 0.72, color = '#ffffff', cut = 0.42, double = true, snow = 0 } = {}) {
  const m = new THREE.MeshStandardMaterial({ map: tex.map, alphaMap: tex.alphaMap, alphaTest: cut, side: double ? THREE.DoubleSide : THREE.FrontSide, roughness: rough, color });
  m.alphaToCoverage = false;
  m.onBeforeCompile = (s) => {
    s.uniforms.uWindK = { value: new THREE.Vector4(sway, flutter, trans, snow) };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uAtmT; uniform vec4 uWindK; varying float vTint; varying vec3 vFolN;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = vec3( instanceMatrix[3].x, 0.0, instanceMatrix[3].z );
        #else
          vec3 ip = vec3( modelMatrix[3].x, 0.0, modelMatrix[3].z );
        #endif
        vTint = fract( ip.x * 0.371 + ip.z * 0.577 );
        float wt = uAtmT.x; float gust = 0.65 + 0.35 * sin( wt * 0.37 + ip.x * 0.021 + ip.z * 0.017 );
        float hh = max( position.y, 0.0 );
        transformed.xz += vec2( sin( wt * 1.25 + vTint * 6.0 ), cos( wt * 0.93 + vTint * 9.0 ) ) * uWindK.x * gust * hh * hh * 0.12;
        transformed += vec3( sin( wt * 5.1 + position.x * 3.1 + position.y * 1.7 ), cos( wt * 4.3 + position.z * 2.9 ), sin( wt * 4.7 + position.y * 2.3 ) ) * uWindK.y * gust * clamp( length( position.xz ) * 0.5, 0.0, 1.0 );`,
      )
      .replace('#include <fog_vertex>', '#include <fog_vertex>\n vFolN = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTint; uniform vec4 uWindK; varying vec3 vFolN;')
      .replace(
        '#include <alphamap_fragment>',
        `float fa = texture2D( alphaMap, vAlphaMapUv ).g; vec2 tx = vAlphaMapUv * vec2( textureSize( alphaMap, 0 ) ); float ml = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
        diffuseColor.a *= fa * ( 1.0 + ml * 0.3 );
        diffuseColor.rgb *= 0.8 + 0.4 * vTint;`,
      )
      .replace('#include <normal_fragment_begin>', 'float faceDirection = gl_FrontFacing ? 1.0 : - 1.0; vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;')
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        #ifdef USE_FOG
          { vec3 vd = normalize( vFogRay ); float bk = max( dot( vd, uAtmA.xyz ), 0.0 ); reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3( 1.0, 1.05, 0.45 ) * uWindK.z * ( 0.07 + 0.5 * bk * bk * bk ); }
        #endif`,
      );
  };
  m.customProgramCacheKey = () => 'foliage';
  return m;
}

// ---- דקל ----
const frondTex = () =>
  once('frond', () =>
    cutout(256, 1024, '#5c7a2c', (x, c, mask) => {
      const r = rng(5);
      const cx = 128;
      const N = 74;
      for (let pass = 0; pass < 2; pass++)
        for (let i = 0; i < N; i++) {
          const t = i / (N - 1);
          for (const s of [-1, 1]) {
            const y = 1010 - t * 950;
            const len = 118 * Math.pow(Math.sin(Math.PI * clamp(0.1 + t * 0.86)), 0.55) * r.range(0.86, 1);
            const ang = lerp(0.35, 1.12, t) + r.range(-0.07, 0.07);
            const ex = cx + s * Math.cos(ang) * len;
            const ey = y - Math.sin(ang) * len * 0.95;
            const w = lerp(7.2, 4.2, t);
            x.fillStyle = c(hsl(r.range(74, 98), r.range(38, 58), r.range(24, 40) + pass * 3));
            x.beginPath();
            x.moveTo(cx, y + w * 0.5);
            x.quadraticCurveTo(lerp(cx, ex, 0.5) + s * 6, lerp(y, ey, 0.5) + w, ex, ey);
            x.quadraticCurveTo(lerp(cx, ex, 0.5), lerp(y, ey, 0.5) - w * 0.55, cx, y - w * 0.6);
            x.fill();
            if (!mask) {
              x.strokeStyle = hsl(80, 45, 52);
              x.globalAlpha = 0.35;
              x.lineWidth = 0.8;
              x.beginPath();
              x.moveTo(cx, y);
              x.lineTo(ex, ey);
              x.stroke();
              x.globalAlpha = 1;
            }
          }
        }
      x.strokeStyle = c('#9a9448');
      x.lineWidth = 7;
      x.beginPath();
      x.moveTo(cx, 1024);
      x.lineTo(cx, 60);
      x.stroke();
    }),
  );

function palmGeo(seed, height = 8) {
  const r = rng(seed);
  const lean = r.range(0.4, 1.7);
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    pts.push([lean * t * t * 1.4, t * height - 0.3, Math.sin(t * 2) * 0.16]);
  }
  const trunk = tubeGeo(pts, (t) => lerp(0.19, 0.115, Math.pow(t, 0.6)) + 0.09 * Math.exp(-t * 26), 10);
  // טבעות גזע
  const top = pts[12];
  const leaves = [];
  const n = 21;
  for (let i = 0; i < n; i++) {
    const ring = i / n;
    const a = i * 2.39996 + r.range(-0.15, 0.15);
    const up = lerp(1.15, -0.62, Math.pow(ring, 1.15)) + r.range(-0.08, 0.08); // זווית יציאה
    const L = r.range(2.5, 3.1) * (ring < 0.2 ? 0.82 : 1);
    const S = 8;
    const pos = [];
    const nor = [];
    const uv = [];
    const idx = [];
    let px = 0.06;
    let py = 0;
    let ang = up;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    for (let k = 0; k <= S; k++) {
      const t = k / S;
      const w = 0.46 * (0.75 + 0.25 * Math.sin(Math.PI * t));
      const fold = 0.16 * (1 - t * 0.5);
      for (const q of [-1, 0, 1]) {
        const lx = px;
        const ly = py - Math.abs(q) * fold - (1 - Math.abs(q)) * 0;
        pos.push(top[0] + ca * lx - sa * q * w, top[1] + 0.26 + ly, top[2] + sa * lx + ca * q * w);
        const nx = -Math.sin(ang) * 0.6;
        const nl = Math.hypot(nx, Math.cos(ang) + 0.4, q * 0.45);
        nor.push((ca * nx - sa * q * 0.45) / nl, (Math.cos(ang) + 0.4) / nl, (sa * nx + ca * q * 0.45) / nl);
        uv.push(0.5 + q * 0.5, t * 0.985 + 0.01);
      }
      px += (Math.cos(ang) * L) / S;
      py += (Math.sin(ang) * L) / S;
      ang -= (0.2 + 0.24 * t) * (1.15 + ring * 0.25);
    }
    for (let k = 0; k < S; k++)
      for (let q = 0; q < 2; q++) {
        const b = k * 3 + q;
        idx.push(b, b + 1, b + 3, b + 1, b + 4, b + 3);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    leaves.push({ g, m: null });
  }
  return { trunk, leaves: mergeGeos(leaves) };
}

// ---- אשוח ----
const firTex = (snow) =>
  once('fir' + snow, () =>
    cutout(512, 256, snow ? '#4d625c' : '#27401f', (x, c, mask) => {
      const r = rng(9);
      const stem = (x0, y0, x1, y1, w) => {
        x.strokeStyle = c('#4a3524');
        x.lineWidth = w;
        x.beginPath();
        x.moveTo(x0, y0);
        x.lineTo(x1, y1);
        x.stroke();
      };
      const needles = (x0, y0, x1, y1, len, n) => {
        const dx = x1 - x0;
        const dy = y1 - y0;
        const L = Math.hypot(dx, dy);
        for (let i = 0; i < n; i++) {
          const t = i / n;
          const s = r.sign();
          const a = Math.atan2(dy, dx) + s * r.range(0.45, 1.05);
          const l = len * r.range(0.7, 1.1) * (1 - t * 0.45);
          x.strokeStyle = c(hsl(r.range(96, 136), r.range(24, 44), r.range(13, 30)));
          x.lineWidth = r.range(1.5, 2.6);
          x.beginPath();
          x.moveTo(x0 + dx * t, y0 + dy * t);
          x.lineTo(x0 + dx * t + Math.cos(a) * l, y0 + dy * t + Math.sin(a) * l);
          x.stroke();
        }
        return L;
      };
      const twigs = [];
      for (let i = 0; i < 15; i++) {
        const t = i / 15;
        for (const s of [-1, 1]) {
          const x0 = 14 + t * 440;
          const l = lerp(126, 34, Math.pow(t, 0.8)) * r.range(0.8, 1.05);
          const a = s * lerp(0.98, 0.55, t);
          twigs.push([x0, 128, x0 + Math.cos(a) * l, 128 + Math.sin(a) * l]);
        }
      }
      for (const [a, b, d, e] of twigs) {
        stem(a, b, d, e, 2.4);
        needles(a, b, d, e, 21, 62);
      }
      stem(0, 128, 490, 128, 7);
      needles(20, 128, 505, 128, 23, 190);
      if (snow && !mask)
        for (const [a, b, d, e] of [...twigs, [30, 128, 480, 128]])
          for (let i = 0; i < 9; i++) {
            const t = r();
            x.fillStyle = `rgba(${r.int(226, 246)},${r.int(236, 250)},255,${r.range(0.45, 0.95)})`;
            x.beginPath();
            x.ellipse(lerp(a, d, t) + r.range(-3, 3), lerp(b, e, t) + r.range(-3, 3), r.range(5, 12), r.range(2.5, 6), Math.atan2(e - b, d - a), 0, 7);
            x.fill();
          }
    }),
  );

function firGeo(seed, H = 9, detail = 1) {
  const r = rng(seed);
  const trunk = tubeGeo([[0, -0.4, 0], [0.03, H * 0.4, 0.02], [0, H * 0.96, 0]], (t) => lerp(0.17, 0.02, t) * (H / 9), 7);
  const parts = [];
  const whorls = Math.round(17 * (0.55 + 0.45 * detail));
  for (let w = 0; w < whorls; w++) {
    const t = w / (whorls - 1);
    const y = lerp(0.1 * H, 0.965 * H, Math.pow(t, 0.92));
    const R = H * 0.29 * Math.pow(1 - t, 0.82) + 0.24;
    const n = Math.max(3, Math.round(lerp(8.4, 4, t) * (0.65 + 0.35 * detail)));
    const off = r() * 6.28;
    for (let i = 0; i < n; i++) {
      const a = off + (i / n) * 6.283 + r.range(-0.2, 0.2);
      const L = R * r.range(0.8, 1.12);
      const droop = lerp(0.42, -0.5, t) + r.range(-0.1, 0.1);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const pos = [];
      const nor = [];
      const uv = [];
      const idx = [];
      const S = detail > 0.6 ? 3 : 1;
      const wd = L * 0.41;
      for (let k = 0; k <= S; k++) {
        const s = k / S;
        const rr = L * s;
        const yy = y - droop * L * s + 0.16 * L * s * s;
        for (const q of [-1, 1]) {
          pos.push(ca * rr - sa * q * wd, yy - Math.abs(q) * 0.05 * L, sa * rr + ca * q * wd);
          const nx = 0.55;
          const l = Math.hypot(nx, 1, q * 0.35);
          nor.push((ca * nx - sa * q * 0.35) / l, 1 / l, (sa * nx + ca * q * 0.35) / l);
          uv.push(s, 0.5 + q * 0.5);
        }
      }
      for (let k = 0; k < S; k++) idx.push(k * 2, k * 2 + 2, k * 2 + 1, k * 2 + 1, k * 2 + 2, k * 2 + 3);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      parts.push({ g, m: null });
    }
  }
  return { trunk, leaves: mergeGeos(parts) };
}

// ---- עץ עלים ----
const leafTex = (kind) =>
  once('leaf' + kind, () =>
    cutout(512, 512, kind === 'dry' ? '#7a7a3a' : '#3f5f22', (x, c, mask) => {
      const r = rng(kind === 'dry' ? 31 : 21);
      for (let i = 0; i < 300; i++) {
        const a = r() * 6.283;
        const d = Math.pow(r(), 0.55) * 218;
        const px = 256 + Math.cos(a) * d;
        const py = 256 + Math.sin(a) * d;
        const l = r.range(19, 31);
        const w = l * r.range(0.36, 0.48);
        const rot = a + r.range(-1.1, 1.1);
        x.save();
        x.translate(px, py);
        x.rotate(rot);
        const L = r.range(18, 36) + (i / 300) * 8;
        x.fillStyle = c(kind === 'dry' ? hsl(r.range(58, 82), 34, L + 8) : hsl(r.range(78, 106), r.range(38, 56), L));
        x.beginPath();
        x.moveTo(-l, 0);
        x.quadraticCurveTo(0, -w * 1.25, l, 0);
        x.quadraticCurveTo(0, w * 1.25, -l, 0);
        x.fill();
        if (!mask) {
          x.fillStyle = 'rgba(255,255,210,0.10)';
          x.beginPath();
          x.moveTo(-l, 0);
          x.quadraticCurveTo(0, -w * 1.25, l, 0);
          x.fill();
          x.strokeStyle = 'rgba(220,230,150,0.35)';
          x.lineWidth = 1;
          x.beginPath();
          x.moveTo(-l, 0);
          x.lineTo(l, 0);
          x.stroke();
        }
        x.restore();
      }
    }),
  );

function treeGeo(seed, H = 7.5, detail = 1) {
  const r = rng(seed);
  const wood = [];
  const blobs = [];
  const trunkH = H * r.range(0.3, 0.38);
  const bx = r.range(-0.3, 0.3);
  const bz = r.range(-0.3, 0.3);
  wood.push({ g: tubeGeo([[0, -0.4, 0], [bx * 0.3, trunkH * 0.5, bz * 0.3], [bx, trunkH, bz], [bx * 1.4, H * 0.62, bz * 1.2]], (t) => lerp(0.21, 0.08, t) + 0.16 * Math.exp(-t * 15), detail > 0.6 ? 10 : 6), m: null });
  const n = Math.round(lerp(4, 7, detail));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + r.range(-0.3, 0.3);
    const y0 = trunkH * r.range(0.86, 1.25);
    const L = H * r.range(0.24, 0.34);
    const up = r.range(0.5, 1.05);
    const e = [bx + Math.cos(a) * L * Math.cos(up), y0 + L * Math.sin(up) + 0.35, bz + Math.sin(a) * L * Math.cos(up)];
    wood.push({ g: tubeGeo([[bx * 0.9, y0, bz * 0.9], [lerp(bx, e[0], 0.55), lerp(y0, e[1], 0.42), lerp(bz, e[2], 0.55)], e], (t) => lerp(0.09, 0.03, t), 6), m: null });
    blobs.push([...e, H * r.range(0.17, 0.22)]);
  }
  for (let i = 0; i < 5; i++) blobs.push([bx + r.range(-0.9, 0.9), H * r.range(0.66, 0.86), bz + r.range(-0.9, 0.9), H * r.range(0.17, 0.23)]);
  const C = [bx, H * 0.64, bz];
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  for (const [x, y, z, R] of blobs) {
    const m = Math.round(lerp(9, 24, detail));
    for (let i = 0; i < m; i++) {
      // נקודות על פני כדור, בעיקר בחלק החיצוני
      const u = r.range(-0.75, 1);
      const a = r() * 6.283;
      const q = Math.sqrt(1 - u * u);
      const d = R * r.range(0.62, 1.02);
      const px = x + q * Math.cos(a) * d;
      const py = y + u * d * 0.86;
      const pz = z + q * Math.sin(a) * d;
      const s = R * r.range(0.52, 0.74) * (detail > 0.6 ? 1 : 1.35);
      // כיוון הקלף: בערך משיק לכדור
      const nx = q * Math.cos(a) + r.range(-0.5, 0.5);
      const ny = u + r.range(-0.3, 0.6);
      const nz = q * Math.sin(a) + r.range(-0.5, 0.5);
      const N = new THREE.Vector3(nx, ny, nz).normalize();
      const T = new THREE.Vector3(r.range(-1, 1), r.range(-0.3, 0.3), r.range(-1, 1)).cross(N).normalize();
      const B = new THREE.Vector3().crossVectors(N, T);
      const b = pos.length / 3;
      // נורמל כדורי לכל הצמרת נותן הצללה רכה ונפח
      const G = new THREE.Vector3((px - C[0]) * 0.75 + (px - x) * 0.9, (py - C[1]) * 0.75 + (py - y) * 0.9 + 0.35, (pz - C[2]) * 0.75 + (pz - z) * 0.9).normalize();
      for (const [e, f] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        pos.push(px + (T.x * e + B.x * f) * s, py + (T.y * e + B.y * f) * s, pz + (T.z * e + B.z * f) * s);
        nor.push(G.x, G.y, G.z);
        uv.push(e * 0.5 + 0.5, f * 0.5 + 0.5);
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return { trunk: mergeGeos(wood), leaves: g };
}

function bushGeo(seed, detail = 1) {
  const r = rng(seed);
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  const n = Math.round(34 * detail);
  for (let i = 0; i < n; i++) {
    const u = r.range(0.02, 1);
    const a = r() * 6.283;
    const q = Math.sqrt(1 - u * u);
    const d = r.range(0.55, 0.95);
    const p = [q * Math.cos(a) * d, u * d * 0.82, q * Math.sin(a) * d];
    const N = new THREE.Vector3(p[0] + r.range(-0.4, 0.4), p[1] + r.range(-0.1, 0.5), p[2] + r.range(-0.4, 0.4)).normalize();
    const T = new THREE.Vector3(r.range(-1, 1), r.range(-0.3, 0.3), r.range(-1, 1)).cross(N).normalize();
    const B = new THREE.Vector3().crossVectors(N, T);
    const s = r.range(0.3, 0.44);
    const b = pos.length / 3;
    const G = new THREE.Vector3(p[0], p[1] + 0.4, p[2]).normalize();
    for (const [e, f] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(p[0] + (T.x * e + B.x * f) * s, Math.max(-0.1, p[1] + (T.y * e + B.y * f) * s), p[2] + (T.z * e + B.z * f) * s);
      nor.push(G.x, G.y, G.z);
      uv.push(e * 0.5 + 0.5, f * 0.5 + 0.5);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return { leaves: g };
}

// עשב גבוה בגושים, לדיונות ולשולי שבילים
const tuftTex = (dry) =>
  once('tuft' + dry, () =>
    cutout(256, 256, dry ? '#a89a5c' : '#4f6b2a', (x, c) => {
      const r = rng(14);
      for (let i = 0; i < 70; i++) {
        const x0 = 128 + r.range(-46, 46);
        const h = r.range(120, 244);
        const bend = (x0 - 128) * r.range(0.6, 1.9) + r.range(-26, 26);
        const w = r.range(2.2, 4.4);
        x.fillStyle = c(dry ? hsl(r.range(42, 62), r.range(30, 48), r.range(38, 62)) : hsl(r.range(74, 100), r.range(36, 52), r.range(20, 40)));
        x.beginPath();
        x.moveTo(x0 - w, 256);
        x.quadraticCurveTo(x0 - w * 0.7 + bend * 0.2, 256 - h * 0.6, x0 + bend, 256 - h);
        x.quadraticCurveTo(x0 + w * 0.7 + bend * 0.2, 256 - h * 0.6, x0 + w, 256);
        x.fill();
      }
    }),
  );
function tuftGeo() {
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI;
    const b = pos.length / 3;
    for (const [e, f] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      pos.push(Math.cos(a) * e * 0.5, f * 0.8 - 0.04, Math.sin(a) * e * 0.5);
      nor.push(Math.cos(a) * e * 0.3, 0.95, Math.sin(a) * e * 0.3);
      uv.push(e * 0.5 + 0.5, f * 0.98 + 0.01);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return { leaves: g };
}

// ---- סלעים ----
export function rockGeo(seed, detail = 3) {
  const g0 = new THREE.IcosahedronGeometry(1, detail);
  const p = g0.attributes.position;
  const v = new THREE.Vector3();
  const s = seed * 7.13;
  // כמה מישורי חיתוך נותנים פאות שבורות
  const r = rng(seed);
  const planes = Array.from({ length: 9 }, () => [new THREE.Vector3(r.range(-1, 1), r.range(-0.6, 1), r.range(-1, 1)).normalize(), r.range(0.62, 0.92)]);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let d = 1;
    for (const [n, k] of planes) {
      const c = v.dot(n);
      if (c > 0.01) d = Math.min(d, k / c);
    }
    d *= 1 + 0.09 * fbm2(v.x * 2.3 + s, v.y * 2.3 + v.z * 1.9, 3) + 0.05 * noise2(v.x * 6 + v.y * 5, v.z * 6 + s);
    v.multiplyScalar(d);
    v.y *= 0.74;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g0.computeVertexNormals();
  const uv = g0.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) * 1.2 + p.getY(i) * 0.4, p.getZ(i) * 1.2 + p.getY(i) * 0.6);
  // איחוי קודקודים כפולים לנורמלים חלקים
  const map = new Map();
  const nn = g0.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!map.has(k)) map.set(k, new THREE.Vector3());
    map.get(k).add(v.fromBufferAttribute(nn, i));
  }
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    v.copy(map.get(k)).normalize().lerp(new THREE.Vector3().fromBufferAttribute(nn, i), 0.35).normalize();
    nn.setXYZ(i, v.x, v.y, v.z);
  }
  g0.setIndex(Array.from({ length: p.count }, (_, i) => i));
  return g0;
}

// סלע עם הקרנה תלת-צידית, ושלג או חול על החלק העליון
export function rockMaterial(engine, { top = null, topAmount = 0.5, tint = '#ffffff', wet = null } = {}) {
  const rk = engine.tex.get('rock');
  const tp = top ? engine.tex.get(top) : null;
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, color: tint });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tR: { value: rk.map }, tRn: { value: rk.normalMap }, tTop: { value: tp?.map ?? rk.map }, uTop: { value: new THREE.Vector4(top ? topAmount : 9, wet ?? -999, 0, 0) } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRw; varying vec3 vRn;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { mat4 im = modelMatrix;
        #ifdef USE_INSTANCING
          im = modelMatrix * instanceMatrix;
        #endif
        vRw = ( im * vec4( position, 1.0 ) ).xyz; vRn = normalize( mat3( im ) * normal ); }`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRw; varying vec3 vRn; uniform sampler2D tR, tRn, tTop; uniform vec4 uTop; float rkRough = 0.9; vec3 rkN = vec3( 0.0 );')
      .replace('#include <map_fragment>', `
        { vec3 a = pow( abs( normalize( vRn ) ), vec3( 5.0 ) ); a /= a.x + a.y + a.z; vec3 q = vRw * 0.36;
          vec3 c = texture2D( tR, q.zy ).rgb * a.x + texture2D( tR, q.xz ).rgb * a.y + texture2D( tR, q.xy ).rgb * a.z;
          vec3 nx = texture2D( tRn, q.zy ).xyz * 2.0 - 1.0, ny = texture2D( tRn, q.xz ).xyz * 2.0 - 1.0, nz = texture2D( tRn, q.xy ).xyz * 2.0 - 1.0; float hh = texture2D( tRn, q.xz * 1.0 ).a;
          rkN = vec3( 0.0, nx.y, nx.x ) * a.x + vec3( ny.x, 0.0, ny.y ) * a.y + vec3( nz.x, nz.y, 0.0 ) * a.z;
          float t = smoothstep( uTop.x - 0.12, uTop.x + 0.16, normalize( vRn ).y + ( hh - 0.5 ) * 0.45 ); vec3 tc = texture2D( tTop, vRw.xz * 0.45 ).rgb;
          float wt = smoothstep( uTop.y + 0.9, uTop.y - 0.2, vRw.y + ( hh - 0.5 ) * 0.6 );
          c *= 1.0 - 0.55 * wt; rkRough = mix( 0.9, 0.32, wt );
          diffuseColor.rgb *= mix( c, tc, t ); rkN *= 1.0 - t * 0.7; rkRough = mix( rkRough, 0.85, t ); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rkRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize( normal + mat3( viewMatrix ) * rkN * 0.9 );');
  };
  m.customProgramCacheKey = () => 'rock3';
  return m;
}

// ---- פיזור עצמים ----
// variants: [{ parts: [[geo, mat, castShadow]], far?: ... }]. items: [x, y, z, scale, rotY, variant?]
// perCell: צורה אחת לכל תא, כדי לחסוך קריאות ציור
export function scatter(variants, items, { cell = 90, cast = true, receive = true, perCell = false } = {}) {
  const group = new THREE.Group();
  const cells = new Map();
  items.forEach((it, i) => {
    const cx = Math.floor(it[0] / cell);
    const cz = Math.floor(it[2] / cell);
    const vi = perCell ? (((cx * 7 + cz * 13) % variants.length) + variants.length) % variants.length : (it[5] ?? i % variants.length);
    const k = `${vi}|${cx}|${cz}`;
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(it);
  });
  const M = new THREE.Matrix4();
  for (const [k, list] of cells) {
    const v = variants[+k.split('|')[0]];
    for (const [geo, mat, c = true] of v.parts) {
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((it, i) => {
        const s = it[3];
        M.copy(mat4([it[0], it[1], it[2]], [it[6] ?? 0, it[4], it[7] ?? 0], Array.isArray(s) ? s : [s, s, s]));
        im.setMatrixAt(i, M);
      });
      im.castShadow = cast && c;
      im.receiveShadow = receive;
      im.computeBoundingSphere();
      im.matrixAutoUpdate = false;
      group.add(im);
    }
  }
  return group;
}

export class Flora {
  constructor(engine) {
    this.e = engine;
    this.bark = engine.tex.material('bark', { color: '#d8cabb' });
    this.mats = [];
  }
  _m(k, f) {
    this[k] ??= f();
    return this[k];
  }
  palms(items) {
    const mat = this._m('palmM', () => foliageMaterial(frondTex(), { sway: 0.03, flutter: 0.05, trans: 0.95, rough: 0.55 }));
    const tr = this._m('palmT', () => this.e.tex.material('bark', { color: '#e0cdb2' }));
    const vs = [11, 23, 37].map((s, i) => {
      const g = palmGeo(s, 6.6 + i * 1.2);
      return { parts: [[g.trunk, tr], [g.leaves, mat]] };
    });
    return scatter(vs, items, { cell: 80 });
  }
  // יער אשוחים: לכל תא רשת מפורטת לקרוב ורשת דלילה לרחוק, שמטילה גם את הצל
  firs(items, { snow = true, detail = 1, cell = 72, near = 40, cast = true, hi = true } = {}) {
    const mat = this._m('firM' + snow, () => foliageMaterial(firTex(snow), { sway: 0.006, flutter: 0.012, trans: 0.25, rough: 0.85, cut: 0.34 }));
    const H = [7.5, 9.2, 10.6];
    const seeds = [3, 8, 15];
    const light = seeds.map((s, i) => {
      const g = firGeo(s, H[i], 0.3);
      // ברחוק הגזע משתמש בפס הענף שבטקסטורה, כך שכל העץ מצויר בקריאה אחת
      const uv = g.trunk.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, 0.015, 0.5);
      return { parts: [[mergeGeos([{ g: g.trunk }, { g: g.leaves }]), mat]] };
    });
    const g = new THREE.Group();
    const lo = scatter(light, items, { cell, cast, perCell: true });
    g.add(lo);
    if (!hi) return g;
    const full = seeds.map((s, i) => {
      const q = firGeo(s, H[i], detail);
      return { parts: [[q.leaves, mat], [q.trunk, this.bark]] };
    });
    const top = scatter(full, items, { cell, cast: false, perCell: true });
    g.add(top);
    const pairs = lo.children.map((m, i) => ({ lo: m, hi: [top.children[i * 2], top.children[i * 2 + 1]], c: m.boundingSphere.center, r: m.boundingSphere.radius, n: m.count, on: false }));
    for (const q of pairs) {
      q.lo.onBeforeRender = () => {
        if (q.on) q.lo.count = 0;
      };
      q.lo.onAfterRender = () => {
        q.lo.count = q.n;
      };
    }
    g.userData.lod = (p) => {
      for (const q of pairs) {
        q.on = Math.hypot(p.x - q.c.x, p.z - q.c.z) - q.r < near;
        q.hi[0].visible = q.hi[1].visible = q.on;
      }
    };
    return g;
  }
  trees(items, { detail = 1, dry = false } = {}) {
    const mat = this._m('leafM' + dry, () => foliageMaterial(leafTex(dry ? 'dry' : 'green'), { sway: 0.012, flutter: 0.045, trans: 0.85, rough: 0.62 }));
    const vs = [4, 19, 42].map((s, i) => {
      const g = treeGeo(s, 6.8 + i * 1.3, detail);
      return { parts: [[g.trunk, this.bark], [g.leaves, mat]] };
    });
    return scatter(vs, items, { cell: 62, perCell: true });
  }
  bushes(items, { dry = false } = {}) {
    const mat = this._m('leafM' + dry, () => foliageMaterial(leafTex(dry ? 'dry' : 'green'), { sway: 0.012, flutter: 0.045, trans: 0.85, rough: 0.62 }));
    return scatter([2, 6].map((s) => ({ parts: [[bushGeo(s).leaves, mat]] })), items, { cell: 80, perCell: true });
  }
  tufts(items, { dry = true } = {}) {
    const mat = this._m('tuftM' + dry, () => foliageMaterial(tuftTex(dry), { sway: 0.5, flutter: 0.02, trans: 0.8, rough: 0.8, cut: 0.35 }));
    return scatter([{ parts: [[tuftGeo().leaves, mat, false]] }], items, { cell: 45, cast: false });
  }
  rocks(items, opt = {}) {
    const mat = rockMaterial(this.e, opt);
    return scatter([1, 2, 3, 5].map((s) => ({ parts: [[once('rock' + s, () => rockGeo(s, 4)), mat]] })), items, { cell: opt.cell ?? 80, perCell: !!opt.cell });
  }
}

// ---- דשא: להבים ממוחזרים סביב המצלמה ----
// field: { rect, fn(x, z) => [גובה, צפיפות], res }
export class Grass {
  constructor(engine, { field, radius = 26, count = 52000, height = 0.075, width = 0.011, colorA = '#33521a', colorB = '#7d9440', wind = 1 }) {
    const n = Math.round(count * engine.q.grass);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -0.62, 0.55, 0, 0.62, 0.55, 0, 0, 1, 0], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
    const r = rng(3);
    const a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      a[i * 4] = r() * radius * 2;
      a[i * 4 + 1] = r() * radius * 2;
      a[i * 4 + 2] = r() * 6.283;
      a[i * 4 + 3] = r();
    }
    g.setAttribute('iA', new THREE.InstancedBufferAttribute(a, 4));
    g.instanceCount = n;
    const [x0, z0, x1, z1] = field.rect;
    const nx = Math.round((x1 - x0) / field.res) + 1;
    const nz = Math.round((z1 - z0) / field.res) + 1;
    const d = new Uint16Array(nx * nz * 2);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const [h, k] = field.fn(x0 + ((x1 - x0) * i) / (nx - 1), z0 + ((z1 - z0) * j) / (nz - 1));
        d[(j * nx + i) * 2] = THREE.DataUtils.toHalfFloat(h);
        d[(j * nx + i) * 2 + 1] = THREE.DataUtils.toHalfFloat(k);
      }
    this.tex = new THREE.DataTexture(d, nx, nz, THREE.RGFormat, THREE.HalfFloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter;
    this.tex.needsUpdate = true;
    this.uC = { value: new THREE.Vector3() };
    const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, {
        uC: this.uC, tField: { value: this.tex }, uRect: { value: new THREE.Vector4(x0, z0, x1 - x0, z1 - z0) }, uG: { value: new THREE.Vector4(radius, height, width, wind) }, uCa: { value: new THREE.Color(colorA) }, uCb: { value: new THREE.Color(colorB) }, tNoise: { value: engine.tex.get('noise') },
      });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 iA; uniform vec3 uC; uniform sampler2D tField, tNoise; uniform vec4 uRect, uG, uAtmT; uniform vec3 uCa, uCb; varying vec3 vGc;')
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3( 0.0, 1.0, 0.0 );')
        .replace(
          '#include <begin_vertex>',
          `float R2 = uG.x * 2.0; vec2 gp = mod( iA.xy - uC.xz, R2 ) - uG.x + uC.xz; vec2 fu = ( gp - uRect.xy ) / uRect.zw; vec2 fd = texture2D( tField, fu ).rg;
          float inr = step( 0.0, fu.x ) * step( fu.x, 1.0 ) * step( 0.0, fu.y ) * step( fu.y, 1.0 ); float dd = length( gp - uC.xz );
          vec4 nz = texture2D( tNoise, gp * 0.021 ); float fade = 1.0 - smoothstep( uG.x * 0.45, uG.x * 0.96, dd );
          float gh = uG.y * ( 0.55 + 0.9 * iA.w ) * ( 0.7 + 0.7 * nz.x ) * step( iA.w * 0.98, fd.g * inr ) * fade; float wdt = uG.z * ( 1.0 + dd * 0.09 );
          float ca = cos( iA.z ), sa = sin( iA.z ); vec2 wv = vec2( sin( uAtmT.x * 1.7 + gp.x * 0.35 + gp.y * 0.21 ), cos( uAtmT.x * 1.3 + gp.y * 0.31 ) ) * 0.28 * uG.w;
          float y = position.y; vec3 transformed = vec3( gp.x + ca * position.x * wdt, fd.r + y * gh, gp.y + sa * position.x * wdt );
          transformed.xz += ( vec2( -sa, ca ) * ( 0.5 + iA.w * 0.9 ) + wv ) * y * y * gh * 0.8; if ( gh < 0.004 ) transformed = vec3( gp.x, -999.0, gp.y );
          vGc = mix( uCa, uCb, y * 0.8 + 0.2 * iA.w ) * ( 0.75 + 0.5 * nz.y );`,
        );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGc;')
        .replace('#include <map_fragment>', 'diffuseColor.rgb = vGc;')
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          #ifdef USE_FOG
            { float bk = max( dot( normalize( vFogRay ), uAtmA.xyz ), 0.0 ); reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3( 1.0, 1.05, 0.4 ) * 0.4 * bk * bk; }
          #endif`);
    };
    m.customProgramCacheKey = () => 'grass';
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
  }
  update(p) {
    this.uC.value.copy(p);
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.tex.dispose();
  }
}
