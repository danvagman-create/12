// מפת שובלים: סירות משאירות אחריהן גלי V, קצף ומערבולות משוט. המפה נדגמת בשיידר של הים.
// ערוץ r: גובה הגל במטרים, ערוץ g: קצף.
import * as THREE from '../../vendor/three.min.js';

const N = 60; // דגימות לכל שובל
const STEP = 0.5; // מרחק בין דגימות
const PUD = 40;

export class WakeMap {
  constructor(engine, water, { size = 64, boats = 4, length = 4.9 } = {}) {
    this.e = engine;
    this.water = water;
    this.size = size;
    const res = engine.q.detail < 0.6 ? 448 : 768;
    this.rt = new THREE.WebGLRenderTarget(res, res, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.uR = new THREE.Vector4(0, 0, 1 / size, size / res);
    this.scene = new THREE.Scene();
    // הצירים: x ימינה במפה, z למעלה במפה
    this.cam = new THREE.OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 0, 1);
    const blend = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true, fog: false, toneMapped: false, side: THREE.DoubleSide };
    const strip = new THREE.ShaderMaterial({
      ...blend,
      vertexShader: 'attribute vec4 aS; varying vec4 vS; void main() { vS = aS; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: `varying vec4 vS;
        void main() {
          float l = abs( vS.x ), d = vS.y, t = vS.z, v = vS.w; float k = clamp( v * v / 16.0, 0.0, 1.4 );
          // גל החרטום: כמה רכסים מקבילים לזרוע ה-V
          float q = l - ( 0.16 + d * 0.31 ); float lam = 0.62 + 0.05 * d;
          float env = q > 0.0 ? exp( - q * q / ( ( 0.13 + 0.02 * d ) * ( 0.13 + 0.02 * d ) ) ) : exp( q * 1.3 / ( 0.42 + 0.06 * d ) );
          float h = cos( q * 6.2832 / lam ) * env * 0.05 * k * exp( - t * 0.34 ) * smoothstep( 0.0, 1.4, d );
          // גל הירכתיים, חלש יותר
          float s = d - ${(length * 0.94).toFixed(2)}; float q2 = l - ( 0.05 + max( s, 0.0 ) * 0.30 );
          h += cos( q2 * 9.0 ) * exp( - q2 * q2 * 7.0 ) * 0.022 * k * exp( - t * 0.6 ) * smoothstep( 0.0, 1.0, s );
          float w = 0.15 + 0.05 * max( s, 0.0 );
          float fo = exp( - l * l / ( w * w ) ) * smoothstep( -0.15, 0.5, s ) * exp( - max( s, 0.0 ) * 0.17 ) * 0.62 * min( k, 1.0 );
          fo += exp( - q * q * ( 60.0 / ( 1.0 + d * 0.25 ) ) ) * ( exp( - d * 0.6 ) * 0.7 + exp( - d * 0.16 ) * 0.34 ) * smoothstep( 0.0, 0.35, d ) * k * step( 0.25, k );
          gl_FragColor = vec4( h, fo, 0.0, 1.0 );
        }`,
    });
    this.trails = [];
    for (let i = 0; i < boats; i++) {
      const g = new THREE.BufferGeometry();
      const pos = new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
      const aS = new THREE.BufferAttribute(new Float32Array(N * 2 * 4), 4).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('position', pos);
      g.setAttribute('aS', aS);
      const idx = [];
      for (let k = 0; k < N - 1; k++) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
      g.setIndex(idx);
      const m = new THREE.Mesh(g, strip);
      m.frustumCulled = false;
      this.scene.add(m);
      this.trails.push({ m, pos, aS, p: [], d: 0 });
    }
    // מערבולות משוט
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.pa = new THREE.InstancedBufferAttribute(new Float32Array(PUD * 4), 4).setUsage(THREE.DynamicDrawUsage); // x, z, גיל, עוצמה
    g.setAttribute('iP', this.pa);
    this.pg = g;
    const pm = new THREE.ShaderMaterial({
      ...blend,
      vertexShader: 'attribute vec4 iP; varying vec3 vP; void main() { float r = 0.42 + iP.z * 0.42; vP = vec3( position.xz * r, iP.z ); gl_Position = projectionMatrix * viewMatrix * vec4( iP.x + position.x * r, 0.0, iP.y + position.z * r, 1.0 ); vP.z = iP.z + floor( iP.w * 100.0 ) * 10.0; }',
      fragmentShader: `varying vec3 vP; void main() { float w = floor( vP.z * 0.1 ) * 0.01, t = mod( vP.z, 10.0 ); float r = length( vP.xy );
        float R = 0.16 + t * 0.30; float ring = exp( - ( r - R ) * ( r - R ) * 90.0 ); float fade = exp( - t * 1.15 ) * smoothstep( 0.42 + t * 0.42, 0.3 + t * 0.3, r );
        float a = atan( vP.y, vP.x ) + r * 9.0 - t * 5.0;
        float h = ( - exp( - r * r * 40.0 ) * 0.05 + ring * 0.022 * ( 1.0 + 0.5 * sin( a * 2.0 ) ) ) * fade * w;
        float fo = ( exp( - r * r * 24.0 ) * 0.7 + ring * 0.35 ) * ( 0.7 + 0.3 * sin( a * 3.0 ) ) * exp( - t * 1.5 ) * w;
        gl_FragColor = vec4( h, fo, 0.0, 1.0 ); }`,
    });
    this.pm = new THREE.Mesh(g, pm);
    this.pm.frustumCulled = false;
    this.scene.add(this.pm);
    this.pud = [];
    water.setWake(this.rt.texture, this.uR);
  }

  reset() {
    for (const t of this.trails) t.p.length = 0;
    this.pud.length = 0;
  }
  // x, z: קצה החרטום. dx, dz: כיוון התנועה
  trail(i, x, z, dx, dz, v, dt) {
    const T = this.trails[i];
    if (!T) return;
    for (const s of T.p) s.t += dt;
    const l = T.p[0];
    if (!l || Math.hypot(l.x - x, l.z - z) > STEP) T.p.unshift({ x, z, dx, dz, v, t: 0 });
    if (T.p.length > N - 1) T.p.length = N - 1;
    T.head = { x, z, dx, dz, v, t: 0 };
  }
  puddle(x, z, k = 1) {
    this.pud.unshift({ x, z, t: 0, k: Math.min(0.99, k) });
    if (this.pud.length > PUD) this.pud.length = PUD;
  }

  update(dt, cx, cz) {
    for (const T of this.trails) {
      const P = T.head ? [T.head, ...T.p] : [];
      T.m.visible = P.length > 2;
      if (!T.m.visible) continue;
      let d = 0;
      for (let k = 0; k < N; k++) {
        const s = P[Math.min(k, P.length - 1)];
        const b = P[Math.max(0, Math.min(k, P.length - 1) - 1)];
        d += k < P.length ? Math.hypot(s.x - b.x, s.z - b.z) : 0;
        const w = 0.7 + Math.min(d * 0.42, 9);
        for (const [j, sg] of [[0, 1], [1, -1]]) {
          T.pos.setXYZ(k * 2 + j, s.x + s.dz * w * sg, 0, s.z - s.dx * w * sg);
          // סוף השובל דועך
          const end = Math.min(1, Math.max(0, (N - 2 - k) / 14));
          T.aS.setXYZW(k * 2 + j, w * sg, d, s.t, s.v * end);
        }
      }
      T.pos.needsUpdate = true;
      T.aS.needsUpdate = true;
    }
    this.pud = this.pud.filter((p) => (p.t += dt) < 3);
    this.pud.forEach((p, i) => this.pa.setXYZW(i, p.x, p.z, p.t, p.k));
    this.pa.needsUpdate = true;
    this.pg.instanceCount = this.pud.length;
    this.pm.visible = this.pud.length > 0;
    // מצלמה מלמעלה. up = +z כדי שהמפה תתאים ל-uv = (xz - פינה) / גודל
    const tx = this.uR.w;
    const X = Math.round(cx / tx) * tx;
    const Z = Math.round(cz / tx) * tx;
    this.uR.x = X - this.size / 2;
    this.uR.y = Z - this.size / 2;
    const e = this.cam.matrixWorld.elements;
    // עמודות: ימין = +x, למעלה = +z, אחורה = -y (המבט כלפי מעלה, והפנים דו-צדדיות)
    e[0] = 1; e[1] = 0; e[2] = 0; e[4] = 0; e[5] = 0; e[6] = 1; e[8] = 0; e[9] = -1; e[10] = 0; e[12] = X; e[13] = -0.5; e[14] = Z; e[15] = 1;
    this.cam.matrixAutoUpdate = this.cam.matrixWorldAutoUpdate = false;
    this.cam.matrixWorldInverse.copy(this.cam.matrixWorld).invert();
    const r = this.e.renderer;
    const c = new THREE.Color();
    r.getClearColor(c);
    const a = r.getClearAlpha();
    const ac = r.autoClear;
    const sh = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    r.autoClear = false;
    r.setClearColor(0, 0);
    r.setRenderTarget(this.rt);
    r.clear(true, false, false);
    r.render(this.scene, this.cam);
    r.setRenderTarget(null);
    r.setClearColor(c, a);
    r.autoClear = ac;
    r.shadowMap.autoUpdate = sh;
  }
  dispose() {
    this.water.setWake(null);
    this.rt.dispose();
    this.scene.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
  }
}
