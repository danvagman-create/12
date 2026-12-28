// הפארק העירוני: סקייטפארק מבטון, מגרש כדורסל ותלוליות BMX, עם קו הרקיע של העיר מסביב.
import * as THREE from '../../vendor/three.min.js';
import { Zone } from './zone.js';
import { islandHeight, ZONES } from './island.js';
import { buildBackdrop } from './backdrop.js';
import { cityMesh } from './city.js';
import { buildTerrain, terrainMaterial } from './terrain.js';
import { Builder, patchGeo } from '../core/geo.js';
import { board, text, bench, lampPost, INK } from './props.js';
import { SP, skateH, sdRound, buildSkatepark, BX, bmxH, bmxS, JUMPS } from './skatepark.js';
import { Grass } from './flora.js';
import { HoopNet } from './nets.js';
import { drawIcon } from '../ui/icons.js';
import { rng, smooth, fbm2, noise2, lerp, clamp } from '../core/math.js';

const R = 128;
export const PARK_MOOD = {
  sunDir: [-0.66, 0.62, 0.5], sunColor: '#ffe6c2', sunIntensity: 5.0, zenith: '#2766b4', mid: '#7db0de', horizon: '#dcebf2', skyIntensity: 1.02, skyGlow: '#ffe6bd', glowIntensity: 0.55,
  cover: 0.5, seed: 4, cirrus: 0.4, cloudLit: '#ffffff', cloudDark: '#9fb0c4', cloudIntensity: 1.12, ground: '#6d7455', groundIntensity: 0.75, envIntensity: 1.05, envSoft: 0.62,
  density: 0.00062, falloff: 0.01, glow: '#ffe3b4', farColor: '#cfdfe8', nearColor: '#8fb0cc', cloudShadow: 0.25, wind: [3, 1.5], exposure: 1.5, bloom: 0.05, saturation: 1.0, contrast: 1.03, vignette: 0.18, shadowTint: '#f6f8ff', highTint: '#fffaf0', fxAmb: '#b3c2d0',
};
// מגרש הכדורסל: מרכז, חצי אורך (x) וחצי רוחב (z)
export const COURT = { x: 27, z: 3, hx: 14, hz: 7.5, rim: 3.05, rimX: 14 - 1.575, r: 0.2286, bx: 14 - 1.2 };

// מרחק מהמתקנים: בתוכם הקרקע שטוחה
const RECTS = [
  [SP.x - SP.hx - 3.5, -21, SP.x + SP.hx + 3.5, 25.2], [COURT.x - 17.2, COURT.z - 10.7, COURT.x + 17.2, COURT.z + 10.7], [BX.x0 - BX.len - 4, BX.z - 8.5, BX.x0 + 8, BX.z + 10], [-104, 23.5, 104, 30.5], [0.5, -44, 6.5, 27],
];
const dRect = ([x0, z0, x1, z1], x, z) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
const facility = (x, z) => {
  let d = 1e9;
  for (const r of RECTS) d = Math.min(d, dRect(r, x, z));
  return d;
};
// שבילים: מרחק מציר השביל פחות חצי רוחב
const pathD = (x, z) => Math.min(Math.abs(z - 27 - 1.2 * Math.sin(x * 0.03)) - 2.1, Math.max(Math.abs(x - 3.4) - 1.6, -(28 - z), z < -44 ? -44 - z : -1e9), Math.max(Math.abs(z + 43.2) - 1.3, Math.abs(x + 4) - 74));

export default class ParkZone extends Zone {
  constructor(game) {
    super(game, 'park');
    this.mood = PARK_MOOD;
    this.bounds = [-104, -76, 104, 62];
    this.spawn = { x: 3.4, z: 24, yaw: Math.PI, camYaw: Math.PI };
    this.court = COURT;
    this.hoops = [1, -1].map((s) => ({ x: COURT.x + s * COURT.rimX, y: COURT.rim, z: COURT.z, s, r: COURT.r, bx: COURT.x + s * COURT.bx }));
  }
  lawn(x, z) {
    const d = facility(x, z);
    if (d <= 0) return 0;
    const k = smooth(0, 16, d);
    return k * (0.25 + (fbm2(x * 0.018 + 3, z * 0.018, 3) + 0.25) * 1.9 + smooth(60, 118, Math.max(Math.abs(x) * 0.9, Math.abs(z))) * 1.2);
  }
  terrain(x, z) {
    if (Math.abs(z - BX.z) < 10) {
      const h = bmxH(x, z);
      if (h > 0) return h;
    }
    if (dRect(RECTS[0], x, z) <= 0) return skateH(x, z);
    return this.lawn(x, z);
  }
  surface(x, z) {
    if (sdRound(x - SP.x, z - SP.z) < SP.deck || dRect([COURT.x - 16, COURT.z - 9.5, COURT.x + 16, COURT.z + 9.5], x, z) <= 0 || pathD(x, z) < 0) return 'hard';
    if (Math.abs(z - BX.z) < 5 && bmxS(x) > -8 && bmxS(x) < BX.len) return 'dirt';
    return 'grass';
  }
  // ההולך לא מטפס על קירות הקערה
  collide(p, r = 0.32) {
    super.collide(p, r);
    const u = p.x - SP.x;
    const w = p.z - SP.z;
    const s = sdRound(u, w);
    if (s > SP.deck + 1 || s < -2) return;
    const gate = w > 8 && Math.abs(u) < SP.gate + 0.1;
    if (gate) {
      p.x = SP.x + clamp(u, -SP.gate + r, SP.gate - r);
      return;
    }
    const e = 0.05;
    const gx = (sdRound(u + e, w) - sdRound(u - e, w)) / (2 * e);
    const gz = (sdRound(u, w + e) - sdRound(u, w - e)) / (2 * e);
    if (s < 0.6) {
      const k = Math.max(0, s + 1.35);
      p.x -= gx * k;
      p.z -= gz * k;
    } else {
      const k = Math.max(0, SP.deck + r - s);
      p.x += gx * k;
      p.z += gz * k;
    }
  }
  menuShot(t) {
    const a = 2.55 + Math.sin(t * 0.06) * 0.2;
    return { p: new THREE.Vector3(3.4 + Math.sin(a) * 6, 1.9 + this.lawn(3, 24), 24 - Math.cos(a) * -5.4), l: new THREE.Vector3(1.4, 1.5, 22), fov: 52 };
  }

  async build(step) {
    const e = this.e;
    const g = this.group;
    const [ox, oz] = ZONES.park.origin;
    const oy = ZONES.park.y;
    const H = (x, z) => {
      const k = smooth(R - 26, R, Math.max(Math.abs(x), Math.abs(z)));
      let h = this.lawn(x, z);
      // שקיעה מתחת למשטחים בנויים
      if (dRect([SP.x - SP.hx - 2.3, -19.3, SP.x + SP.hx + 2.3, 20], x, z) <= 0) h = -0.6;
      if (dRect([COURT.x - 16.4, COURT.z - 9.9, COURT.x + 16.4, COURT.z + 9.9], x, z) <= 0) h = -0.2;
      if (dRect([BX.x0 - BX.len - 2, BX.z - BX.hw - 2.6, BX.x0 + 5, BX.z + BX.hw + 2.6], x, z) <= 0) h = -0.16;
      return k > 0 ? lerp(h, islandHeight(x + ox, z + oz) - oy, k) : h;
    };
    const mat = terrainMaterial(e, { layers: ['grass', 'dirt', 'asphalt', 'concrete'], tint: ['#cdd0a4', '#f2dfc6', '#dcdad4', '#d9d6cc'], macro: 0.26,
      extraPars: 'float rcD( vec2 p, vec4 r ) { return max( max( r.x - p.x, p.x - r.z ), max( r.y - p.y, p.y - r.w ) ); }',
      extraWeights: `
        float pd = min( abs( xz.y - 27.0 - 1.2 * sin( xz.x * 0.03 ) ) - 2.1, max( abs( xz.x - 3.4 ) - 1.6, max( xz.y - 28.0, - 44.0 - xz.y ) ) );
        pd = min( pd, max( abs( xz.y + 43.2 ) - 1.3, abs( xz.x + 4.0 ) - 74.0 ) );
        float cd = min( rcD( xz, vec4( ${(SP.x - SP.hx - 3.1).toFixed(2)}, -20.2, ${(SP.x + SP.hx + 3.1).toFixed(2)}, 25.0 ) ), rcD( xz, vec4( ${(COURT.x - 17).toFixed(2)}, ${(COURT.z - 10.5).toFixed(2)}, ${(COURT.x + 17).toFixed(2)}, ${(COURT.z + 10.5).toFixed(2)} ) ) );
        cd = min( cd, abs( pd - 0.07 ) - 0.07 );
        float aw = max( fwidth( xz.x ) + fwidth( xz.y ), 0.02 ) * 0.7;
        W = mix( W, vec4( 0.0, 0.0, 0.0, 1.0 ), smoothstep( aw, - aw, cd ) );
        W = mix( W, vec4( 0.0, 0.0, 1.0, 0.0 ), smoothstep( aw, - aw, pd ) );`,
    });
    g.add(
      buildTerrain({
        x0: -R, z0: -R, x1: R, z1: R, chunk: 32, height: H, material: mat, skirt: 0.8,
        cell: (x, z) => (facility(x, z) < 26 ? 1 : 2.7),
        weights: (x, z) => {
          const bx = smooth(9.2, 7, Math.abs(z - BX.z) + noise2(x * 0.22, z * 0.22) * 1.4) * smooth(-10, -6, bmxS(x)) * smooth(BX.len + 6, BX.len, bmxS(x));
          const worn = clamp(smooth(0.25, 0.6, noise2(x * 0.09, z * 0.09)) * 0.5 * smooth(8, 0, facility(x, z)));
          const d = clamp(bx + worn);
          return [1 - d, d, 0, 0];
        },
      }),
    );
    await step(0.22);
    g.add(buildBackdrop(e, this, [-R, -R, R, R]));
    await step(0.36);
    const b = new Builder(64);
    buildSkatepark(b, { accent: '#1f6f78', accent2: '#e9b949' });
    await step(0.45);
    this._bmx(b, g);
    this._court(b, g);
    await step(0.56);
    this._life(b, g, H);
    g.add(b.build(this.mats));
    await step(0.72);
    this._green(g, H);
    await step(0.92);
    this.station('skate', SP.x + 8.6, 21.4, 0);
    this.station('basketball', COURT.x - 6, COURT.z + 11.6, 0);
    this.station('bmx', 59, -41, Math.PI * 0.94);
    this.station('map', 7.2, 22.6, 0.35);
  }

  _bmx(b, g) {
    const m = this.e.tex.material('dirt', { vertexColors: true });
    const x0 = BX.x0 - BX.len - 3;
    const d1 = new THREE.Color('#fff0da').multiplyScalar(1.12);
    const d2 = new THREE.Color('#ecd6b8');
    const d3 = new THREE.Color('#c4a988');
    const c = new THREE.Color();
    const N = 5;
    for (let i = 0; i < N; i++) {
      const a = lerp(x0, BX.x0 + 6, i / N);
      const z = lerp(x0, BX.x0 + 6, (i + 1) / N);
      const geo = patchGeo((x, zz) => bmxH(x, zz) - 0.012, a, BX.z - BX.hw - 4.2, z, BX.z + BX.hw + 4.2, 0.36);
      const p = geo.attributes.position;
      const col = new Float32Array(p.count * 3);
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k);
        const zz = p.getZ(k);
        const w = Math.abs(zz - BX.z);
        const n = noise2(x * 0.5, zz * 0.5) * 0.5 + 0.5;
        c.copy(d1).lerp(d2, smooth(1.2, 3.4, w) * 0.7 + n * 0.3).lerp(d3, smooth(0.3, 1, p.getY(k)) * smooth(BX.hw - 0.6, BX.hw + 0.6, w));
        col.set([c.r, c.g, c.b], k * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const me = new THREE.Mesh(geo, m);
      me.castShadow = me.receiveShadow = true;
      g.add(me);
    }
    // שער זינוק
    const sx = BX.x0 + 1.5;
    b.box('plank', 7, 0.12, BX.hw * 2 + 0.6, [sx + 0.6, 4.34, BX.z], 0, '#b89468');
    for (const s of [-1, 1]) {
      b.rod('metal', [sx - 2.4, 4.4, BX.z + s * 3.4], [sx - 2.4, 7.4, BX.z + s * 3.4], 0.05, '#2a3134', 10);
      for (let i = 0; i < 3; i++) b.rod('metal', [sx - 2.4 + i * 2.6, 4.4, BX.z + s * 3.6], [sx - 2.4 + i * 2.6, 5.45, BX.z + s * 3.6], 0.025, '#2a3134', 8);
      b.rod('metal', [sx - 2.4, 5.4, BX.z + s * 3.6], [sx + 2.8, 5.4, BX.z + s * 3.6], 0.022, '#2a3134', 8);
      for (let i = 0; i < 4; i++) b.rod('wood', [sx - 2 + i * 1.7, 0, BX.z + s * 3.3], [sx - 2 + i * 1.7, 4.3, BX.z + s * 3.3], 0.07, '#8f7350', 8);
    }
    const arch = board(7, 0.9, (c, w, h) => {
      c.fillStyle = INK.signal;
      c.fillRect(0, 0, w, h);
      text(c, 'תלוליות העפר', w / 2 - 0.35, h / 2, 0.72, INK.foam);
      drawIcon(c, 'bmx', w - 0.62, h / 2, 0.76, INK.sun);
    }, { double: true, px: 110 });
    arch.position.set(sx - 2.4, 7.1, BX.z);
    arch.rotation.y = Math.PI / 2;
    g.add(arch);
    this.addBox(sx + 1, BX.z, 3.6, BX.hw + 0.4, 0, 9);
    // סולם
    b.box('plank', 1.3, 0.08, 5.6, [sx + 2.6, 2.15, BX.z + 6.1], [0.9, 0, 0], '#a98a60');
    // חביות וקש ליד הקפיצות
    const r = rng(5);
    for (const j of JUMPS)
      for (const s of [-1, 1]) {
        const x = BX.x0 - (j.lip + j.gap) / 2 + r.range(-1, 1);
        const z = BX.z + s * (BX.hw + 5.1);
        const n = 2;
        for (let i = 0; i < n; i++) b.box('fabric', 1.05, 0.5, 0.55, [x + i * 1.15 - 0.5, 0.25 + this.lawn(x, z), z], r.range(-0.12, 0.12), '#d3b25f', 0.05);
        this.addBox(x, z, 1.2, 0.35, 0, 0.55 + this.lawn(x, z));
      }
    // חבל וקהל בצד הצפוני
    for (let i = 0; i < 26; i++) {
      const x = BX.x0 - 10 - i * 5;
      const z = BX.z - BX.hw - 4.9;
      b.rod('paint', [x, 0, z], [x, 1.0, z], 0.022, INK.foam, 6);
      if (i < 25) b.tube('fabric', [[x, 0.93, z], [x - 2.5, 0.82, z], [x - 5, 0.93, z]], 0.016, i % 2 ? INK.signal : INK.foam, 5);
    }
  }

  _court(b, g) {
    const C = COURT;
    // משטח מצויר
    const W = 32.4;
    const D = 19.4;
    const px = this.e.q.detail < 0.6 ? 36 : 58;
    const cv = document.createElement('canvas');
    cv.width = Math.round(W * px);
    cv.height = Math.round(D * px);
    const c = cv.getContext('2d');
    c.scale(px, px);
    const cx = W / 2;
    const cz = D / 2;
    c.fillStyle = '#2f6f74';
    c.fillRect(0, 0, W, D);
    c.fillStyle = '#c4633d';
    c.fillRect(cx - C.hx, cz - C.hz, C.hx * 2, C.hz * 2);
    // אזורי הצבע והקשת
    c.lineWidth = 0.05;
    for (const s of [-1, 1]) {
      c.save();
      c.translate(cx, cz);
      c.scale(s, 1);
      const rx = C.rimX;
      c.fillStyle = '#d9824f';
      c.beginPath();
      const ty = 6.6;
      const a = Math.asin(ty / 6.75);
      c.moveTo(C.hx, -ty);
      c.lineTo(rx - Math.cos(a) * 6.75, -ty);
      c.arc(rx, 0, 6.75, Math.PI + a, Math.PI - a, true);
      c.lineTo(C.hx, ty);
      c.closePath();
      c.fill();
      c.strokeStyle = '#f5f1e6';
      c.stroke();
      c.fillStyle = '#2f6f74';
      c.fillRect(C.hx - 5.8, -2.45, 5.8, 4.9);
      c.strokeRect(C.hx - 5.8, -2.45, 5.8, 4.9);
      c.beginPath();
      c.arc(C.hx - 5.8, 0, 1.8, 0, 7);
      c.stroke();
      c.beginPath();
      c.arc(rx, 0, 1.25, Math.PI / 2, Math.PI * 1.5);
      c.stroke();
      c.restore();
    }
    c.strokeStyle = '#f5f1e6';
    c.strokeRect(cx - C.hx, cz - C.hz, C.hx * 2, C.hz * 2);
    c.beginPath();
    c.moveTo(cx, cz - C.hz);
    c.lineTo(cx, cz + C.hz);
    c.stroke();
    c.fillStyle = '#e9b949';
    c.beginPath();
    c.arc(cx, cz, 1.8, 0, 7);
    c.fill();
    c.stroke();
    drawIcon(c, 'basketball', cx, cz, 2.5, '#2f6f74');
    // שחיקה ולכלוך
    const r = rng(8);
    for (let i = 0; i < 2600; i++) {
      c.fillStyle = r() < 0.6 ? `rgba(40,36,34,${0.03 + r() * 0.07})` : `rgba(235,225,205,${0.03 + r() * 0.06})`;
      const s = 0.03 + r() * r() * 0.5;
      c.beginPath();
      c.ellipse(r() * W, r() * D, s, s * (0.3 + r()), r() * 3, 0, 7);
      c.fill();
    }
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / W, 1 / D);
    const m = this.e.tex.material('asphalt', { roughness: 0.8 });
    m.map = t;
    m.color.set('#ffffff');
    m.normalScale.set(0.35, 0.35);
    this.courtMat = m;
    const geo = new THREE.PlaneGeometry(W, D);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * W, uv.getY(i) * D);
    geo.rotateX(-Math.PI / 2);
    const me = new THREE.Mesh(geo, m);
    me.position.set(C.x, 0.0, C.z);
    me.receiveShadow = true;
    g.add(me);
    b.box('concrete', W + 0.4, 0.3, D + 0.4, [C.x, -0.155, C.z], 0, '#a5a39c', 0.01);

    // סלים
    this.hoopMeshes = [];
    for (const h of this.hoops) {
      const s = h.s;
      const px2 = C.x + s * (C.hx + 1.25);
      b.cyl('metal', 0.12, 0.1, 3.0, [px2, 1.5, C.z], 0, '#20313a', 16);
      b.cyl('paint', 0.2, 0.2, 1.7, [px2, 0.9, C.z], 0, INK.sun, 18);
      b.tube('metal', [[px2, 2.85, C.z], [px2 - s * 0.35, 3.35, C.z], [px2 - s * 1.0, 3.5, C.z], [h.bx + s * 0.14, 3.5, C.z]], 0.075, '#20313a', 12);
      b.rod('metal', [px2, 2.4, C.z], [h.bx + s * 0.12, 3.1, C.z], 0.035, '#20313a', 8);
      b.box('metal', 0.08, 0.6, 0.7, [h.bx + s * 0.08, 3.45, C.z], 0, '#20313a');
      this.addCircle(px2, C.z, 0.2);
      // לוח
      const face = board(1.8, 1.05, (x, w, q) => {
        x.fillStyle = '#f4f2ea';
        x.fillRect(0, 0, w, q);
        x.strokeStyle = INK.signal;
        x.lineWidth = 0.05;
        x.strokeRect(0.03, 0.03, w - 0.06, q - 0.06);
        x.strokeRect(w / 2 - 0.295, q - 0.15 - 0.45, 0.59, 0.45);
      }, { px: 200, rough: 0.35 });
      face.position.set(h.bx - s * 0.021, 2.9 + 0.525, C.z);
      face.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2;
      g.add(face);
      b.box('paint', 0.04, 1.05, 1.8, [h.bx, 2.9 + 0.525, C.z], 0, '#e8e6de', 0.006);
      // טבעת
      const ring = [];
      for (let i = 0; i <= 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        ring.push([h.x + Math.cos(a) * (h.r + 0.009), h.y, h.z + Math.sin(a) * (h.r + 0.009)]);
      }
      b.tube('metal', ring, 0.0105, '#e2572f', 10, false);
      b.box('metal', Math.abs(h.bx - h.x) - h.r + 0.04, 0.03, 0.12, [(h.bx + h.x + s * h.r) / 2, h.y - 0.005, h.z], 0, '#e2572f', 0.004);
      this.addCircle(h.bx + s * 0.6, C.z, 0.05);
    }
    this.nets = this.hoops.map((h) => new HoopNet(this.e, new THREE.Vector3(h.x, h.y, h.z), h.r));
    for (const n of this.nets) g.add(n.mesh);
    this.tickers.push((dt) => {
      for (const n of this.nets) n.step(dt);
    });

    // גדר רשת
    const x0 = C.x - 16.2;
    const x1 = C.x + 16.2;
    const z0 = C.z - 9.7;
    const z1 = C.z + 9.7;
    const link = this._link();
    const panel = (ax, az, bx, bz, h) => {
      const L = Math.hypot(bx - ax, bz - az);
      const geo2 = new THREE.PlaneGeometry(L, h);
      const u = geo2.attributes.uv;
      for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * L, u.getY(i) * h);
      const q = new THREE.Mesh(geo2, link);
      q.position.set((ax + bx) / 2, h / 2 + 0.05, (az + bz) / 2);
      q.rotation.y = -Math.atan2(bz - az, bx - ax);
      q.renderOrder = 3;
      g.add(q);
      const n = Math.max(1, Math.round(L / 3));
      for (let i = 0; i <= n; i++) b.cyl('metal', 0.035, 0.035, h + 0.1, [lerp(ax, bx, i / n), h / 2 + 0.02, lerp(az, bz, i / n)], 0, '#1d4f50', 8);
      for (const y of [0.1, h + 0.05]) b.rod('metal', [ax, y, az], [bx, y, bz], 0.026, '#1d4f50', 8);
      this.addBox((ax + bx) / 2, (az + bz) / 2, L / 2, 0.06, -Math.atan2(bz - az, bx - ax), h);
    };
    panel(x0, z0, x1, z0, 3.4);
    panel(x1, z0, x1, z1, 3.4);
    panel(x0, z0, x0, z1, 3.4);
    panel(x0, z1, C.x - 9.4, z1, 1.1);
    panel(C.x - 4.4, z1, x1, z1, 1.1);
    // ספסלי צד
    for (let i = 0; i < 3; i++) bench(b, [C.x - 2 + i * 3.6, 0, C.z + 8.9], Math.PI, '#2f6f74');
    for (let i = 0; i < 3; i++) this.addBox(C.x - 2 + i * 3.6, C.z + 8.9, 0.85, 0.28, 0, 0.5);
    // תאורת מגרש
    for (const [x, z] of [[x0 + 1, z0 - 0.5], [x1 - 1, z0 - 0.5]]) {
      b.cyl('metal', 0.09, 0.06, 7.5, [x, 3.7, z], 0, '#2a3336', 12);
      b.box('metal', 1.3, 0.14, 0.4, [x, 7.4, z + 0.3], [0.5, 0, 0], '#2a3336');
      b.box('lamp', 1.1, 0.03, 0.28, [x, 7.33, z + 0.34], [0.5, 0, 0], null);
    }
  }
  _link() {
    const s = 64;
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const x = c.getContext('2d');
    x.fillStyle = '#000';
    x.fillRect(0, 0, s, s);
    x.strokeStyle = '#fff';
    x.lineWidth = 6;
    x.beginPath();
    x.moveTo(-8, s / 2 - 8);
    x.lineTo(s / 2 + 8, s + 8);
    x.moveTo(s / 2 - 8, -8);
    x.lineTo(s + 8, s / 2 + 8);
    x.moveTo(-8, s / 2 + 8);
    x.lineTo(s / 2 + 8, -8);
    x.moveTo(s / 2 - 8, s + 8);
    x.lineTo(s + 8, s / 2 - 8);
    x.stroke();
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(11, 11);
    t.anisotropy = 8;
    const m = new THREE.MeshStandardMaterial({ color: '#3f7f7d', alphaMap: t, transparent: true, side: THREE.DoubleSide, roughness: 0.55, metalness: 0.4, depthWrite: false });
    m.userData.noCast = true;
    return m;
  }

  _life(b, g, H) {
    const r = rng(21);
    // ספסלים ועמודי תאורה לאורך הטיילת
    for (let i = 0; i < 11; i++) {
      const x = -80 + i * 16;
      if (Math.abs(x - 3) < 6) continue;
      const z = 27 + 1.2 * Math.sin(x * 0.03);
      lampPost(b, [x + 5, H(x + 5, z + 2.9), z + 2.9], 0);
      bench(b, [x, H(x, z + 3.1), z + 3.1], Math.PI);
      this.addBox(x, z + 3.1, 0.85, 0.28, 0, 1);
      this.addCircle(x + 5, z + 2.9, 0.1);
      // פח
      b.cyl('metal', 0.2, 0.22, 0.75, [x + 1.5, H(x + 1.5, z + 3) + 0.38, z + 3], 0, '#2d4a45', 14);
      this.addCircle(x + 1.5, z + 3, 0.24);
    }
    for (let i = 0; i < 6; i++) lampPost(b, [6, 0, 14 - i * 11], Math.PI / 2);
    // קיוסק
    {
      const x = -9;
      const z = 35;
      const y = H(x, z);
      b.at([x, y, z], Math.PI);
      b.box('concrete', 5.4, 0.16, 3.8, [0, 0.04, 0], 0, '#b9b5aa');
      b.box('paint', 4.6, 1.05, 2.6, [0, 0.62, 0], 0, '#1f6f78', 0.03);
      b.box('paint', 0.1, 1.5, 2.6, [-2.25, 1.85, 0], 0, INK.foam);
      b.box('paint', 0.1, 1.5, 2.6, [2.25, 1.85, 0], 0, INK.foam);
      b.box('paint', 4.6, 1.5, 0.1, [0, 1.85, -1.25], 0, INK.foam);
      b.box('wood', 4.8, 0.07, 0.6, [0, 1.17, 1.4], 0, '#a67c4e');
      b.box('paint', 5.6, 0.16, 4.2, [0, 2.7, 0.2], [0.05, 0, 0], '#22363c', 0.03);
      for (let i = 0; i < 9; i++) b.box('fabric', 0.6, 0.03, 1.2, [-2.4 + i * 0.6, 2.38, 2.35], [0.42, 0, 0], i % 2 ? INK.foam : INK.signal, 0.004);
      for (let i = 0; i < 9; i++) b.cyl('paint', 0.05, 0.05, 0.2 + r() * 0.12, [-1.7 + i * 0.42, 1.35, -1.0], 0, r.pick([INK.signal, INK.sun, '#3f8f8c', INK.foam]), 10);
      b.box('metal', 0.7, 0.45, 0.5, [1.4, 1.42, 0.7], 0, '#c5c9ca', 0.03);
      const s = board(3.4, 0.6, (c, w, h) => {
        c.fillStyle = INK.sun;
        c.fillRect(0, 0, w, h);
        text(c, 'קיוסק הפארק', w / 2, h / 2, 0.5, INK.deep);
      });
      s.position.set(x, y + 3.15, z - 2.3);
      s.rotation.y = Math.PI;
      g.add(s);
      b.box('paint', 3.5, 0.68, 0.05, [0, 3.15, 2.26], 0, INK.deep, 0.01);
      b.at([0, 0, 0]);
      this.addBox(x, z, 2.4, 1.6, 0, y + 3);
      // שולחנות
      for (const [dx, dz] of [[-5.2, -1.4], [5.4, -1.8], [6.4, 1.4]]) {
        const tx = x + dx;
        const tz = z + dz;
        const ty = H(tx, tz);
        b.cyl('metal', 0.03, 0.03, 0.74, [tx, ty + 0.37, tz], 0, '#30383b', 8);
        b.cyl('paint', 0.38, 0.38, 0.03, [tx, ty + 0.74, tz], 0, INK.foam, 22);
        b.cyl('metal', 0.24, 0.24, 0.02, [tx, ty + 0.01, tz], 0, '#30383b', 16);
        for (let k = 0; k < 3; k++) {
          const a = k * 2.1 + dx;
          const sx = tx + Math.cos(a) * 0.72;
          const sz = tz + Math.sin(a) * 0.72;
          b.cyl('paint', 0.17, 0.17, 0.03, [sx, ty + 0.46, sz], 0, INK.signal, 16);
          b.cyl('metal', 0.02, 0.02, 0.46, [sx, ty + 0.23, sz], 0, '#30383b', 6);
        }
        this.addCircle(tx, tz, 0.8);
      }
    }
    // קיר ציור מאחורי הסקייטפארק
    {
      const w = 26;
      const h = 3.4;
      const z = -23.4;
      const cx = SP.x;
      b.box('concrete', w, h + 0.4, 0.3, [cx, h / 2 - 0.2, z], 0, '#bdbab2', 0.02);
      const s = board(w - 0.1, h - 0.1, (c, W, D) => {
        const cols = ['#1f6f78', '#e9b949', '#e5482d', '#f3efe4', '#8fcbe0', '#274b57'];
        c.fillStyle = '#e9b949';
        c.fillRect(0, 0, W, D);
        // גלים והרים
        for (let k = 0; k < 6; k++) {
          c.fillStyle = cols[(k * 2 + 1) % 6];
          c.beginPath();
          c.moveTo(0, D);
          const base = D * (0.25 + k * 0.13);
          for (let x = 0; x <= W; x += 0.2) c.lineTo(x, base + Math.sin(x * (0.35 + k * 0.08) + k * 2.2) * (0.62 - k * 0.05) + noise2(x * 0.5, k * 5) * 0.3);
          c.lineTo(W, D);
          c.closePath();
          c.fill();
        }
        c.fillStyle = '#e5482d';
        c.beginPath();
        c.arc(W * 0.16, D * 0.36, 0.95, 0, 7);
        c.fill();
        text(c, 'אי האקסטרים', W * 0.55, D * 0.5, 2.7, '#f3efe4');
        for (const [i, id] of ['skate', 'bmx', 'surf', 'snowboard'].entries()) drawIcon(c, id, W * (0.1 + (i > 1 ? 0.62 : 0)) + (i % 2) * 2.4 + (i > 1 ? 3.6 : 1.8), D * 0.55, 1.9, '#07272f');
      }, { px: 48, rough: 0.8 });
      s.position.set(cx, h / 2 + 0.0, z + 0.16);
      g.add(s);
      this.addBox(cx, z, w / 2, 0.2, 0, h);
    }
    // גדרות חיות ומתקני אופניים
    for (let i = 0; i < 4; i++) {
      const x = 49.5 + i * 1.1;
      b.tube('metal', [[x, 0, 20.4], [x, 0.8, 20.4], [x, 0.8, 21.2], [x, 0, 21.2]], 0.028, '#c9cdcf', 8);
    }
    // בניינים קרובים שסוגרים את הפארק
    const spots = [[-150, -110, 34, 46, 26], [-160, -30, 28, 62, 34], [-158, 44, 26, 38, 40], [-120, 118, 40, 30, 26], [-52, 138, 46, 24, 24], [20, 146, 34, 44, 28], [84, 134, 40, 34, 26], [146, 84, 26, 58, 34], [158, 10, 30, 40, 46], [150, -66, 26, 72, 30], [104, -140, 44, 36, 26], [30, -150, 38, 54, 26], [-50, -146, 46, 28, 28], [-100, -152, 24, 66, 24]];
    g.add(cityMesh(spots.map(([x, z, w, h, d], i) => ({ x, y: -3, z, w, h, d, yaw: r.range(-0.05, 0.05), seed: (i * 0.618 + 0.21) % 1 }))));
  }

  _green(g, H) {
    const e = this.e;
    const r = rng(44);
    const items = [];
    const ok = (x, z, m) => facility(x, z) > m && pathD(x, z) > m * 0.8 && Math.hypot(x + 9, z - 35) > 5 + m;
    const put = (x, z, s) => {
      items.push([x, H(x, z) - 0.05, z, s, r() * 6.28]);
      this.addCircle(x, z, 0.24 * s);
    };
    // שדרה
    for (let i = 0; i < 12; i++) {
      const x = -88 + i * 16;
      if (Math.abs(x - 3) < 7) continue;
      const z = 27 + 1.2 * Math.sin(x * 0.03);
      if (ok(x, z - 4.6, 0.6)) put(x, z - 4.6, r.range(0.75, 0.95));
      if (Math.hypot(x + 9, z + 5 - 35) > 7) put(x + 2.4, z + 6.4, r.range(0.85, 1.1));
    }
    const N = Math.round(150 * (0.55 + 0.45 * e.q.detail));
    for (let i = 0, n = 0; i < 1400 && n < N; i++) {
      const x = r.range(-122, 122);
      const z = r.range(-122, 122);
      if (!ok(x, z, 3.4)) continue;
      // קרחת יער מול התחנות, כדי שהאזור יישאר פתוח
      if (Math.abs(x) < 80 && z > -40 && z < 24 && noise2(x * 0.06, z * 0.06) < 0.25) continue;
      if (items.some((q) => Math.hypot(q[0] - x, q[2] - z) < 4.2)) continue;
      put(x, z, r.range(0.75, 1.35));
      n++;
    }
    g.add(this.flora.trees(items, { detail: e.q.detail }));
    const bs = [];
    for (let i = 0; i < 170; i++) {
      const x = r.range(-118, 118);
      const z = r.range(-118, 118);
      if (!ok(x, z, 1.6)) continue;
      const s = r.range(0.45, 1.05);
      bs.push([x, H(x, z) - 0.08, z, [s * 1.2, s * r.range(0.7, 1), s * 1.2], r() * 6]);
    }
    for (let i = 0; i < 30; i++) {
      // גדר חיה לאורך המגרש
      const x = 9.5 + i * 1.2;
      if (x > 44) break;
      bs.push([x, -0.05, COURT.z - 11.4, [0.7, 0.75, 0.6], r() * 6]);
    }
    g.add(this.flora.bushes(bs));
    const tf = [];
    for (let i = 0; i < 520 * e.q.detail; i++) {
      const x = r.range(-105, 105);
      const z = r.range(-105, 80);
      if (!ok(x, z, 0.4)) continue;
      const s = r.range(0.28, 0.55);
      tf.push([x, H(x, z) - 0.02, z, [s * 1.3, s, s * 1.3], r() * 3]);
    }
    g.add(this.flora.tufts(tf, { dry: false }));
    if (e.q.grass > 0) {
      this.grass = new Grass(e, {
        field: { rect: [-106, -78, 106, 64], res: 1.0, fn: (x, z) => [H(x, z), facility(x, z) > 0.15 && pathD(x, z) > 0.1 ? 1 : 0] },
        radius: 24, count: 46000, height: 0.07, colorA: '#33501c', colorB: '#86993f',
      });
      g.add(this.grass.mesh);
      this.onDispose(() => this.grass.dispose());
    }
  }

  update(dt, focus) {
    super.update(dt, focus);
    this.grass?.update(this.e.camera.position);
  }
}
