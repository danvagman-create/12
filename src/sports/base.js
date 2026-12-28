// בסיס לכל ענף: מחזור חיים, עזרי תצוגה, ציוד בעולם וניקוי.
import * as THREE from '../../vendor/three.min.js';
import { SPORTS } from './registry.js';
import { clamp } from '../core/math.js';

export class Sport {
  constructor(game, id) {
    this.g = game;
    this.id = id;
    this.info = SPORTS[id];
    this.e = game.engine;
    this.in = game.input;
    this.hud = game.ui.hud;
    this.au = game.audio;
    this.fx = game.fx;
    this.cam = game.cam;
    this.pl = game.player;
    this.zone = game.zone;
    this.group = new THREE.Group();
    this.e.scene.add(this.group);
    this.t = 0;
    this.done = false;
    this.phase = 'ready';
    this.extra = [];
  }
  // לדריסה בענפים
  async setup() {}
  reset() {}
  begin() {}
  update() {}
  // צילום פתיחה בזמן שההדרכה מוצגת
  intro(dt) {
    this.camera?.(dt);
  }

  // ניסוח שונה למקלדת ולמגע
  say(keys, touch) {
    return this.in.touch ? touch : keys;
  }
  // הודעה גדולה במרכז
  toast(text, sub = '', kind = '') {
    this.hud.toast(text, sub, kind);
  }
  // ספירה לאחור. מחזיר true כשהסתיימה
  countdown(n = 3, first = 0.5) {
    this._cd = n + first;
    this._cn = n + 1;
  }
  tickCountdown(dt) {
    if (this._cd == null) return true;
    this._cd -= dt;
    const n = Math.ceil(this._cd);
    if (n < this._cn && n >= 0) {
      this._cn = n;
      if (n === 0) {
        this.hud.count('צא!');
        this.au.beep(true);
        this._cd = null;
        return true;
      }
      this.hud.count(n);
      this.au.beep();
    }
    return false;
  }

  finish(value, lines = []) {
    if (this.done) return;
    this.done = true;
    this.value = value;
    this.g.sportDone(this, value, lines);
  }
  add(o) {
    this.group.add(o);
    return o;
  }
  dispose() {
    this.au.stopLoops(this.g.ambientLoops);
    const props = new Set(Object.values(this.e._props ?? {}));
    this.group.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      if (o.isSkinnedMesh || !o.geometry) return;
      if (!o.geometry.userData.keep) o.geometry.dispose();
      // לוחות ושלטים שצוירו רק לענף הזה. חומרי האביזרים המשותפים נשארים
      for (const m of [o.material].flat()) if (m?.map?.isCanvasTexture && !m.map.userData.keep && !props.has(m)) m.map.dispose();
    });
    for (const c of this.extra) c.dispose();
    this.group.removeFromParent();
    this.e.post.fx.speed = 0;
    this.e.post.fx.water = 0;
  }
  // עזר: מד 0..1
  k(v) {
    return clamp(v);
  }
}
