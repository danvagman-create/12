// חלקיקים: נתזי מים, אבקת שלג, אבק וניצוצות. סימולציה במעבד, ציור אחד לכולם.
import * as THREE from '../../vendor/three.min.js';
import { ATM, ATMOS_GLSL } from './atmos.js';
import { FullScreen, pass } from './post.js';

const ATLAS = /* glsl */ `
  varying vec2 vUv;
  float h( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
  float n( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h( i ), h( i + vec2( 1, 0 ) ), f.x ), mix( h( i + vec2( 0, 1 ) ), h( i + 1.0 ), f.x ), f.y ); }
  float fb( vec2 p ) { return n( p ) * 0.5 + n( p * 2.1 + 3.0 ) * 0.27 + n( p * 4.3 + 7.0 ) * 0.15 + n( p * 9.1 ) * 0.08; }
  void main() {
    vec2 c = floor( vUv * 2.0 ), q = fract( vUv * 2.0 ) * 2.0 - 1.0; float r = length( q ); float a = 0.0, l = 1.0;
    if ( c.x < 0.5 && c.y < 0.5 ) { float m = fb( q * 2.6 + 5.0 ); a = smoothstep( 1.0, 0.1, r + ( m - 0.5 ) * 1.1 ); a *= 0.35 + 0.95 * m; l = 0.62 + 0.55 * fb( q * 2.6 + 4.75 ); }
    else if ( c.x > 0.5 && c.y < 0.5 ) { // טיפות
      for ( int i = 0; i < 26; i ++ ) { vec2 s = vec2( float( i ), 3.0 ); vec2 p = ( vec2( h( s ), h( s + 7.0 ) ) * 2.0 - 1.0 ) * 0.82; float z = 0.03 + 0.075 * pow( h( s + 13.0 ), 3.0 ); a = max( a, smoothstep( z, z * 0.45, length( q - p ) ) ); }
      a *= smoothstep( 1.0, 0.8, r ); }
    else if ( c.x < 0.5 ) { a = exp( - r * r * 7.0 ) - 0.0009; } // נקודה רכה
    else { float m = fb( q * vec2( 2.0, 4.5 ) + 11.0 ); a = smoothstep( 1.0, 0.2, r + ( m - 0.5 ) * 1.5 ) * smoothstep( 0.35, 0.75, m ); l = 0.8 + 0.3 * m; }
    gl_FragColor = vec4( l, 0.0, 0.0, clamp( a, 0.0, 1.0 ) );
  }`;

export const PUFF = 0;
export const DROPS = 1;
export const DOT = 2;
export const WISP = 3;

const _hex = new Map();
const hexOf = (h) => {
  if (!_hex.has(h)) _hex.set(h, new THREE.Color(h).toArray());
  return _hex.get(h);
};

export class Particles {
  constructor(engine, max = 1400) {
    this.max = max;
    this.n = 0;
    const F = (k) => new Float32Array(max * k);
    this.p = F(3);
    this.v = F(3);
    this.life = F(1);
    this.dur = F(1);
    this.s0 = F(1);
    this.s1 = F(1);
    this.al = F(1);
    this.grav = F(1);
    this.drag = F(1);
    this.floor = F(1);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.iA = new THREE.InstancedBufferAttribute(F(4), 4).setUsage(THREE.DynamicDrawUsage); // מיקום, גודל
    this.iB = new THREE.InstancedBufferAttribute(F(4), 4).setUsage(THREE.DynamicDrawUsage); // צבע, אטימות
    this.iC = new THREE.InstancedBufferAttribute(F(4), 4).setUsage(THREE.DynamicDrawUsage); // סוג, סיבוב, פליטה, מתיחה
    g.setAttribute('iA', this.iA);
    g.setAttribute('iB', this.iB);
    g.setAttribute('iC', this.iC);
    g.instanceCount = 0;
    this.g = g;
    const rt = new THREE.WebGLRenderTarget(256, 256, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false });
    const bm = pass(ATLAS, {});
    new FullScreen().render(engine.renderer, bm, rt);
    engine.renderer.setRenderTarget(null);
    bm.dispose();
    this.u = { tAtlas: { value: rt.texture }, uSunC: { value: new THREE.Color(3, 2.8, 2.4) }, uAmb: { value: new THREE.Color(0.6, 0.7, 0.85) }, ...ATM };
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.u,
        vertexShader: /* glsl */ `
          attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; varying vec2 vUv; varying vec4 vC; varying vec3 vRay; varying float vE; varying vec2 vQ;
          void main() {
            float c = cos( iC.y ), s = sin( iC.y ); vec2 q = position.xy; q.y *= iC.w; q = vec2( q.x * c - q.y * s, q.x * s + q.y * c ) * iA.w;
            vec4 mv = viewMatrix * vec4( iA.xyz, 1.0 ); mv.xy += q; gl_Position = projectionMatrix * mv;
            float k = iC.x; vec2 cell = vec2( mod( k, 2.0 ), floor( k * 0.5 ) ); vUv = ( position.xy * 0.485 + 0.5 + cell ) * 0.5; vC = iB; vE = iC.z; vQ = position.xy;
            vRay = transpose( mat3( viewMatrix ) ) * mv.xyz; vC.a *= smoothstep( 0.25, 1.1, - mv.z );
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D tAtlas; uniform vec3 uSunC, uAmb; varying vec2 vUv; varying vec4 vC; varying vec3 vRay; varying float vE; varying vec2 vQ;
          ${ATMOS_GLSL}
          void main() {
            vec4 t = texture2D( tAtlas, vUv ); float a = t.a * vC.a; if ( a < 0.003 ) discard;
            vec3 d = normalize( vRay ); float f = max( dot( d, uAtmA.xyz ), 0.0 );
            vec3 l = uAmb * ( 0.8 + 0.25 * vQ.y ) + uSunC * ( 0.24 + 0.9 * pow( f, 7.0 ) ) * t.r;
            vec3 c = mix( vC.rgb * l, vC.rgb * 6.0, vE );
            gl_FragColor = vec4( applyAtmos( c, vRay ), a );
          }`,
        transparent: true, depthWrite: false, toneMapped: false, fog: false,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    this.next = 0;
  }

  setLight(sun, amb) {
    this.u.uSunC.value.copy(sun);
    this.u.uAmb.value.copy(amb);
  }

  // o: { p, v, size, grow, life, alpha, color, kind, gravity, drag, spin, emit, stretch, floor }
  emit(o) {
    let i;
    if (this.n < this.max) i = this.n++;
    else {
      i = this.next;
      this.next = (this.next + 1) % this.max;
    }
    this.p.set(o.p, i * 3);
    this.v.set(o.v ?? [0, 0, 0], i * 3);
    this.life[i] = 0;
    this.dur[i] = o.life ?? 1;
    this.s0[i] = o.size ?? 0.2;
    this.s1[i] = (o.size ?? 0.2) * (o.grow ?? 2);
    this.al[i] = o.alpha ?? 0.6;
    this.grav[i] = o.gravity ?? 9.8;
    this.drag[i] = o.drag ?? 0.6;
    this.floor[i] = o.floor ?? -1e9;
    const c = typeof o.color === 'string' ? hexOf(o.color) : (o.color ?? [1, 1, 1]);
    this.iB.setXYZW(i, c[0], c[1], c[2], 0);
    this.iC.setXYZW(i, o.kind ?? PUFF, o.rot ?? Math.random() * 6.28, o.emit ?? 0, o.stretch ?? 1);
  }

  // פרץ חלקיקים מסביב לנקודה
  burst(n, o, spread = 1, up = 1) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283;
      const r = Math.sqrt(Math.random()) * spread;
      const b = o.v ?? [0, 0, 0];
      this.emit({
        ...o,
        p: [o.p[0] + Math.cos(a) * r * 0.12, o.p[1], o.p[2] + Math.sin(a) * r * 0.12],
        v: [b[0] + Math.cos(a) * r, b[1] + up * (0.4 + 0.9 * Math.random()), b[2] + Math.sin(a) * r],
        size: (o.size ?? 0.2) * (0.6 + 0.8 * Math.random()),
        life: (o.life ?? 1) * (0.6 + 0.7 * Math.random()),
      });
    }
  }

  update(dt) {
    const { p, v } = this;
    for (let i = 0; i < this.n; i++) {
      this.life[i] += dt;
      const t = this.life[i] / this.dur[i];
      if (t >= 1) {
        this._swap(i, --this.n);
        i--;
        continue;
      }
      const k = Math.exp(-this.drag[i] * dt);
      v[i * 3] *= k;
      v[i * 3 + 1] = v[i * 3 + 1] * k - this.grav[i] * dt;
      v[i * 3 + 2] *= k;
      p[i * 3] += v[i * 3] * dt;
      p[i * 3 + 1] += v[i * 3 + 1] * dt;
      p[i * 3 + 2] += v[i * 3 + 2] * dt;
      if (p[i * 3 + 1] < this.floor[i]) {
        p[i * 3 + 1] = this.floor[i];
        v[i * 3 + 1] *= -0.15;
        v[i * 3] *= 0.8;
        v[i * 3 + 2] *= 0.8;
      }
      const s = this.s0[i] + (this.s1[i] - this.s0[i]) * Math.sqrt(t);
      this.iA.setXYZW(i, p[i * 3], p[i * 3 + 1], p[i * 3 + 2], s);
      this.iB.setW(i, this.al[i] * Math.min(1, t * 12) * (1 - t) * (1 - t * 0.35));
    }
    this.g.instanceCount = this.n;
    if (this.n) this.iA.needsUpdate = this.iB.needsUpdate = this.iC.needsUpdate = true;
  }
  _swap(i, j) {
    if (i === j) return;
    for (let k = 0; k < 3; k++) {
      this.p[i * 3 + k] = this.p[j * 3 + k];
      this.v[i * 3 + k] = this.v[j * 3 + k];
    }
    for (const a of [this.life, this.dur, this.s0, this.s1, this.al, this.grav, this.drag, this.floor]) a[i] = a[j];
    for (const a of [this.iB, this.iC]) a.array.copyWithin(i * 4, j * 4, j * 4 + 4);
  }
  clear() {
    this.n = 0;
    this.g.instanceCount = 0;
  }
}
