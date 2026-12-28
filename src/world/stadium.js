// חלקי האצטדיון: מסלול, דשא מסומן, יציעים, זרקורים ולוח תוצאות.
import * as THREE from '../../vendor/three.min.js';
import { board, text, INK, propMats } from './props.js';
import { drawIcon } from '../ui/icons.js';
import { SPORTS, ORDER } from '../sports/registry.js';
import { Builder } from '../core/geo.js';
import { rng, clamp, DEG } from '../core/math.js';

// מסלול 400 מטר: חצי אורך הישר, רדיוס פנימי, רוחב מסלול
export const TRACK = { hs: 42.195, r: 36.5, w: 1.22, n: 8, finish: 42.195, start: 42.195 - 100 };
export const laneZ = (i) => TRACK.r + (i + 0.5) * TRACK.w; // הישר הביתי נמצא ב-z חיובי
export const PITCH = { hx: 46, hz: 30, gw: 7.32, gh: 2.44 };
const OUT = TRACK.r + TRACK.w * TRACK.n;

// מרחק רדיאלי מקו המסלול הפנימי. שלילי בתוך כר הדשא
export const trackD = (x, z) => Math.hypot(Math.max(0, Math.abs(x) - TRACK.hs), z) - TRACK.r;

export function buildTrack(engine, color = '#2f6d92') {
  const m = engine.tex.material('tartan', { roughness: 0.92 });
  m.map = null;
  m.color.set(color);
  m.normalScale.set(0.7, 0.7);
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aL; varying vec3 vL; varying vec2 vXZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = aL; vXZ = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vL; varying vec2 vXZ;
      float ln( float d, float w, float aa ) { return clamp( ( w - abs( d ) ) / aa + 0.5, 0.0, 1.0 ) * min( 1.0, w * 2.6 / aa ); }
      float hh( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
      float vn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hh( i ), hh( i + vec2( 1, 0 ) ), f.x ), mix( hh( i + vec2( 0, 1 ) ), hh( i + vec2( 1, 1 ) ), f.x ), f.y ); }`)
      .replace('#include <map_fragment>', `
        float aa = max( fwidth( vL.x ), 0.004 );
        float d = vL.x; float k = clamp( floor( d / ${TRACK.w} + 0.5 ), 0.0, ${TRACK.n}.0 );
        float mk = ln( d - k * ${TRACK.w}, 0.027, aa ) * vL.z;
        float ax = max( fwidth( vXZ.x ), 0.004 );
        float home = step( 0.0, vXZ.y ) * step( 0.0, d ) * step( d, ${(TRACK.w * TRACK.n).toFixed(2)} );
        mk = max( mk, home * ( ln( vXZ.x - ${TRACK.finish.toFixed(3)}, 0.03, ax ) + ln( vXZ.x + ${(-TRACK.start).toFixed(3)}, 0.03, ax ) ) );
        // סימוני אזורי העברה
        mk = max( mk, step( vXZ.y, 0.0 ) * step( 0.0, d ) * step( d, ${(TRACK.w * TRACK.n).toFixed(2)} ) * ln( mod( vXZ.x + 5.0, 10.0 ) - 5.0, 0.025, ax ) * step( 0.86, fract( d / ${TRACK.w} ) ) );
        float n = vn( vXZ * 0.35 ) * 0.5 + vn( vXZ * 1.9 ) * 0.3 + vn( vXZ * 23.0 ) * 0.2;
        diffuseColor.rgb *= 0.8 + 0.38 * n;
        // שחיקה באמצע המסלולים
        float mid = abs( fract( d / ${TRACK.w} ) - 0.5 );
        diffuseColor.rgb *= 1.0 - 0.1 * smoothstep( 0.32, 0.05, mid ) * vL.z * vn( vXZ * vec2( 0.4, 3.0 ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.86, 0.87, 0.85 ), mk * ( 0.86 + 0.14 * n ) );`);
  };
  const g = new THREE.Group();
  const P = [];
  const N = [];
  const U = [];
  const L = [];
  const I = [];
  const pt = (x, z, y, d, l) => {
    P.push(x, y, z);
    N.push(0, 1, 0);
    U.push(x, z);
    L.push(d, x, l);
    return P.length / 3 - 1;
  };
  // טבעת
  const path = [];
  const S = 12;
  const C = 40;
  for (let i = 0; i <= S; i++) path.push([-TRACK.hs + (i / S) * 2 * TRACK.hs, 0, 1]);
  for (let i = 1; i <= C; i++) path.push([TRACK.hs, (i / C) * Math.PI, 0]);
  for (let i = 1; i <= S; i++) path.push([TRACK.hs - (i / S) * 2 * TRACK.hs, Math.PI, 1]);
  for (let i = 1; i <= C; i++) path.push([-TRACK.hs, Math.PI + (i / C) * Math.PI, 0]);
  const ds = [-0.75, 0, OUT - TRACK.r, OUT - TRACK.r + 1.6];
  path.forEach(([cx, a], i) => {
    ds.forEach((d) => {
      const R = TRACK.r + d;
      pt(cx + Math.sin(a) * R, Math.cos(a) * R, 0.012, d, 1);
    });
    if (i) {
      const w = ds.length;
      for (let k = 0; k < w - 1; k++) {
        const b = (i - 1) * w + k;
        I.push(b, b + 1, b + w, b + 1, b + w + 1, b + w);
      }
    }
  });
  // הארכות הישר לזינוק ולבלימה
  for (const [x0, x1] of [[-67, -TRACK.hs], [TRACK.hs, 62]]) {
    const a = pt(x0, TRACK.r - 0.4, 0.017, -0.4, 1);
    const b = pt(x0, OUT + 1.2, 0.017, OUT - TRACK.r + 1.2, 1);
    const c = pt(x1, TRACK.r - 0.4, 0.017, -0.4, 1);
    const d = pt(x1, OUT + 1.2, 0.017, OUT - TRACK.r + 1.2, 1);
    I.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  geo.setAttribute('aL', new THREE.Float32BufferAttribute(L, 3));
  geo.setIndex(I);
  const me = new THREE.Mesh(geo, m);
  me.receiveShadow = true;
  g.add(me);
  // מספרי מסלולים
  const nums = document.createElement('canvas');
  nums.width = 1024;
  nums.height = 128;
  const x = nums.getContext('2d');
  for (let i = 0; i < 8; i++) text(x, String(i + 1), i * 128 + 64, 66, 118, '#f2f1ea', { dir: 'ltr' });
  const t = new THREE.CanvasTexture(nums);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const nm = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const sx of [TRACK.start - 1.1, TRACK.finish + 1.3])
    for (let i = 0; i < 8; i++) {
      const q = new THREE.PlaneGeometry(0.75, 0.95);
      const uv = q.attributes.uv;
      for (let k = 0; k < 4; k++) uv.setX(k, (uv.getX(k) + i) / 8);
      q.rotateX(-Math.PI / 2);
      q.rotateY(-Math.PI / 2);
      const e = new THREE.Mesh(q, nm);
      e.position.set(sx, 0.024, laneZ(i));
      e.receiveShadow = true;
      g.add(e);
    }
  return g;
}

// כר הדשא: פסי כיסוח וסימון מגרש כדורגל, מחושבים בהצללה כדי להישאר חדים
export function buildInfield(engine) {
  const m = engine.tex.material('grass', { color: '#b9c98d' });
  m.normalScale.set(0.8, 0.8);
  const { hx, hz } = PITCH;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vXZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvXZ = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vXZ;
      float ln( float d, float aa ) { return clamp( ( 0.06 - abs( d ) ) / aa + 0.5, 0.0, 1.0 ) * min( 1.0, 0.18 / aa ); }
      float bx( vec2 p, vec2 h ) { vec2 q = abs( p ) - h; return length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 p = vXZ; float aa = max( length( fwidth( p ) ) * 0.7, 0.006 );
        vec2 h = vec2( ${hx}.0, ${hz}.0 );
        float inP = step( abs( p.x ), h.x + 3.0 ) * step( abs( p.y ), h.y + 3.0 );
        float st = smoothstep( -0.03, 0.03, sin( ( p.x + ${hx}.0 ) * 3.14159265 / 5.75 ) ) * 2.0 - 1.0;
        diffuseColor.rgb *= 1.0 + inP * st * 0.12;
        float ml = ln( bx( p, h ), aa );
        ml = max( ml, ln( p.x, aa ) * step( abs( p.y ), h.y ) );
        ml = max( ml, ln( length( p ) - 9.15, aa ) );
        ml = max( ml, clamp( ( 0.13 - length( p ) ) / aa + 0.5, 0.0, 1.0 ) );
        vec2 q = vec2( h.x - abs( p.x ), p.y ); // מרחק מקו השער
        float inside = step( 0.0, q.x );
        ml = max( ml, inside * ln( bx( q - vec2( 0.0, 0.0 ), vec2( 16.5, 20.16 ) ), aa ) );
        ml = max( ml, inside * ln( bx( q - vec2( 0.0, 0.0 ), vec2( 5.5, 9.16 ) ), aa ) );
        ml = max( ml, clamp( ( 0.13 - length( q - vec2( 11.0, 0.0 ) ) ) / aa + 0.5, 0.0, 1.0 ) );
        ml = max( ml, step( 16.5, q.x ) * ln( length( q - vec2( 11.0, 0.0 ) ) - 9.15, aa ) );
        vec2 cr = abs( p ) - h;
        ml = max( ml, step( cr.x, 0.0 ) * step( cr.y, 0.0 ) * ln( length( cr ) - 1.0, aa ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.82, 0.86, 0.8 ), ml * 0.85 );`);
  };
  const P = [];
  const N = [];
  const U = [];
  const I = [];
  const ring = [];
  const R = TRACK.r - 0.55;
  const C = 40;
  for (let i = 0; i <= C; i++) ring.push([TRACK.hs + Math.sin((i / C) * Math.PI) * R, Math.cos((i / C) * Math.PI) * R]);
  for (let i = 0; i <= C; i++) ring.push([-TRACK.hs - Math.sin((i / C) * Math.PI) * R, -Math.cos((i / C) * Math.PI) * R]);
  const steps = 8;
  for (let k = 0; k <= steps; k++)
    for (const [x, z] of ring) {
      const s = k / steps;
      P.push(x * s, 0, z * s);
      N.push(0, 1, 0);
      U.push(x * s, z * s);
    }
  const w = ring.length;
  for (let k = 0; k < steps; k++)
    for (let i = 0; i < w; i++) {
      const a = k * w + i;
      const b = k * w + ((i + 1) % w);
      I.push(a, a + w, b, b, a + w, b + w);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I);
  const me = new THREE.Mesh(g, m);
  me.receiveShadow = true;
  return me;
}

// יציע. בצירים מקומיים: החזית ב-z = 0, השורות עולות לכיוון z חיובי, הקהל פונה ל-z שלילי
export function stand(zone, b, { x, z, ry, len, rows, y0 = 1.25, rise = 0.42, run = 0.86, roof = true, fill = 0.72, color = INK.sea, seed = 1, title = null }) {
  const r = rng(seed);
  const depth = rows * run;
  const M = new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0, z);
  const W = (lx, ly, lz) => new THREE.Vector3(lx, ly, lz).applyMatrix4(M);
  b.at([x, 0, z], ry);
  const h = len / 2;
  b.box('concrete', len + 0.6, y0, 0.24, [0, y0 / 2, -0.12], 0, '#c9c8c2', 0.02);
  for (let i = 0; i < rows; i++) {
    const y = y0 + i * rise;
    b.box('concrete', len, rise + 0.24, run + 0.02, [0, y - (rise + 0.24) / 2, (i + 0.5) * run], 0, i % 2 ? '#b9b9b4' : '#c0c0bb', 0.015);
  }
  const top = y0 + (rows - 1) * rise;
  b.box('concrete', len + 0.6, top + 1.5, 0.3, [0, (top + 1.5) / 2 - 0.2, depth + 0.15], 0, '#a9aaa6', 0.02);
  for (const s of [-1, 1]) {
    // קירות צד מדורגים
    for (let i = 0; i < rows; i++) b.box('concrete', 0.24, y0 + i * rise + 0.55, run, [s * (h + 0.16), (y0 + i * rise + 0.55) / 2 - 0.1, (i + 0.5) * run], 0, '#c4c4be', 0.01);
    b.rod('metal', [s * h, y0 + 1.0, 0.1], [s * h, top + 1.1, depth], 0.028, '#dfe3e4', 8);
  }
  // מעקה קדמי
  b.rod('metal', [-h, y0 + 0.95, 0.04], [h, y0 + 0.95, 0.04], 0.026, '#dfe3e4', 8);
  const posts = Math.round(len / 2);
  for (let i = 0; i <= posts; i++) b.rod('metal', [-h + (i / posts) * len, y0 - 0.05, 0.04], [-h + (i / posts) * len, y0 + 0.95, 0.04], 0.018, '#dfe3e4', 6);
  // מעברים וכיסאות
  const seats = [];
  const empty = [];
  const blocks = Math.max(1, Math.round(len / 13));
  const bw = len / blocks;
  for (let k = 1; k < blocks; k++) {
    const ax = -h + k * bw;
    for (let i = 0; i < rows; i++) {
      b.box('concrete', 1.1, rise / 2, run / 2, [ax, y0 + i * rise - rise * 0.25 + 0.001, (i - 0.25) * run + 0.001], 0, '#d6d5ce', 0.008);
      b.box('paint', 1.1, 0.012, 0.05, [ax, y0 + i * rise + 0.005, i * run + 0.03], 0, INK.sun, 0.002);
    }
  }
  const pitch = 0.54;
  for (let k = 0; k < blocks; k++) {
    const a = -h + k * bw + (k ? 0.66 : 0.2);
    const e = -h + (k + 1) * bw - (k < blocks - 1 ? 0.66 : 0.2);
    const n = Math.floor((e - a) / pitch);
    for (let i = 0; i < rows; i++) {
      const y = y0 + i * rise;
      for (let j = 0; j < n; j++) {
        const lx = a + (j + 0.5) * ((e - a) / n);
        const p = W(lx, y, (i + 0.32) * run);
        // קבוצות אוהדים וריקים
        const f = fill * (0.75 + 0.5 * Math.sin(lx * 0.31 + seed) * Math.sin(i * 0.7 + lx * 0.12 + seed * 2));
        if (r() < f) seats.push({ x: p.x, y: p.y, z: p.z, yaw: ry + Math.PI, shade: roof ? 1 - 0.42 * (i / rows) : 0.98 });
        else empty.push([lx, y, (i + 0.42) * run]);
      }
    }
  }
  if (roof) {
    const ry0 = top + 6.6;
    const over = depth + 2.6;
    b.box('paint', len + 3, 0.32, over, [0, ry0 + 0.55, depth / 2 - 0.4], [-0.075, 0, 0], '#e9e8e2', 0.05);
    b.box('metal', len + 3, 0.7, 0.16, [0, ry0 + 0.1, -1.75], 0, '#23333a', 0.02);
    const n = Math.round(len / 12.5);
    for (let i = 0; i <= n; i++) {
      const cx = -h + (i / n) * len;
      b.cyl('paint', 0.24, 0.2, ry0 + 0.9, [cx, (ry0 + 0.9) / 2, depth + 0.7], 0, '#dfe0dc', 14);
      b.rod('metal', [cx, ry0 + 0.85, depth + 0.7], [cx, ry0 + 0.02, -1.6], 0.11, '#cfd3d4', 8);
      b.rod('metal', [cx, ry0 - 2.8, depth + 0.7], [cx, ry0 + 0.3, depth * 0.42], 0.075, '#cfd3d4', 8);
      if (i < n)
        for (const t of [0.25, 0.75]) b.box('lamp', 1.5, 0.05, 0.36, [cx + (t * len) / n, ry0 - 0.32, -1.55], [0.35, 0, 0], null, 0.01);
    }
    if (title) {
      const f = board(24, 1.5, (c, w, q) => {
        c.fillStyle = '#0a2b35';
        c.fillRect(0, 0, w, q);
        text(c, title, w / 2, q / 2, 1.5, '#fff6e2');
      }, { px: 42, emissive: 0.75 });
      f.position.copy(W(0, ry0 + 1.35, -1.72));
      f.rotation.y = ry + Math.PI;
      zone.group.add(f);
      b.box('metal', 24.3, 1.7, 0.14, [0, ry0 + 1.35, -1.62], 0, '#1b2a30', 0.02);
    }
  }
  b.at([0, 0, 0]);
  // לוחות על הקיר הקדמי
  const bn = Math.max(1, Math.floor(len / 6.2));
  const cols = [[INK.signal, INK.foam], [INK.sea, INK.foam], [INK.sun, INK.deep], [INK.foam, INK.sea]];
  for (let i = 0; i < bn; i++) {
    const id = ORDER[(i * 5 + seed) % ORDER.length];
    const [bg, fg] = cols[(i + seed) % 4];
    const q = board(6, 0.92, (c, w, d) => {
      c.fillStyle = bg;
      c.fillRect(0, 0, w, d);
      if (i % 3 === 1) text(c, 'אי האקסטרים', w / 2, d / 2, 0.86, fg);
      else {
        text(c, SPORTS[id].name, w / 2 - 0.5, d / 2, 0.8, fg, { max: 4.4 });
        drawIcon(c, id, w - 0.65, d / 2, 0.78, fg);
      }
    }, { px: 64 });
    q.position.copy(W(-h + (i + 0.5) * (len / bn), y0 / 2 + 0.05, -0.255));
    q.rotation.y = ry + Math.PI;
    zone.group.add(q);
  }
  // כיסאות ריקים
  const sb = new Builder();
  sb.box('matte', 0.44, 0.05, 0.4, [0, 0.42, 0], 0, '#ffffff', 0);
  sb.box('matte', 0.44, 0.38, 0.05, [0, 0.62, 0.2], [0.14, 0, 0], '#ffffff', 0);
  const sg = sb.build(propMats(zone.e)).children[0].geometry;
  const im = new THREE.InstancedMesh(sg, propMats(zone.e).matte, empty.length);
  const q4 = new THREE.Matrix4();
  const c = new THREE.Color();
  empty.forEach(([lx, y, lz], i) => {
    q4.makeRotationY(ry).setPosition(W(lx, y, lz));
    im.setMatrixAt(i, q4);
    im.setColorAt(i, c.set(color).multiplyScalar(r.range(0.8, 1.1)));
  });
  im.receiveShadow = true;
  im.castShadow = false;
  im.frustumCulled = false;
  zone.group.add(im);
  // מכשול להולכים, וגובה למצלמה
  zone.addBox(x + Math.sin(ry) * (depth / 2), z + Math.cos(ry) * (depth / 2), h + 0.3, depth / 2 + 0.3, ry, top + 6);
  const cs = Math.cos(ry);
  const sn = Math.sin(ry);
  zone.standH = zone.standH ?? [];
  zone.standH.push((px, pz) => {
    const dx = px - x;
    const dz = pz - z;
    const lx = dx * cs - dz * sn;
    const lz = dx * sn + dz * cs;
    if (Math.abs(lx) > h + 0.8 || lz < -0.6 || lz > depth + 1.4) return -1e9;
    return y0 + clamp(lz / run, 0, rows) * rise + 1.1;
  });
  return seats;
}

export function mast(b, x, z, h = 31) {
  const a = Math.atan2(-x, -z);
  b.at([x, 0, z], a);
  b.cyl('concrete', 1.1, 1.0, 0.9, [0, 0.35, 0], 0, '#b5b6b1', 20);
  b.cyl('galv', 0.55, 0.24, h, [0, h / 2, 0], 0, '#c3c8ca', 16);
  b.box('metal', 6.2, 3.9, 0.16, [0, h + 0.8, 0.35], [0.34, 0, 0], '#30393d', 0.02);
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 4; j++) {
      const lx = -2.6 + i * 1.04;
      const ly = -1.42 + j * 0.95;
      b.box('flood', 0.84, 0.72, 0.1, [lx, h + 0.8 + ly * Math.cos(0.34) - 0.16 * Math.sin(0.34), 0.35 + ly * Math.sin(0.34) + 0.16 * Math.cos(0.34)], [0.34, 0, 0], null, 0.02);
    }
  b.at([0, 0, 0]);
}

// לוח תוצאות גדול שאפשר לעדכן
export class BigScreen {
  constructor(w = 15, h = 7.5) {
    this.w = w;
    this.h = h;
    this.c = document.createElement('canvas');
    this.c.width = 768;
    this.c.height = 384;
    this.x = this.c.getContext('2d');
    this.t = new THREE.CanvasTexture(this.c);
    this.t.colorSpace = THREE.SRGBColorSpace;
    this.m = new THREE.MeshBasicMaterial({ map: this.t, color: new THREE.Color(1.25, 1.25, 1.25) });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.m);
    this.idle();
  }
  idle() {
    this.show('אי האקסטרים', 'ברוכים הבאים למתחם הספורט', null);
  }
  show(title, sub = '', icon = null, bg = '#0a3a47') {
    const x = this.x;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = bg;
    x.fillRect(0, 0, 768, 384);
    x.fillStyle = INK.signal;
    x.fillRect(0, 344, 768, 40);
    x.fillStyle = INK.sun;
    x.fillRect(0, 334, 768, 10);
    if (icon) {
      drawIcon(x, icon, 640, 160, 220, INK.sun);
      text(x, title, 290, 130, 170, INK.foam, { max: 500 });
      text(x, sub, 290, 262, 74, INK.foam, { max: 500 });
    } else {
      text(x, title, 384, 140, 200, INK.foam, { max: 700 });
      text(x, sub, 384, 272, 66, INK.sun, { max: 700 });
    }
    this.t.needsUpdate = true;
  }
}
export { OUT, DEG };
