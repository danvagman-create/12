// קלט אחיד: מקלדת, עכבר ומגע. המקלדת נקראת לפי מיקום המקש, ולכן עובדת גם בפריסה עברית.
import { clamp } from './math.js';

const MAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'jump', ShiftLeft: 'boost', ShiftRight: 'boost', KeyE: 'use', Enter: 'use', KeyM: 'map', KeyR: 'restart', Escape: 'pause', KeyP: 'pause', KeyC: 'camera',
};

export class Input {
  constructor(el) {
    this.el = el;
    this.keys = {}; // מצב נוכחי לפי פעולה
    this.now = {}; // נלחץ בפריים הזה
    this.up = {}; // שוחרר בפריים הזה
    this.look = { x: 0, y: 0 };
    this.stick = { x: 0, y: 0, on: false };
    this.touch = false;
    this.locked = false;
    this.refused = 0;
    this.enabled = true;
    this.sens = 1;
    this.invertY = false;
    this.dragging = false;
    this.onAny = null;
    this.lastDevice = 'kb';
    this._q = [];
    this._bind();
  }

  _bind() {
    addEventListener('keydown', (e) => {
      if (e.target?.tagName === 'INPUT' && e.target.type !== 'range') return;
      const a = MAP[e.code];
      if (!a) return;
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (e.code === 'Enter' && document.activeElement?.tagName === 'BUTTON') return;
      this.lastDevice = 'kb';
      if (e.repeat) return;
      this.press(a);
    });
    addEventListener('keyup', (e) => {
      const a = MAP[e.code];
      if (a) this.release(a);
    });
    addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => document.hidden && this.clear());

    const el = this.el;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      this.lastDevice = 'kb';
      if (e.button === 0) {
        this.dragging = true;
        this.press('fire');
        if (this.wantLock && !this.locked) this.lock(true);
      }
      if (e.button === 2) this.press('alt');
    });
    addEventListener('pointerup', (e) => {
      if (e.pointerType === 'touch') return;
      if (e.button === 0) {
        this.dragging = false;
        this.release('fire');
      }
      if (e.button === 2) this.release('alt');
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || !this.enabled) return;
      if (this.locked || this.dragging) {
        // סינון קפיצות חריגות שדפדפנים מדווחים לפעמים בנעילת עכבר
        if (Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) {
          this.look.x += e.movementX * 0.0024 * this.sens;
          this.look.y += e.movementY * 0.0021 * this.sens * (this.invertY ? -1 : 1);
        }
      }
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockerror', () => this._refuse());
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === el;
      if (this.locked) this.refused = 0;
      if (was && !this.locked && this.wantLock) this.onUnlock?.();
    });
    addEventListener('touchstart', () => this.setTouch(true), { passive: true, once: false });
  }

  setTouch(v) {
    this.lastDevice = v ? 'touch' : 'kb';
    if (this.touch === v) return;
    this.touch = v;
    document.documentElement.classList.toggle('touch', v);
    this.onTouchChange?.(v);
  }

  // דפדפן יכול לסרב כשאין לחיצה טרייה (למשל אחרי טעינה). מנסים שוב בלחיצה הבאה,
  // ורק אחרי כמה סירובים ללחיצות אמיתיות מוותרים: אז גוררים עם הכפתור כדי להסתכל
  lock(click = false) {
    if (this.touch || this.locked || this.noLock) return;
    this._click = click;
    try {
      this.el.requestPointerLock?.()?.catch?.(() => {}); // הסירוב מגיע גם באירוע pointerlockerror
    } catch {
      this._refuse();
    }
  }
  _refuse() {
    if (this._click && ++this.refused >= 3) this.noLock = true;
    this._click = false;
  }
  unlock() {
    if (document.pointerLockElement) document.exitPointerLock?.();
  }

  press(a) {
    if (!this.keys[a]) this._q.push([a, 1]);
    this.keys[a] = true;
    this.onAny?.(a);
  }
  release(a) {
    if (this.keys[a]) this._q.push([a, 0]);
    this.keys[a] = false;
  }
  clear() {
    for (const k in this.keys) this.release(k);
    this.dragging = false;
    this.stick.x = this.stick.y = 0;
  }

  // נקרא פעם אחת בתחילת כל פריים
  begin() {
    this.now = {};
    this.up = {};
    for (const [a, d] of this._q) (d ? this.now : this.up)[a] = true;
    this._q.length = 0;
  }
  end() {
    this.look.x = this.look.y = 0;
  }

  held(a) {
    return this.enabled && !!this.keys[a];
  }
  pressed(a) {
    return this.enabled && !!this.now[a];
  }
  released(a) {
    return this.enabled && !!this.up[a];
  }
  // פעולה ראשית: רווח, לחיצת עכבר או כפתור המגע
  get actHeld() {
    return this.held('jump') || this.held('fire');
  }
  get actPressed() {
    return this.pressed('jump') || this.pressed('fire');
  }
  get actReleased() {
    return (this.released('jump') || this.released('fire')) && !this.actHeld;
  }

  // x ימינה, y קדימה
  get move() {
    if (!this.enabled) return { x: 0, y: 0 };
    let x = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
    let y = (this.keys.up ? 1 : 0) - (this.keys.down ? 1 : 0);
    if (this.stick.x || this.stick.y) {
      x = clamp(x + this.stick.x, -1, 1);
      y = clamp(y + this.stick.y, -1, 1);
    }
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    return { x, y };
  }
}
