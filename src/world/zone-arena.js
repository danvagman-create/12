// מתחם הספורט: אצטדיון בשעת ערב עם מסלול ריצה, שער, מטווח חץ וקשת ובריכה.
import * as THREE from '../../vendor/three.min.js';
import { Zone } from './zone.js';
import { islandHeight, ZONES } from './island.js';
import { buildBackdrop } from './backdrop.js';
import { buildTerrain, terrainMaterial } from './terrain.js';
import { Builder } from '../core/geo.js';
import { board, text, bench, lampPost, flag, INK } from './props.js';
import { TRACK, PITCH, trackD, buildTrack, buildInfield, stand, mast, BigScreen } from './stadium.js';
import { GoalNet } from './nets.js';
import { Grass } from './flora.js';
import { bakeCrowd, Crowd } from '../human/crowd.js';
import { drawIcon } from '../ui/icons.js';
import { Pool } from './pool.js';
import { rng, smooth, lerp, fbm2, noise2, clamp, damp, dampAngle } from '../core/math.js';

const R = 128;
export const ARENA_MOOD = {
  // הזרקורים הם מקור האור הראשי, והשמש כבר שקעה מאחורי הגבעות
  sunDir: [0.2, 0.8, -0.56], sunColor: '#fff1dc', sunIntensity: 4.3, skySun: [-0.95, 0.055, 0.16], zenith: '#22416e', mid: '#6a83a8', horizon: '#f2b088', skyIntensity: 0.62, skyGlow: '#ff9a56', glowIntensity: 0.9,
  dusk: { dir: [-0.95, 0.16, 0.28], color: '#ff9c66', power: 5.2 }, // האור האחרון על הפסגות
  diskIntensity: 0, sunSize: 0.004, cover: 0.5, cirrus: 0.75, cloudLit: '#ffc49e', cloudDark: '#66708a', cloudIntensity: 0.62, stars: 0.35, ground: '#3c454c', groundIntensity: 0.5, envIntensity: 1.15, envSoft: 0.3,
  density: 0.0011, falloff: 0.012, glow: '#ff9d62', hazeIntensity: 0.55, farColor: '#d49f8f', nearColor: '#7f8db0', cloudShadow: 0, wind: [2, 1], exposure: 1.42, bloom: 0.075, bloomKnee: 1.25, saturation: 1.02, contrast: 1.04, vignette: 0.24, shadowTint: '#eef2ff', highTint: '#fff6ea', fxAmb: '#8fa0bf',
};
export const POOL = { x0: 44, x1: 69, z0: -82, z1: -67, lanes: 6, lw: 2.5, y: -0.12, depth: 2 };
export const RANGE = { x: 30, z: -72, targets: [[18, -75.2], [30, -72], [50, -68.6]], y: 1.3, back: -32 };
export const GOAL = { x: -PITCH.hx, z: 0, w: PITCH.gw, h: PITCH.gh, r: 0.06 };

const inPool = (x, z, m = 0) => x > POOL.x0 - m && x < POOL.x1 + m && z > POOL.z0 - m && z < POOL.z1 + m;

export default class ArenaZone extends Zone {
  constructor(game) {
    super(game, 'arena');
    this.mood = ARENA_MOOD;
    this.bounds = [-104, -98, 104, 76];
    this.spawn = { x: 6, z: 27, yaw: -Math.PI / 2, camYaw: -1.35 };
    this.poolBox = POOL;
    this.range = RANGE;
    this.goal = GOAL;
    this.excite = 0;
  }
  lawn(x, z) {
    const d = Math.max(Math.abs(x) - 100, Math.abs(z + 9) - 86, 0);
    return smooth(0, 22, d) * (0.4 + (fbm2(x * 0.02, z * 0.02, 3) + 0.3) * 2.4);
  }
  terrain(x, z) {
    if (inPool(x, z)) return POOL.y - POOL.depth;
    return this.lawn(x, z);
  }
  surface(x, z) {
    const d = trackD(x, z);
    if (d > -0.7 && d < 11.5) return 'track';
    if (d <= -0.7) return 'grass';
    if (x < RANGE.x + 4 && x > RANGE.back - 2 && z < -62 && z > -82) return 'grass';
    return Math.max(Math.abs(x), Math.abs(z + 9)) > 97 ? 'grass' : 'hard';
  }
  cameraFloor(x, z) {
    if (this.diving && inPool(x, z)) return POOL.y - POOL.depth;
    let h = Math.max(this.lawn(x, z), 0);
    for (const f of this.standH ?? []) h = Math.max(h, f(x, z));
    return h;
  }
  menuShot(t) {
    // אל היציע והשקיעה
    const a = 2.2 + Math.sin(t * 0.05) * 0.16;
    const { x, z } = this.spawn;
    return { p: new THREE.Vector3(x + Math.sin(a) * 6, 1.55, z + Math.cos(a) * 6), l: new THREE.Vector3(x - 1.0, 1.95, z - 1.3), fov: 54 };
  }
  // תגובת קהל. k: 0..1
  cheer(k) {
    for (const c of this.crowds ?? []) c.react(k);
  }

  async build(step) {
    const e = this.e;
    const g = this.group;
    const [ox, oz] = ZONES.arena.origin;
    const oy = ZONES.arena.y;
    const H = (x, z) => {
      const k = smooth(R - 18, R, Math.max(Math.abs(x), Math.abs(z)));
      let h = this.lawn(x, z);
      const d = trackD(x, z);
      if (d < 11.8) h = -0.3;
      if (inPool(x, z, 0.4)) h = POOL.y - POOL.depth - 0.5;
      return k > 0 ? lerp(h, islandHeight(x + ox, z + oz) - oy, k) : h;
    };
    const f1 = (v) => v.toFixed(2);
    const mat = terrainMaterial(e, { layers: ['grass', 'concrete', 'asphalt', 'dirt'], tint: ['#c3cba0', '#d5d3cc', '#d0d0cc', '#e6d6c0'], macro: 0.24,
      extraPars: 'float rA( vec2 p, vec4 r ) { return max( max( r.x - p.x, p.x - r.z ), max( r.y - p.y, p.y - r.w ) ); }',
      extraWeights: `
        float pv = max( abs( xz.x ) - 97.0, abs( xz.y + 9.0 ) - 83.0 );
        float aw = max( fwidth( xz.x ) + fwidth( xz.y ), 0.02 ) * 0.7;
        W = mix( W, vec4( 0.0, 1.0, 0.0, 0.0 ), smoothstep( aw, - aw, pv ) );
        float rg = rA( xz, vec4( ${f1(RANGE.back - 2)}, -81.5, ${f1(RANGE.x - 1.5)}, -63.0 ) );
        W = mix( W, vec4( 1.0, 0.0, 0.0, 0.0 ), smoothstep( aw, - aw, rg ) );
        float bd = min( min( rA( xz, vec4( -96.0, 58.0, -66.0, 73.0 ) ), rA( xz, vec4( 66.0, 58.0, 96.0, 73.0 ) ) ), rA( xz, vec4( -96.0, -90.0, -38.0, -60.0 ) ) );
        W = mix( W, vec4( 1.0, 0.0, 0.0, 0.0 ), smoothstep( aw, - aw, bd ) );`,
    });
    g.add(
      buildTerrain({
        x0: -R, z0: -R, x1: R, z1: R, chunk: 32, height: H, material: mat, skirt: 0.8,
        cell: (x, z) => (inPool(x, z, 16) ? 1 : 3),
        weights: (x, z) => {
          const w = clamp(smooth(0.2, 0.6, noise2(x * 0.08, z * 0.08)) * 0.35);
          return [1 - w, 0, 0, w];
        },
        skip: null,
      }),
    );
    await step(0.16);
    g.add(buildBackdrop(e, this, [-R, -R, R, R]));
    await step(0.28);
    g.add(buildTrack(e), buildInfield(e));
    // חומר הזרקורים
    const flood = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff3dc').multiplyScalar(9) });
    this.mats = { ...this.mats, flood };
    const b = new Builder(150);
    const low = e.q.detail < 0.6;
    const full = e.q.crowd ?? 1;
    const seats = [
      stand(this, b, { x: -6, z: 50.4, ry: 0, len: 118, rows: low ? 11 : 14, seed: 1, title: 'אי האקסטרים', fill: 0.74 }),
      stand(this, b, { x: -8, z: -50.4, ry: Math.PI, len: 74, rows: 7, y0: 0.9, seed: 2, roof: false, fill: 0.6, color: '#17899a' }),
      stand(this, b, { x: -91.5, z: 0, ry: -Math.PI / 2, len: 62, rows: 8, y0: 1.0, seed: 3, roof: false, fill: 0.7, color: '#a23a24' }),
      stand(this, b, { x: 74, z: -74.5, ry: Math.PI / 2, len: 16, rows: 4, y0: 0.5, seed: 4, roof: false, fill: 0.7, color: '#17899a' }),
    ];
    await step(0.42);
    for (const [x, z] of [[-79, 57], [79, 57], [-79, -57], [80, -50]]) {
      mast(b, x, z);
      this.addCircle(x, z, 1.2);
    }
    this._field(b, g);
    this._range(b, g);
    this._pool(b, g);
    await step(0.54);
    this._around(b, g, H);
    g.add(b.build(this.mats));
    await step(0.66);
    const atlas = await bakeCrowd(e);
    await step(0.86);
    const r = rng(9);
    this.crowds = seats.map((s, i) => {
      const list = full < 1 ? s.filter(() => r() < full) : s;
      const c = new Crowd(e, atlas, list, { seed: i + 5, gain: 0.95 });
      g.add(c.mesh);
      return c;
    });
    this.tickers.push((dt) => {
      for (const c of this.crowds) c.update(dt);
    });
    await step(0.94);
    this.station('sprint', -30, 32.2, Math.PI);
    this.station('soccer', -18, 12, Math.PI * 0.5);
    this.station('archery', 33.5, -62.5, 0.4);
    this.station('swim', 40.2, -62, 0.6);
    this.station('map', 9.5, 31.5, Math.PI);
  }

  _field(b, g) {
    // שערים
    this.goalNet = new GoalNet(this.e, { w: GOAL.w, h: GOAL.h });
    this.goalNet.group.position.set(GOAL.x, 0, 0);
    this.goalNet.group.rotation.y = Math.PI / 2;
    const far = new GoalNet(this.e, { w: GOAL.w, h: GOAL.h });
    far.group.position.set(-GOAL.x, 0, 0);
    far.group.rotation.y = -Math.PI / 2;
    g.add(this.goalNet.group, far.group);
    this.tickers.push((dt) => {
      if (this.goalNet.awake > 0 && !this.goalNet.busy) this.goalNet.step(dt);
    });
    for (const s of [-1, 1]) {
      const x = s * PITCH.hx;
      const w = GOAL.w / 2 + GOAL.r;
      for (const q of [-1, 1]) {
        b.cyl('paint', GOAL.r, GOAL.r, GOAL.h + GOAL.r, [x, (GOAL.h + GOAL.r) / 2, q * w], 0, '#f6f6f2', 18);
        b.rod('metal', [x + s * 0.02, GOAL.h, q * w], [x + s * 0.92, GOAL.h - 0.02, q * w], 0.022, '#e6e8e6', 8);
        b.rod('metal', [x + s * 0.92, GOAL.h - 0.02, q * w], [x + s * 1.95, 0.02, q * w], 0.022, '#e6e8e6', 8);
        b.rod('metal', [x, 0.03, q * w], [x + s * 1.95, 0.03, q * w], 0.022, '#e6e8e6', 8);
        this.addCircle(x, q * w, 0.1);
      }
      b.rod('paint', [x, GOAL.h + GOAL.r, -w], [x, GOAL.h + GOAL.r, w], GOAL.r, '#f6f6f2', 18);
      b.rod('metal', [x + s * 1.95, 0.03, -w], [x + s * 1.95, 0.03, w], 0.022, '#e6e8e6', 8);
      this.addBox(x + s * 1.0, 0, 0.9, w, 0, 2.4);
    }
    // דגלי קרן
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      b.rod('paint', [sx * PITCH.hx, 0, sz * PITCH.hz], [sx * PITCH.hx, 1.5, sz * PITCH.hz], 0.015, INK.sun, 8);
      b.box('fabric', 0.36, 0.26, 0.006, [sx * PITCH.hx - sx * 0.19, 1.36, sz * PITCH.hz], 0, INK.signal, 0.001);
    }
    // ספסלי מחליפים, משוכות ומזרן קפיצה לגובה
    for (const x of [14, 30]) {
      b.at([x, 0, 33.6], Math.PI);
      b.box('paint', 5, 0.08, 1.2, [0, 0.05, 0], 0, '#c9ccc9');
      for (let i = 0; i < 7; i++) {
        b.box('paint', 0.46, 0.07, 0.42, [-2.1 + i * 0.7, 0.46, -0.1], 0, i % 2 ? INK.signal : INK.sea, 0.02);
        b.box('paint', 0.46, 0.5, 0.06, [-2.1 + i * 0.7, 0.76, -0.33], [-0.14, 0, 0], i % 2 ? INK.signal : INK.sea, 0.02);
      }
      b.tube('glass', [[-2.6, 1.95, -0.6], [2.6, 1.95, -0.6]], 0.02, null, 6);
      b.box('glass', 5.2, 0.04, 1.3, [0, 1.98, -0.05], 0, null, 0.01);
      b.box('glass', 5.2, 1.9, 0.04, [0, 1.0, -0.68], 0, null, 0.01);
      b.at([0, 0, 0]);
      this.addBox(x, 33.6, 2.6, 0.7, 0, 2);
    }
    b.box('fabric', 6, 0.7, 4, [58, 0.36, 14], 0.25, '#2c6f8c', 0.08);
    b.rod('metal', [54.6, 0, 11.4], [54.6, 2.4, 11.4], 0.03, INK.foam, 8);
    b.rod('metal', [55.4, 0, 16.6], [55.4, 2.4, 16.6], 0.03, INK.foam, 8);
    b.rod('paint', [54.6, 1.95, 11.4], [55.4, 1.95, 16.6], 0.016, INK.sun, 8);
    this.addBox(58, 14, 3.1, 2.1, 0.25, 1);
    for (let i = 0; i < 6; i++) {
      const x = -58 - (i % 2) * 0.5;
      const z = -8 + i * 1.5;
      b.box('paint', 0.05, 0.09, 1.2, [x, 0.88, z], 0, i % 2 ? INK.signal : INK.foam, 0.01);
      for (const s of [-0.55, 0.55]) {
        b.rod('metal', [x, 0, z + s], [x, 0.86, z + s], 0.016, '#cfd3d4', 6);
        b.rod('metal', [x, 0.02, z + s], [x + 0.6, 0.02, z + s], 0.016, '#cfd3d4', 6);
      }
    }
    this.addBox(-58, -4.2, 0.6, 4.6, 0, 1);
    // שער סיום עם שעון
    const x = TRACK.finish + 0.12;
    const zA = TRACK.r - 1.2;
    const zB = TRACK.r + TRACK.w * TRACK.n + 0.95;
    for (const z of [zA, zB]) {
      b.box('metal', 0.34, 5.6, 0.34, [x, 2.8, z], 0, '#23333a', 0.02);
      this.addCircle(x, z, 0.28);
    }
    b.box('metal', 0.5, 1.25, zB - zA + 0.4, [x, 5.55, (zA + zB) / 2], 0, '#1b2a30', 0.02);
    const mk = (dir) => {
      const q = board(zB - zA, 1.1, (c, w, h) => {
        c.fillStyle = INK.signal;
        c.fillRect(0, 0, w, h);
        text(c, 'סיום', w / 2, h / 2, 1.1, INK.foam);
        for (const s of [0.7, w - 0.7]) drawIcon(c, 'sprint', s, h / 2, 0.92, INK.sun);
      }, { px: 74, emissive: 0.45 });
      q.position.set(x + dir * 0.26, 5.55, (zA + zB) / 2);
      q.rotation.y = (dir * Math.PI) / 2;
      g.add(q);
    };
    mk(-1);
    mk(1);
    // לוח תוצאות גדול בקצה המזרחי
    this.screen = new BigScreen();
    this.screen.mesh.position.set(94, 9.2, 0);
    this.screen.mesh.rotation.y = -Math.PI / 2;
    g.add(this.screen.mesh);
    b.box('metal', 0.7, 8.1, 15.6, [94.4, 9.2, 0], 0, '#1b2a30', 0.05);
    for (const z of [-5, 5]) {
      b.cyl('metal', 0.34, 0.34, 5.4, [94.5, 2.6, z], 0, '#2a373c', 14);
      this.addCircle(94.5, z, 0.5);
    }
  }

  _range(b, g) {
    const { x, targets, back } = RANGE;
    // קו ירי ומסלולים
    b.box('paint', 0.07, 0.012, 15, [x, 0.012, -72], 0, INK.foam, 0.001);
    for (const z of [-79.6, -76.8, -73.6, -70.3, -66.9, -64.4]) b.box('paint', x - back - 2, 0.01, 0.045, [(x + back) / 2 + 1, 0.01, z], 0, '#e4e6df', 0.001);
    this.targets = targets.map(([d, z]) => {
      const tx = x - d;
      const t = targetFace(this.e);
      t.position.set(tx + 0.13, RANGE.y, z);
      t.rotation.y = Math.PI / 2;
      g.add(t);
      b.cyl('fabric', 0.66, 0.66, 0.2, [tx, RANGE.y, z], [0, 0, Math.PI / 2], '#c8a867', 36);
      for (const s of [-1, 1]) b.rod('wood', [tx - 0.12, RANGE.y + 0.55, z + s * 0.12], [tx + 0.2, 0, z + s * 0.58], 0.028, '#8c6843', 8);
      b.rod('wood', [tx - 0.12, RANGE.y + 0.6, z], [tx - 0.75, 0, z], 0.028, '#8c6843', 8);
      b.rod('wood', [tx + 0.1, 0.62, z - 0.5], [tx + 0.1, 0.62, z + 0.5], 0.026, '#8c6843', 8);
      const s = board(0.62, 0.4, (c, w, h) => {
        c.fillStyle = INK.sea;
        c.fillRect(0, 0, w, h);
        text(c, `${d} מ׳`, w / 2, h / 2, 0.36, INK.foam);
      }, { px: 200 });
      s.position.set(tx + 0.3, 0.32, z + 1.15);
      s.rotation.y = Math.PI / 2;
      g.add(s);
      b.rod('metal', [tx + 0.28, 0, z + 1.15], [tx + 0.28, 0.5, z + 1.15], 0.016, '#3a4448', 6);
      this.addCircle(tx, z, 0.7);
      return { x: tx + 0.13, y: RANGE.y, z, d };
    });
    // רשת עצירה וקיר חציר
    for (let k = 0; k < 2; k++)
      for (let i = 0; i < 13; i++) b.box('fabric', 0.6, 0.55, 1.25, [back - 1 - (k ? 0.05 : 0), 0.28 + k * 0.54, -80 + i * 1.32 + (k ? 0.4 : 0)], (i % 3) * 0.03, i % 2 ? '#c9a659' : '#d3b368', 0.05);
    this.addBox(back - 1, -72, 0.5, 9, 0, 1.4);
    // עמדת היורה
    for (const z of [-75.2, -72, -68.6]) {
      b.cyl('paint', 0.035, 0.035, 0.75, [x + 1.4, 0.37, z + 0.9], 0, INK.sea, 10);
      b.tube('paint', [[x + 1.4, 0.75, z + 0.78], [x + 1.4, 0.75, z + 1.02]], 0.03, INK.sun, 8);
    }
    // ציור קיר לאורך גב היציע
    const mural = board(72, 3.6, (c, w, h) => {
      const cols = [INK.sea, '#17899a', INK.sun, INK.signal, INK.foam];
      c.fillStyle = INK.sea;
      c.fillRect(0, 0, w, h);
      for (let k = 0; k < 4; k++) {
        c.fillStyle = cols[k + 1];
        c.beginPath();
        c.moveTo(0, h);
        for (let q = 0; q <= w; q += 0.5) c.lineTo(q, h * (0.42 + k * 0.17) + Math.sin(q * (0.16 + k * 0.05) + k * 1.9) * 0.5);
        c.lineTo(w, h);
        c.fill();
      }
      ['archery', 'swim', 'sprint', 'soccer', 'kayak', 'surf', 'ski', 'mtb'].forEach((id, i) => drawIcon(c, id, 4.5 + i * 9, h * 0.44, 2.6, i % 2 ? INK.foam : INK.sun));
    }, { px: 26, rough: 0.85 });
    mural.position.set(-8, 2.1, -56.75);
    mural.rotation.y = Math.PI;
    g.add(mural);
    this.windFlag = flagPost(b, g, x - 6, -64.8);
    this.wind = { x: 1.2, z: -1.6, yaw: 0, k: 0.5 };
    this.tickers.push((dt) => this._flag(dt));
    this.addCircle(x - 6, -64.8, 0.08);
  }

  // רוח לדגל שליד מטווח הקשת, במטרים לשנייה
  setWind(x, z) {
    this.wind.x = x;
    this.wind.z = z;
  }
  _flag(dt) {
    const w = this.wind;
    const s = Math.hypot(w.x, w.z);
    w.yaw = dampAngle(w.yaw, Math.atan2(-w.z, w.x), 3, dt);
    w.k = damp(w.k, clamp(s / 4.2), 3, dt);
    const m = this.windFlag;
    m.rotation.y = w.yaw;
    const t = performance.now() / 1000;
    const { base } = m.userData;
    const p = m.geometry.attributes.position;
    const droop = (1 - smooth(0.05, 0.85, w.k)) * 1.25;
    for (let i = 0; i < p.count; i++) {
      const x = base[i * 3];
      const y = base[i * 3 + 1];
      const u = x / 0.75;
      // צניחה ברוח חלשה, גלים ברוח חזקה
      const a = droop * Math.min(1, u * 2.2);
      const wv = Math.sin(x * 11 - t * (5 + w.k * 9) + y * 1.5) * 0.07 * u * (0.35 + w.k);
      p.setXYZ(i, Math.cos(a) * x + Math.sin(a) * y * 0.35, y - Math.sin(a) * x * 0.86, wv + Math.sin(a) * u * 0.05 * Math.sin(y * 14));
    }
    p.needsUpdate = true;
    m.geometry.computeVertexNormals();
  }

  _pool(b, g) {
    const P = POOL;
    const cx = (P.x0 + P.x1) / 2;
    const cz = (P.z0 + P.z1) / 2;
    const L = P.x1 - P.x0;
    const W = P.z1 - P.z0;
    // רחבת אריחים
    const deck = tileMaterial('#e6e2d6', '#c9c4b6', 0.3);
    for (const [w, d, x, z] of [[L + 13, 5, cx, P.z1 + 2.5], [L + 13, 3.6, cx, P.z0 - 1.8], [6.5, W, P.x0 - 3.25, cz], [6.5, W, P.x1 + 3.25, cz]]) {
      const q = new THREE.PlaneGeometry(w, d);
      const uv = q.attributes.uv;
      for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * w + x, uv.getY(i) * d + z);
      q.rotateX(-Math.PI / 2);
      const me = new THREE.Mesh(q, deck);
      me.position.set(x, 0.02, z);
      me.receiveShadow = true;
      g.add(me);
    }
    // שפה
    for (const [w, d, x, z] of [[L + 0.7, 0.35, cx, P.z1 + 0.175], [L + 0.7, 0.35, cx, P.z0 - 0.175], [0.35, W, P.x0 - 0.175, cz], [0.35, W, P.x1 + 0.175, cz]]) b.box('paint', w, 0.14, d, [x, -0.02, z], 0, '#f1efe8', 0.03);
    // אגן
    this.pool = new Pool(this.e, P, tileMaterial);
    g.add(this.pool.group);
    this.tickers.push((dt) => this.pool.update(dt));
    // בלוקי זינוק
    for (let i = 0; i < P.lanes; i++) {
      const z = P.z0 + (i + 0.5) * P.lw;
      b.box('paint', 0.55, 0.62, 0.55, [P.x0 - 0.55, 0.32, z], 0, '#e9e8e2', 0.03);
      b.box('paint', 0.72, 0.07, 0.6, [P.x0 - 0.48, 0.67, z], [0, 0, -0.12], INK.sea, 0.02);
      b.box('paint', 0.05, 0.36, 0.44, [P.x0 - 0.84, 0.4, z], 0, i % 2 ? INK.signal : INK.sun, 0.02);
      this.addBox(P.x0 - 0.55, z, 0.35, 0.3, 0, 0.7);
    }
    // הכניסה למים חסומה להולכים
    this.addBox(cx, cz, L / 2 + 0.1, W / 2 + 0.1, 0, 2);
    for (const x of [P.x0 + 5, P.x1 - 5]) {
      for (const z of [P.z0 - 0.7, P.z1 + 0.7]) b.rod('metal', [x, 0, z], [x, 1.9, z], 0.02, '#dfe3e4', 8);
      const n = 24;
      b.rod('fabric', [x, 1.86, P.z0 - 0.7], [x, 1.86, P.z1 + 0.7], 0.005, INK.foam, 4);
      for (let i = 0; i < n; i++) b.box('fabric', 0.006, 0.2, 0.26, [x, 1.75, P.z0 - 0.3 + (i * (W + 0.6)) / (n - 1)], 0, [INK.signal, INK.foam, INK.sun, '#17899a'][i % 4], 0.001);
    }
    // כיסא מציל
    b.at([P.x1 + 1.6, 0, P.z0 - 1.6], -2.4);
    for (const s of [-1, 1]) {
      b.rod('paint', [s * 0.4, 0, 0.5], [s * 0.3, 2.0, 0], 0.03, INK.foam, 8);
      b.rod('paint', [s * 0.4, 0, -0.6], [s * 0.3, 2.0, -0.1], 0.03, INK.foam, 8);
      for (let i = 1; i < 6; i++) b.rod('paint', [-0.38, i * 0.32, 0.42 - i * 0.07], [0.38, i * 0.32, 0.42 - i * 0.07], 0.014, INK.foam, 6);
    }
    b.box('paint', 0.62, 0.06, 0.5, [0, 2.02, -0.05], 0, INK.signal, 0.02);
    b.box('paint', 0.62, 0.55, 0.05, [0, 2.32, -0.3], [-0.14, 0, 0], INK.signal, 0.02);
    b.at([0, 0, 0]);
    this.addCircle(P.x1 + 1.6, P.z0 - 1.6, 0.6);
  }

  _around(b, g, H) {
    const e = this.e;
    const r = rng(77);
    const trees = [];
    const put = (x, z, s) => {
      trees.push([x, H(x, z) - 0.05, z, s, r() * 6.28]);
      this.addCircle(x, z, 0.24 * s);
    };
    for (const [x0, z0, x1, z1, n] of [[-95, 59, -67, 72, 7], [67, 59, 95, 72, 7], [-95, -89, -40, -61, 12], [-122, 80, 122, 122, 30], [-122, -122, 122, -96, 28], [100, -90, 122, 80, 14], [-122, -90, -106, 80, 12]]) {
      for (let i = 0, k = 0; i < 80 && k < n * (0.6 + 0.4 * e.q.detail); i++) {
        const x = r.range(x0 + 1.5, x1 - 1.5);
        const z = r.range(z0 + 1.5, z1 - 1.5);
        if (Math.hypot(Math.abs(x) - 79, Math.abs(z) - 57) < 4 || trees.some((t) => Math.hypot(t[0] - x, t[2] - z) < 4.6)) continue;
        put(x, z, r.range(0.8, 1.3));
        k++;
      }
    }
    g.add(this.flora.trees(trees, { detail: e.q.detail }));
    this.flora.leafMfalse?.color.set('#8d9b86');
    for (let i = 0; i < 8; i++) {
      const x = -34 + i * 9;
      lampPost(b, [x, 0, -60.6], Math.PI);
      this.addCircle(x, -60.6, 0.1);
      if (i % 2 && Math.abs(x - 33) > 3) {
        bench(b, [x + 3, 0, -60.4], Math.PI, '#2f6f74');
        this.addBox(x + 3, -60.4, 0.85, 0.28, 0, 1);
      }
    }
    // דגלים משני צדי היציע
    const cols = [INK.signal, INK.sun, INK.foam, '#17899a'];
    for (let i = 0; i < 8; i++) {
      const x = i < 4 ? 58 + i * 3.6 : -70 - (i - 4) * 3.6;
      const z = 54;
      b.cyl('metal', 0.05, 0.035, 8, [x, 4, z], 0, '#dfe3e4', 10);
      this.addCircle(x, z, 0.1);
      const f = flag(1.9, 1.2, (c, w, h) => {
        c.fillStyle = cols[i % 4];
        c.fillRect(0, 0, w, h);
        c.fillStyle = cols[(i + 2) % 4];
        c.fillRect(0, h * 0.68, w, h * 0.32);
      });
      f.position.set(x + 0.04, 7.3, z);
      g.add(f);
    }
    if (e.q.grass > 0) {
      this.grass = new Grass(e, { field: { rect: [-80, -37, 80, 37], res: 1, fn: (x, z) => [0, trackD(x, z) < -1.2 ? 1 : 0] }, radius: 13, count: 36000, height: 0.036, width: 0.008, colorA: '#3a5722', colorB: '#728d42', wind: 0.4 });
      g.add(this.grass.mesh);
      this.tickers.push((dt, f) => this.grass.update(f));
      this.onDispose(() => this.grass.dispose());
    }
  }
}

// פני מטרה: עשרה אזורי ניקוד, קוטר 1.22 מטר
export const FACE_R = 0.61;
function targetFace() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d');
  const col = ['#f4f3ee', '#f4f3ee', '#1d1f21', '#1d1f21', '#2f7fb5', '#2f7fb5', '#d8402c', '#d8402c', '#f2c53a', '#f2c53a'];
  x.clearRect(0, 0, 512, 512);
  for (let i = 0; i < 10; i++) {
    const rr = 254 * (1 - i / 10);
    x.fillStyle = col[i];
    x.beginPath();
    x.arc(256, 256, rr, 0, 7);
    x.fill();
    x.strokeStyle = i === 3 || i === 2 ? '#e8e7e0' : '#24282a';
    x.lineWidth = 1.6;
    x.stroke();
  }
  x.strokeStyle = '#24282a';
  x.lineWidth = 1.4;
  x.beginPath();
  x.arc(256, 256, 12, 0, 7);
  x.moveTo(250, 256);
  x.lineTo(262, 256);
  x.moveTo(256, 250);
  x.lineTo(256, 262);
  x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 });
  const me = new THREE.Mesh(new THREE.CircleGeometry(FACE_R, 64), m);
  me.receiveShadow = true;
  return me;
}

function flagPost(b, g, x, z) {
  b.rod('metal', [x, 0, z], [x, 2.6, z], 0.022, '#dfe3e4', 8);
  const n = 10;
  const geo = new THREE.PlaneGeometry(0.75, 0.42, n, 3);
  geo.translate(0.375, 0, 0);
  const m = new THREE.MeshStandardMaterial({ color: INK.signal, side: THREE.DoubleSide, roughness: 0.8 });
  const me = new THREE.Mesh(geo, m);
  me.position.set(x, 2.35, z);
  me.castShadow = true;
  g.add(me);
  me.userData.base = geo.attributes.position.array.slice();
  return me;
}

// אריחים מצוירים בהצללה. cell במטרים
export function tileMaterial(c1, grout, cell) {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.42 });
  const a = new THREE.Color(c1);
  const q = new THREE.Color(grout);
  m.onBeforeCompile = (s) => {
    s.uniforms.uA = { value: a };
    s.uniforms.uQ = { value: q };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vTu;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTu = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vTu; uniform vec3 uA, uQ;
      float th( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }`)
      .replace('#include <map_fragment>', `
        vec2 tp = vTu / ${cell.toFixed(3)}; vec2 tf = abs( fract( tp ) - 0.5 ); vec2 ta = max( fwidth( tp ), 0.002 );
        vec2 tl = smoothstep( vec2( 0.5 ) - 0.022 - ta, vec2( 0.5 ) - 0.022 + ta, tf ) * min( vec2( 1.0 ), 0.05 / ta );
        diffuseColor.rgb *= mix( uA * ( 0.93 + 0.12 * th( floor( tp ) ) ), uQ, max( tl.x, tl.y ) );`);
  };
  m.customProgramCacheKey = () => 'tile' + cell;
  return m;
}

