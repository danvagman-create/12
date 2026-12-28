// אטמוספירה גלובלית: אובך לפי מרחק וגובה, זוהר שמש וצללי עננים.
// הערכים נשמרים במערכים טיפוסיים, ולכן כל החומרים בעולם חולקים אותם בהפניה אחת.
import * as THREE from '../../vendor/three.min.js';

export const ATM = {
  uAtmA: { value: new Float32Array([0, 1, 0, 0.002]) }, // כיוון השמש, צפיפות
  uAtmB: { value: new Float32Array([1, 0.8, 0.5, 0.01]) }, // צבע זוהר השמש, דעיכה לפי גובה
  uAtmC: { value: new Float32Array([0.7, 0.8, 0.9, 0]) }, // צבע אובך רחוק, גובה בסיס
  uAtmD: { value: new Float32Array([0.5, 0.65, 0.85, 1]) }, // צבע אובך קרוב, אטימות מרבית
  uAtmT: { value: new Float32Array([0, 0, 0, 0]) }, // זמן, עוצמת צל עננים, רוח x, רוח z
};

const parsV = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vFogRay;
#endif`;
const vert = /* glsl */ `
#ifdef USE_FOG
  vFogRay = transpose( mat3( viewMatrix ) ) * mvPosition.xyz;
#endif`;
export const ATMOS_GLSL = /* glsl */ `
  uniform vec4 uAtmA;
  uniform vec4 uAtmB;
  uniform vec4 uAtmC;
  uniform vec4 uAtmD;
  uniform vec4 uAtmT;
  float atmAmount( vec3 ray, float d ) {
    float k = uAtmB.w * ray.y;
    float hf = abs( k ) > 1e-3 ? ( 1.0 - exp( - clamp( k, -20.0, 20.0 ) ) ) / k : 1.0;
    float h = exp( - uAtmB.w * max( cameraPosition.y - uAtmC.w, 0.0 ) );
    return min( 1.0 - exp( - uAtmA.w * d * h * hf ), uAtmD.w );
  }
  vec3 atmColor( vec3 dir, float f ) {
    float s = max( dot( dir, uAtmA.xyz ), 0.0 );
    float s2 = s * s; float s8 = s2 * s2; s8 *= s8;
    return mix( uAtmD.rgb, uAtmC.rgb, f ) + uAtmB.rgb * ( s2 * 0.12 + s8 * 0.55 + s8 * s8 * s8 * 0.8 );
  }
  vec3 applyAtmos( vec3 col, vec3 ray ) {
    float d = length( ray );
    vec3 dir = ray / max( d, 1e-4 );
    float f = atmAmount( ray, d );
    return mix( col, atmColor( dir, f ), f );
  }
  float cloudShade( vec3 wp ) {
    vec2 p = wp.xz + uAtmT.zw * uAtmT.x;
    float c = sin( p.x * 0.011 + 1.7 ) * sin( p.y * 0.013 + 0.6 ) + 0.6 * sin( p.x * 0.027 - p.y * 0.019 ) + 0.35 * sin( p.x * 0.051 + p.y * 0.043 );
    return 1.0 - uAtmT.y * smoothstep( 0.05, 0.75, c );
  }`;
const parsF = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vFogRay;
  ${ATMOS_GLSL}
#endif`;
const frag = /* glsl */ `
#ifdef USE_FOG
  gl_FragColor.rgb = applyAtmos( gl_FragColor.rgb, vFogRay );
#endif`;

let patched = false;
export function installAtmosphere() {
  if (patched) return;
  patched = true;
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = parsV;
  C.fog_vertex = vert;
  C.fog_pars_fragment = parsF;
  C.fog_fragment = frag;
  // צללי עננים על אור השמש
  C.lights_fragment_begin = C.lights_fragment_begin.replace(
    'getSunLightInfo( sunLight, directLight );',
    `getSunLightInfo( sunLight, directLight );
    #ifdef USE_FOG
      directLight.color *= cloudShade( vFogRay + cameraPosition );
    #endif`,
  );
  for (const k of ['basic', 'lambert', 'phong', 'standard', 'physical', 'points', 'sprite', 'dashed', 'toon', 'matcap']) {
    if (THREE.ShaderLib[k]) Object.assign(THREE.ShaderLib[k].uniforms, ATM);
  }
}

const setRGB = (arr, c) => {
  const col = new THREE.Color(c);
  arr[0] = col.r;
  arr[1] = col.g;
  arr[2] = col.b;
};
// הגדרת האווירה של אזור
export function setAtmosphere(p) {
  const s = new THREE.Vector3(...(p.skySun ?? p.sunDir)).normalize();
  ATM.uAtmA.value.set([s.x, s.y, s.z, p.density]);
  setRGB(ATM.uAtmB.value, p.glow);
  const gi = p.glowIntensity ?? 1;
  for (let i = 0; i < 3; i++) ATM.uAtmB.value[i] *= gi;
  ATM.uAtmB.value[3] = p.falloff;
  setRGB(ATM.uAtmC.value, p.farColor);
  ATM.uAtmC.value[3] = p.baseHeight ?? 0;
  setRGB(ATM.uAtmD.value, p.nearColor);
  ATM.uAtmD.value[3] = p.maxOpacity ?? 0.97;
  const hi = p.hazeIntensity ?? 1;
  for (let i = 0; i < 3; i++) {
    ATM.uAtmC.value[i] *= hi;
    ATM.uAtmD.value[i] *= hi;
  }
  ATM.uAtmT.value[1] = p.cloudShadow ?? 0;
  ATM.uAtmT.value[2] = p.wind?.[0] ?? 3;
  ATM.uAtmT.value[3] = p.wind?.[1] ?? 1.5;
}
export const tickAtmosphere = (t) => {
  ATM.uAtmT.value[0] = t;
};
