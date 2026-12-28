// שמיים: כיפה עם עננים נפחיים שנאפית פעם אחת לכל אזור, ומפת תאורה סביבתית שנגזרת ממנה.
import * as THREE from '../../vendor/three.min.js';
import { FullScreen, pass } from './post.js';

const SKY_FN = /* glsl */ `
  uniform vec3 uSun, uZenith, uMid, uHorizon, uSunCol, uGlow, uCloudLit, uCloudDark;
  uniform float uCover, uCloudScale, uCirrus, uStars, uSunSize, uSeed;
  float h13( vec3 p ) { p = fract( p * 0.1031 ); p += dot( p, p.yzx + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }
  float n3( vec3 p ) {
    vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( mix( h13( i ), h13( i + vec3( 1, 0, 0 ) ), f.x ), mix( h13( i + vec3( 0, 1, 0 ) ), h13( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
      mix( mix( h13( i + vec3( 0, 0, 1 ) ), h13( i + vec3( 1, 0, 1 ) ), f.x ), mix( h13( i + vec3( 0, 1, 1 ) ), h13( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
  }
  float fbm3( vec3 p, int oct ) {
    float s = 0.0, a = 0.5;
    for ( int i = 0; i < 6; i ++ ) { if ( i >= oct ) break; s += a * n3( p ); p = p * 2.03 + vec3( 7.1, 3.7, 1.9 ); a *= 0.5; }
    return s;
  }
  vec3 skyBase( vec3 d ) {
    float y = max( d.y, 0.0 );
    vec3 c = mix( uHorizon, uMid, 1.0 - exp( - y * 6.5 ) );
    c = mix( c, uZenith, 1.0 - exp( - y * 2.1 ) );
    float s = max( dot( d, uSun ), 0.0 );
    float low = exp( - y * 4.0 );
    c += uGlow * ( pow( s, 3.0 ) * 0.22 * low + pow( s, 14.0 ) * 0.45 + pow( s, 90.0 ) * 0.9 );
    return c;
  }`;

const BAKE = /* glsl */ `
  varying vec2 vUv;
  ${SKY_FN}
  const float R0 = 0.9, R1 = 1.55;
  float dens( vec3 p, bool fine ) {
    float hh = ( p.y - R0 ) / ( R1 - R0 );
    if ( hh < 0.0 || hh > 1.0 ) return 0.0;
    vec3 q = p * uCloudScale + vec3( uSeed, 0.0, uSeed * 0.37 );
    float base = fbm3( q, 4 );
    float cov = uCover + 0.10 * ( n3( q * 0.31 + 5.0 ) - 0.5 );
    float prof = smoothstep( 0.0, 0.10, hh ) * smoothstep( 1.0, 0.28, hh );
    float d = base * prof - ( 1.0 - cov );
    if ( d <= 0.0 ) return 0.0;
    if ( fine ) d -= ( 1.0 - fbm3( q * 4.3 + 3.0, 3 ) ) * 0.13;
    return clamp( d * 5.0, 0.0, 1.0 );
  }
  void main() {
    float phi = ( vUv.x - 0.5 ) * 6.2831853;
    float el = vUv.y * vUv.y * 1.5707963;
    vec3 d = vec3( sin( phi ) * cos( el ), sin( el ), cos( phi ) * cos( el ) );
    vec3 col = skyBase( d );
    if ( uStars > 0.0 ) {
      vec3 g = floor( d * 190.0 ); float st = h13( g );
      vec3 fp = fract( d * 190.0 ) - 0.5;
      col += uStars * step( 0.9972, st ) * smoothstep( 0.25, 0.0, length( fp ) ) * vec3( 0.9, 0.95, 1.0 ) * smoothstep( 0.05, 0.4, d.y );
    }
    float s = max( dot( d, uSun ), 0.0 );
    // צירוסים גבוהים ודקים
    if ( uCirrus > 0.0 && d.y > 0.02 ) {
      vec2 p = d.xz / ( d.y + 0.12 );
      float w = fbm3( vec3( p.x * 0.9 + p.y * 0.35, p.y * 4.2 - p.x * 1.2, uSeed ), 5 );
      float w2 = fbm3( vec3( p * 0.55, uSeed + 9.0 ), 3 );
      float a = smoothstep( 0.46, 0.86, w * 0.75 + w2 * 0.45 ) * uCirrus * smoothstep( 0.02, 0.22, d.y );
      col = mix( col, uCloudLit * ( 0.75 + 0.9 * pow( s, 6.0 ) ) , a * 0.75 );
    }
    // קומולוס: צעידת קרן קצרה בשכבה מישורית
    if ( uCover > 0.01 && d.y > 0.025 ) {
      float t0 = R0 / d.y, t1 = R1 / d.y;
      float far = 1.0 - smoothstep( 9.0, 24.0, t0 );
      if ( far > 0.0 ) {
        const int N = 34;
        float dt = min( ( t1 - t0 ), 3.2 ) / float( N );
        float t = t0 + dt * h13( vec3( gl_FragCoord.xy, 1.0 ) );
        float T = 1.0; vec3 L = vec3( 0.0 );
        float ph = 0.55 + 0.9 * pow( s, 5.0 ) + 1.6 * pow( s, 40.0 );
        for ( int i = 0; i < N; i ++ ) {
          vec3 p = d * t; float de = dens( p, true );
          if ( de > 0.002 ) {
            float sh = 0.0;
            for ( int j = 1; j <= 4; j ++ ) sh += dens( p + uSun * float( j ) * 0.055 + vec3( 0.0, 0.02 * float( j ), 0.0 ), false );
            float hh = ( p.y - R0 ) / ( R1 - R0 );
            float li = exp( - sh * 1.05 ) * ( 1.0 - 0.55 * exp( - de * 6.0 ) );
            vec3 c = mix( uCloudDark * ( 0.65 + 0.6 * hh ), uCloudLit, li ) * mix( 1.0, ph, li );
            float ab = 1.0 - exp( - de * dt * 30.0 );
            L += c * ab * T; T *= 1.0 - ab;
            if ( T < 0.02 ) break;
          }
          t += dt;
        }
        float hz = exp( - t0 * 0.085 );
        L = mix( skyBase( d ) * ( 1.0 - T ), L, hz );
        col = mix( col, col * T + L, far );
      }
    }
    gl_FragColor = vec4( max( col, 0.0 ), 1.0 );
  }`;

const DOME_V = /* glsl */ `
  varying vec3 vDir;
  void main() { vDir = ( modelMatrix * vec4( position, 0.0 ) ).xyz; vec4 p = projectionMatrix * mat4( mat3( viewMatrix ) ) * vec4( vDir, 1.0 ); gl_Position = p.xyww; }`;
const DOME_F = /* glsl */ `
  uniform sampler2D tSky; uniform vec3 uGround; uniform float uDisk, uSoft;
  varying vec3 vDir;
  uniform vec3 uSun, uSunCol; uniform float uSunSize;
  void main() {
    vec3 d = normalize( vDir );
    float el = asin( clamp( d.y, 0.0, 1.0 ) );
    vec2 uv = vec2( atan( d.x, d.z ) / 6.2831853 + 0.5, sqrt( el / 1.5707963 ) );
    vec3 c = textureLod( tSky, uv, 0.0 ).rgb;
    float s = dot( d, uSun );
    float disk = smoothstep( cos( uSunSize * 1.12 ), cos( uSunSize * 0.92 ), s );
    c += uSunCol * disk * uDisk * smoothstep( -0.01, 0.01, d.y );
    if ( d.y < 0.0 ) c = mix( c, uGround, smoothstep( 0.0, -0.12, d.y ) );
    c = mix( c, vec3( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ), uSoft );
    gl_FragColor = vec4( c, 1.0 );
  }`;

const col = (c, k = 1) => new THREE.Color(c).multiplyScalar(k);

export class Sky {
  constructor(renderer) {
    this.r = renderer;
    this.fs = new FullScreen();
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.u = {
      uSun: { value: new THREE.Vector3(0, 1, 0) }, uZenith: { value: col('#2f6db5') }, uMid: { value: col('#6aa5dc') }, uHorizon: { value: col('#cfe2ef') },
      uSunCol: { value: col('#fff') }, uGlow: { value: col('#ffd9a0') }, uCloudLit: { value: col('#fff') }, uCloudDark: { value: col('#8797ab') },
      uCover: { value: 0.5 }, uCloudScale: { value: 0.9 }, uCirrus: { value: 0.4 }, uStars: { value: 0 }, uSunSize: { value: 0.012 }, uSeed: { value: 3 },
    };
    this.bakeMat = pass(BAKE, this.u);
    this.domeMat = new THREE.ShaderMaterial({
      vertexShader: DOME_V, fragmentShader: DOME_F, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
      uniforms: { tSky: { value: null }, uGround: { value: col('#777') }, uDisk: { value: 1 }, uSoft: { value: 0 }, uSun: this.u.uSun, uSunCol: this.u.uSunCol, uSunSize: this.u.uSunSize },
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), this.domeMat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -100;
    this.res = 1024;
  }

  bake(p) {
    const u = this.u;
    u.uSun.value.set(...(p.skySun ?? p.sunDir)).normalize();
    u.uZenith.value.copy(col(p.zenith, p.skyIntensity ?? 1));
    u.uMid.value.copy(col(p.mid, p.skyIntensity ?? 1));
    u.uHorizon.value.copy(col(p.horizon, p.skyIntensity ?? 1));
    u.uSunCol.value.copy(col(p.sunDisk ?? '#fff4dc', p.diskIntensity ?? 30));
    u.uGlow.value.copy(col(p.skyGlow, p.glowIntensity ?? 1));
    u.uCloudLit.value.copy(col(p.cloudLit ?? '#fff', p.cloudIntensity ?? 1));
    u.uCloudDark.value.copy(col(p.cloudDark ?? '#8797ab', p.cloudIntensity ?? 1));
    u.uCover.value = p.cover ?? 0.5;
    u.uCloudScale.value = p.cloudScale ?? 0.9;
    u.uCirrus.value = p.cirrus ?? 0.4;
    u.uStars.value = p.stars ?? 0;
    u.uSunSize.value = p.sunSize ?? 0.012;
    u.uSeed.value = p.seed ?? 3;
    const w = this.res * 2;
    const h = this.res / 2;
    if (!this.tex || this.tex.width !== w) {
      this.tex?.dispose();
      this.tex = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, depthBuffer: false, generateMipmaps: true,
      });
    }
    // אפייה בפסים, כדי לא לתקוע כרטיסי מסך חלשים בציור אחד ארוך
    const r = this.r;
    const ac = r.autoClear;
    r.autoClear = false;
    const strips = 8;
    for (let i = 0; i < strips; i++) {
      this.tex.scissorTest = true;
      this.tex.scissor.set(0, (i * h) / strips, w, h / strips);
      this.fs.render(r, this.bakeMat, this.tex);
      r.getContext().flush();
    }
    this.tex.scissorTest = false;
    r.autoClear = ac;
    this.domeMat.uniforms.tSky.value = this.tex.texture;
    this.domeMat.uniforms.uGround.value.copy(col(p.ground ?? '#777', p.groundIntensity ?? 1));

    // מפת סביבה בלי דיסק השמש: האור הישיר כבר מגיע מהשמש עצמה
    const env = new THREE.Scene();
    this.domeMat.uniforms.tSky.value = null; // טקסטורת יעד רינדור אינה ניתנת לשיבוט
    const m = this.domeMat.clone();
    this.domeMat.uniforms.tSky.value = m.uniforms.tSky.value = this.tex.texture;
    m.uniforms.uDisk.value = 0;
    m.uniforms.uSoft.value = p.envSoft ?? 0.5; // האור שמגיע לצל מעורב באור מוחזר מהסביבה, ולכן פחות כחול מהשמיים עצמם
    m.uniforms.uGround.value.copy(this.domeMat.uniforms.uGround.value);
    const ball = new THREE.Mesh(this.dome.geometry, m);
    ball.frustumCulled = false;
    env.add(ball);
    this.env?.dispose();
    this.env = this.pmrem.fromScene(env, 0, 0.1, 50);
    m.dispose();
    return this.env.texture;
  }

  dispose() {
    this.tex?.dispose();
    this.env?.dispose();
  }
}
