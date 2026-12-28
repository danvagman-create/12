// צינור עיבוד התמונה: HDR עם החלקת קצוות, הצללת סביבה, זוהר, מיפוי גוונים ודירוג צבע.
import * as THREE from '../../vendor/three.min.js';

const FSQ_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

export class FullScreen {
  constructor() {
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.mesh = new THREE.Mesh(g);
    this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.mesh);
  }
  render(renderer, material, target) {
    this.mesh.material = material;
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.cam);
  }
}

export const pass = (fragmentShader, uniforms, extra = {}) =>
  new THREE.ShaderMaterial({
    vertexShader: FSQ_VERT,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    ...extra,
  });

const rt = (w, h, o = {}) =>
  new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    generateMipmaps: false,
    ...o,
  });

const LEVELS = 5;

export class Post {
  constructor(renderer) {
    this.r = renderer;
    this.fs = new FullScreen();
    this.opts = { samples: 4, ao: true, bloom: true, fxaa: true };
    this.grade = {
      exposure: 1,
      bloom: 0.05,
      bloomKnee: 1.1,
      saturation: 1.05,
      contrast: 1.04,
      shadowTint: new THREE.Color(1, 1, 1),
      highTint: new THREE.Color(1, 1, 1),
      vignette: 0.28,
      ao: 1,
    };
    this.fx = { speed: 0, fade: 0, flash: 0, water: 0, time: 0 };

    const T = { value: null };
    this.mAO = pass(
      /* glsl */ `
      uniform sampler2D tDepth; uniform mat4 uProj; uniform mat4 uInv; uniform vec2 uPx;
      varying vec2 vUv;
      vec3 vp( vec2 uv ) { vec4 p = uInv * vec4( uv * 2.0 - 1.0, texture2D( tDepth, uv ).x * 2.0 - 1.0, 1.0 ); return p.xyz / p.w; }
      void main() {
        float dz = texture2D( tDepth, vUv ).x;
        if ( dz > 0.99999 ) { gl_FragColor = vec4( 1.0, 1.0, 0.0, 1.0 ); return; }
        vec3 P = vp( vUv );
        float dist = - P.z;
        float fade = 1.0 - smoothstep( 45.0, 95.0, dist );
        if ( fade <= 0.0 ) { gl_FragColor = vec4( 1.0, dist * 0.01, 0.0, 1.0 ); return; }
        vec3 l = vp( vUv - vec2( uPx.x, 0.0 ) ), r = vp( vUv + vec2( uPx.x, 0.0 ) );
        vec3 b = vp( vUv - vec2( 0.0, uPx.y ) ), t = vp( vUv + vec2( 0.0, uPx.y ) );
        vec3 dx = abs( l.z - P.z ) < abs( r.z - P.z ) ? P - l : r - P;
        vec3 dy = abs( b.z - P.z ) < abs( t.z - P.z ) ? P - b : t - P;
        vec3 N = normalize( cross( dx, dy ) );
        float R = 0.55 + dist * 0.012;
        float sr = min( R * uProj[1][1] * 0.5 / dist, 0.14 );
        float phi = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.2831;
        float sum = 0.0; float R2 = R * R;
        for ( int i = 0; i < 11; i ++ ) {
          float a = ( float( i ) + 0.5 ) / 11.0;
          float th = float( i ) * 2.39996 + phi;
          vec2 o = vec2( cos( th ) * uProj[0][0] / uProj[1][1], sin( th ) ) * sr * a;
          vec3 V = vp( vUv + o ) - P;
          float vv = dot( V, V ), vn = dot( V, N ) - 0.012 - dist * 0.0012;
          float f = max( R2 - vv, 0.0 );
          sum += f * f * f * max( vn / ( vv + 0.004 ), 0.0 );
        }
        float ao = max( 0.0, 1.0 - sum * 5.0 / ( R2 * R2 * R2 * 11.0 ) * R );
        gl_FragColor = vec4( mix( 1.0, ao, fade ), dist * 0.01, 0.0, 1.0 );
      }`,
      { tDepth: T, uProj: { value: new THREE.Matrix4() }, uInv: { value: new THREE.Matrix4() }, uPx: { value: new THREE.Vector2() } },
    );
    this.mBlur = pass(
      /* glsl */ `
      uniform sampler2D tAO; uniform vec2 uDir; varying vec2 vUv;
      void main() {
        vec2 c = texture2D( tAO, vUv ).xy; float s = c.x, w = 1.0;
        for ( int i = -3; i <= 3; i ++ ) {
          if ( i == 0 ) continue;
          vec2 q = texture2D( tAO, vUv + uDir * float( i ) ).xy;
          float k = exp( - abs( q.y - c.y ) * 90.0 / ( 0.05 + c.y ) ) * ( 1.0 - abs( float( i ) ) * 0.2 );
          s += q.x * k; w += k;
        }
        gl_FragColor = vec4( s / w, c.y, 0.0, 1.0 );
      }`,
      { tAO: { value: null }, uDir: { value: new THREE.Vector2() } },
    );
    this.mDown = pass(
      /* glsl */ `
      uniform sampler2D tSrc; uniform vec2 uPx; uniform float uFirst; uniform float uKnee; varying vec2 vUv;
      vec3 s( vec2 o ) { return min( texture2D( tSrc, vUv + o * uPx ).rgb, vec3( 24.0 ) ); }
      vec3 k( vec3 c ) { return c / ( 1.0 + max( c.r, max( c.g, c.b ) ) ); }
      void main() {
        vec3 a = s( vec2( -2., -2. ) ), b = s( vec2( 0., -2. ) ), c = s( vec2( 2., -2. ) );
        vec3 d = s( vec2( -2., 0. ) ), e = s( vec2( 0. ) ), f = s( vec2( 2., 0. ) );
        vec3 g = s( vec2( -2., 2. ) ), h = s( vec2( 0., 2. ) ), i = s( vec2( 2., 2. ) );
        vec3 j = s( vec2( -1., -1. ) ), l = s( vec2( 1., -1. ) ), m = s( vec2( -1., 1. ) ), n = s( vec2( 1., 1. ) );
        vec3 o;
        if ( uFirst > 0.5 ) {
          o = k( ( j + l + m + n ) * 0.25 ) * 0.5 + ( k( ( a + b + d + e ) * 0.25 ) + k( ( b + c + e + f ) * 0.25 ) + k( ( d + e + g + h ) * 0.25 ) + k( ( e + f + h + i ) * 0.25 ) ) * 0.125;
          o = o / max( 1.0 - max( o.r, max( o.g, o.b ) ), 0.02 );
          float lum = max( o.r, max( o.g, o.b ) );
          float q = max( lum - uKnee, 0.0 );
          o *= ( q * q / ( q + 0.6 ) ) / max( lum, 1e-4 ) + 0.03;
        } else {
          o = ( j + l + m + n ) * 0.125 + ( a + c + g + i ) * 0.03125 + ( b + d + f + h ) * 0.0625 + e * 0.125;
        }
        gl_FragColor = vec4( o, 1.0 );
      }`,
      { tSrc: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 }, uKnee: { value: 1 } },
    );
    this.mUp = pass(
      /* glsl */ `
      uniform sampler2D tSrc; uniform vec2 uPx; uniform float uGain; varying vec2 vUv;
      void main() {
        vec3 c = texture2D( tSrc, vUv ).rgb * 4.0;
        c += ( texture2D( tSrc, vUv + vec2( uPx.x, 0. ) ).rgb + texture2D( tSrc, vUv - vec2( uPx.x, 0. ) ).rgb + texture2D( tSrc, vUv + vec2( 0., uPx.y ) ).rgb + texture2D( tSrc, vUv - vec2( 0., uPx.y ) ).rgb ) * 2.0;
        c += texture2D( tSrc, vUv + uPx ).rgb + texture2D( tSrc, vUv - uPx ).rgb + texture2D( tSrc, vUv + vec2( uPx.x, - uPx.y ) ).rgb + texture2D( tSrc, vUv + vec2( - uPx.x, uPx.y ) ).rgb;
        gl_FragColor = vec4( c / 16.0 * uGain, 1.0 );
      }`,
      { tSrc: { value: null }, uPx: { value: new THREE.Vector2() }, uGain: { value: 1 } },
      { blending: THREE.AdditiveBlending, transparent: true },
    );
    this.mFinal = pass(
      /* glsl */ `
      uniform sampler2D tScene; uniform sampler2D tBloom; uniform sampler2D tAO;
      uniform float uAO, uBloom, uExp, uSat, uCon, uVig, uSpeed, uFade, uFlash, uWater, uTime, uAspect;
      uniform vec3 uLow, uHigh;
      varying vec2 vUv;
      vec3 agxContrast( vec3 x ) {
        vec3 x2 = x * x, x4 = x2 * x2;
        return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
      }
      vec3 agx( vec3 v ) {
        const mat3 inM = mat3( 0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104 );
        const mat3 outM = mat3( 1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116 );
        v = inM * max( v, 1e-6 );
        v = clamp( ( log2( v ) + 12.47393 ) / ( 4.026069 + 12.47393 ), 0.0, 1.0 );
        v = agxContrast( v );
        // מראה "פאנצ'י": ניגודיות ורוויה גבוהות יותר
        v = pow( max( v, 0.0 ), vec3( 1.28 ) );
        float l = dot( v, vec3( 0.2126, 0.7152, 0.0722 ) );
        v = l + 1.32 * ( v - l );
        v = outM * v;
        return pow( clamp( v, 0.0, 1.0 ), vec3( 2.2 ) );
      }
      vec3 enc( vec3 c ) { return mix( c * 12.92, 1.055 * pow( max( c, 1e-5 ), vec3( 0.41666 ) ) - 0.055, step( 0.0031308, c ) ); }
      float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
      void main() {
        vec2 uv = vUv;
        if ( uWater > 0.001 ) uv += uWater * 0.006 * vec2( sin( uv.y * 24.0 + uTime * 2.6 ), cos( uv.x * 21.0 + uTime * 2.1 ) );
        vec3 c = texture2D( tScene, uv ).rgb;
        vec2 q = ( uv - vec2( 0.5, 0.46 ) ) * vec2( uAspect, 1.0 );
        float r2 = dot( q, q );
        if ( uSpeed > 0.004 ) {
          float m = uSpeed * smoothstep( 0.05, 0.75, r2 );
          vec2 d = ( uv - vec2( 0.5, 0.46 ) ) * m * 0.13;
          float j = hash( uv * 731.0 + uTime );
          vec3 a = c;
          for ( int i = 1; i <= 6; i ++ ) a += texture2D( tScene, uv - d * ( float( i ) - j ) / 6.0 ).rgb;
          c = a / 7.0;
        }
        #ifdef AO
          float ao = texture2D( tAO, uv ).x;
          float lum = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) * uExp;
          c *= mix( 1.0, ao, uAO * ( 1.0 - 0.55 * clamp( lum * 0.55, 0.0, 1.0 ) ) );
        #endif
        #ifdef BLOOM
          c += texture2D( tBloom, uv ).rgb * uBloom;
        #endif
        if ( uWater > 0.001 ) c = mix( c, vec3( 0.02, 0.16, 0.2 ) + c * vec3( 0.25, 0.75, 0.85 ), uWater * 0.8 );
        c = agx( c * uExp );
        float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
        c = max( l + ( c - l ) * uSat, 0.0 );
        c *= mix( uLow, uHigh, smoothstep( 0.0, 0.6, l ) );
        c = enc( c );
        c = clamp( ( c - 0.5 ) * uCon + 0.5, 0.0, 1.0 );
        c *= 1.0 - uVig * smoothstep( 0.12, 1.15, r2 );
        c = mix( c, vec3( 1.0 ), uFlash );
        c = mix( c, vec3( 0.016, 0.055, 0.07 ), uFade );
        c += ( hash( uv * vec2( 917.0, 613.0 ) + fract( uTime ) ) - 0.5 ) * 0.014;
        gl_FragColor = vec4( c, 1.0 );
      }`,
      {
        tScene: { value: null }, tBloom: { value: null }, tAO: { value: null },
        uAO: { value: 1 }, uBloom: { value: 0.05 }, uExp: { value: 1 }, uSat: { value: 1 }, uCon: { value: 1 }, uVig: { value: 0.3 },
        uSpeed: { value: 0 }, uFade: { value: 0 }, uFlash: { value: 0 }, uWater: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1.6 },
        uLow: { value: new THREE.Color(1, 1, 1) }, uHigh: { value: new THREE.Color(1, 1, 1) },
      },
      { defines: { AO: 1, BLOOM: 1 } },
    );
    this.mFXAA = pass(
      /* glsl */ `
      uniform sampler2D tSrc; uniform vec2 uPx; uniform float uSharp; varying vec2 vUv;
      float L( vec3 c ) { return dot( c, vec3( 0.299, 0.587, 0.114 ) ); }
      void main() {
        vec3 m = texture2D( tSrc, vUv ).rgb;
        vec3 n = texture2D( tSrc, vUv + vec2( 0., uPx.y ) ).rgb, s = texture2D( tSrc, vUv - vec2( 0., uPx.y ) ).rgb;
        vec3 e = texture2D( tSrc, vUv + vec2( uPx.x, 0. ) ).rgb, w = texture2D( tSrc, vUv - vec2( uPx.x, 0. ) ).rgb;
        float lm = L( m ), ln = L( n ), ls = L( s ), le = L( e ), lw = L( w );
        float mn = min( lm, min( min( ln, ls ), min( le, lw ) ) ), mx = max( lm, max( max( ln, ls ), max( le, lw ) ) );
        float rg = mx - mn;
        vec3 o = m;
        if ( rg > max( 0.055, mx * 0.13 ) ) {
          float nw = L( texture2D( tSrc, vUv + vec2( - uPx.x, uPx.y ) ).rgb ), ne = L( texture2D( tSrc, vUv + uPx ).rgb );
          float sw = L( texture2D( tSrc, vUv - uPx ).rgb ), se = L( texture2D( tSrc, vUv + vec2( uPx.x, - uPx.y ) ).rgb );
          vec2 d = vec2( - ( ( nw + ne ) - ( sw + se ) ), ( ( nw + sw ) - ( ne + se ) ) );
          float red = max( ( nw + ne + sw + se ) * 0.03125, 0.0078125 );
          d = clamp( d / ( min( abs( d.x ), abs( d.y ) ) + red ), -8.0, 8.0 ) * uPx;
          vec3 a = 0.5 * ( texture2D( tSrc, vUv + d * ( 1.0 / 3.0 - 0.5 ) ).rgb + texture2D( tSrc, vUv + d * ( 2.0 / 3.0 - 0.5 ) ).rgb );
          vec3 b = a * 0.5 + 0.25 * ( texture2D( tSrc, vUv - d * 0.5 ).rgb + texture2D( tSrc, vUv + d * 0.5 ).rgb );
          float lb = L( b );
          o = ( lb < mn || lb > mx ) ? a : b;
        } else {
          o = clamp( m + ( m * 4.0 - n - s - e - w ) * uSharp, 0.0, 1.0 );
        }
        gl_FragColor = vec4( o, 1.0 );
      }`,
      { tSrc: { value: null }, uPx: { value: new THREE.Vector2() }, uSharp: { value: 0.12 } },
    );
  }

  configure(o) {
    Object.assign(this.opts, o);
    this.mFinal.defines = {};
    if (this.opts.ao) this.mFinal.defines.AO = 1;
    if (this.opts.bloom) this.mFinal.defines.BLOOM = 1;
    this.mFinal.needsUpdate = true;
    this.w = 0;
  }

  dispose() {
    for (const t of [this.scene, this.ao, this.ao2, this.ldr, ...(this.mips || [])]) {
      if (t) {
        t.depthTexture?.dispose();
        t.dispose();
      }
    }
  }

  // w,h: גודל הרינדור. ow,oh: גודל הפלט
  setSize(w, h, ow, oh) {
    w = Math.max(2, Math.round(w));
    h = Math.max(2, Math.round(h));
    ow = Math.round(ow);
    oh = Math.round(oh);
    if (w === this.w && h === this.h && ow === this.ow && oh === this.oh) return;
    this.dispose();
    Object.assign(this, { w, h, ow, oh });
    const depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.scene = rt(w, h, { depthBuffer: true, samples: this.opts.samples, depthTexture });
    if (this.opts.ao) {
      this.ao = rt(w / 2, h / 2, { type: THREE.HalfFloatType, format: THREE.RGFormat, minFilter: THREE.LinearFilter });
      this.ao2 = this.ao.clone();
    } else this.ao = this.ao2 = null;
    this.mips = [];
    if (this.opts.bloom) {
      let mw = w / 2;
      let mh = h / 2;
      for (let i = 0; i < LEVELS && mw > 6 && mh > 6; i++) {
        this.mips.push(rt(mw, mh));
        mw /= 2;
        mh /= 2;
      }
    }
    this.ldr = this.opts.fxaa ? rt(ow, oh, { type: THREE.UnsignedByteType }) : null;
  }

  render(scene, camera, target = null) {
    const { r, fs } = this;
    r.setRenderTarget(this.scene);
    r.clear();
    r.render(scene, camera);
    if (this.opts.ao) {
      const u = this.mAO.uniforms;
      u.tDepth.value = this.scene.depthTexture;
      u.uProj.value.copy(camera.projectionMatrix);
      u.uInv.value.copy(camera.projectionMatrixInverse);
      u.uPx.value.set(1 / this.ao.width, 1 / this.ao.height);
      fs.render(r, this.mAO, this.ao);
      const b = this.mBlur.uniforms;
      b.tAO.value = this.ao.texture;
      b.uDir.value.set(1 / this.ao.width, 0);
      fs.render(r, this.mBlur, this.ao2);
      b.tAO.value = this.ao2.texture;
      b.uDir.value.set(0, 1 / this.ao.height);
      fs.render(r, this.mBlur, this.ao);
    }
    if (this.opts.bloom && this.mips.length) {
      const d = this.mDown.uniforms;
      d.uKnee.value = this.grade.bloomKnee / Math.max(this.grade.exposure, 0.01);
      let src = this.scene;
      this.mips.forEach((m, i) => {
        d.tSrc.value = src.texture;
        d.uPx.value.set(1 / src.width, 1 / src.height);
        d.uFirst.value = i === 0 ? 1 : 0;
        fs.render(r, this.mDown, m);
        src = m;
      });
      const up = this.mUp.uniforms;
      const ac = r.autoClear;
      r.autoClear = false;
      for (let i = this.mips.length - 1; i > 0; i--) {
        up.tSrc.value = this.mips[i].texture;
        up.uPx.value.set(1 / this.mips[i].width, 1 / this.mips[i].height);
        up.uGain.value = 0.9;
        fs.render(r, this.mUp, this.mips[i - 1]);
      }
      r.autoClear = ac;
    }
    const u = this.mFinal.uniforms;
    const g = this.grade;
    u.tScene.value = this.scene.texture;
    u.tBloom.value = this.mips[0]?.texture ?? null;
    u.tAO.value = this.ao?.texture ?? null;
    u.uAO.value = g.ao;
    u.uBloom.value = g.bloom;
    u.uExp.value = g.exposure;
    u.uSat.value = g.saturation;
    u.uCon.value = g.contrast;
    u.uVig.value = g.vignette;
    u.uLow.value.copy(g.shadowTint);
    u.uHigh.value.copy(g.highTint);
    u.uSpeed.value = this.fx.speed;
    u.uFade.value = this.fx.fade;
    u.uFlash.value = this.fx.flash;
    u.uWater.value = this.fx.water;
    u.uTime.value = this.fx.time % 61;
    u.uAspect.value = this.ow / this.oh;
    if (this.ldr) {
      fs.render(r, this.mFinal, this.ldr);
      const f = this.mFXAA.uniforms;
      f.tSrc.value = this.ldr.texture;
      f.uPx.value.set(1 / this.ow, 1 / this.oh);
      fs.render(r, this.mFXAA, target);
    } else fs.render(r, this.mFinal, target);
    r.setRenderTarget(null);
  }
}
