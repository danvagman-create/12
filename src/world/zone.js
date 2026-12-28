// בסיס לאזור: בניה, קרקע להליכה, מכשולים, תחנות וניקוי.
import * as THREE from '../../vendor/three.min.js';
import { Flora } from './flora.js';
import { propMats, stationSign, mapPost, groundRing } from './props.js';
import { ZONES } from './island.js';
import { SPORTS } from '../sports/registry.js';

export class Zone {
  constructor(game, key) {
    this.game = game;
    this.e = game.engine;
    this.key = key;
    this.info = ZONES[key];
    this.group = new THREE.Group();
    this.group.name = `zone-${key}`;
    this.flora = new Flora(this.e);
    this.mats = propMats(this.e);
    this.circles = [];
    this.boxes = [];
    this.stations = [];
    this.tickers = [];
    this.bounds = [-100, -100, 100, 100];
    this.spawn = { x: 0, z: 0, yaw: 0 };
    this.tracks = null;
  }
  terrain() {
    return 0;
  }
  surface() {
    return 'ground';
  }

  addCircle(x, z, r) {
    this.circles.push([x, z, r]);
  }
  // תיבת מכשול או משטח. top: גובה מוחלט של המשטח העליון. walk: אפשר לעלות עליו
  addBox(x, z, hw, hd, ry = 0, top = 99, walk = false, surf = null) {
    this.boxes.push({ x, z, hw, hd, c: Math.cos(ry), s: Math.sin(ry), top, walk, surf });
  }
  _local(b, x, z) {
    const dx = x - b.x;
    const dz = z - b.z;
    return [dx * b.c - dz * b.s, dx * b.s + dz * b.c];
  }
  // גובה הקרקע להולך שנמצא בגובה y
  ground(x, z, y = 1e9) {
    let h = this.terrain(x, z);
    this.gSurf = null;
    for (const b of this.boxes) {
      if (!b.walk || b.top > y + 0.5 || b.top < h) continue;
      const [lx, lz] = this._local(b, x, z);
      if (Math.abs(lx) <= b.hw && Math.abs(lz) <= b.hd) {
        h = b.top;
        this.gSurf = b.surf;
      }
    }
    return h;
  }
  surf(x, z) {
    return this.gSurf ?? this.surface(x, z);
  }
  collide(p, r = 0.32) {
    for (const [x, z, cr] of this.circles) {
      const dx = p.x - x;
      const dz = p.z - z;
      const d2 = dx * dx + dz * dz;
      const m = cr + r;
      if (d2 < m * m && d2 > 1e-8) {
        const d = Math.sqrt(d2);
        p.x = x + (dx / d) * m;
        p.z = z + (dz / d) * m;
      }
    }
    for (const b of this.boxes) {
      if (b.walk && b.top <= p.y + 0.5) continue;
      if (b.top < p.y + 0.15) continue;
      const [lx, lz] = this._local(b, p.x, p.z);
      const px = b.hw + r - Math.abs(lx);
      const pz = b.hd + r - Math.abs(lz);
      if (px <= 0 || pz <= 0) continue;
      let ox = 0;
      let oz = 0;
      if (px < pz) ox = px * Math.sign(lx || 1);
      else oz = pz * Math.sign(lz || 1);
      p.x += ox * b.c + oz * b.s;
      p.z += -ox * b.s + oz * b.c;
    }
    const [x0, z0, x1, z1] = this.bounds;
    p.x = Math.min(x1, Math.max(x0, p.x));
    p.z = Math.min(z1, Math.max(z0, p.z));
  }

  // תחנת ענף: שלט וטבעת בקרקע
  station(id, x, z, yaw = 0) {
    const s = SPORTS[id];
    const y = this.ground(x, z);
    const sign = id === 'map' ? mapPost(this.e) : stationSign(this.e, { icon: s.icon, name: s.name });
    sign.position.set(x, y, z);
    sign.rotation.y = yaw;
    const ring = groundRing();
    const fx = x + Math.sin(yaw) * 1.7;
    const fz = z + Math.cos(yaw) * 1.7;
    ring.position.set(fx, this.ground(fx, fz) + 0.035, fz);
    this.group.add(sign, ring);
    this.addCircle(x, z, 0.2);
    this.stations.push({ id, x: fx, z: fz, yaw, ring });
  }

  update(dt, focus) {
    for (const t of this.tickers) t(dt, focus);
    const k = 0.4 + 0.25 * Math.sin(this.e.time * 2.4);
    for (const s of this.stations) s.ring.material.opacity = k;
  }

  dispose() {
    this.group.removeFromParent();
    const keep = new Set([...Object.values(this.mats), ...Object.values(this.flora).filter((m) => m?.isMaterial && this.e.tex.isShared?.(m))]);
    const shared = this.e.tex.shared?.() ?? new Set();
    this.group.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      if (o.geometry && !o.geometry.userData.keep) o.geometry.dispose();
      for (const l of o.userData.levels ?? []) l.dispose(); // רמות פירוט שאינן מוצגות כרגע
      for (const m of [o.material].flat()) {
        if (!m || keep.has(m)) continue;
        for (const k of ['map', 'emissiveMap', 'alphaMap']) if (m[k]?.isCanvasTexture && !m[k].userData.keep && !shared.has(m[k])) m[k].dispose();
        m.dispose();
      }
    });
    this.tracks?.dispose();
    for (const d of this.disposers ?? []) d();
  }
  onDispose(f) {
    (this.disposers ??= []).push(f);
  }
}
