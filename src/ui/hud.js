// תצוגה בזמן משחק. כל עדכון נוגע ב-DOM רק כשהערך באמת השתנה.
import { icon } from './icons.js';
import { SPORTS, MEDAL_NAMES } from '../sports/registry.js';
import { clamp } from '../core/math.js';

const el = (cls, html = '', tag = 'div') => {
  const e = document.createElement(tag);
  e.className = cls;
  e.innerHTML = html;
  return e;
};

export class Hud {
  constructor(root) {
    this.root = root;
    this.n = {};
    this.v = {};
  }
  show(on) {
    this.root.hidden = !on;
  }
  clear(keepBtns = true) {
    for (const [k, e] of Object.entries(this.n)) {
      if (keepBtns && k === 'btns') continue;
      e.remove();
      delete this.n[k];
    }
    this.v = {};
  }
  drop(k) {
    if (this.n[k]) {
      this.n[k].remove();
      delete this.n[k];
      for (const q of Object.keys(this.v)) if (q.startsWith(k + '.')) delete this.v[q];
    }
  }
  _g(k, cls, html = '') {
    if (!this.n[k]) this.root.append((this.n[k] = el(cls, html)));
    return this.n[k];
  }
  _t(key, node, val) {
    if (this.v[key] === val) return;
    this.v[key] = val;
    node.textContent = val;
  }

  buttons(list) {
    this.drop('btns');
    const b = this._g('btns', 'h-btns');
    for (const [ic, label, fn] of list) {
      const x = el('', icon(ic), 'button');
      x.type = 'button';
      x.setAttribute('aria-label', label);
      x.title = label;
      x.addEventListener('click', fn);
      b.append(x);
    }
  }
  _stat(k, cls, val, label) {
    if (val == null) return this.drop(k);
    const n = this._g(k, cls, '<b></b><span></span>');
    this._t(k + '.v', n.children[0], String(val));
    this._t(k + '.l', n.children[1], label);
    return null;
  }
  main(v, l = '') {
    this._stat('main', 'h-main', v, l);
  }
  side(v, l = '') {
    this._stat('side', 'h-side', v, l);
  }
  aim(v, l = '') {
    this._stat('aim', 'h-aim', v, l);
  }
  // יעד המדליה הבא
  target(id, value) {
    const s = SPORTS[id];
    const has = (t) => (s.low ? value > t : value >= t);
    let i = s.low ? 2 : 0;
    if (s.low) {
      // בזמן: מציגים את המדליה הטובה ביותר שעדיין אפשרית
      while (i > 0 && has(s.medals[i])) i--;
    } else while (i < 2 && has(s.medals[i])) i++;
    this.aim(s.low ? s.medals[i].toFixed(s.medals[i] % 1 ? 1 : 0) : s.medals[i].toLocaleString('he-IL'), `יעד ${MEDAL_NAMES[i + 1]}`);
  }
  speed(v) {
    if (v == null) return this.drop('speed');
    const n = this._g('speed', 'h-speed', '<b></b><span>קמ״ש</span>');
    this._t('speed.v', n.children[0], String(Math.round(v)));
    return null;
  }
  bar(k, v, color = null) {
    const n = this._g('bars', 'h-bars');
    let b = n.querySelector(`[data-k="${k}"]`);
    if (v == null) return b?.remove();
    if (!b) {
      b = el('', `<span>${k}</span><i><u></u></i>`);
      b.dataset.k = k;
      n.append(b);
    }
    const r = Math.round(clamp(v) * 200) / 200;
    if (this.v['bars.' + k] !== r) {
      this.v['bars.' + k] = r;
      b.querySelector('u').style.transform = `scaleX(${r})`;
    }
    if (color && this.v['bars.c' + k] !== color) {
      this.v['bars.c' + k] = color;
      b.querySelector('u').style.background = color;
    }
    return null;
  }
  // מד עוצמה עם אזור מטרה. v, lo, hi בטווח 0..1
  meter(o) {
    if (!o) return this.drop('meter');
    const n = this._g('meter', 'h-meter', '<span></span><div class="tr"><u></u><s></s><em></em></div>');
    this._t('meter.l', n.children[0], o.label ?? '');
    const tr = n.children[1];
    tr.children[0].style.transform = `scaleX(${clamp(o.v)})`;
    tr.children[1].style.cssText = o.hi > o.lo ? `right:${clamp(o.lo) * 100}%;width:${(clamp(o.hi) - clamp(o.lo)) * 100}%` : 'display:none';
    tr.children[2].style.right = `calc(${clamp(o.v) * 100}% - 2px)`;
    return null;
  }
  toast(text, sub = '', kind = '') {
    const n = this._g('toast', 'h-toast');
    const t = el('t ' + kind, '<b></b><span></span>');
    t.children[0].textContent = text;
    t.children[1].textContent = sub;
    n.replaceChildren(t);
  }
  count(v) {
    this.drop('count');
    if (v == null) return;
    const n = this._g('count', 'h-count', '<b></b>');
    n.children[0].textContent = v;
    clearTimeout(this._ct);
    this._ct = setTimeout(() => this.drop('count'), 950);
  }
  combo(title, sub, k = null) {
    if (title == null) return this.drop('combo');
    const n = this._g('combo', 'h-combo', '<b></b><span></span><i><u></u></i>');
    this._t('combo.t', n.children[0], title);
    this._t('combo.s', n.children[1], sub);
    n.children[2].style.display = k == null ? 'none' : '';
    if (k != null) n.children[2].firstChild.style.transform = `scaleX(${clamp(k)})`;
    return null;
  }
  keys(list) {
    this.drop('keys');
    if (!list) return;
    const n = this._g('keys', 'h-keys');
    n.innerHTML = list.map(([k, t]) => `<span><kbd class="kbd">${k}</kbd>${t}</span>`).join('');
    clearTimeout(this._kt);
    this._kt = setTimeout(() => this.n.keys && (this.n.keys.style.opacity = 0), 11000);
  }
  // כוונת. x,y ביחידות מסך 0..1
  cross(x, y, size = 46, op = 1) {
    if (x == null) return this.drop('cross');
    const n = this._g('cross', 'h-cross');
    n.style.cssText = `left:${x * 100}%;top:${y * 100}%;width:${size}px;height:${size}px;margin:${-size / 2}px;opacity:${op}`;
    return null;
  }
  // מיקום במרוץ: k של השחקן ושל היריבים
  race(me, others = []) {
    if (me == null) return this.drop('prog');
    const n = this._g('prog', 'h-prog');
    while (n.children.length < others.length + 1) n.append(document.createElement('i'));
    [...n.children].forEach((e, i) => {
      const v = i === 0 ? me : others[i - 1];
      if (i === 0) e.className = 'me';
      e.style.right = `${clamp(v ?? 0) * 100}%`;
    });
    return null;
  }
  wind(ang, v) {
    if (ang == null) return this.drop('wind');
    const n = this._g('wind', 'h-wind', '<svg viewBox="0 0 40 40" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 34V7M9 18L20 6l11 12"/></svg><span></span>');
    n.children[0].style.transform = `rotate(${ang}rad)`;
    this._t('wind.v', n.children[1], `רוח ${v.toFixed(1)} מ׳ לשנייה`);
    return null;
  }
  // חץ אל היעד הבא. 0 = קדימה, חיובי = ימינה
  guide(ang, label) {
    if (ang == null) return this.drop('guide');
    const n = this._g('guide', 'h-wind h-guide', '<svg viewBox="0 0 40 40" fill="#f4b73f" stroke="#0a333e" stroke-width="2.4" stroke-linejoin="round"><path d="M20 3L35 34L20 26L5 34Z"/></svg><span></span>');
    n.children[0].style.transform = `rotate(${ang.toFixed(2)}rad)`;
    this._t('guide.v', n.children[1], label);
    return null;
  }
  dots(list, total) {
    if (!list) return this.drop('dots');
    const n = this._g('dots', 'h-dots');
    const key = JSON.stringify([list, total]);
    if (this.v['dots.k'] === key) return null;
    this.v['dots.k'] = key;
    n.innerHTML = Array.from({ length: total }, (_, i) => (i < list.length ? `<i class="${list[i] ? 'ok' : 'no'}">${list[i] === true ? '' : list[i] || ''}</i>` : '<i></i>')).join('');
    return null;
  }
  // קצב: t 0..1 מיקום הסמן, next: 'L' או 'R'
  rhythm(o) {
    if (!o) return this.drop('rhythm');
    const n = this._g('rhythm', 'h-rhythm', `<div class="k">${o.keys?.[0] ?? 'A'}</div><div class="ln"><s></s><u></u></div><div class="k">${o.keys?.[1] ?? 'D'}</div>`);
    const nx = o.next;
    if (this.v['rhythm.n'] !== nx) {
      this.v['rhythm.n'] = nx;
      n.children[0].classList.toggle('on', nx === 'L');
      n.children[2].classList.toggle('on', nx === 'R');
    }
    n.children[1].children[1].style.left = `${clamp(o.t) * 100}%`;
    if (this.v['rhythm.f'] !== o.flash) {
      this.v['rhythm.f'] = o.flash;
      n.dataset.f = o.flash ?? '';
    }
    if (o.lo != null) n.children[1].children[0].style.cssText = `left:${o.lo * 100}%;width:${(o.hi - o.lo) * 100}%`;
    return null;
  }
  balance(v) {
    if (v == null) return this.drop('balance');
    const n = this._g('balance', 'h-balance', '<i></i>');
    n.children[0].style.left = `${50 + clamp(v, -1, 1) * 48}%`;
    return null;
  }
  place(name) {
    this.drop('place');
    if (!name) return;
    const n = this._g('place', 'h-place', '<b></b>');
    n.children[0].textContent = name;
    clearTimeout(this._pt);
    this._pt = setTimeout(() => this.drop('place'), 3400);
  }
  note(t) {
    this.drop('note');
    const n = this._g('note', 'h-note');
    n.textContent = t;
    setTimeout(() => this.n.note === n && this.drop('note'), 4000);
  }
  // מספר קטן שעולה מנקודה בעולם. x,y ביחידות מסך
  pop(text, x, y, color = '#fff') {
    const n = this._g('pops', 'pops');
    const i = document.createElement('i');
    i.textContent = text;
    i.style.cssText = `left:${x * 100}%;top:${y * 100}%;color:${color}`;
    n.append(i);
    setTimeout(() => i.remove(), 1000);
  }
}
