// הר השלג: רמה עם בקתה ורכבל, פארק סנובורד, מסלול סלאלום ושביל אופניים ביער.
import * as THREE from '../../vendor/three.min.js';
import { Zone } from './zone.js';
import { MOUNT_RECT, ZONES } from './island.js';
import { buildBackdrop, farSea } from './backdrop.js';
import { buildTerrain, terrainMaterial, GroundTracks } from './terrain.js';
import { Builder } from '../core/geo.js';
import { board, text, bench, flag, INK } from './props.js';
import { mountH, KICKS, RAILS_B, BLOCKS, GATES, PB, PS, TR, trailAt, zOf } from './slopes.js';
import { Gates } from './gates.js';
import { drawIcon } from '../ui/icons.js';
import { rng, smooth, lerp, fbm2, noise2, clamp } from '../core/math.js';

export const MOUNTAIN_MOOD = {
  sunDir: [-0.64, 0.5, 0.4], sunColor: '#fff6ea', sunIntensity: 4.4, zenith: '#1b55a8', mid: '#6ba4dc', horizon: '#d3e5f7', skyIntensity: 1.2, skyGlow: '#fff0cf', glowIntensity: 0.6,
  cover: 0, cirrus: 0.5, cloudLit: '#ffffff', cloudDark: '#c6d3e2', cloudIntensity: 1.25, ground: '#c3d2e2', groundIntensity: 0.8, envIntensity: 0.92, envSoft: 0.4,
  density: 0.00011, falloff: 0.0021, glow: '#ffeccb', farColor: '#d3e5f7', nearColor: '#8fb6e2', cloudShadow: 0.12, wind: [4, 2], exposure: 1.78, hazeIntensity: 1.2, bloom: 0.045, saturation: 1.12, contrast: 1.05, vignette: 0.08, shadowTint: '#f0f5ff', highTint: '#ffffff', fxAmb: '#c9d8ea',
};
const RECT = MOUNT_RECT;
// רכבל: ציר, תחנה עליונה ותחתונה
export const LIFT = { x: -1, z0: 6, z1: 640, h: 9.5, w: 2.3 };
const LODGE = { x: -34, z: -16, w: 15, d: 9.4 };

const bareK = (x, z) => smooth(68, 94, x + 9 * noise2(x * 0.03, z * 0.03)) * smooth(-34, 14, z);

export default class MountainZone extends Zone {
  constructor(game) {
    super(game, 'mountain');
    this.mood = MOUNTAIN_MOOD;
    this.bounds = [-60, -26, 90, 96];
    this.spawn = { x: 1.5, z: -9, yaw: 0, camYaw: 0.06 };
    this.gatesInfo = GATES;
  }
  terrain(x, z) {
    return mountH(x, z);
  }
  surface(x, z) {
    if (x > 70) {
      const t = trailAt(x, z);
      if (t && t.d < 2) return 'dirt';
      if (bareK(x, z) > 0.6 && fbm2(x * 0.045, z * 0.045, 3) < 0.12) return 'dirt';
    }
    return 'snow';
  }
  menuShot(t) {
    const a = 0.3 + Math.sin(t * 0.05) * 0.18;
    return { p: new THREE.Vector3(1.5 + Math.sin(a) * 6, 1.75, -9 - Math.cos(a) * 6), l: new THREE.Vector3(0.5, 1.5, -6), fov: 54 };
  }

  async build(step) {
    const e = this.e;
    const g = this.group;
    const oy = ZONES.mountain.y;
    const [X0, Z0] = RECT;
    const H = mountH;
    this.tracks = new GroundTracks(e, { size: 52, res: 1536 });
    const mat = this._snow();
    // שביל האופניים וקפיצות מקבלים רשת צפופה
    const trailC = new Set();
    for (const p of TR.pts) for (const dx of [-6, 0, 6]) for (const dz of [-6, 0, 6]) trailC.add(`${Math.floor((p.x + dx - X0) / 64)}|${Math.floor((p.z + dz - Z0) / 64)}`);
    const kick = (cx, cz) => cx < 0 && cx > -64 && (KICKS.some((k) => cz + 32 > zOf(k.s0) && cz - 32 < zOf(k.s3)) || RAILS_B.some((r) => cz + 32 > zOf(r.d0 - 5) && cz - 32 < zOf(r.d0)));
    const weights = (x, z, h, s) => {
      const n = fbm2(x * 0.045, z * 0.045, 3);
      let rk = z < -34 ? smooth(0.27, 0.42, s + n * 0.2 + noise2(x * 0.05, z * 0.05) * 0.1) : smooth(0.2, 0.32, s + n * 0.16);
      if (z > 24 && x > -60 && x < 60) rk = 0;
      const bare = bareK(x, z);
      let leaf = bare * smooth(0.2, 0.02, n + (z > 560 ? 0 : 0.02));
      let dirt = 0;
      if (x > 74) {
        const t = trailAt(x, z);
        if (t && t.d < 5) {
          dirt = clamp((3.1 - t.d) / 2);
          if (Math.abs(t.k) > 0.03 && -t.o * Math.sign(t.k) > 0) dirt = Math.max(dirt, clamp((5 - t.d) / 2));
          rk *= 1 - dirt;
        }
      }
      rk = clamp(rk);
      leaf *= 1 - rk;
      dirt = clamp(dirt);
      return [clamp(1 - rk - leaf) * (1 - dirt), rk * (1 - dirt), dirt, leaf * (1 - dirt)];
    };
    const parts = [
      { x0: -128, z0: -64, x1: 192, z1: 704, chunk: 64, cell: (cx, cz) => (trailC.has(`${Math.floor((cx - X0) / 64)}|${Math.floor((cz - Z0) / 64)}`) ? 64 / 96 : kick(cx, cz) ? 0.5 : cx > -64 && cx < 64 ? 1 : 2), lod: [38, 125] },
      { x0: -256, z0: -320, x1: -128, z1: 704, chunk: 128, cell: () => 4 },
      { x0: 192, z0: -320, x1: 320, z1: 704, chunk: 128, cell: () => 4 },
      { x0: -128, z0: -320, x1: 192, z1: -64, chunk: 64, cell: () => 3.2 },
    ];
    this.lods = [];
    for (let i = 0; i < parts.length; i++) {
      const t = buildTerrain({ ...parts[i], height: H, weights, material: mat, skirt: 1.6 });
      if (parts[i].lod) this.lods.push(t.userData.lod);
      g.add(t);
      await step(0.1 + i * 0.08);
    }
    this.tickers.push((dt, f) => {
      const c = this.e.camera.position;
      for (const l of this.lods) l(c);
      this.tracks.update(f.x, f.z);
    });
    g.add(buildBackdrop(e, this, RECT));
    await step(0.45);
    this._trees();
    await step(0.6);
    const b = new Builder(400);
    this._lodge(b, g);
    const b2 = new Builder(2000);
    this._lift(b2, g);
    await step(0.7);
    const b3 = new Builder(330);
    this._runs(b3, g);
    this._trail(b3, g);
    for (const q of [b, b2, b3]) g.add(q.build(this.mats));
    g.add(farSea(e, -oy - 1));
    await step(0.88);
    this.gates = new Gates(e, GATES, (x, z) => mountH(x, z));
    g.add(this.gates.group);
    this.tickers.push((dt) => this.gates.update(dt));
    this.onDispose(() => this.gates.dispose());
    this.station('snowboard', -22, 21, Math.PI + 0.3);
    this.station('ski', 22, 21, Math.PI - 0.3);
    this.station('mtb', 77, 6, -Math.PI / 2 - 0.5);
    this.station('map', 8.5, 0, Math.PI + 0.5);
    await step(0.95);
  }

  // חומר השלג: פסי הידוק במסלולים, נצנוצים, עקבות ישנים וסימון על הקפיצות
  _snow() {
    const f = (v) => v.toFixed(2);
    const lips = KICKS.map((k) => `vec4( ${f(PB.x + k.u)}, ${f(zOf(k.lip))}, ${f(k.w)}, ${f(zOf(k.s2))} )`);
    return terrainMaterial(this.e, {
      layers: ['snow', 'rock', 'dirt', 'leafy'], tint: ['#f6f9fd', '#a3a8b0', '#a2a6a2', '#85866c'], tracks: this.tracks, trackMode: 'snow', rockLayer: 1, macro: 0.035, bump: 0.55,
      extraPars: `
        const vec4 LIP[ ${lips.length} ] = vec4[ ${lips.length} ]( ${lips.join(', ')} );
        float gGlint = 0.0;
        float h21( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }`,
      extraWeights: `
        { float nn = texture2D( tNoise, xz * 0.23 ).x * 0.6 + texture2D( tNoise, xz * 0.9 ).y * 0.4 - 0.5;
          float dz = smoothstep( 0.38, 0.62, W.z + nn * 0.5 ); W.xyw *= ( 1.0 - dz ) / max( 1.0 - W.z, 0.02 ); W.z = dz;
          float lf = smoothstep( 0.36, 0.64, W.w + nn * 0.8 * step( 0.02, W.w ) ); W.x += W.w - lf; W.w = lf; W = max( W, vec4( 0.0 ) ); }`,
      extraColor: `
        tnXZ += ( texture2D( tNoise, xz * 0.085 ).xy + texture2D( tNoise, xz * 0.31 ).yz * 0.5 - 0.75 ) * 0.34 * W.x;
        float rB = smoothstep( 18.8, 17.0, abs( xz.x - ${f(PB.x)} ) + ( nB.y - 0.5 ) * 3.0 ), rS = smoothstep( 20.0, 18.2, abs( xz.x - ${f(PS.x)} ) + ( nB.z - 0.5 ) * 3.0 );
        float gro = max( rB, rS ) * smoothstep( 26.0, 40.0, xz.y ) * W.x;
        float lane = xz.x / 4.4; float le = abs( fract( lane ) - 0.5 ); float lw = max( fwidth( lane ), 0.004 );
        tcol *= 1.0 - gro * 0.035 * step( 0.5, fract( lane * 0.5 ) );
        tcol *= 1.0 - gro * 0.09 * smoothstep( 0.5 - 0.012 - lw, 0.5, le );
        float cf = gro * ( 1.0 - smoothstep( 3.0, 15.0, tDist ) ) * ( 1.0 - 0.7 * smoothstep( 0.45, 0.7, nB.x ) );
        float cp = xz.x * 104.0 + ( nB.w - 0.5 ) * 7.0; tnXZ.x += cos( cp ) * 0.24 * cf; tcol *= 1.0 - 0.05 * cf * ( 0.5 + 0.5 * sin( cp ) );
        { float sk = 0.0; for ( int i = 0; i < 5; i ++ ) { float k = float( i ); float a = 2.2 + 1.5 * fract( k * 0.37 ); float fr = 0.12 + 0.05 * fract( k * 0.61 );
            float q = xz.x - ( ( mod( k, 2.0 ) < 0.5 ? ${f(PB.x)} : ${f(PS.x)} ) + ( fract( k * 0.713 ) - 0.5 ) * 26.0 ) - a * sin( xz.y * fr + k * 2.3 ) - 2.0 * sin( xz.y * 0.021 + k );
            float w = max( fwidth( q ), 0.03 ); float tr = mod( k, 2.0 ) < 0.5 ? ( 1.0 - smoothstep( 0.1, 0.1 + w, abs( q ) ) ) : ( 1.0 - smoothstep( 0.035, 0.035 + w, abs( abs( q ) - 0.16 ) ) ); sk = max( sk, tr * min( 1.0, 0.07 / w ) ); }
          sk *= gro * ( 1.0 - smoothstep( 30.0, 90.0, tDist ) ); tcol = mix( tcol, tcol * vec3( 0.80, 0.87, 0.96 ), sk * 0.55 ); }
        if ( rB > 0.0 ) for ( int i = 0; i < ${lips.length}; i ++ ) { vec4 L = LIP[ i ]; float dx = abs( xz.x - L.x ); if ( dx > L.z + 1.5 ) continue;
          float aw = max( fwidth( xz.y ), 0.01 );
          float ln = max( smoothstep( 0.09 + aw, 0.09, abs( xz.y - L.y + 0.12 ) ), 0.65 * smoothstep( 0.11 + aw, 0.11, abs( xz.y - L.w ) ) );
          ln = max( ln, smoothstep( 0.09, 0.06, abs( dx - L.z + 0.25 ) ) * step( L.y - 7.0, xz.y ) * step( xz.y, L.y ) );
          tcol = mix( tcol, vec3( 0.04, 0.28, 0.78 ), ln * 0.8 * step( dx, L.z ) * ( 0.7 + 0.5 * nB.z ) ); }
        { float fl = zoneLine( xz ); tcol = mix( tcol, vec3( 0.8, 0.08, 0.04 ), fl * 0.85 ); }`.replace(/zoneLine\( xz \)/, `( step( abs( xz.y - ${f(zOf(585))} ), 0.16 ) * max( rB, rS ) )`),
      extraNormal: `
        { float gk = W.x * ( 1.0 - smoothstep( 7.0, 18.0, tDist ) ); if ( gk > 0.0 ) { vec2 gp = xz * 62.0; vec2 gc = floor( gp ); if ( h21( gc ) > 0.9 ) {
          vec3 rn = normalize( vec3( h21( gc + 7.1 ) - 0.5, 0.42, h21( gc + 3.7 ) - 0.5 ) );
          gGlint = gk * pow( max( dot( rn, normalize( normalize( cameraPosition - wp ) + uAtmA.xyz ) ), 0.0 ), 180.0 ) * smoothstep( 0.5, 0.15, length( fract( gp ) - 0.5 ) ); } } }`,
      extraLight: `reflectedLight.directSpecular += directLight.color * gGlint * 0.9;`,
    });
  }

  _trees() {
    const e = this.e;
    const r = rng(271);
    const near = [];
    const far = [];
    const D = e.q.detail;
    this.treeHash = new Map();
    const key = (x, z) => Math.floor(x / 6) * 5000 + Math.floor(z / 6);
    const clash = (x, z, m) => {
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const t of this.treeHash.get(key(x, z) + i * 5000 + j) ?? []) if ((t[0] - x) ** 2 + (t[1] - z) ** 2 < m * m) return true;
      return false;
    };
    const open = (x, z) => {
      if (z > 24 && Math.abs(x - PB.x) < PB.hw + 3.4 + noise2(z * 0.05, 3) * 1.5) return false;
      if (z > 24 && Math.abs(x - PS.x) < PS.hw + 3.6 + noise2(z * 0.05, 9) * 1.5) return false;
      if (Math.abs(x - LIFT.x) < 5.6 && z > -4) return false;
      if (z > 588 && Math.abs(x) < 74) return false;
      if (z < 30 && z > -30 && x > -58 && x < 92) return false;
      if (Math.hypot(x - LODGE.x, z - LODGE.z) < 14) return false;
      if (x > 72) {
        const t = trailAt(x, z);
        if (t) {
          const out = -t.o * Math.sign(t.k) > 0 && Math.abs(t.k) > 0.03;
          if (t.d < (out ? 5 : 2.9)) return false;
          if (t.s < 16 || t.s > TR.len - 26) return t.d > 7;
        }
      }
      return true;
    };
    const put = (x, z, s, list, tr) => {
      const y = mountH(x, z);
      list.push([x, y - 0.25, z, s, r() * 6.28]);
      const k = key(x, z);
      if (!this.treeHash.has(k)) this.treeHash.set(k, []);
      this.treeHash.get(k).push([x, z]);
      if (tr) this.addCircle(x, z, 0.2 * s + 0.05);
    };
    const slopeOk = (x, z) => Math.hypot(mountH(x + 2, z) - mountH(x - 2, z), mountH(x, z + 2) - mountH(x, z - 2)) / 4 < 0.95;
    // שורות צפופות לאורך המסלולים והשביל
    const tries = Math.round(2300 * (0.45 + 0.55 * D));
    for (let i = 0; i < tries; i++) {
      const z = r.range(-26, 660);
      const w = r();
      let x;
      if (w < 0.24) x = PB.x - PB.hw - 3 - r() * r() * 34;
      else if (w < 0.32) x = lerp(-16, -7, r());
      else if (w < 0.4) x = lerp(5, 14, r());
      else if (w < 0.58) x = PS.x + PS.hw + 3 + r() * 24;
      else x = r.range(72, 192);
      if (!open(x, z) || !slopeOk(x, z)) continue;
      const bare = x > 74;
      const nt = bare ? trailAt(x, z) : null;
      if (bare && !nt && r() < 0.25) continue;
      const s = r.range(0.62, 1.25) * (Math.abs(x - LIFT.x) < 16 ? 0.62 : 1);
      if (clash(x, z, bare ? 2.6 : 2.4 * s + 0.5)) continue;
      put(x, z, s, near, true);
    }
    for (let i = 0; i < Math.round(1500 * (0.4 + 0.6 * D)); i++) {
      const x = r() < 0.62 ? r.range(-222, -90) : r.range(192, 318);
      const z = r.range(-150, 668);
      if (fbm2(x * 0.014, z * 0.014, 3) < -0.2 || !slopeOk(x, z) || clash(x, z, 4.2) || mountH(x, z) > 46) continue;
      put(x, z, r.range(0.8, 1.45), far, false);
    }
    const g = this.group;
    const isGreen = (t) => bareK(t[0], t[2]) > 0.5 && noise2(t[0] * 0.3, t[2] * 0.3) > -0.25;
    const groups = [
      this.flora.firs(near.filter((t) => !isGreen(t)), { snow: true, detail: D }),
      this.flora.firs(near.filter(isGreen), { snow: false, detail: D }),
      this.flora.firs(far, { snow: true, cell: 170, hi: false, cast: false }),
    ];
    for (const f of groups) {
      g.add(f);
      if (f.userData.lod) this.lods.push(f.userData.lod);
    }
    // סלעים
    const rk = [];
    for (let i = 0; i < 150; i++) {
      const x = r() < 0.5 ? r.range(-120, -58) : r.range(60, 190);
      const z = r.range(20, 660);
      if (!open(x, z)) continue;
      const s = r.range(0.4, 1.9);
      rk.push([x, mountH(x, z) - s * 0.25, z, s, r() * 6.28]);
      this.addCircle(x, z, s * 0.85);
    }
    for (let i = 0; i < 46; i++) {
      const a = r.range(-2.7, -0.4);
      const d = r.range(56, 170);
      const x = 14 + Math.cos(a) * d * 1.3;
      const z = -60 + Math.sin(a) * d;
      const s = r.range(1.6, 6.5);
      rk.push([x, mountH(x, z) - s * 0.35, z, [s, s * r.range(0.8, 1.7), s], r() * 6.28]);
    }
    for (const k of BLOCKS) if (k.kind === 'rock') rk.push([PB.x + k.u, mountH(PB.x + k.u, zOf(k.d)) - 0.2, zOf(k.d), k.r * 1.05, k.d]);
    g.add(this.flora.rocks(rk, { top: 'snow', topAmount: 0.62, tint: '#98a2ab', cell: 130 }));
  }

  // בקתת עץ עם גג מושלג
  _lodge(b, g) {
    const { x, z, w, d } = LODGE;
    b.at([x, 0, z]);
    const W = '#8d5f38';
    const D = '#5c3b22';
    b.box('concrete', w + 0.5, 0.9, d + 0.5, [0, 0.2, 0], 0, '#a9a49c', 0.04);
    for (let i = 0; i < 12; i++) for (const s of [-1, 1]) {
      const y = 0.8 + i * 0.27;
      b.cyl('wood', 0.145, 0.145, w + 0.5, [0, y, (s * d) / 2], [0, 0, Math.PI / 2], i % 2 ? W : '#96683f', 9);
      b.cyl('wood', 0.145, 0.145, d + 0.5, [(s * w) / 2, y + 0.13, 0], [Math.PI / 2, 0, 0], i % 2 ? W : '#96683f', 9);
    }
    // קומה שנייה וגמלונים
    const rh = 4.1;
    const y1 = 4.05;
    for (const s of [-1, 1])
      for (let i = 0; i < 14; i++) {
        const y = y1 + i * 0.27;
        const ww = d * (1 - (i + 0.5) / 15.4);
        b.box('plank', 0.14, 0.27, ww, [(s * w) / 2, y, 0], 0, i % 2 ? '#7a5230' : '#805634', 0.01);
      }
    // גג
    const L = Math.hypot(d / 2 + 1.3, rh + 1.1);
    const an = Math.atan2(rh + 1.1, d / 2 + 1.3);
    for (const s of [-1, 1]) {
      const cy = y1 + rh - (Math.sin(an) * L) / 2 + 0.42;
      const cz = s * ((Math.cos(an) * L) / 2);
      b.box('plank', w + 2.4, 0.2, L, [0, cy, cz], [s * an, 0, 0], D, 0.02);
      b.box('matte', w + 2.2, 0.44, L - 0.14, [0, cy + 0.27 * Math.cos(an), cz + 0.27 * Math.sin(an) * s], [s * an, 0, 0], '#f2f6fa', 0.19);
      for (const q of [-1, 1]) b.box('wood', 0.12, 0.34, L + 0.1, [q * (w / 2 + 1.2), cy + 0.02, cz], [s * an, 0, 0], '#4a2f1b', 0.02);
    }
    // ארובה
    b.box('concrete', 1.0, 2.6, 0.9, [4.4, y1 + rh, -1.4], 0, '#8f8a84', 0.04);
    b.box('matte', 1.24, 0.24, 1.14, [4.4, y1 + rh + 1.4, -1.4], 0, '#f2f6fa', 0.1);
    // חלונות מוארים, דלת ומרפסת
    const win = (px, py, pz, ry, ww = 1.5, hh = 1.25) => {
      b.box('wood', ww + 0.28, hh + 0.28, 0.12, [px, py, pz], ry, '#4a2f1b', 0.02);
      const c = Math.cos(ry[1]);
      const s = Math.sin(ry[1]);
      b.box('lamp', ww, hh, 0.04, [px + s * 0.07, py, pz + c * 0.07], ry, null, 0.002);
      b.box('wood', 0.07, hh, 0.05, [px + s * 0.1, py, pz + c * 0.1], ry, '#4a2f1b', 0.004);
      b.box('wood', ww, 0.07, 0.05, [px + s * 0.1, py, pz + c * 0.1], ry, '#4a2f1b', 0.004);
    };
    for (const px of [-5.4, -2.9, 2.9, 5.4]) win(px, 2.35, d / 2 + 0.16, [0, 0, 0]);
    for (const pz of [-2.6, 2.6]) win(w / 2 + 0.16, 2.35, pz, [0, Math.PI / 2, 0]);
    win(w / 2 + 0.16, 5.4, 0, [0, Math.PI / 2, 0], 2.4, 1.5);
    b.box('wood', 1.35, 2.35, 0.12, [0, 1.85, d / 2 + 0.18], 0, '#7c2d1d', 0.02);
    b.box('lamp', 0.24, 0.32, 0.2, [1.05, 2.75, d / 2 + 0.3], 0, null, 0.02);
    b.box('plank', w + 1.6, 0.16, 3.6, [0, 0.62, d / 2 + 1.9], 0, '#9a7148', 0.01);
    for (let i = 0; i < 3; i++) b.box('plank', 2.6, 0.12, 0.42, [0, 0.46 - i * 0.18, d / 2 + 3.9 + i * 0.4], 0, '#8a6440', 0.01);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) b.box('wood', 0.1, 0.95, 0.1, [s * (1.7 + i * 1.6), 1.15, d / 2 + 3.6], 0, D, 0.01);
      b.box('wood', 6.6, 0.1, 0.14, [s * 4.9, 1.6, d / 2 + 3.6], 0, D, 0.02);
      b.box('matte', 6.6, 0.09, 0.18, [s * 4.9, 1.69, d / 2 + 3.6], 0, '#f4f8fb', 0.04);
      b.box('wood', 6.6, 0.07, 0.08, [s * 4.9, 1.16, d / 2 + 3.6], 0, D, 0.01);
    }
    const sg = board(5.4, 0.95, (c, ww, hh) => {
      c.fillStyle = '#4a2f1b';
      c.fillRect(0, 0, ww, hh);
      text(c, 'בקתת הפסגה', ww / 2, hh / 2, 0.82, INK.foam);
    }, { px: 120 });
    sg.position.set(x, 3.55, z + d / 2 + 0.24);
    g.add(sg);
    b.box('wood', 5.6, 1.1, 0.1, [0, 3.55, d / 2 + 0.17], 0, '#3c2616', 0.02);
    // מתקן ציוד
    for (const px of [-5.6, 5.2]) {
      b.rod('wood', [px - 1.3, 0.7, d / 2 + 2.5], [px - 1.3, 1.75, d / 2 + 2.3], 0.045, D, 8);
      b.rod('wood', [px + 1.3, 0.7, d / 2 + 2.5], [px + 1.3, 1.75, d / 2 + 2.3], 0.045, D, 8);
      b.rod('wood', [px - 1.4, 1.65, d / 2 + 2.32], [px + 1.4, 1.65, d / 2 + 2.32], 0.045, D, 8);
      const cols = [INK.signal, INK.sun, '#17899a', INK.foam, '#2f3a44'];
      for (let i = 0; i < 6; i++) b.box('paint', i % 3 === 2 ? 0.27 : 0.1, i % 3 === 2 ? 1.5 : 1.78, 0.03, [px - 1 + i * 0.4, 1.56, d / 2 + 2.5], [-0.12, 0, 0], cols[(i + (px > 0 ? 2 : 0)) % 5], 0.012);
    }
    b.at([0, 0, 0]);
    this.addBox(x, z, w / 2 + 0.4, d / 2 + 0.4, 0, 9);
    this.addBox(x, z + d / 2 + 1.9, w / 2 + 0.8, 1.8, 0, 0.7, true, 'wood');
    for (let i = 0; i < 3; i++) this.addBox(x, z + d / 2 + 3.9 + i * 0.4, 1.3, 0.21, 0, 0.52 - i * 0.18, true, 'wood');
    for (const s of [-1, 1]) this.addBox(x + s * 4.9, z + d / 2 + 3.6, 3.3, 0.08, 0, 1.7);
    // שולחנות
    for (const [px, pz, ry] of [[-14, -2, 0.2], [-9.5, -5.4, -0.3]]) {
      b.at([px, 0, pz], ry);
      b.box('plank', 1.9, 0.08, 0.8, [0, 0.76, 0], 0, '#a77c50', 0.01);
      for (const s of [-1, 1]) {
        b.box('plank', 1.9, 0.06, 0.28, [0, 0.45, s * 0.72], 0, '#a77c50', 0.01);
        b.rod('wood', [s * 0.75, 0, -0.75], [s * 0.75, 0.74, 0.2], 0.035, D, 6);
        b.rod('wood', [s * 0.75, 0, 0.75], [s * 0.75, 0.74, -0.2], 0.035, D, 6);
      }
      b.box('matte', 1.7, 0.08, 0.6, [0, 0.83, 0], 0, '#f4f8fb', 0.04);
      b.at([0, 0, 0]);
      this.addBox(px, pz, 1.0, 0.8, ry, 1);
    }
    // גדר בקצה הרמה מאחור
    for (let i = 0; i < 12; i++) {
      const px = -14 + i * 7;
      const pz = -27.5;
      const y = mountH(px, pz);
      b.rod('wood', [px, y - 0.2, pz], [px, y + 1.15, pz], 0.06, D, 7);
      if (i < 11) for (const h of [0.55, 1.0]) b.rod('wood', [px, y + h, pz], [px + 7, mountH(px + 7, pz) + h, pz], 0.045, '#7a5332', 7);
    }
  }

  // רכבל כיסאות פועל
  _lift(b, g) {
    const { x, z0, z1, h, w } = LIFT;
    const N = 9;
    const T = [];
    for (let i = 0; i < N; i++) {
      const z = lerp(z0 + 7, z1 - 7, i / (N - 1));
      const y = mountH(x, z);
      const top = i === 0 || i === N - 1 ? 5.4 : h;
      T.push([z, y + top]);
      b.cyl('galv', 0.34, 0.24, top + 0.8, [x, y + (top + 0.8) / 2 - 0.4, z], 0, '#cdd4d8', 14);
      b.box('galv', w * 2 + 0.9, 0.24, 0.3, [x, y + top + 0.5, z], 0, '#39505a', 0.03);
      for (const s of [-1, 1]) {
        b.box('galv', 0.12, 0.3, 1.9, [x + s * w, y + top + 0.12, z], 0, '#39505a', 0.03);
        for (let k = 0; k < 4; k++) b.cyl('rubber', 0.16, 0.16, 0.08, [x + s * w, y + top + 0.02, z - 0.72 + k * 0.48], [0, 0, Math.PI / 2], '#23282b', 12);
      }
      b.box('matte', 0.76, 0.14, 0.76, [x, y + 0.05, z], 0, '#f2f6fa', 0.06);
      const n = board(0.5, 0.5, (c, ww, hh) => {
        c.fillStyle = INK.sun;
        c.fillRect(0, 0, ww, hh);
        text(c, `${i + 1}`, ww / 2, hh / 2, 0.46, INK.deep);
      }, { px: 90 });
      n.position.set(x, y + 3, z - 0.36);
      n.rotation.y = Math.PI;
      g.add(n);
      this.addCircle(x, z, 0.4);
    }
    // הכבל: קטנרי קל בין העמודים
    const cable = (z) => {
      const q = clamp(z, T[0][0], T[N - 1][0]);
      let i = 0;
      while (i < N - 2 && T[i + 1][0] < q) i++;
      const t = (q - T[i][0]) / (T[i + 1][0] - T[i][0]);
      return lerp(T[i][1], T[i + 1][1], t) - 4 * 1.7 * t * (1 - t);
    };
    for (const s of [-1, 1]) {
      const pts = [];
      for (let z = T[0][0] - 5; z <= T[N - 1][0] + 5; z += 7) pts.push([x + s * w, cable(z) - (z < T[0][0] || z > T[N - 1][0] ? 0.1 : 0), z]);
      for (let i = 0; i + 1 < pts.length; i += 12) b.tube('galv', pts.slice(i, i + 13), 0.024, '#5a666c', 5);
    }
    // תחנות: גלגל כבל, קירוי ותא מפעיל
    for (const [i, s] of [[0, -1], [N - 1, 1]]) {
      const z = T[i][0] + s * 4.6;
      const y = T[i][1] - 0.1;
      const gy = mountH(x, z);
      b.cyl('paint', w, w, 0.16, [x, y, z], 0, INK.signal, 40);
      b.cyl('galv', 0.5, 0.5, 0.4, [x, y, z], 0, '#39505a', 18);
      b.box('galv', 0.5, y - gy + 0.8, 0.5, [x, (y + gy) / 2 + 0.3, z + s * 0.2], 0, '#cdd4d8', 0.03);
      b.box('paint', 6.6, 0.18, 8.4, [x, y + 1.3, z - s * 0.5], 0, INK.sea, 0.05);
      b.box('matte', 6.5, 0.34, 8.3, [x, y + 1.54, z - s * 0.5], 0, '#f2f6fa', 0.15);
      for (const a of [-1, 1]) for (const c of [-1, 1]) {
        b.rod('galv', [x + a * 2.9, gy - 0.4, z - s * 0.5 + c * 3.7], [x + a * 2.9, y + 1.25, z - s * 0.5 + c * 3.7], 0.09, '#cdd4d8', 8);
        this.addCircle(x + a * 2.9, z - s * 0.5 + c * 3.7, 0.12);
      }
      this.addCircle(x, z + s * 0.2, 0.45);
    }
    // כיסאות
    const k = new Builder();
    k.tube('metal', [[0, 0.05, 0], [0, -0.3, 0.02], [0, -1.55, 0.36], [0, -1.7, 0.36]], 0.026, '#c9d0d3', 6);
    k.tube('metal', [[-0.95, -2.55, -0.3], [-0.95, -1.72, 0.3], [0.95, -1.72, 0.3], [0.95, -2.55, -0.3]], 0.024, '#c9d0d3', 6);
    k.box('fabric', 1.86, 0.07, 0.5, [0, -2.52, -0.12], 0, '#23333a', 0.03);
    k.box('fabric', 1.86, 0.56, 0.06, [0, -2.2, 0.17], [0.2, 0, 0], '#23333a', 0.03);
    k.rod('metal', [-0.92, -2.18, -0.42], [0.92, -2.18, -0.42], 0.02, INK.sun, 6);
    for (const s of [-0.92, 0.92]) k.rod('metal', [s, -2.18, -0.42], [s, -1.95, 0.24], 0.018, INK.sun, 6);
    const ch = k.build(this.mats);
    const n = Math.round(56 * (0.5 + 0.5 * this.e.q.detail));
    const inst = [];
    ch.traverse((o) => {
      if (!o.isMesh) return;
      const im = new THREE.InstancedMesh(o.geometry, o.material, n);
      im.castShadow = true;
      im.frustumCulled = false;
      inst.push(im);
      g.add(im);
    });
    const za = T[0][0] - 4.6;
    const zb = T[N - 1][0] + 4.6;
    const L = zb - za;
    const arc = Math.PI * w;
    const loop = 2 * (L + arc);
    const M = new THREE.Matrix4();
    const Q = new THREE.Quaternion();
    const S = new THREE.Vector3(1, 1, 1);
    const P = new THREE.Vector3();
    const Y = new THREE.Vector3(0, 1, 0);
    let t = 0;
    const place = () => {
      for (let i = 0; i < n; i++) {
        let q = (t + (i * loop) / n) % loop;
        let a;
        if (q < L) {
          P.set(x + w, 0, za + q);
          a = Math.PI;
        } else if (q < L + arc) {
          const f = (q - L) / w;
          P.set(x + Math.cos(f) * w, 0, zb + Math.sin(f) * w);
          a = Math.PI - f;
        } else if (q < 2 * L + arc) {
          q -= L + arc;
          P.set(x - w, 0, zb - q);
          a = 0;
        } else {
          const f = (q - 2 * L - arc) / w;
          P.set(x - Math.cos(f) * w, 0, za - Math.sin(f) * w);
          a = -f;
        }
        P.y = cable(P.z) + 0.02;
        Q.setFromAxisAngle(Y, a);
        M.compose(P, Q, S);
        for (const im of inst) im.setMatrixAt(i, M);
      }
      for (const im of inst) im.instanceMatrix.needsUpdate = true;
    };
    place();
    this.tickers.push((dt) => {
      t = (t + dt * 2.4) % loop;
      place();
    });
  }

  _runs(b, g) {
    // סימון צדדים: כתום מימין, כחול משמאל
    const mk = (x, z, c) => {
      const y = mountH(x, z);
      b.cyl('paint', 0.03, 0.03, 1.9, [x, y + 0.85, z], 0, c, 7);
      b.cyl('paint', 0.16, 0.16, 0.03, [x, y + 1.72, z], [Math.PI / 2, 0, 0], INK.foam, 14);
      b.cyl('paint', 0.12, 0.12, 0.04, [x, y + 1.72, z], [Math.PI / 2, 0, 0], c, 14);
    };
    for (let d = 14; d < 580; d += 27) {
      for (const [p, w] of [[PB, PB.hw + 0.8], [PS, PS.hw + 1]]) {
        mk(p.x - w, zOf(d), '#e8641f');
        mk(p.x + w, zOf(d), '#1d6fb0');
      }
    }
    // רשתות בטיחות אדומות בסלאלום
    const net = new THREE.MeshStandardMaterial({ color: '#d8361f', alphaMap: this.mats.net.alphaMap.clone(), transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.9 });
    net.alphaMap.repeat.set(5, 5);
    net.alphaMap.needsUpdate = true;
    const pos = [];
    const uv = [];
    const idx = [];
    for (const s of [-1, 1])
      for (const [d0, d1] of s < 0 ? [[90, 190], [280, 380], [470, 560]] : [[40, 150], [220, 320], [400, 500]]) {
        let pk = -1;
        for (let d = d0; d <= d1; d += 4) {
          const x = PS.x + s * (PS.hw + 0.4);
          const z = zOf(d);
          const y = mountH(x, z);
          const k = pos.length / 3;
          pos.push(x, y, z, x, y + 1.5, z);
          uv.push(d, 0, d, 1.5);
          if (pk >= 0) idx.push(pk, pk + 1, k, k, pk + 1, k + 1);
          pk = k;
          b.rod('paint', [x, y - 0.1, z], [x, y + 1.65, z], 0.018, '#f3efe4', 6);
        }
      }
    const ng = new THREE.BufferGeometry();
    ng.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    ng.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    ng.setIndex(idx);
    ng.computeVertexNormals();
    g.add(new THREE.Mesh(ng, net));

    // שערי זינוק וסיום
    const arch = (x, z, w, h, label, icon, col) => {
      const y = Math.min(mountH(x - w / 2, z), mountH(x + w / 2, z));
      for (const s of [-1, 1]) {
        b.box('fabric', 0.8, h + 1, 0.8, [x + (s * w) / 2, y + h / 2 - 0.5, z], 0, col, 0.24);
        this.addCircle(x + (s * w) / 2, z, 0.5);
      }
      b.box('fabric', w + 0.8, 1.15, 0.8, [x, y + h, z], 0, col, 0.24);
      for (const s of [-1, 1]) {
        const q = board(w * 0.86, 0.92, (c, ww, hh) => {
          c.fillStyle = col;
          c.fillRect(0, 0, ww, hh);
          text(c, label, ww / 2, hh / 2, 0.92, INK.foam, { max: ww * 0.7 });
          for (const a of [0.55, ww - 0.55]) drawIcon(c, icon, a, hh / 2, 0.8, INK.sun);
        }, { px: 80 });
        q.position.set(x, y + h, z + s * 0.415);
        q.rotation.y = s > 0 ? 0 : Math.PI;
        g.add(q);
      }
    };
    arch(PB.x, 33, 9, 4.3, 'פארק השלג', 'snowboard', '#17899a');
    arch(PB.x, zOf(585), 17, 5, 'סיום', 'snowboard', INK.signal);
    arch(PS.x, zOf(585), 17, 5, 'סיום', 'ski', INK.signal);
    // בקתת זינוק לסלאלום
    const sx = PS.x;
    const sz = 33;
    b.at([sx, 0, sz]);
    for (const s of [-1, 1]) {
      b.box('wood', 0.16, 3.1, 0.16, [s * 1.7, 1.5, 0.6], 0, '#5c3b22', 0.02);
      b.box('wood', 0.16, 2.9, 0.16, [s * 1.7, 1.4, -2.4], 0, '#5c3b22', 0.02);
      b.box('plank', 0.08, 1.1, 3, [s * 1.7, 0.75, -0.9], 0, '#8d5f38', 0.01);
      this.addBox(sx + s * 1.7, sz - 0.9, 0.12, 1.6, 0, 3);
    }
    b.box('paint', 4.1, 0.14, 3.7, [0, 3.05, -0.9], [0.06, 0, 0], INK.sea, 0.03);
    b.box('matte', 4.0, 0.3, 3.6, [0, 3.26, -0.9], [0.06, 0, 0], '#f2f6fa', 0.14);
    b.rod('paint', [-1.7, 0.62, 0.62], [-0.5, 0.62, 0.62], 0.014, INK.signal, 6);
    b.at([0, 0, 0]);
    const st = board(3.4, 0.7, (c, w, h) => {
      c.fillStyle = INK.sea;
      c.fillRect(0, 0, w, h);
      text(c, 'זינוק', w / 2, h / 2, 0.66, INK.foam);
      for (const a of [0.45, w - 0.45]) drawIcon(c, 'ski', a, h / 2, 0.6, INK.sun);
    }, { px: 110 });
    st.position.set(sx, 2.72, sz + 0.72);
    g.add(st);
    const st2 = st.clone();
    st2.position.set(sx, 2.6, sz - 2.52);
    st2.rotation.y = Math.PI;
    g.add(st2);

    // מעקות וקופסאות
    for (const r of RAILS_B) {
      const n = Math.max(2, Math.round(r.len / 2.4));
      const col = r.kind === 'box' ? INK.sun : INK.signal;
      if (r.kind === 'box') {
        const m = r.a.clone().add(r.b).multiplyScalar(0.5);
        const pitch = -Math.asin(r.dir.y);
        b.box('paint', 0.42, 0.34, r.len, [m.x, m.y - 0.17, m.z], [pitch, 0, 0], col, 0.02);
        b.box('metal', 0.44, 0.02, r.len, [m.x, m.y + 0.002, m.z], [pitch, 0, 0], '#dfe4e6', 0.005);
      } else b.rod('paint', [r.a.x, r.a.y - 0.045, r.a.z], [r.b.x, r.b.y - 0.045, r.b.z], 0.045, col, 12);
      for (let i = 0; i <= n; i++) {
        const p = r.a.clone().lerp(r.b, (i + 0.15) / (n + 0.3));
        b.rod('galv', [p.x, mountH(p.x, p.z) - 0.3, p.z], [p.x, p.y - 0.06, p.z], 0.035, '#8d979c', 8);
      }
    }
    // בולי עץ
    for (const k of BLOCKS) {
      if (k.kind !== 'log') continue;
      const x = PB.x + k.u;
      const z = zOf(k.d);
      const c = Math.cos(k.ry);
      const s = Math.sin(k.ry);
      const ya = mountH(x - c * k.hl, z + s * k.hl);
      const yb = mountH(x + c * k.hl, z - s * k.hl);
      b.rod('bark', [x - c * k.hl, ya + k.h * 0.45, z + s * k.hl], [x + c * k.hl, yb + k.h * 0.45, z - s * k.hl], k.h * 0.5, '#b59c85', 14);
      b.rod('matte', [x - c * k.hl * 0.96, ya + k.h * 0.68, z + s * k.hl], [x + c * k.hl * 0.96, yb + k.h * 0.68, z - s * k.hl], k.h * 0.37, '#f2f6fa', 10);
    }
    // דגלונים ליד הקפיצות
    for (const k of KICKS) {
      if (k.h < 1.5) continue;
      for (const s of [-1, 1]) {
        const x = PB.x + k.u + s * (k.w + 1.4);
        const z = zOf(k.lip);
        const y = mountH(x, z);
        b.cyl('paint', 0.035, 0.03, 3.2, [x, y + 1.6, z], 0, INK.foam, 8);
        const f = flag(1.1, 0.62, (c, w, h) => {
          c.fillStyle = s > 0 ? INK.signal : INK.sun;
          c.fillRect(0, 0, w, h);
        });
        f.position.set(x, y + 2.85, z);
        g.add(f);
      }
    }
    // קהל קטן של ספסלים בתחתית
    for (const x of [-60, 60]) {
      const y = mountH(x, 640);
      bench(b, [x, y, 640], Math.PI, '#8a5f3c');
    }
  }

  _trail(b, g) {
    const at = (s) => {
      const i = clamp(Math.round(s / TR.st), 0, TR.n - 2);
      const p = TR.pts[i];
      const q = TR.pts[i + 1];
      const a = Math.atan2(q.x - p.x, q.z - p.z);
      return { x: p.x, z: p.z, a, nx: Math.cos(a), nz: -Math.sin(a) };
    };
    // שער זינוק וסיום
    const gate = (s, label, col) => {
      const t = at(s);
      const y = mountH(t.x, t.z);
      b.at([t.x, y, t.z], t.a);
      for (const q of [-1, 1]) b.cyl('wood', 0.14, 0.12, 4, [q * 2.5, 1.8, 0], 0, '#7a5332', 12);
      b.cyl('wood', 0.13, 0.13, 5.8, [0, 3.6, 0], [0, 0, Math.PI / 2], '#7a5332', 12);
      b.at([0, 0, 0]);
      for (const q of [-1, 1]) {
        const m = board(3.6, 0.8, (c, w, h) => {
          c.fillStyle = col;
          c.fillRect(0, 0, w, h);
          text(c, label, w / 2, h / 2, 0.74, INK.foam);
          for (const e of [0.5, w - 0.5]) drawIcon(c, 'mtb', e, h / 2, 0.68, INK.sun);
        }, { px: 110 });
        m.position.set(t.x + Math.sin(t.a) * 0.15 * q, y + 3.05, t.z + Math.cos(t.a) * 0.15 * q);
        m.rotation.y = t.a + (q > 0 ? 0 : Math.PI);
        g.add(m);
      }
      for (const q of [-1, 1]) this.addCircle(t.x + t.nx * 2.5 * q, t.z + t.nz * 2.5 * q, 0.2);
      return t;
    };
    gate(9, 'שביל היער', INK.sea);
    gate(TR.len - 16, 'סיום', INK.signal);
    // יתדות וסרט בצד החיצוני של הפניות, וחיצים
    for (let s = 22; s < TR.len - 24; s += 3.2) {
      const t = at(s);
      const k = TR.k[Math.round(s / TR.st)] ?? 0;
      if (Math.abs(k) < 0.045) continue;
      const sd = -Math.sign(k);
      const w = 4.5;
      const x = t.x + t.nx * w * sd;
      const z = t.z + t.nz * w * sd;
      const y = mountH(x, z);
      b.rod('wood', [x, y - 0.2, z], [x, y + 1.0, z], 0.035, '#8d6a45', 6);
      const t2 = at(s + 3.2);
      const x2 = t2.x + t2.nx * w * sd;
      const z2 = t2.z + t2.nz * w * sd;
      if (Math.abs(TR.k[Math.round((s + 3.2) / TR.st)] ?? 0) >= 0.045) b.rod('fabric', [x, y + 0.9, z], [x2, mountH(x2, z2) + 0.9, z2], 0.016, Math.round(s / 3.2) % 2 ? INK.signal : INK.foam, 4);
    }
  }
}
