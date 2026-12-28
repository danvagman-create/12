// מסכים: פתיחה, מפה, הדרכה, תוצאות, מלתחה, הישגים, הגדרות וטורניר.
import { icon } from './icons.js';
import { Hud } from './hud.js';
import { Touch } from './touch.js';
import { SPORTS, ORDER, MEDAL_NAMES, FAMILIES } from '../sports/registry.js';
import { ZONES, drawMap, mapPoint } from '../world/island.js';
import { SKINS, HAIRC, HAIRS, KITS, HEADS, EQUIP, SLOTS, lookOf, unlocked, equipOf, allItems } from '../human/outfits.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const nf = (v) => Math.round(v).toLocaleString('he-IL');

export class UI {
  constructor() {
    this.hud = new Hud($('#hud'));
    this.scr = $('#screen');
    this.cov = $('#cover');
    this.stack = [];
    this.g = null;
  }
  attach(game) {
    this.g = game;
    this.touch = new Touch($('#touch'), game.input);
    game.input.onTouchChange = () => this._touchState();
    this.scr.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) {
        game.audio.start();
        game.audio.ui(b.dataset.snd ?? 'tap');
      }
    });
    if (matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches) game.input.setTouch(true);
  }

  // ---- כיסוי וטעינה ----
  cover(on, label = '', t = 0.3) {
    const c = this.cov;
    c.classList.toggle('plain', !label);
    if (on) {
      $('.cover-title').textContent = label || '';
      $('#cover-label').textContent = label ? 'טוענים' : '';
      this.coverProgress(0);
    }
    c.classList.remove('boot');
    c.classList.toggle('on', on);
    return new Promise((r) => setTimeout(r, (on ? t : 0.05) * 1000));
  }
  coverProgress(k, label) {
    $('#cover-bar').style.transform = `scaleX(${k})`;
    if (label) $('#cover-label').textContent = label;
  }
  fatal(msg) {
    const d = document.createElement('div');
    d.className = 'fatal';
    d.setAttribute('role', 'alert');
    d.textContent = msg;
    $('#ui').append(d);
  }

  // ---- ניהול מסכים ----
  _open(cls, html, { back = null, keep = false } = {}) {
    if (!keep) this.scr.replaceChildren();
    const d = document.createElement('section');
    d.className = `scr ${cls}`;
    d.innerHTML = html;
    this.scr.append(d);
    this.back = back;
    this.hud.show(false);
    this.touch?.show(false);
    const f = d.querySelector('[data-focus]') ?? d.querySelector('button');
    if (f && !this.g?.input.touch) setTimeout(() => f.focus({ preventScroll: true }), 30);
    return d;
  }
  closeAll() {
    this.scr.replaceChildren();
    this.back = null;
    this.hud.show(true);
    this._touchState();
    document.activeElement?.blur?.();
  }
  escape() {
    if (this.scr.childElementCount) {
      if (this.back) {
        this.g.audio.ui('back');
        this.back();
      }
    } else this.g.pause();
  }
  _touchState() {
    const g = this.g;
    if (!g || !this.touch) return;
    const play = (g.state === 'roam' || (g.state === 'sport' && g.phase === 'play')) && !this.scr.childElementCount;
    this.touch.show(g.input.touch && play);
  }

  // ---- פתיחה ----
  menu() {
    const s = this.g.save;
    const fresh = s.d.isNew.length > 0;
    const d = this._open('menu', `
      <div>
        <h1 class="title"><b>אי</b>האקסטרים</h1>
        <nav aria-label="תפריט ראשי">
          <button class="go" data-focus data-a="go">${Object.keys(s.d.best).length ? 'ממשיכים' : 'משחקים'}</button>
          <button data-a="tour">טורניר</button>
          <button data-a="map">מפת האי</button>
          <button data-a="ward">מלתחה${fresh ? '<i class="dot"></i>' : ''}</button>
          <button data-a="ach">הישגים</button>
          <button data-a="set">הגדרות</button>
          <claude-share hidden><button>שיתוף</button></claude-share>
        </nav>
      </div>
      <div class="strip" role="img" aria-label="${s.medalCount ? `נקודות מדליה: ${s.medalCount}` : 'שנים עשר ענפי ספורט'}">${ORDER.map((id) => `<span class="m${s.d.medals[id] ?? 0}">${icon(SPORTS[id].icon)}</span>`).join('')}</div>`);
    const act = { go: () => this.g.roam(), tour: () => this.g.startTour(), map: () => this.map(true), ward: () => this.wardrobe(), ach: () => this.achievements(), set: () => this.settings(() => this.menu()) };
    d.addEventListener('click', (e) => act[e.target.closest('[data-a]')?.dataset.a]?.());
  }

  roam() {
    this.closeAll();
    this.hud.clear(false);
    this.hud.buttons([['pause', 'השהיה', () => this.g.pause()], ['map', 'מפה', () => this.g.openMap()]]);
    this.touch.set('walk', { act: 'jump' });
    this.hud.keys([['WASD', 'תנועה'], ['Shift', 'ריצה'], ['רווח', 'קפיצה'], ['E', 'כניסה לתחנה'], ['M', 'מפה']]);
    this.hud.place(ZONES[this.g.zone.key].name);
    this.prompt(this.g.near);
    this._touchState();
  }
  prompt(st) {
    this.hud.drop('prompt');
    if (!st) return;
    const s = SPORTS[st.id];
    const best = s && this.g.save.d.best[st.id];
    const n = this.hud._g('prompt', 'h-prompt', `<kbd class="kbd">${this.g.input.touch ? 'לחיצה' : 'E'}</kbd>${icon(s ? s.icon : 'map')}<div><strong>${s ? s.name : 'מפת האי'}</strong><small>${s ? (best != null ? `שיא: ${s.fmt(best)}` : FAMILIES[s.family]) : 'מעבר בין אזורים'}</small></div>${s ? `<i class="disc d${this.g.save.d.medals[st.id] ?? 0}"></i>` : ''}`);
    n.addEventListener('click', () => this.g.useStation());
    this.g.audio.ui('hover');
  }
  note(t) {
    this.hud.note(t);
  }

  // ---- ענף ----
  sport(id) {
    this.closeAll();
    this.hud.clear(false);
    this.hud.buttons([['pause', 'השהיה', () => this.g.pause()]]);
    const m = this.g.sport.touchMode ?? ['stick', {}];
    this.touch.set(...m);
    const s = SPORTS[id];
    this.hud.keys(s.keys.map(([k, , t]) => [k, t.split(/[,.]/)[0]]));
    this._touchState();
  }
  tutorial(id, { tour }, go) {
    const s = SPORTS[id];
    const t = this.g.input.touch;
    const best = this.g.save.d.best[id];
    const d = this._open('tut', `
      <div class="sheet">
        <div class="head"><div>${tour ? `<p>טורניר, ענף ${tour.i + 1} מתוך ${tour.list.length}</p>` : ''}<h2>${s.name}</h2></div>${icon(s.icon, 'big')}</div>
        <p>${s.goal}</p>
        <div class="keys">${s.keys.map(([k, tk, tx]) => `<kbd class="kbd">${t ? tk : k}</kbd><span>${tx}</span>`).join('')}</div>
        <p class="tip">${s.tip}</p>
        <div class="goals">${s.medals.map((m, i) => `<span><i class="disc d${i + 1}"></i>${s.fmt(m)}</span>`).join('')}${best != null ? `<span>השיא שלכם: ${s.fmt(best)}</span>` : ''}</div>
        <div class="foot"><button class="btn main" data-focus data-a="go">מתחילים</button>${tour ? '' : '<button class="btn" data-a="x">חזרה</button>'}</div>
      </div>`, { back: tour ? null : () => this.g.leaveSport() });
    $('[data-a=go]', d).addEventListener('click', () => go());
    $('[data-a=x]', d)?.addEventListener('click', () => this.g.leaveSport());
  }

  results(r) {
    const s = SPORTS[r.id];
    const nxt = r.medal < 3 ? s.medals[r.medal] : null;
    const tour = r.tour;
    const d = this._open('res', `
      <div class="sheet">
        <div class="head"><h2>${s.name}</h2>${icon(s.icon, 'big')}</div>
        <div class="score num">${r.value == null ? 'פסילה' : esc(s.fmt(r.value))}</div>
        <p>${s.unit}</p>
        <div class="medalrow">${r.medal ? `<div class="medalbig d${r.medal}">${r.medal === 3 ? 1 : r.medal === 2 ? 2 : 3}</div>` : ''}<div>
          ${r.isBest ? '<span class="flagline">שיא אישי חדש</span>' : ''}
          <p>${r.medal ? `מדליית ${MEDAL_NAMES[r.medal]}` : 'עוד לא מדליה'}${nxt != null ? `. ל${MEDAL_NAMES[r.medal + 1]}: ${s.fmt(nxt)}` : ''}</p>
          ${tour ? `<p>נקודות טורניר: <b>${nf(r.points)}</b></p>` : r.best != null && !r.isBest ? `<p>השיא שלכם: ${s.fmt(r.best)}</p>` : ''}
        </div></div>
        ${r.lines.length ? `<ul class="lines">${r.lines.map(([a, b]) => `<li><span>${esc(a)}</span><b>${esc(b)}</b></li>`).join('')}</ul>` : ''}
        ${r.fresh.map((f) => `<div class="fresh"><i class="sw" style="background:${f.c?.[0] ?? f.top ?? '#0d4a58'}"></i><span>נפתח פריט חדש במלתחה: <b>${f.name}</b></span></div>`).join('')}
        <div class="foot">${tour ? `<button class="btn main" data-focus data-a="next">${tour.i + 1 < tour.list.length ? 'לענף הבא' : 'לסיכום הטורניר'}</button>` : `<button class="btn main" data-focus data-a="again">${icon('restart')}שוב</button><button class="btn" data-a="leave">חזרה לאי</button><button class="btn" data-a="map">${icon('map')}מפה</button>`}</div>
      </div>`, { back: tour ? null : () => this.g.leaveSport() });
    const act = { next: () => this.g.nextTour(), again: () => this.g.retry(), leave: () => this.g.leaveSport(), map: () => this.map() };
    d.addEventListener('click', (e) => act[e.target.closest('[data-a]')?.dataset.a]?.());
  }

  pause() {
    const g = this.g;
    const sp = g.sport;
    const d = this._open('dim', `
      <div class="sheet" style="width:min(400px,100%)">
        <h2>${sp ? SPORTS[sp.id].name : 'השהיה'}</h2>
        <div class="foot" style="flex-direction:column;align-items:stretch">
          <button class="btn main" data-focus data-a="on">ממשיכים</button>
          ${sp && !g.tour ? '<button class="btn" data-a="again">מתחילים מחדש</button>' : ''}
          ${sp ? '' : '<button class="btn" data-a="map">מפת האי</button>'}
          <button class="btn" data-a="set">הגדרות</button>
          ${sp ? `<button class="btn" data-a="leave">${g.tour ? 'פורשים מהטורניר' : 'יציאה מהענף'}</button>` : '<button class="btn" data-a="menu">תפריט ראשי</button>'}
        </div>
        ${g.input.touch ? '' : '<p style="margin-top:16px;font-size:14px">אם העכבר לא מסובב את המצלמה, לחצו על המסך.</p>'}
      </div>`, { back: () => g.resume() });
    const act = { on: () => g.resume(), again: () => g.retry(), leave: () => g.leaveSport(), menu: () => g.toMenu(), set: () => this.settings(() => this.pause()), map: () => this.map() };
    d.addEventListener('click', (e) => act[e.target.closest('[data-a]')?.dataset.a]?.());
  }

  // ---- מפה ----
  map(fromMenu = false) {
    const g = this.g;
    const close = () => (fromMenu ? this.menu() : g.sport ? g.leaveSport() : g.resume());
    const d = this._open('map', `
      <div class="mapwrap"><div class="isle"><canvas width="640" height="640" aria-hidden="true"></canvas>
        ${Object.entries(ZONES).map(([k, z]) => { const [x, y] = mapPoint(k); return `<button class="pin ${g.zone.key === k ? 'here' : ''}" data-z="${k}" style="right:${100 - x}%;top:${y}%"><b>${z.name}</b></button>`; }).join('')}
      </div></div>
      <div class="mapside"></div>`, { back: close });
    const cv = $('canvas', d);
    if (!this._map) {
      this._map = document.createElement('canvas');
      this._map.width = this._map.height = 640;
      drawMap(this._map);
    }
    cv.getContext('2d').drawImage(this._map, 0, 0);
    const side = $('.mapside', d);
    const pick = (k) => {
      for (const p of d.querySelectorAll('.pin')) p.setAttribute('aria-pressed', p.dataset.z === k);
      const here = g.zone.key === k;
      side.innerHTML = `
        <div class="head"><h2>${ZONES[k].name}</h2><button class="x" data-c aria-label="סגירה" data-snd="back"><svg class="ico" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"><path d="M14 14L50 50M50 14L14 50"/></svg></button></div>
        <button class="btn main" data-go>${here ? (fromMenu ? 'יוצאים להליכה' : 'חזרה לאזור') : 'נוסעים לשם'}</button>
        <ul class="slist">${ORDER.filter((i) => SPORTS[i].zone === k).map((i) => { const s = SPORTS[i]; const b = g.save.d.best[i]; return `<li><button data-s="${i}">${icon(s.icon)}<span><strong>${s.name}</strong><small>${b != null ? `שיא: ${s.fmt(b)}` : 'עוד לא שיחקתם'}</small></span><i class="disc d${g.save.d.medals[i] ?? 0}"></i></button></li>`; }).join('')}</ul>`;
    };
    pick(g.zone.key);
    d.addEventListener('click', (e) => {
      const p = e.target.closest('[data-z]');
      const s = e.target.closest('[data-s]');
      if (p) pick(p.dataset.z);
      else if (s) {
        g.tour = null;
        g.play(s.dataset.s);
      } else if (e.target.closest('[data-c]')) close();
      else if (e.target.closest('[data-go]')) {
        const k = $('.pin[aria-pressed=true]', d).dataset.z;
        if (k === g.zone.key) {
          if (g.sport) g.leaveSport();
          else if (fromMenu) g.roam();
          else g.resume();
        } else g.travel(k);
      }
    });
  }

  // ---- מלתחה ----
  wardrobe() {
    const g = this.g;
    const s = g.save;
    g.state = 'wardrobe';
    g._panel(true, false, 0.31);
    const isNew = new Set(s.d.isNew);
    s.d.isNew = [];
    s.touch();
    const back = () => {
      g.state = 'menu';
      g._panel(false);
      g.cam.ease(0.9);
      this.menu();
    };
    const need = (it) => {
      const n = it.need;
      if (n.total) return `${n.total} נקודות מדליה`;
      if (n.gold) return `${n.gold} מדליות זהב`;
      return `${MEDAL_NAMES[n.m]} ב${SPORTS[n.sport].name}`;
    };
    const d = this._open('ward', '<div class="sheet"></div>', { back });
    const sh = $('.sheet', d);
    const draw = () => {
      const l = lookOf(s);
      const top = sh.scrollTop;
      const opt = (on, k, v, inner, cls = '', dis = false) => `<button class="opt ${cls}" aria-pressed="${on}" data-k="${k}" data-v="${v}" ${dis ? 'aria-disabled="true"' : ''}>${inner}</button>`;
      const nw = (key) => (isNew.has(key) ? '<i class="new"></i>' : '');
      sh.innerHTML = `
        <div class="head"><h2>מלתחה</h2><button class="btn small" data-x data-snd="back">סיום</button></div>
        <p>נקודות מדליה: <b>${s.medalCount}</b>. ארד שווה 1, כסף 2, זהב 3.</p>
        <div class="grp"><h3>גוף</h3><div class="opts">${opt(l.body === 'A', 'body', 'A', 'מבנה רחב')}${opt(l.body === 'B', 'body', 'B', 'מבנה צר')}</div></div>
        <div class="grp"><h3>עור</h3><div class="opts">${SKINS.map((c, i) => opt(l.skin === i, 'skin', i, `<i class="duo" style="background:${c}"></i>`, 'sq')).join('')}</div></div>
        <div class="grp"><h3>שיער</h3><div class="opts">${HAIRS.map(([k, n]) => opt(l.hair === k, 'hair', k, n)).join('')}</div><div class="opts" style="margin-top:8px">${HAIRC.map((c, i) => opt(l.hairC === i, 'hairC', i, `<i class="duo" style="background:${c}"></i>`, 'sq')).join('')}</div></div>
        <div class="grp"><h3>בגדים</h3><div class="opts">${KITS.map((k) => { const u = unlocked(s, k); return opt(l.kit === k.id, 'kit', k.id, `<i class="duo" style="background:linear-gradient(90deg,${k.top} 50%,${k.topB} 50%)"></i><span>${k.name}${u ? '' : `<small>${need(k)}</small>`}</span>${u ? nw('kit:' + k.id) : icon('lock')}`, u ? '' : 'lock', !u); }).join('')}</div></div>
        <div class="grp"><h3>ראש</h3><div class="opts">${HEADS.map((k) => { const u = unlocked(s, k); return opt(l.head === k.id, 'head', k.id, `<span>${k.name}${u ? '' : `<small>${need(k)}</small>`}</span>${u ? nw('head:' + k.id) : icon('lock')}`, u ? '' : 'lock', !u); }).join('')}</div></div>
        ${Object.entries(SLOTS).map(([slot, name]) => { const cur = equipOf(s, slot); return `<div class="grp"><h3>${name}</h3><div class="opts">${EQUIP.filter((e) => e.slot === slot).map((e) => { const u = unlocked(s, e); return opt(cur.id === e.id, 'eq', e.id, `<i class="duo" style="background:linear-gradient(90deg,${e.c[0]} 50%,${e.c[1]} 50%)"></i><span>${e.name}<small>${u ? e.d : need(e)}</small></span>${u ? nw('eq:' + e.id) : icon('lock')}`, u ? '' : 'lock', !u); }).join('')}</div></div>`; }).join('')}`;
      sh.scrollTop = top;
    };
    draw();
    d.addEventListener('click', (e) => {
      if (e.target.closest('[data-x]')) return back();
      const b = e.target.closest('[data-k]');
      if (!b || b.getAttribute('aria-disabled')) return null;
      const { k, v } = b.dataset;
      if (k === 'eq') {
        const it = EQUIP.find((q) => q.id === v);
        s.d.gear[it.slot] = v;
      } else {
        const l = lookOf(s);
        l[k] = k === 'skin' || k === 'hairC' ? +v : v;
        s.d.gear.look = l;
        g.dress(g.kind);
      }
      s.touch();
      draw();
      $(`[data-k="${k}"][data-v="${v}"]`, sh)?.focus({ preventScroll: true });
      return null;
    });
  }

  achievements() {
    const s = this.g.save;
    const all = allItems();
    const got = all.filter((i) => unlocked(s, i)).length;
    const d = this._open('dim', `
      <div class="sheet wide">
        <div class="head"><h2>הישגים</h2><button class="btn small" data-x data-focus data-snd="back">סגירה</button></div>
        <p>נקודות מדליה: <b>${s.medalCount} מתוך 36</b>. פריטים פתוחים: <b>${got} מתוך ${all.length}</b>. שיא טורניר: <b>${s.d.tour.best ? nf(s.d.tour.best) : 'עוד אין'}</b>.</p>
        ${s.ok ? '' : '<p class="tip">הדפדפן חוסם שמירה, ולכן ההתקדמות תימחק כשתסגרו את הדף.</p>'}
        <div class="grid" style="margin-top:14px">${ORDER.map((id) => { const q = SPORTS[id]; const b = s.d.best[id]; const m = s.d.medals[id] ?? 0; return `<div class="ach">${icon(q.icon)}<div><strong>${q.name}</strong><small>${b != null ? `שיא: ${q.fmt(b)}` : 'עוד לא שיחקתם'}</small><small>${m < 3 ? `ל${MEDAL_NAMES[m + 1]}: ${q.fmt(q.medals[m])}` : 'כל המדליות הושגו'}</small></div><i class="disc d${m}" style="margin-inline-start:auto;width:28px;height:28px" title="${MEDAL_NAMES[m] || 'אין מדליה'}"></i></div>`; }).join('')}</div>
      </div>`, { back: () => this.menu() });
    $('[data-x]', d).addEventListener('click', () => this.menu());
  }

  settings(back) {
    const g = this.g;
    const o = g.save.d.opt;
    const d = this._open('dim', '<div class="sheet"></div>', { back });
    const sh = $('.sheet', d);
    let arm = false;
    const draw = () => {
      const seg = (k, list) => `<div class="seg" role="group">${list.map(([v, n]) => `<button data-k="${k}" data-v="${v}" aria-pressed="${String(o[k]) === String(v)}">${n}</button>`).join('')}</div>`;
      const rng = (k, n, a = 0, b = 1) => `<label for="r-${k}">${n}</label><input type="range" id="r-${k}" data-r="${k}" min="${a}" max="${b}" step="0.05" value="${o[k]}">`;
      sh.innerHTML = `
        <div class="head"><h2>הגדרות</h2><button class="btn small" data-x data-focus data-snd="back">סגירה</button></div>
        <div class="set">
          <span class="lb">איכות גרפיקה</span>${seg('quality', [['auto', 'אוטומטית'], ['low', 'נמוכה'], ['medium', 'בינונית'], ['high', 'גבוהה']])}
          ${rng('master', 'עוצמת קול')}${rng('sfx', 'אפקטים')}${rng('music', 'מנגינות')}
          ${rng('sens', 'רגישות עכבר ומגע', 0.3, 2.5)}
          <span class="lb">היפוך ציר אנכי</span>${seg('invertY', [[false, 'רגיל'], [true, 'הפוך']])}
          <span class="lb">רעידת מצלמה</span>${seg('shake', [[true, 'פועלת'], [false, 'כבויה']])}
        </div>
        <div class="foot"><button class="btn small" data-reset>${arm ? 'ללחוץ שוב כדי למחוק הכול' : 'איפוס התקדמות'}</button></div>`;
    };
    draw();
    d.addEventListener('input', (e) => {
      const k = e.target.dataset.r;
      if (!k) return;
      o[k] = +e.target.value;
      g.applyOptions();
      g.save.touch();
    });
    d.addEventListener('click', (e) => {
      if (e.target.closest('[data-x]')) return back();
      const b = e.target.closest('[data-k]');
      if (b) {
        const { k, v } = b.dataset;
        o[k] = v === 'true' ? true : v === 'false' ? false : v;
        g.applyOptions();
        g.save.touch();
        draw();
      }
      if (e.target.closest('[data-reset]')) {
        if (arm) {
          g.save.reset();
          g.dress(g.kind);
          arm = false;
          draw();
          $('[data-reset]', sh).textContent = 'ההתקדמות נמחקה';
        } else {
          arm = true;
          draw();
        }
      }
      return null;
    });
  }

  // ---- טורניר ----
  tourIntro(t, go) {
    const d = this._open('dim', `
      <div class="sheet">
        <div class="head"><h2>טורניר</h2>${icon('cup', 'big')}</div>
        <p>חמישה ענפים ברצף, ניסיון אחד לכל ענף. כל תוצאה שווה עד 1,000 נקודות.</p>
        <ol class="tlist">${t.list.map((id) => `<li>${icon(SPORTS[id].icon)}<strong>${SPORTS[id].name}</strong></li>`).join('')}</ol>
        ${this.g.save.d.tour.best ? `<p>השיא שלכם: <b>${nf(this.g.save.d.tour.best)}</b></p>` : ''}
        <div class="foot"><button class="btn main" data-focus data-a="go">מתחילים</button><button class="btn" data-a="x">חזרה</button></div>
      </div>`, { back: () => this.g.toMenu() });
    $('[data-a=go]', d).addEventListener('click', go);
    $('[data-a=x]', d).addEventListener('click', () => this.g.toMenu());
  }
  tourEnd(t, total, rec) {
    const g = this.g;
    const d = this._open('dim', `
      <div class="sheet">
        <div class="head"><h2>סיכום הטורניר</h2>${icon('cup', 'big')}</div>
        <div class="score num">${nf(total)}</div><p>נקודות מתוך 5,000${rec ? '' : `. השיא שלכם: ${nf(g.save.d.tour.best)}`}</p>
        ${rec ? '<p style="margin-top:10px"><span class="flagline">שיא טורניר חדש</span></p>' : ''}
        <ol class="tlist">${t.results.map((r) => `<li>${icon(SPORTS[r.id].icon)}<strong>${SPORTS[r.id].name}</strong><div class="bar"><i style="width:${r.points / 10}%"></i></div><span class="num" style="margin:0">${nf(r.points)}</span></li>`).join('')}</ol>
        <div class="foot"><button class="btn main" data-focus data-a="again">טורניר חדש</button><button class="btn" data-a="x">תפריט ראשי</button></div>
      </div>`, { back: () => g.toMenu() });
    $('[data-a=again]', d).addEventListener('click', () => g.startTour());
    $('[data-a=x]', d).addEventListener('click', () => g.toMenu());
  }

  frame() {}
}
