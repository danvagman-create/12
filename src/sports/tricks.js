// קומבו: צבירת טריקים, מכפיל, והכנסה לניקוד רק אחרי נחיתה נקייה.
import { clamp } from '../core/math.js';

const nf = (v) => Math.round(v).toLocaleString('he-IL');

export class Combo {
  // wait: כמה זמן אחרי נחיתה אפשר עוד להמשיך את הקומבו
  constructor(sport, { wait = 0.9, decay = 0.72 } = {}) {
    this.s = sport;
    this.wait = wait;
    this.decay = decay;
    this.reset();
  }
  reset() {
    this.total = 0;
    this.best = 0;
    this.bestList = [];
    this.count = 0;
    this.used = {}; // כמה פעמים כל טריק הופיע, כדי לתגמל גיוון
    this.log = {};
    this._new();
  }
  _new() {
    this.base = 0;
    this.mult = 0;
    this.list = [];
    this.live = 0; // נקודות רצות של גריינד, מניואל או אוויר
    this.timer = 0;
    this.open = false;
  }
  // שם וניקוד של טריק
  add(name, pts, { mult = 1 } = {}) {
    const n = (this.used[name] = (this.used[name] ?? 0) + 1);
    const v = pts * Math.max(0.3, Math.pow(this.decay, n - 1));
    this.base += v;
    this.mult += mult;
    this.list.push(name);
    this.log[name] = (this.log[name] ?? 0) + 1;
    this.open = true;
    this.timer = this.wait;
    this.s.au.good(Math.min(10, this.list.length));
    this.show();
  }
  hold(pts) {
    this.base += pts;
    this.timer = this.wait;
    this.open = true;
  }
  get value() {
    return this.base * Math.max(1, this.mult);
  }
  show(k = null) {
    if (!this.open) return;
    const t = this.list.slice(-3).join(' + ');
    this.s.hud.combo(t || '', `${nf(this.base)} × ${Math.max(1, this.mult)}`, k);
  }
  // busy: עדיין באמצע טריק (באוויר, על מעקה)
  update(dt, busy) {
    if (!this.open) return;
    if (busy) this.timer = this.wait;
    else {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.bank();
        return;
      }
    }
    this.show(busy ? 1 : clamp(this.timer / this.wait));
  }
  bank() {
    if (!this.open) return 0;
    const v = Math.round(this.value);
    this.total += v;
    this.count++;
    if (v > this.best) {
      this.best = v;
      this.bestList = this.list.slice();
    }
    const big = v >= 1500;
    if (v >= 250) this.s.toast(`+${nf(v)}`, this.list.length > 1 ? `קומבו של ${this.list.length} טריקים` : this.list[0], big ? 'gold' : '');
    if (big) this.s.au.cheer(clamp(v / 5000, 0.3, 1));
    this.s.hud.combo(null);
    this._new();
    return v;
  }
  fail() {
    const had = this.open && this.value > 60;
    this._new();
    this.s.hud.combo(null);
    return had;
  }
}

// שם סיבוב לפי מעלות, מעוגל ל-180
export const spinName = (rad) => {
  const d = Math.round(Math.abs(rad) / Math.PI) * 180;
  return d >= 180 ? String(d) : '';
};
