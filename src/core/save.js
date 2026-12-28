// שמירה אוטומטית בדפדפן. אם הדפדפן חוסם אחסון, המשחק ממשיך לעבוד בלי שמירה.
const KEY = 'extreme-island/v1';
const FRESH = () => ({
  v: 1,
  best: {}, // ענף => תוצאה
  medals: {}, // ענף => 0..3
  plays: {},
  seen: {}, // הדרכות שהוצגו
  gear: {}, // סוג => מזהה פריט
  isNew: [], // פריטים שנפתחו ועוד לא נצפו
  owned: [],
  tour: { best: 0, runs: 0 },
  zone: 'beach',
  opt: { quality: 'auto', master: 0.8, music: 0.5, sfx: 0.9, sens: 1, invertY: false, shake: true, name: '' },
});

export class Save {
  constructor(kept) {
    this.ok = true;
    this.d = FRESH();
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) this._merge(JSON.parse(raw));
      else this._merge(kept);
    } catch {
      this.ok = false;
      this._merge(kept);
    }
    this._t = 0;
    addEventListener('pagehide', () => this.flush());
    document.addEventListener('visibilitychange', () => document.hidden && this.flush());
  }
  _merge(s) {
    if (!s || typeof s !== 'object') return;
    const d = this.d;
    for (const k of Object.keys(d)) {
      if (s[k] === undefined) continue;
      if (d[k] && typeof d[k] === 'object' && !Array.isArray(d[k])) Object.assign(d[k], s[k]);
      else d[k] = s[k];
    }
  }
  touch() {
    clearTimeout(this._t);
    this._t = setTimeout(() => this.flush(), 250);
  }
  flush() {
    clearTimeout(this._t);
    try {
      localStorage.setItem(KEY, JSON.stringify(this.d));
      this.ok = true;
    } catch {
      this.ok = false;
    }
  }
  reset() {
    const opt = this.d.opt;
    this.d = FRESH();
    this.d.opt = opt;
    this.flush();
  }
  get medalCount() {
    let n = 0;
    for (const m of Object.values(this.d.medals)) n += m;
    return n;
  }
  countOf(level) {
    return Object.values(this.d.medals).filter((m) => m >= level).length;
  }
}
