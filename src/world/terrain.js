// קרקע: רשת מחולקת לגושים עם רמות פירוט, חומר רב-שכבתי ועקבות נמשכים בשלג ובחול.
import * as THREE from '../../vendor/three.min.js';
import { TILE } from '../core/textures.js';

// weights(x, z, y, slope) => [w0, w1, w2, w3]. cell(cx, cz) => גודל תא במטרים
// lod: [מרחק לדילול פי 2, מרחק לדילול פי 4]. הדילול חולק את אותם קודקודים
export function buildTerrain({ x0, z0, x1, z1, chunk = 64, height, weights, cell, material, skirt = 2, skip = null, lod = null }) {
  const group = new THREE.Group();
  const lods = [];
  group.userData.lod = (p) => {
    for (const l of lods) {
      const d = Math.hypot(p.x - l.x, p.y - l.y, p.z - l.z) - l.r;
      const k = d > lod[1] ? 2 : d > lod[0] ? 1 : 0;
      if (l.g[k] !== l.m.geometry) l.m.geometry = l.g[k];
    }
  };
  for (let cz = z0; cz < z1 - 0.01; cz += chunk)
    for (let cx = x0; cx < x1 - 0.01; cx += chunk) {
      if (skip?.(cx, cz, chunk)) continue;
      const c = cell(cx + chunk / 2, cz + chunk / 2);
      const n = Math.max(1, Math.round(chunk / c));
      const w = n + 3; // שורת חצאית בכל צד
      const P = new Float32Array(w * w * 3);
      const N = new Float32Array(w * w * 3);
      const W = new Uint8Array(w * w * 4);
      // גבהים עם שוליים, כדי לחשב נורמלים בלי להעריך שוב
      const m = n + 3;
      const H = new Float32Array(m * m);
      const s = chunk / n;
      for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) H[j * m + i] = height(cx + (i - 1) * s, cz + (j - 1) * s);
      let lo = 1e9;
      let hi = -1e9;
      for (let j = 0; j < w; j++)
        for (let i = 0; i < w; i++) {
          const gi = Math.min(Math.max(i - 1, 0), n);
          const gj = Math.min(Math.max(j - 1, 0), n);
          const edge = i === 0 || j === 0 || i === w - 1 || j === w - 1;
          const k = j * w + i;
          const h = H[(gj + 1) * m + gi + 1];
          const dx = (H[(gj + 1) * m + gi + 2] - H[(gj + 1) * m + gi]) / (2 * s);
          const dz = (H[(gj + 2) * m + gi + 1] - H[gj * m + gi + 1]) / (2 * s);
          const l = Math.hypot(dx, 1, dz);
          const x = cx + gi * s;
          const z = cz + gj * s;
          P[k * 3] = x;
          P[k * 3 + 1] = h - (edge ? skirt : 0);
          P[k * 3 + 2] = z;
          N[k * 3] = -dx / l;
          N[k * 3 + 1] = 1 / l;
          N[k * 3 + 2] = -dz / l;
          const ww = weights(x, z, h, 1 - 1 / l);
          for (let q = 0; q < 4; q++) W[k * 4 + q] = Math.round(Math.min(1, Math.max(0, ww[q] || 0)) * 255);
          lo = Math.min(lo, h);
          hi = Math.max(hi, h);
        }
      const idx = w * w > 65535 ? new Uint32Array((w - 1) * (w - 1) * 6) : new Uint16Array((w - 1) * (w - 1) * 6);
      let q = 0;
      for (let j = 0; j < w - 1; j++)
        for (let i = 0; i < w - 1; i++) {
          const a = j * w + i;
          idx.set([a, a + w, a + 1, a + 1, a + w, a + w + 1], q);
          q += 6;
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(P, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
      g.setAttribute('aW', new THREE.BufferAttribute(W, 4, true));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.boundingBox = new THREE.Box3(new THREE.Vector3(cx, lo - skirt, cz), new THREE.Vector3(cx + chunk, hi, cz + chunk));
      g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(g, material);
      if (lod && n >= 16 && n % 4 === 0) {
        const gs = [g];
        for (const st of [2, 4]) {
          const rows = [0];
          for (let i = 1; i <= n + 1; i += st) rows.push(i);
          rows.push(n + 2);
          const R = rows.length;
          const ix = new Uint16Array((R - 1) * (R - 1) * 6);
          let c = 0;
          for (let j = 0; j < R - 1; j++)
            for (let i = 0; i < R - 1; i++) {
              const a = rows[j] * w + rows[i];
              const b = rows[j] * w + rows[i + 1];
              const d = rows[j + 1] * w + rows[i];
              ix.set([a, d, b, b, d, rows[j + 1] * w + rows[i + 1]], c);
              c += 6;
            }
          const q2 = new THREE.BufferGeometry();
          for (const k of ['position', 'normal', 'aW']) q2.setAttribute(k, g.getAttribute(k));
          q2.setIndex(new THREE.BufferAttribute(ix, 1));
          q2.boundingBox = g.boundingBox;
          q2.boundingSphere = g.boundingSphere;
          gs.push(q2);
        }
        const c0 = g.boundingSphere.center;
        mesh.userData.levels = gs;
        lods.push({ m: mesh, g: gs, x: c0.x, y: c0.y, z: c0.z, r: g.boundingSphere.radius });
      }
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
  return group;
}

// חומר קרקע: ארבע שכבות, מיזוג לפי גובה הטקסטורה, גיוון בקנה מידה גדול, והקרנה צידית לסלע
export function terrainMaterial(engine, { layers, tint = [], tracks = null, trackMode = 'snow', extraPars = '', extraWeights = '', extraColor = '', extraNormal = '', extraLight = '', uniforms = {}, rockLayer = -1, macro = 0.24, bump = 1 }) {
  const lab = engine.tex;
  const L = layers.map((n) => lab.get(n));
  const T = layers.map((n) => 1 / (TILE[n] ?? 2));
  const noise = lab.get('noise');
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  const u = { tNoise: { value: noise }, ...uniforms };
  L.forEach((t, i) => {
    u[`tM${i}`] = { value: t.map };
    u[`tN${i}`] = { value: t.normalMap };
  });
  if (tracks) Object.assign(u, tracks.uniforms);
  const n = layers.length;
  const col = (i) => {
    const c = new THREE.Color(tint[i] ?? '#ffffff');
    return `vec3( ${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)} )`;
  };
  const rough = { sand: 0.95, grass: 0.9, rock: 0.88, snow: 0.7, dirt: 0.96, asphalt: 0.86, concrete: 0.75, leafy: 0.95, tartan: 0.85 };
  let body = `
    vec3 wp = vTerP; vec2 xz = wp.xz; float tDist = length( vViewPosition );
    vec4 nA = texture2D( tNoise, xz * 0.0041 ), nB = texture2D( tNoise, xz * 0.031 );
    vec4 W = vTerW; float farMix = smoothstep( 14.0, 70.0, tDist );
    ${extraWeights}
    vec3 tcol = vec3( 0.0 ); vec3 tn = vec3( 0.0 ); float trough = 0.0; float tsum = 0.0; float hB = -9.0;`;
  for (let i = 0; i < n; i++) {
    const w = ['W.x', 'W.y', 'W.z', 'W.w'][i];
    const side = i === rockLayer;
    body += `
    vec4 c${i} = vec4( 0.0 ), n${i} = vec4( 0.5, 0.5, 1.0, 0.0 ); float h${i} = -9.0;
    if ( ${w} > 0.004 ) {
      vec2 uv = xz * ${T[i].toFixed(5)};
      ${side ? `vec3 an = abs( vTerN ); an = pow( an, vec3( 5.0 ) ); an /= an.x + an.y + an.z;
      c${i} = texture2D( tM${i}, wp.zy * ${T[i].toFixed(5)} ) * an.x + texture2D( tM${i}, uv ) * an.y + texture2D( tM${i}, wp.xy * ${T[i].toFixed(5)} ) * an.z;
      n${i} = texture2D( tN${i}, wp.zy * ${T[i].toFixed(5)} ) * an.x + texture2D( tN${i}, uv ) * an.y + texture2D( tN${i}, wp.xy * ${T[i].toFixed(5)} ) * an.z;
      c${i} = mix( c${i}, texture2D( tM${i}, uv * 0.21 ), farMix * 0.5 );`
    : `c${i} = texture2D( tM${i}, uv ); n${i} = texture2D( tN${i}, uv );
      vec4 cf = texture2D( tM${i}, uv * 0.173 + 0.31 ); c${i} = mix( c${i}, cf, 0.22 + 0.45 * farMix );`}
      h${i} = ${w} * 1.6 + n${i}.a * 0.7; hB = max( hB, h${i} );
    }`;
  }
  body += '\n hB -= 0.22;';
  for (let i = 0; i < n; i++) {
    const w = ['W.x', 'W.y', 'W.z', 'W.w'][i];
    body += `
    { float b = ${w} > 0.004 ? max( h${i} - hB, 0.0 ) : 0.0; tcol += c${i}.rgb * ${col(i)} * b; tn += ( n${i}.xyz * 2.0 - 1.0 ) * b; trough += ${(rough[layers[i]] ?? 0.9).toFixed(2)} * b; tsum += b; }`;
  }
  body += `
    tcol /= tsum; tn = normalize( tn / tsum ); trough /= tsum;
    float mac = ( nA.x - 0.5 ) * 1.3 + ( nB.y - 0.5 ) * 0.7;
    tcol *= 1.0 + mac * ${macro.toFixed(3)};
    vec2 tnXZ = tn.xy * ${bump.toFixed(2)} * ( 1.0 - 0.72 * smoothstep( 25.0, 160.0, tDist ) );`;
  if (tracks)
    body += `
    { vec2 td = abs( xz - uTrkC.xy ); float tf = 1.0 - smoothstep( uTrkC.z * 0.42, uTrkC.z * 0.485, max( td.x, td.y ) );
      if ( tf > 0.0 ) {
        vec2 tuv = xz / uTrkC.z; float px = uTrkC.w;
        vec2 t0 = texture2D( tTrk, tuv ).rg; float tx = texture2D( tTrk, tuv + vec2( px, 0.0 ) ).r, ty = texture2D( tTrk, tuv + vec2( 0.0, px ) ).r;
        float txm = texture2D( tTrk, tuv - vec2( px, 0.0 ) ).r, tym = texture2D( tTrk, tuv - vec2( 0.0, px ) ).r;
        vec2 gr = vec2( tx - txm, ty - tym ) * tf; float dp = t0.r * tf;
        tnXZ += gr * ${trackMode === 'snow' ? '1.5' : '1.15'};
        ${trackMode === 'snow'
    ? 'tcol = mix( tcol, tcol * vec3( 0.72, 0.80, 0.93 ), dp * 0.62 ); trough = mix( trough, 0.5, dp * 0.4 );'
    : 'tcol *= 1.0 - dp * 0.34;'}
      } }`;
  body += `\n${extraColor}\n diffuseColor.rgb = tcol;`;

  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aW; varying vec4 vTerW; varying vec3 vTerP; varying vec3 vTerN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vTerW = aW; vTerP = ( modelMatrix * vec4( position, 1.0 ) ).xyz; vTerN = normal;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec4 vTerW; varying vec3 vTerP; varying vec3 vTerN; uniform sampler2D tNoise;
        ${layers.map((_, i) => `uniform sampler2D tM${i}; uniform sampler2D tN${i};`).join('\n')}
        ${tracks ? 'uniform sampler2D tTrk; uniform vec4 uTrkC;' : ''}
        ${extraPars}`,
      )
      .replace('#include <map_fragment>', body)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = trough;')
      .replace(
        '#include <normal_fragment_maps>',
        `{ vec3 gn = normalize( vTerN ); vec3 wn = normalize( vec3( gn.x + tnXZ.x * gn.y, gn.y, gn.z + tnXZ.y * gn.y ) ); ${extraNormal} normal = normalize( mat3( viewMatrix ) * wn ); }`,
      )
      .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n' + extraLight);
  };
  const key = `ter${layers.join()}${trackMode}${!!tracks}${rockLayer}${extraColor.length}|${extraWeights.length}|${extraNormal.length}${macro}${bump}`;
  m.customProgramCacheKey = () => key;
  m.userData.uniforms = u;
  return m;
}

// עקבות: טקסטורה טורואידלית שנעה עם השחקן. חותמות נצברות בה ונשארות עד שמתרחקים
export class GroundTracks {
  constructor(engine, { size = 56, res = 1536 } = {}) {
    this.e = engine;
    this.size = size;
    this.res = res = Math.round(res * (engine.q.detail < 0.6 ? 0.5 : 1));
    this.rt = new THREE.WebGLRenderTarget(res, res, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.uniforms = { tTrk: { value: this.rt.texture }, uTrkC: { value: new THREE.Vector4(0, 0, size, 1.25 / res) } };
    this.max = 96;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); // u, v, חצי רוחב, חצי אורך
    this.b = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); // cos, sin, עומק, סוג
    g.setAttribute('iA', this.a);
    g.setAttribute('iB', this.b);
    this.g = g;
    const m = new THREE.ShaderMaterial({
      vertexShader: `attribute vec4 iA; attribute vec4 iB; varying vec2 vP; varying vec4 vB; varying vec2 vS;
        void main() { vP = position.xy; vB = iB; vS = iA.zw; vec2 p = position.xy * iA.zw; p = vec2( p.x * iB.x + p.y * iB.y, - p.x * iB.y + p.y * iB.x ); gl_Position = vec4( ( iA.xy + p ) * 2.0 - 1.0, 0.0, 1.0 ); }`,
      fragmentShader: `varying vec2 vP; varying vec4 vB; varying vec2 vS;
        void main() { float d; vec2 p = abs( vP );
          if ( vB.w < 0.5 ) { // טביעת נעל: עקב וכרית
            float a = length( ( vP - vec2( 0.0, 0.32 ) ) * vec2( 1.15, 1.6 ) ), b = length( ( vP - vec2( 0.0, -0.62 ) ) * vec2( 1.45, 2.7 ) ); d = 1.0 - smoothstep( 0.72, 1.0, min( a, b ) );
            d *= 0.8 + 0.2 * step( 0.0, sin( vP.y * 26.0 ) );
          } else if ( vB.w < 1.5 ) d = 1.0 - smoothstep( 0.62, 1.0, p.x ); // מסילה
          else d = 1.0 - smoothstep( 0.2, 1.0, length( vP ) ); // כתם רך
          gl_FragColor = vec4( d * vB.z, d, 0.0, 1.0 ); }`,
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true, fog: false, toneMapped: false,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.mesh);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.n = 0;
    this.cx = null;
    this.last = new Map();
    this.clear();
  }

  clear() {
    const r = this.e.renderer;
    const c = new THREE.Color();
    r.getClearColor(c);
    const a = r.getClearAlpha();
    r.setClearColor(0, 0);
    r.setRenderTarget(this.rt);
    r.clear(true, false, false);
    r.setRenderTarget(null);
    r.setClearColor(c, a);
    this.cx = null;
    this.last.clear();
  }

  stamp(x, z, angle, hw, hl, depth, kind) {
    const s = this.size;
    const uvx = x / s - Math.floor(x / s);
    const uvz = z / s - Math.floor(z / s);
    const m = Math.max(hw, hl) / s;
    const c = Math.cos(angle);
    const sn = Math.sin(angle);
    for (const ox of uvx < m ? [0, 1] : uvx > 1 - m ? [0, -1] : [0])
      for (const oz of uvz < m ? [0, 1] : uvz > 1 - m ? [0, -1] : [0]) {
        if (this.n >= this.max) return;
        this.a.setXYZW(this.n, uvx + ox, uvz + oz, hw / s, hl / s);
        this.b.setXYZW(this.n, c, sn, depth, kind);
        this.n++;
      }
  }
  // טביעת רגל. heading: כיוון ההליכה (0 = z+)
  foot(x, z, heading, depth = 0.8) {
    this.stamp(x, z, heading, 0.062, 0.155, depth, 0);
  }
  // קו רציף: id מזהה את הרצועה, כדי לחבר בין פריימים
  line(id, x, z, hw, depth) {
    const p = this.last.get(id);
    this.last.set(id, [x, z]);
    if (!p) return;
    const dx = x - p[0];
    const dz = z - p[1];
    const l = Math.hypot(dx, dz);
    if (l > 6) return;
    if (l < 0.04) {
      this.last.set(id, p);
      return;
    }
    this.stamp((x + p[0]) / 2, (z + p[1]) / 2, Math.atan2(dx, dz), hw, l / 2 + 0.03, depth, 1);
  }
  lift(id) {
    this.last.delete(id);
  }

  update(px, pz) {
    const r = this.e.renderer;
    const N = this.res;
    const s = this.size;
    const tx = Math.round((px / s) * N);
    const tz = Math.round((pz / s) * N);
    const clearStrip = (from, to, vertical) => {
      // ניקוי טורים שנכנסים לחלון
      let a = from;
      while (a < to) {
        const k = ((a % N) + N) % N;
        const len = Math.min(to - a, N - k);
        if (vertical) this.rt.scissor.set(k, 0, len, N);
        else this.rt.scissor.set(0, k, N, len);
        this.rt.scissorTest = true;
        r.setRenderTarget(this.rt);
        r.clear(true, false, false);
        a += len;
      }
    };
    if (this.cx === null || Math.abs(tx - this.cx) > N * 0.9 || Math.abs(tz - this.cz) > N * 0.9) {
      this.clear();
      this.cx = tx;
      this.cz = tz;
    }
    if (tx !== this.cx || tz !== this.cz) {
      const c = new THREE.Color();
      r.getClearColor(c);
      const al = r.getClearAlpha();
      r.setClearColor(0, 0);
      const h = N / 2;
      if (tx > this.cx) clearStrip(this.cx + h, tx + h, true);
      else if (tx < this.cx) clearStrip(tx - h, this.cx - h, true);
      if (tz > this.cz) clearStrip(this.cz + h, tz + h, false);
      else if (tz < this.cz) clearStrip(tz - h, this.cz - h, false);
      this.rt.scissorTest = false;
      this.rt.scissor.set(0, 0, N, N);
      r.setRenderTarget(null);
      r.setClearColor(c, al);
      this.cx = tx;
      this.cz = tz;
    }
    this.uniforms.uTrkC.value.x = px;
    this.uniforms.uTrkC.value.y = pz;
    if (this.n) {
      this.g.instanceCount = this.n;
      this.a.needsUpdate = this.b.needsUpdate = true;
      const ac = r.autoClear;
      r.autoClear = false;
      r.setRenderTarget(this.rt);
      r.render(this.scene, this.cam);
      r.setRenderTarget(null);
      r.autoClear = ac;
      this.n = 0;
    }
  }
  dispose() {
    this.rt.dispose();
    this.g.dispose();
    this.mesh.material.dispose();
  }
}
