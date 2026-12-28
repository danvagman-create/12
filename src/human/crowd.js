// קהל: דמויות שנאפות פעם אחת לתמונות קטנות, ואז מוצגות באלפים כלוחות דקים. מגיב לאירועים במחיאות כפיים ובקימה.
import * as THREE from '../../vendor/three.min.js';
import { Character } from './character.js';
import { eq } from './rig.js';
import { rng, damp, clamp } from '../core/math.js';

const CW = 1.3; // רוחב תא במטרים
const CH = 2.15;
const PX = 88; // פיקסלים למטר
const POSES = 4;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const LOOKS = [
  { body: 'A', hair: 'short', skin: '#c98f6b', hairC: '#2a1a10', top: {}, bottom: { hem: 0.09, loose: 0.014 }, pants: '#28323d' },
  { body: 'B', hair: 'long', skin: '#e0b08c', hairC: '#5a3a20', top: { sleeve: 0.14, hem: 0.95, loose: 0.009 }, bottom: { hem: 0.08, loose: 0.01 }, pants: '#33414f' },
  { body: 'A', hair: 'short', skin: '#7a4d33', hairC: '#120d0a', top: { sleeve: 0.53, loose: 0.02 }, bottom: { hem: 0.09, loose: 0.014 }, pants: '#6b5f4c', head: 'cap' },
  { body: 'B', hair: 'pony', skin: '#b9805c', hairC: '#1c120c', top: { sleeve: 0.5, loose: 0.012, hem: 0.9 }, bottom: { hem: 0.09, loose: 0.01 }, pants: '#20262c' },
  { body: 'A', hair: 'curly', skin: '#d7a27c', hairC: '#3b2414', top: { sleeve: 0.19, loose: 0.02 }, bottom: { hem: 0.52, loose: 0.016 }, pants: '#8b8371' },
  { body: 'B', hair: 'medium', skin: '#8f5e40', hairC: '#17100c', top: { sleeve: 0.2, loose: 0.012, hem: 0.92 }, bottom: { hem: 0.09, loose: 0.012 }, pants: '#4a5563' },
];
const TINTS = ['#e5482d', '#f4b73f', '#17899a', '#f3efe4', '#0d4a58', '#8fcbe0', '#c9cfd2', '#7d3b34', '#4d6b57', '#2f3a44', '#d9c7a4', '#b65b3a'];

function pose(rig, k, v) {
  rig.reset();
  const sit = k < 2;
  const tw = (v % 3) - 1;
  if (sit) {
    rig.hip.set(0, -0.5, -0.02);
    rig.rot('hips', -6, 0, 0);
    rig.rot('spine', 9, tw * 5, tw * 2);
    rig.rot('chest', 7, tw * 4, 0);
    rig.torso();
    rig.rot('neck', 0, tw * 9, 0);
    rig.leg('L', V(0.13, 0.085, 0.42), eq(0, 10, 0), V(0.2, 0.4, 1));
    rig.leg('R', V(-0.13, 0.085, 0.38 + 0.05 * tw), eq(0, -10, 0), V(-0.2, 0.4, 1));
    if (k === 0) {
      rig.arm('L', V(0.13, 0.62, 0.36), V(0.8, -0.3, -0.5));
      rig.arm('R', V(-0.13, 0.62, 0.34), V(-0.8, -0.3, -0.5));
    } else {
      rig.arm('L', V(0.045, 1.0, 0.42), V(0.8, -0.6, -0.2), rig.handQ('L', V(-0.3, 0.9, 0.3), V(-1, -0.1, 0)));
      rig.arm('R', V(-0.045, 1.0, 0.42), V(-0.8, -0.6, -0.2), rig.handQ('R', V(0.3, 0.9, 0.3), V(1, -0.1, 0)));
    }
  } else {
    rig.hip.set(0, -0.02, 0);
    rig.rot('spine', -3, tw * 6, tw * 3);
    rig.rot('chest', -5, 0, 0);
    rig.torso();
    rig.leg('L', V(0.13, 0.085, 0.02), eq(0, 10, 0), V(0.1, 0, 1));
    rig.leg('R', V(-0.13, 0.085, -0.03), eq(0, -10, 0), V(-0.1, 0, 1));
    const up = k === 2 ? 1 : 0;
    const one = v % 2;
    rig.arm('L', V(0.36 - 0.1 * up, 1.62 + 0.3 * up, 0.12), V(0.9, -0.3, -0.2));
    if (one && !up) rig.arm('R', V(-0.2, 1.2, 0.3), V(-0.8, -0.5, -0.2));
    else rig.arm('R', V(-0.36 + 0.1 * up, 1.62 + 0.3 * up, 0.12), V(-0.9, -0.3, -0.2));
    rig.fingers('L', 30, 40);
    rig.fingers('R', 30, 40);
  }
}

// אפיית אטלס הקהל. נעשית פעם אחת לכל המשחק
export async function bakeCrowd(engine) {
  if (engine._crowd) return engine._crowd;
  const n = LOOKS.length;
  const cw = Math.round(CW * PX);
  const ch = Math.round(CH * PX);
  const rt = new THREE.WebGLRenderTarget(cw * n, ch * POSES, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  rt.texture.anisotropy = 4;
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight('#dfe9f5', '#8a8378', 1.7));
  const d = new THREE.DirectionalLight('#fff6e8', 2.3);
  d.position.set(0.5, 1.3, 1);
  sc.add(d);
  const cam = new THREE.OrthographicCamera(-CW / 2, CW / 2, CH, 0, 0.1, 20);
  cam.position.set(0, 0, 8);
  // מבט מעט מלמטה, כמו מהמסלול
  cam.rotation.x = 0.0;
  const c = new Character(engine, { lod: 2.3, shadow: false });
  sc.add(c.group);
  const r = engine.renderer;
  const keep = { rt: r.getRenderTarget(), ac: r.autoClear, cc: r.getClearColor(new THREE.Color()), ca: r.getClearAlpha() };
  for (let i = 0; i < n; i++) {
    const L = LOOKS[i];
    c.setColors({ skin: L.skin, hair: L.hairC, top: '#dadada', topB: '#dadada', bottom: L.pants, bottomB: L.pants, shoe: '#c9c5bb', gear: '#dadada', gearB: '#dadada' });
    await c.dress({ body: L.body, hair: L.hair, top: L.top, bottom: L.bottom, shoes: {}, ...(L.head ? { headgear: L.head } : {}) });
    for (let k = 0; k < POSES; k++) {
      pose(c.rig, k, i);
      c.apply(1);
      r.setClearColor(0x6b6460, 0);
      r.autoClear = false;
      rt.viewport.set(i * cw, k * ch, cw, ch);
      rt.scissor.set(i * cw, k * ch, cw, ch);
      rt.scissorTest = true;
      r.setRenderTarget(rt);
      r.clear(true, true, true);
      r.render(sc, cam);
    }
  }
  rt.scissorTest = false;
  rt.viewport.set(0, 0, rt.width, rt.height);
  r.setRenderTarget(keep.rt);
  r.autoClear = keep.ac;
  r.setClearColor(keep.cc, keep.ca);
  c.dispose();
  engine._crowd = { tex: rt.texture, n, rt };
  return engine._crowd;
}

const quad = () => {
  const g = new THREE.PlaneGeometry(CW, CH, 1, 1);
  g.translate(0, CH / 2, 0);
  return g;
};

export class Crowd {
  // seats: [{ x, y, z, yaw, shade }]
  constructor(engine, atlas, seats, { seed = 3, color = '#ffffff', gain = 1 } = {}) {
    const n = seats.length;
    const r = rng(seed);
    this.u = { uEx: { value: 0 }, uTm: { value: 0 }, uGrid: { value: new THREE.Vector2(1 / atlas.n, 1 / POSES) } };
    const m = new THREE.MeshBasicMaterial({ map: atlas.tex, color: new THREE.Color(color).multiplyScalar(gain), alphaTest: 0.42, side: THREE.DoubleSide });
    m.alphaToCoverage = true;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 aP; attribute vec4 aC; // aP: מיקום וכיוון, aC: גוון, וריאציה ואקראיות
          attribute float aV;
          uniform float uEx, uTm; uniform vec2 uGrid; varying vec3 vTint;`)
        .replace('#include <uv_vertex>', `
          float rn = fract( aC.w * 7.13 + aV * 0.37 );
          float ex = uEx * 1.15;
          float st = step( rn, ex - 0.32 ), cl = step( rn, ex * 1.6 );
          float bt = fract( uTm * ( 2.1 + rn * 0.9 ) + aC.w );
          float fr = st > 0.5 ? 2.0 + step( 0.5, bt ) : cl * step( 0.5, fract( uTm * ( 3.4 + rn ) + aC.w ) );
          vMapUv = ( vec2( aV, fr ) + clamp( uv, 0.004, 0.996 ) ) * uGrid;
          vTint = aC.rgb;`)
        .replace('#include <begin_vertex>', `
          vec2 dv = cameraPosition.xz - aP.xz;
          float yw = atan( dv.x, dv.y );
          float df = mod( yw - aP.w + 9.42477796, 6.28318531 ) - 3.14159265;
          yw = aP.w + clamp( df, -1.15, 1.15 );
          vec3 transformed = position;
          transformed.x *= 0.94 + 0.12 * fract( aC.w * 3.7 );
          transformed.y *= 0.94 + 0.1 * fract( aC.w * 5.3 );
          transformed.x += position.y * 0.012 * sin( uTm * ( 0.7 + rn ) + aC.w * 40.0 );
          transformed.y += st * 0.11 * abs( sin( uTm * ( 6.0 + rn * 2.0 ) + aC.w * 9.0 ) );
          float cs = cos( yw ), sn = sin( yw );
          transformed = vec3( transformed.x * cs, transformed.y, - transformed.x * sn ) + aP.xyz;`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTint;')
        .replace('#include <map_fragment>', `
          vec4 tx = texture2D( map, vMapUv );
          tx.rgb /= max( tx.a, 0.05 );
          float mx = max( tx.r, max( tx.g, tx.b ) ), mn = min( tx.r, min( tx.g, tx.b ) );
          float neutral = smoothstep( 0.24, 0.1, ( mx - mn ) / max( mx, 0.02 ) ) * smoothstep( 0.1, 0.24, mx );
          tx.rgb *= mix( vec3( vTint.g * 0.0 + 1.0 ), vTint, neutral );
          diffuseColor *= tx;`);
    };
    const g = new THREE.InstancedBufferGeometry();
    const q = quad();
    g.index = q.index;
    g.attributes.position = q.attributes.position;
    g.attributes.uv = q.attributes.uv;
    const P = new Float32Array(n * 4);
    const C = new Float32Array(n * 4);
    const K = new Float32Array(n);
    const c = new THREE.Color();
    seats.forEach((s, i) => {
      P.set([s.x + r.range(-0.07, 0.07), s.y, s.z + r.range(-0.05, 0.05), s.yaw + r.range(-0.2, 0.2)], i * 4);
      c.set(s.tint ?? r.pick(TINTS)).multiplyScalar(1.15);
      const k = (s.shade ?? 1) * r.range(0.86, 1.08);
      C.set([c.r * k, c.g * k, c.b * k, r()], i * 4);
      K[i] = r.int(0, atlas.n - 1);
    });
    g.setAttribute('aP', new THREE.InstancedBufferAttribute(P, 4));
    g.setAttribute('aC', new THREE.InstancedBufferAttribute(C, 4));
    g.setAttribute('aV', new THREE.InstancedBufferAttribute(K, 1));
    g.instanceCount = n;
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.ex = 0;
    this.base = 0.12;
    this.t = r() * 50;
  }
  // תגובה: k בין 0 ל-1, דועכת לבד
  react(k) {
    this.ex = Math.max(this.ex, k);
  }
  update(dt) {
    this.t += dt;
    this.ex = damp(this.ex, this.base, 0.55, dt);
    this.u.uTm.value = this.t;
    this.u.uEx.value = damp(this.u.uEx.value, clamp(this.ex, 0, 1.2), 7, dt);
  }
}
