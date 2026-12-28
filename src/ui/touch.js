// שליטה במגע: ג'ויסטיק שנפתח מתחת לאצבע, כפתורי פעולה, וגרירה לסיבוב המצלמה.
import { icon } from './icons.js';
import { clamp } from '../core/math.js';

export class Touch {
  constructor(root, input) {
    this.root = root;
    this.in = input;
    this.mode = 'walk';
    root.innerHTML = `
      <div class="area"></div>
      <div class="stick" hidden><i></i></div>
      <button class="tb pad l" type="button" data-a="left" hidden><span></span></button>
      <button class="tb pad r" type="button" data-a="right" hidden><span></span></button>
      <button class="tb boost" type="button" data-a="boost" aria-label="האצה">${icon('bolt')}</button>
      <button class="tb act" type="button" data-a="jump" aria-label="פעולה">${icon('jump')}</button>`;
    this.area = root.querySelector('.area');
    this.stick = root.querySelector('.stick');
    this.nub = this.stick.firstElementChild;
    this.sid = null;
    this.cid = null;
    const A = this.area;
    A.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      input.setTouch(true);
      input.onAny?.('touch');
      const left = e.clientX < innerWidth * 0.46;
      if (left && this.sid === null && this.useStick) {
        this.sid = e.pointerId;
        this.ox = e.clientX;
        this.oy = e.clientY;
        this._place(e.clientX, e.clientY);
      } else if (this.cid === null) {
        this.cid = e.pointerId;
        this.lx = e.clientX;
        this.ly = e.clientY;
      }
      try {
        A.setPointerCapture(e.pointerId);
      } catch {
        // לא כל דפדפן תומך
      }
    });
    A.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.sid) {
        let dx = e.clientX - this.ox;
        let dy = e.clientY - this.oy;
        const l = Math.hypot(dx, dy);
        const m = 50;
        if (l > m * 1.5) {
          // הבסיס נגרר אחרי האצבע
          this.ox += (dx / l) * (l - m * 1.5);
          this.oy += (dy / l) * (l - m * 1.5);
          dx = e.clientX - this.ox;
          dy = e.clientY - this.oy;
          this._place(this.ox, this.oy);
        }
        const k = Math.min(1, m / Math.max(l, 1));
        this.nub.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
        const dz = 0.14;
        const f = (v) => (Math.abs(v) < dz ? 0 : Math.sign(v) * clamp((Math.abs(v) - dz) / (1 - dz)));
        input.stick.x = f(clamp(dx / m, -1, 1));
        input.stick.y = -f(clamp(dy / m, -1, 1));
      } else if (e.pointerId === this.cid) {
        input.look.x += (e.clientX - this.lx) * 0.0052 * input.sens;
        input.look.y += (e.clientY - this.ly) * 0.0044 * input.sens * (input.invertY ? -1 : 1);
        this.lx = e.clientX;
        this.ly = e.clientY;
      }
    });
    const up = (e) => {
      if (e.pointerId === this.sid) {
        this.sid = null;
        input.stick.x = input.stick.y = 0;
        this.stick.hidden = true;
      }
      if (e.pointerId === this.cid) this.cid = null;
    };
    A.addEventListener('pointerup', up);
    A.addEventListener('pointercancel', up);
    for (const b of root.querySelectorAll('.tb')) {
      const a = b.dataset.a;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        input.setTouch(true);
        try {
          b.setPointerCapture(e.pointerId);
        } catch {
          // לא חיוני
        }
        b.classList.add('on');
        input.press(a);
      });
      const off = () => {
        b.classList.remove('on');
        input.release(a);
      };
      b.addEventListener('pointerup', off);
      b.addEventListener('pointercancel', off);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }
  _place(x, y) {
    this.stick.hidden = false;
    this.stick.style.left = `${x}px`;
    this.stick.style.top = `${y}px`;
    this.nub.style.transform = '';
  }
  // mode: walk | stick | pads | aim
  set(mode, { act = 'jump', boost = true, labels = null, stick = true } = {}) {
    this.mode = mode;
    this.useStick = stick && mode !== 'pads';
    this.root.classList.toggle('pads', mode === 'pads');
    for (const [c, i] of [['l', 0], ['r', 1]]) {
      const p = this.root.querySelector(`.pad.${c}`);
      p.hidden = mode !== 'pads';
      p.firstElementChild.textContent = labels?.[i] ?? '';
    }
    this.root.querySelector('.boost').hidden = !boost;
    this.root.querySelector('.act').innerHTML = icon(act);
    this.stick.hidden = true;
  }
  show(on) {
    this.root.hidden = !on;
    if (!on) {
      this.sid = this.cid = null;
      this.in.stick.x = this.in.stick.y = 0;
      this.stick.hidden = true;
      for (const b of this.root.querySelectorAll('.tb.on')) {
        b.classList.remove('on');
        this.in.release(b.dataset.a);
      }
    }
  }
}
