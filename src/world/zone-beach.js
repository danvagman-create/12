// חוף הגלים: שקיעה מעל הים, מפרץ חול, דקלים, סוכת מציל, בקתת גלשנים ומזח.
import * as THREE from '../../vendor/three.min.js';
import { Zone } from './zone.js';
import { beachProfile, islandHeight, ZONES } from './island.js';
import { buildBackdrop } from './backdrop.js';
import { buildTerrain, terrainMaterial, GroundTracks } from './terrain.js';
import { Water } from './water.js';
import { Builder, loftGeo, mat4 } from '../core/geo.js';
import { board, text, bench, lampPost, rope, flag, INK } from './props.js';
import { drawIcon } from '../ui/icons.js';
import { rng, smooth, fbm2, noise2, lerp, clamp } from '../core/math.js';

const RECT = [-320, -256, 320, 192];
export const BEACH_MOOD = {
  sunDir: [-0.62, 0.235, 0.75], sunColor: '#ffc182', sunIntensity: 4.6, zenith: '#2a5c9c', mid: '#7fa6c6', horizon: '#ffd3a0', skyIntensity: 1.0, skyGlow: '#ffb566', glowIntensity: 1.25,
  cover: 0.5, cirrus: 0.75, cloudLit: '#ffdcb4', cloudDark: '#8a86a0', cloudIntensity: 1.15, ground: '#8a775a', groundIntensity: 0.8, envIntensity: 1.12, envSoft: 0.35,
  density: 0.00075, falloff: 0.012, glow: '#ffb36a', farColor: '#f3cfae', nearColor: '#9db4c8', cloudShadow: 0, wind: [4, -2], exposure: 1.0, bloom: 0.07, saturation: 1.1, contrast: 1.05, vignette: 0.26, shadowTint: '#f0f4ff', highTint: '#fff6ea',
};

export default class BeachZone extends Zone {
  constructor(game) {
    super(game, 'beach');
    this.mood = BEACH_MOOD;
    this.bounds = [-172, -150, 172, 40];
    this.spawn = { x: 4, z: -30, yaw: 0.15 };
    this.ambience = 'beach';
  }
  terrain(x, z) {
    return beachProfile(x, z);
  }
  surface(x, z) {
    const h = beachProfile(x, z);
    return h < 0.25 ? 'wet' : 'sand';
  }

  async build(step) {
    const e = this.e;
    const g = this.group;
    const [ox, oz] = ZONES.beach.origin;
    this.tracks = new GroundTracks(e, { size: 50, res: 1536 });
    const H = (x, z) => {
      const k = smooth(200, 300, Math.max(Math.abs(x), Math.abs(z + 20) * 1.15));
      const h = beachProfile(x, z);
      return k > 0 ? lerp(h, islandHeight(x + ox, z + oz), k) : h;
    };
    const mat = terrainMaterial(e, {
      layers: ['sand', 'grass', 'rock', 'dirt'], tint: ['#f3efe8', '#d9d29a', '#d9cdbd', '#e8d6b8'], tracks: this.tracks, trackMode: 'sand', rockLayer: 2, macro: 0.2,
      extraColor: `
        float wetL = wp.y + ( nB.x - 0.5 ) * 0.12 + 0.05 * sin( uAtmT.x * 0.62 + sin( wp.x * 0.05 ) * 1.4 + wp.x * 0.013 );
        float wet = smoothstep( 0.52, 0.10, wetL ); tcol *= mix( vec3( 1.0 ), vec3( 0.50, 0.47, 0.45 ), wet ); trough = mix( trough, 0.17, wet * wet ); tnXZ *= 1.0 - 0.75 * wet;`,
    });
    g.add(
      buildTerrain({
        x0: RECT[0], z0: RECT[1], x1: RECT[2], z1: RECT[3], chunk: 64, height: H, material: mat,
        cell: (x, z) => (Math.abs(x) < 170 && z > -110 && z < 60 ? 1.6 : 4),
        skip: (cx, cz) => cz > 100 && Math.abs(cx + 32) < 200,
        weights: (x, z, h, s) => {
          const head = smooth(176, 214, Math.abs(x + 15) + 10 * noise2(x * 0.05, z * 0.05));
          const gr = Math.max(smooth(5.0, 7.6, h + 1.6 * noise2(x * 0.06, z * 0.06)) * smooth(-88, -118, z + x * x * 0.0006), head * smooth(0.12, 0.05, s) * smooth(5, 9, h));
          const rk = smooth(0.13, 0.26, s) + head * smooth(0.03, 0.09, s) * smooth(0.6, 2.4, h);
          const d = clamp(gr * 0.5 * smooth(0, 0.4, fbm2(x * 0.03 + 9, z * 0.03, 3)));
          return [1 - Math.min(1, gr + rk), gr * (1 - clamp(rk)) - d, clamp(rk), d];
        },
      }),
    );
    await step(0.25);
    g.add(buildBackdrop(e, this, RECT));
    await step(0.4);
    this.water = new Water(e, { surf: true, bed: { fn: H, rect: [-320, -40, 320, 192], res: 1.6 }, clear: 0.62, chop: 0.85, rough: 0.075, colors: { deep: '#052a3c', scatter: '#1d6c84', amb: '#a9b3c4' } });
    g.add(this.water.group);
    this.waterHeight = (x, z) => this.water.height(x, z);
    this.onDispose(() => this.water.dispose());
    await step(0.5);

    // צמחייה
    const r = rng(12);
    const palms = [];
    const put = (x, z, s) => palms.push([x, H(x, z) - 0.05, z, s, r() * 6.28]);
    for (const [x, z] of [[-26, -62], [-19, -66], [16, -70], [24, -64], [38, -72], [-44, -70], [-58, -64], [62, -66], [71, -72], [-78, -74], [92, -76], [-7, -78], [47, -84], [-34, -86]]) put(x, z, r.range(0.9, 1.25));
    for (let i = 0; i < 74; i++) {
      const x = r.range(-190, 190);
      const z = r.range(-190, -92);
      if (Math.abs(x) < 9 && z > -130) continue;
      put(x, z, r.range(0.8, 1.35));
    }
    g.add(this.flora.palms(palms));
    for (const [x, , z] of palms) if (z > -150) this.addCircle(x, z, 0.22);
    const tf = [];
    for (let i = 0; i < 900 * (0.4 + 0.6 * e.q.detail); i++) {
      const x = r.range(-180, 180);
      const z = r.range(-150, -62) - x * x * 0.0004;
      const k = noise2(x * 0.05, z * 0.05) + smooth(-80, -120, z) * 0.7;
      if (k < 0.12 || (Math.abs(x) < 6 && z > -110)) continue;
      const s = r.range(0.6, 1.3);
      tf.push([x, H(x, z) - 0.03, z, [s * 1.2, s, s * 1.2], r() * 3.1]);
    }
    g.add(this.flora.tufts(tf));
    const bs = [];
    for (let i = 0; i < 150; i++) {
      const x = r.range(-210, 210);
      const z = r.range(-215, -104);
      const s = r.range(0.7, 1.9);
      bs.push([x, H(x, z) - 0.1, z, [s, s * r.range(0.7, 1), s], r() * 6]);
    }
    g.add(this.flora.bushes(bs));
    const rk = [];
    for (let i = 0; i < 64; i++) {
      const s = r.sign();
      const x = -15 + s * r.range(166, 232);
      const z = r.range(-70, 62);
      const k = r.range(0.7, 3.4);
      rk.push([x, H(x, z) - k * 0.2, z, [k, k * r.range(0.7, 1.1), k * r.range(0.8, 1.2)], r() * 6]);
      if (Math.abs(x) < 172) this.addCircle(x, z, k * 0.8);
    }
    for (const [x, z, k] of [[-118, -6, 1.3], [-122, -2, 0.8], [-116, -1, 0.6], [128, -12, 1.1], [131, -7, 0.7]]) {
      rk.push([x, H(x, z) - k * 0.25, z, k, r() * 6]);
      this.addCircle(x, z, k * 0.85);
    }
    g.add(this.flora.rocks(rk, { wet: 0.6 }));
    await step(0.72);
    this._props(g, H);
    await step(0.9);
    this.station('surf', 8, -21, Math.PI);
    this.station('kayak', 84, -23, Math.PI);
    this.station('map', -9, -47, Math.PI * 0.94);
  }

  _props(g, H) {
    const b = new Builder(70);
    // ---- סוכת מציל ----
    {
      const x = -34;
      const z = -26;
      const y = H(x, z);
      const ry = 0.12;
      b.at([x, y, z], ry);
      const W = '#f3efe4';
      for (const [px, pz] of [[-1.25, -1.05], [1.25, -1.05], [-1.25, 1.05], [1.25, 1.05]]) b.rod('wood', [px * 1.18, -0.4, pz * 1.18], [px, 2.3, pz], 0.075, '#e9dcc4', 8);
      for (const s of [-1, 1]) {
        b.rod('wood', [-1.4 * s, 0.4, 1.15], [1.28 * s, 2.0, 1.06], 0.04, '#e9dcc4', 6);
        b.rod('wood', [1.4 * s, 0.4, -1.15], [1.28 * s, 2.0, 1.06], 0.04, '#e9dcc4', 6);
      }
      b.box('plank', 3.7, 0.1, 3.7, [0, 2.32, 0.3], 0, '#d9c6a4');
      b.box('paint', 2.4, 0.95, 0.07, [0, 2.86, 1.0], 0, INK.signal);
      b.box('paint', 0.07, 0.95, 2.2, [-1.2, 2.86, -0.1], 0, INK.signal);
      b.box('paint', 0.07, 0.95, 2.2, [1.2, 2.86, -0.1], 0, INK.signal);
      b.box('paint', 2.4, 2.1, 0.07, [0, 3.42, -1.16], 0, INK.signal);
      for (const [px, pz] of [[-1.18, 0.98], [1.18, 0.98]]) b.box('paint', 0.09, 1.2, 0.09, [px, 3.9, pz], 0, W);
      b.box('window', 2.3, 0.92, 0.03, [0, 3.84, 1.0], 0);
      b.box('window', 0.03, 0.92, 2.0, [-1.2, 3.84, -0.1], 0);
      b.box('window', 0.03, 0.92, 2.0, [1.2, 3.84, -0.1], 0);
      b.box('paint', 3.2, 0.09, 3.3, [0, 4.55, 0.02], [0.09, 0, 0], W, 0.02);
      b.box('paint', 3.28, 0.16, 0.05, [0, 4.42, 1.67], 0, INK.sun);
      for (let i = 0; i <= 6; i++) b.box('paint', 0.06, 0.85, 0.06, [-1.78 + i * 0.593, 2.8, 2.1], 0, W, 0.008);
      b.box('paint', 3.7, 0.07, 0.09, [0, 3.24, 2.1], 0, W, 0.01);
      b.box('paint', 3.7, 0.05, 0.05, [0, 2.85, 2.1], 0, W, 0.01);
      // רמפה
      b.box('plank', 1.0, 0.07, 5.6, [-2.35, 1.12, -1.6], [-0.42, 0, 0], '#d9c6a4');
      for (let i = 0; i < 8; i++) b.box('plank', 0.98, 0.03, 0.05, [-2.35, 0.24 + i * 0.27, -3.75 + i * 0.6], [-0.42, 0, 0], '#b89f78', 0.004);
      b.cyl('metal', 0.035, 0.03, 2.6, [1.5, 5.4, -1.3], 0, '#dfe3e4', 8);
      b.at([0, 0, 0]);
      this.addBox(x, z, 1.5, 1.4, ry, y + 9);
      const f = flag(1.3, 0.8, (c, w, h) => {
        c.fillStyle = INK.sun;
        c.fillRect(0, 0, w, h);
        c.fillStyle = INK.signal;
        c.fillRect(0, 0, w, h / 2);
      });
      const q = new THREE.Vector3(1.53, 6.28, -1.3).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
      f.position.set(x + q.x, y + q.y, z + q.z);
      g.add(f);
      const s = board(2.2, 0.42, (c, w, h) => text(c, 'מציל', w / 2, h / 2, 0.42, INK.foam), { alpha: true });
      s.position.set(x + Math.sin(ry) * 1.05, y + 2.86, z + Math.cos(ry) * 1.05 - 0.0);
      s.rotation.y = ry;
      g.add(s);
    }
    // ---- טיילת עץ ----
    const dy = 3.15;
    for (let i = 0; i < 82; i++) b.box('plank', 0.94, 0.06, 4.2, [-40.5 + i, dy, -56], 0, ['#c9ad86', '#bfa17a', '#d3b992', '#b89a74'][(i * 7) % 4], 0.01);
    for (const z of [-54.2, -56, -57.8]) b.box('wood', 82, 0.16, 0.12, [0, dy - 0.12, z], 0, '#8d7452');
    for (let i = 0; i <= 20; i++) {
      const x = -40.5 + i * 4.1;
      b.cyl('wood', 0.085, 0.08, 1.5, [x, dy + 0.12, -53.9], 0, '#a58863', 10);
      if (i < 20 && Math.abs(x + 2) > 3.4) rope(b, [x, dy + 0.78, -53.9], [x + 4.1, dy + 0.78, -53.9], 0.16);
    }
    for (let k = 0; k < 3; k++) this.addBox(0, -53.6 + k * 0.5, 41, 0.5, 0, dy + 0.03 - k * 0, true, 'wood');
    this.addBox(0, -56, 41, 2.15, 0, dy + 0.03, true, 'wood');
    for (let i = 0; i < 5; i++) lampPost(b, [-34 + i * 17, dy, -57.7], 0);
    bench(b, [-14, dy + 0.03, -56.9], 0);
    bench(b, [12, dy + 0.03, -56.9], 0);
    bench(b, [30, dy + 0.03, -56.9], 0);

    // ---- בקתת גלשנים ----
    {
      const x = 22;
      const z = -42;
      const y = H(x, z);
      const ry = -0.18;
      b.at([x, y, z], ry);
      b.box('plank', 7.2, 0.18, 5.4, [0, 0.12, 0], 0, '#c3a67c');
      for (const [px, pz] of [[-2.9, -2], [2.9, -2], [-2.9, 2], [2.9, 2]]) b.cyl('wood', 0.09, 0.08, 2.9, [px, 1.5, pz], 0, '#9a7a52', 10);
      b.box('wood', 5.9, 2.5, 0.08, [0, 1.42, -2.0], 0, '#3f8f8c');
      b.box('wood', 0.08, 2.5, 3.9, [-2.9, 1.42, -0.05], 0, '#3f8f8c');
      b.box('wood', 0.08, 1.05, 3.9, [2.9, 0.7, -0.05], 0, '#3f8f8c');
      b.box('wood', 4.2, 1.0, 0.5, [0.7, 0.68, 1.5], 0, '#e8dcc2');
      b.box('wood', 4.5, 0.06, 0.72, [0.7, 1.21, 1.52], 0, '#a27a4c');
      // גג קש: שכבות
      for (let i = 0; i < 5; i++) {
        const w = 8.0 - i * 1.45;
        const d = 6.2 - i * 1.15;
        const y0 = 2.72 + i * 0.36;
        b.add('fabric', loftGeo([ring(w, d, 0), ring(w - 1.6, d - 1.3, 0.46)], { smooth: false }), mat4([0, y0, 0]), ['#c9a765', '#bf9c5b', '#d0b070', '#b99554', '#caa865'][i]);
      }
      b.box('paint', 3.6, 0.62, 0.07, [0.6, 2.62, 2.45], 0, INK.sun, 0.015);
      b.at([0, 0, 0]);
      const s = board(3.5, 0.56, (c, w, h) => {
        c.fillStyle = INK.sun;
        c.fillRect(0, 0, w, h);
        drawIcon(c, 'surf', w - 0.38, h / 2, 0.5, INK.deep);
        text(c, 'השכרת גלשנים', w / 2 - 0.22, h / 2, 0.44, INK.deep);
      });
      const q = new THREE.Vector3(0.6, 2.62, 2.49).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
      s.position.set(x + q.x, y + q.y, z + q.z);
      s.rotation.y = ry;
      g.add(s);
      this.addBox(x, z, 3.1, 2.15, ry, y + 9);
      // מתלה גלשנים
      const cols = [['#e5482d', '#f3efe4'], ['#f4b73f', '#0d4a58'], ['#f3efe4', '#3f8f8c'], ['#0d4a58', '#f4b73f'], ['#f3efe4', '#e5482d'], ['#8fcbe0', '#f3efe4']];
      cols.forEach(([c1, c2], i) => {
        const px = x + 5.2 + i * 0.62;
        const pz = z + 0.6 - i * 0.12;
        b.add('paint', surfboardGeo(2.1 + (i % 3) * 0.12), mat4([px, H(px, pz) + 1.08, pz], [-Math.PI / 2 + 0.16, 0, 0]).multiply(mat4([0, 0, 0], [0, 0, 0])), null, (vx, vy) => new THREE.Color(Math.abs(vy - y - 1.35) < 0.14 ? c2 : c1));
      });
      b.box('wood', 4.2, 0.07, 0.07, [x + 6.75, H(x + 6.7, z) + 1.25, z + 0.02], [0, 0.18, 0], '#8d6c46');
      for (const k of [0, 1]) b.cyl('wood', 0.05, 0.05, 1.5, [x + 4.8 + k * 3.95, H(x + 5, z) + 0.6, z + 0.35 - k * 0.72], 0, '#8d6c46', 8);
      this.addBox(x + 6.75, z + 0.3, 2.1, 0.4, 0.18, y + 2);
    }
    // ---- שמשיות ומיטות ----
    const cols = [INK.signal, INK.sun, '#3f8f8c', INK.foam, INK.signal, '#8fcbe0', INK.sun];
    [[-52, -27], [-60, -30], [-68, -26], [46, -29], [55, -31], [64, -28], [-14, -29]].forEach(([x, z], i) => {
      const y = H(x, z);
      const tilt = [0.12, i, 0.06];
      b.rod('paint', [x, y - 0.3, z], [x + 0.2, y + 2.3, z + 0.08], 0.024, '#f0ece2', 8);
      const n = 8;
      for (let k = 0; k < n; k++) {
        const pts = [];
        for (const [rr, hh] of [[0.02, 2.42], [0.5, 2.36], [0.95, 2.2], [1.32, 1.96]]) {
          const a0 = (k / n) * 6.283 + tilt[1];
          const a1 = ((k + 1) / n) * 6.283 + tilt[1];
          pts.push([[Math.cos(a0) * rr + 0.2, hh, Math.sin(a0) * rr + 0.08], [Math.cos(a1) * rr + 0.2, hh, Math.sin(a1) * rr + 0.08]]);
        }
        b.add('fabric', loftGeo(pts, { closed: false }), mat4([x, y, z]), k % 2 ? INK.foam : cols[i]);
      }
      this.addCircle(x, z, 0.1);
      for (const s of [-1, 1]) {
        if (i === 6 && s > 0) continue;
        const lx = x + s * 0.95 + 0.2;
        const yy = H(lx, z) + 0.02;
        b.at([lx, yy, z], Math.PI + s * 0.06);
        b.box('wood', 0.6, 0.05, 1.3, [0, 0.3, 0.25], 0, '#e7d6b6');
        b.box('fabric', 0.56, 0.07, 1.25, [0, 0.355, 0.25], 0, cols[i], 0.03);
        b.box('wood', 0.6, 0.05, 0.75, [0, 0.52, -0.66], [0.72, 0, 0], '#e7d6b6');
        b.box('fabric', 0.56, 0.07, 0.72, [0, 0.575, -0.62], [0.72, 0, 0], cols[i], 0.03);
        for (const [px, pz] of [[-0.26, 0.8], [0.26, 0.8], [-0.26, -0.3], [0.26, -0.3]]) b.box('wood', 0.05, 0.3, 0.05, [px, 0.14, pz], 0, '#cdb890', 0.006);
        b.at([0, 0, 0]);
        this.addBox(lx, z, 0.32, 0.95, 0, yy + 0.4);
      }
    });
    // ---- רשת כדורעף ----
    {
      const x = -88;
      const z = -34;
      for (const s of [-1, 1]) {
        const y = H(x + s * 4.5, z);
        b.cyl('metal', 0.05, 0.045, 2.9, [x + s * 4.5, y + 1.2, z], 0, '#e8e4da', 10);
        this.addCircle(x + s * 4.5, z, 0.08);
      }
      const y = H(x, z) + 1.95;
      const n = new THREE.Mesh(new THREE.PlaneGeometry(9, 1), this.mats.net);
      n.position.set(x, y, z);
      g.add(n);
      b.box('fabric', 9, 0.07, 0.02, [x, y + 0.5, z], 0, INK.sun, 0.005);
      b.box('fabric', 9, 0.05, 0.02, [x, y - 0.5, z], 0, INK.foam, 0.005);
    }
    // ---- מזח ----
    {
      const x = 92;
      const top = 1.25;
      const z0 = -22;
      const z1 = 26;
      for (let i = 0; i < (z1 - z0) / 0.32; i++) b.box('plank', 3.0, 0.07, 0.3, [x, top, z0 + 0.16 + i * 0.32], 0, ['#b59a76', '#a98d69', '#bfa682', '#9f8461'][(i * 5) % 4], 0.01);
      for (const s of [-1, 1]) b.box('wood', 0.14, 0.2, z1 - z0, [x + s * 1.2, top - 0.13, (z0 + z1) / 2], 0, '#7f6747');
      for (let i = 0; i <= 8; i++) {
        const z = z0 + 0.4 + i * 5.9;
        const gy = H(x, z);
        for (const s of [-1, 1]) b.cyl('wood', 0.14, 0.13, top - gy + 1.4, [x + s * 1.42, (top + gy) / 2 + 0.05, z], 0, '#7a6243', 10);
        if (i < 8) for (const s of [-1, 1]) rope(b, [x + s * 1.42, top + 0.62, z], [x + s * 1.42, top + 0.62, z + 5.9], 0.2);
      }
      this.addBox(x, (z0 + z1) / 2, 1.5, (z1 - z0) / 2, 0, top + 0.035, true, 'wood');
      for (const s of [-1, 1]) this.addBox(x + s * 1.55, (z0 + z1) / 2 + 1, 0.06, (z1 - z0) / 2 - 1, 0, top + 0.9);
      this.pier = { x, z0, z1, top };
      for (let i = 0; i < 4; i++) this.addBox(x, z0 - 0.5 - i * 0.6, 1.5, 0.35, 0, lerp(top, H(x, z0 - 3), (i + 1) / 5), true, 'wood');
      b.box('plank', 3.0, 0.07, 2.9, [x, (top + H(x, z0 - 2.8)) / 2, z0 - 1.35], [-Math.atan((top - H(x, z0 - 2.8)) / 2.8), 0, 0], '#a98d69');
      // קיאקים על החול
      [['#e5482d', 0], ['#f4b73f', 1], ['#3f8f8c', 2]].forEach(([c, i]) => {
        const kx = 78 - i * 1.25;
        const kz = -13 - i * 0.5;
        b.add('paint', kayakHull(), mat4([kx, H(kx, kz) + 0.16, kz], [-0.055, 0.15, i % 2 ? 0.1 : -0.06]), c);
        this.addBox(kx, kz, 0.35, 2.2, 0.15, H(kx, kz) + 0.4);
      });
    }
    // ---- גלשנים בחול, קרש סחף ----
    [[2.2, -20.5, '#f3efe4', '#e5482d', 0.2], [13.5, -22, '#f4b73f', '#f3efe4', -0.35], [15.2, -21.4, '#3f8f8c', '#f3efe4', 0.1]].forEach(([x, z, c1, c2, t]) => {
      const y = H(x, z);
      b.add('paint', surfboardGeo(2.15), mat4([x, y + 0.82, z], [-Math.PI / 2 + 0.1, t, 0]), null, (vx, vy) => new THREE.Color(vy - y > 1.25 && vy - y < 1.5 ? c2 : c1));
      this.addCircle(x, z, 0.16);
    });
    b.tube('bark', [[-102, H(-102, -18) + 0.08, -18], [-100.4, H(-100.4, -17.4) + 0.2, -17.4], [-98.6, H(-98.6, -17.8) + 0.12, -17.8]], (t) => lerp(0.2, 0.09, t), '#e8ddca', 9);
    this.addBox(-100.3, -17.7, 1.8, 0.25, -0.1, H(-100, -17.7) + 0.5);
    g.add(b.build(this.mats));
  }

  update(dt, focus) {
    super.update(dt, focus);
    this.water.update(dt, this.e.camera.position);
    this.tracks.update(focus.x, focus.z);
  }
}

const ring = (w, d, y) => [[-w / 2, y, -d / 2], [-w / 2, y, d / 2], [w / 2, y, d / 2], [w / 2, y, -d / 2]];

// גלשן: ארוך לאורך z, עליון ב-y חיובי
export function surfboardGeo(L = 2.0, W = 0.5) {
  const n = 22;
  const rings = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n; // 0 זנב, 1 חרטום
    const z = (t - 0.5) * L;
    const w = Math.max(0.004, (W / 2) * Math.pow(Math.sin(Math.PI * clamp(0.13 + t * 0.87)), 0.62) * (t > 0.6 ? 1 - Math.pow((t - 0.6) / 0.4, 2.3) : 1) * (t < 0.06 ? 0.75 + t * 4.2 : 1));
    const th = 0.031 * Math.pow(Math.sin(Math.PI * clamp(0.06 + t * 0.9)), 0.5) + 0.004;
    const rock = 0.012 + Math.pow(Math.max(0, t - 0.55) / 0.45, 2.2) * 0.13 + Math.pow(Math.max(0, 0.25 - t) / 0.25, 2) * 0.035;
    const r = [];
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      const cx = Math.cos(a);
      const cy = Math.sin(a);
      r.push([Math.sign(cx) * Math.pow(Math.abs(cx), 0.55) * w, rock + Math.sign(cy) * Math.pow(Math.abs(cy), 0.8) * th, z]);
    }
    rings.push(r.reverse());
  }
  return loftGeo(rings, { capStart: true, capEnd: true });
}

export function kayakHull(L = 4.4, W = 0.6) {
  const n = 26;
  const rings = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * 2 - 1;
    const k = Math.pow(1 - Math.pow(Math.abs(t), 2.3), 0.72);
    const w = (W / 2) * k + 0.004;
    const z = t * (L / 2);
    const sheer = 0.15 * Math.pow(Math.abs(t), 2.6);
    const r = [];
    const m = 16;
    for (let j = 0; j < m; j++) {
      const a = (j / m) * Math.PI * 2;
      const cx = Math.cos(a);
      const cy = Math.sin(a);
      const y = cy > 0 ? cy * 0.115 * k : -Math.pow(-cy, 0.7) * 0.17 * k;
      r.push([Math.sign(cx) * Math.pow(Math.abs(cx), 0.8) * w, y + sheer, z]);
    }
    rings.push(r.reverse());
  }
  return loftGeo(rings, { capStart: true, capEnd: true });
}
