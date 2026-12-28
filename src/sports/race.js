// מערכת מרוצים: קצב, סיבולת ותזמון. משותפת לריצה, לשחייה ולקיאק.
import { Sport } from './base.js';
import { clamp, damp, smooth } from '../core/math.js';

export class RaceSport extends Sport {
  // הסמן נע מצד לצד. לוחצים על הצד שאליו הוא נע, בדיוק כשהוא חוצה את האמצע
  initRhythm({ win = 0.12, edge = 0.42, pull = 0.4, keys = ['A', 'D'], first = 'L' } = {}) {
    this.r = { ph: 0, n: first === 'L' ? 0 : 1, next: first, hit: false, f: 2, q: 0.55, sum: 0, cnt: 0, good: 0, win, edge, pull, keys, flash: null, ft: 0 };
  }
  // f: פעימות לשנייה. מחזיר אירוע אם היה: { k: 'hit' | 'wrong' | 'miss' | 'mash', side, q }
  stepRhythm(dt, f, on = true) {
    const r = this.r;
    let ev = null;
    r.f = f;
    r.ph += dt * f;
    if (on) {
      if (this.in.pressed('left')) ev = this._beat('L') ?? ev;
      if (this.in.pressed('right')) ev = this._beat('R') ?? ev;
    }
    if (r.ph >= 1) {
      if (!r.hit && on) {
        this._mark(0);
        ev = { k: 'miss', side: r.next, q: 0 };
        this._flash('bad');
      }
      this._next();
    }
    r.ft -= dt;
    if (r.ft <= 0) r.flash = null;
    return ev;
  }
  _next() {
    const r = this.r;
    r.ph -= 1;
    r.n++;
    r.next = r.n % 2 ? 'R' : 'L';
    r.hit = false;
  }
  _flash(k) {
    this.r.flash = k;
    this.r.ft = 0.16;
  }
  _mark(q) {
    const r = this.r;
    r.q += (q - r.q) * 0.3;
    r.sum += q;
    r.cnt++;
    if (q > 0.85) r.good++;
  }
  _beat(side) {
    const r = this.r;
    if (r.hit) {
      // לחיצה מוקדמת של הפעימה הבאה, או לחיצה מיותרת
      if (r.ph > 0.74 && side !== r.next) this._next();
      else {
        r.q *= 0.9;
        this._flash('bad');
        return { k: 'mash', side, q: 0 };
      }
    }
    r.hit = true;
    if (side !== r.next) {
      this._mark(0);
      this._flash('bad');
      return { k: 'wrong', side, q: 0 };
    }
    const e = r.ph - 0.5;
    const q = 1 - smooth(r.win, r.edge, Math.abs(e));
    r.ph -= clamp(e, -0.3, 0.3) * r.pull;
    this._mark(q);
    this._flash(q > 0.85 ? 'ok' : q > 0.35 ? 'mid' : 'bad');
    return { k: 'hit', side, q, e };
  }
  showRhythm(on = true) {
    const r = this.r;
    if (!on) return this.hud.rhythm(null);
    const w = r.win + (r.edge - r.win) * 0.22;
    return this.hud.rhythm({ t: r.next === 'L' ? 1 - r.ph : r.ph, next: r.next, lo: 0.5 - w, hi: 0.5 + w, keys: r.keys, flash: r.flash });
  }
  get accuracy() {
    return this.r.cnt ? this.r.sum / this.r.cnt : 0;
  }
  // סיבולת 0..1
  initStamina() {
    this.st = 1;
  }
  drain(dt, rate) {
    this.st = clamp(this.st - dt * rate);
    this.hud.bar('כוח', this.st, this.st < 0.25 ? '#ff6a4d' : this.st < 0.5 ? '#f4b73f' : '#6fd08c');
  }
  // מקום נוכחי מתוך רשימת התקדמויות
  rank(me, others) {
    return 1 + others.filter((o) => o > me).length;
  }
  crowdNoise(k, dt) {
    this._cn = damp(this._cn ?? 0.14, k, 1.6, dt);
    this.au.loop('crowd', this._cn, 0.5 + this._cn * 0.3);
  }
}
