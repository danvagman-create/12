// שחייה: 50 מטר חתירה בבריכה של 25. זינוק, קצב ידיים, נשימות, היפוך בקיר ונגיעה.
import * as THREE from '../../vendor/three.min.js';
import { RaceSport } from './race.js';
import { Swimmer } from './swimmer.js';
import { Character } from '../human/character.js';
import { outfitFor, lookOf, equipOf, SKINS, HAIRC } from '../human/outfits.js';
import { INK } from '../world/props.js';
import { DEG, clamp, damp, lerp, smooth, rng } from '../core/math.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ME = 2; // המסלול של השחקן
const PLACES = ['', 'ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי'];
const CAPS = ['#17899a', '#f4b73f', '#8c2f24', '#2f3a44', '#4d6b57', '#8fcbe0'];
const vOf = (q) => lerp(0.98, 1.8, Math.pow(clamp(q), 0.85));

export default class Swim extends RaceSport {
  touchMode = ['pads', { act: 'swim', boost: true, labels: ['שמאל', 'ימין'] }];
  get debugKeys() {
    return ['state', 'mst', 'x', 'v', 'air', 'q', 'clock', 'place'];
  }
  get q() {
    return this.r?.q;
  }
  get mst() {
    return this.me?.st;
  }
  get x() {
    return this.me?.dist;
  }
  get v() {
    return this.me?.v;
  }

  async setup() {
    const g = this.g;
    const P = (this.P = this.zone.poolBox);
    this.eq = equipOf(g.save, 'race');
    const { outfit, colors } = outfitFor('swim', lookOf(g.save));
    this.pl.setColors({ ...colors, gear: this.eq.c[0] });
    g.kind = 'swim';
    const low = this.e.q.detail < 0.6;
    this.me = new Swimmer(this.pl, ME, P);
    const r = rng(29);
    this.rivals = (low ? [1, 3, 4] : [0, 1, 3, 4, 5]).map((lane, i) => {
      const body = i % 2 ? 'B' : 'A';
      const of = outfitFor('swim', { body, skin: r.int(0, SKINS.length - 1), hair: 'none', hairC: r.int(0, HAIRC.length - 1), kit: 'island', head: 'none' });
      const c = CAPS[i % CAPS.length];
      const ch = new Character(this.e, { lod: low ? 2.6 : 2.0, colors: { ...of.colors, gear: c, bottom: c, top: c, topPattern: 0 } });
      ch.ready = ch.dress(of.outfit);
      this.group.add(ch.group);
      this.extra.push(ch);
      return new Swimmer(ch, lane, P);
    });
    await Promise.all([this.pl.dress(outfit), ...this.rivals.map((q) => q.ch.ready)]);
    this.focus = V(P.x0, 0, this.me.z);
    this.zone.diving = true; // המצלמה רשאית לרדת מתחת למים
  }

  reset() {
    this.phase = 'ready';
    this.state = 'marks';
    this.wait = 2.3;
    this.clock = 0;
    this.air = 1;
    this.early = 0;
    this.react = null;
    this.tq = null;
    this.place = 1;
    this.want = 0;
    this.breaths = 0;
    this.cutT = 0;
    this.vTop = 0;
    this.hintT = 0;
    this.initRhythm({ first: 'L', win: 0.13 });
    this.me.reset();
    const R = Math.random;
    // רמות שונות, בסדר מסלולים אקראי
    const lv = this.rivals.map((_, i) => 0.22 + (0.58 * (i + 0.5)) / this.rivals.length + R() * 0.08).sort(() => R() - 0.5);
    this.rivals.forEach((s, i) => {
      s.reset();
      s.lv = lv[i];
      s.rt = 0.16 + R() * 0.2;
      s.tq = clamp(lv[i] + R() * 0.4);
      s.tdist = lerp(1.15, 1.32, R());
      s.nb = 1 + R() * 2;
      s.w = R() * 9;
    });
    this.zone.pool.clear();
    this.zone.screen.show('50 מטר חתירה', 'על הבלוקים', 'swim');
    this.pose(0.016);
  }
  begin() {
    this.phase = 'play';
    this.au.whistle();
    this.toast('על הבלוקים', '');
    this.hudAll();
  }
  hudAll() {
    this.hud.main(this.clock.toFixed(2), 'שניות');
    this.hud.target('swim', this.clock);
    this.hud.side(this.state === 'race' || this.state === 'over' ? `${this.place}/${this.rivals.length + 1}` : `מסלול ${ME + 1}`, 'מקום');
  }

  update(dt) {
    this.t += dt;
    const i = this.in;
    const all = [this.me, ...this.rivals];
    if (this.phase === 'play') {
      if (this.state === 'marks') {
        this.wait -= dt;
        if (this.wait <= 0) {
          this.state = 'set';
          this.wait = 1.3 + Math.random() * 1.1;
          this.toast('היכון', this.say('רווח לקפיצה כשנשמע הצפצוף', 'כפתור הפעולה לקפיצה כשנשמע הצפצוף'));
        }
      } else if (this.state === 'set') {
        this.wait -= dt;
        if (i.pressed('jump')) {
          this.early = 0.38;
          this.hud.note('מוקדם מדי. מחכים לצפצוף');
        }
        if (this.wait <= 0) {
          this.state = 'race';
          this.au.beep(true);
          this.toast('צא!', '', 'gold');
          this.zone.cheer(0.7);
          this.zone.screen.show('50 מטר חתירה', 'המרוץ יצא לדרך', 'swim');
        }
      }
    }
    for (const s of all) if (s.st === 'block') s.k = damp(s.k, this.state === 'marks' ? 0 : 1, 4.5, dt);
    if (this.state === 'race' || this.state === 'over') this.race(dt);
    if (this.state === 'over' && !this.done) {
      this.wait -= dt;
      if (this.wait <= 0) this.results();
    }
    this.pose(dt);
    this.water(dt);
    this.focus.set(this.me.x, 0, this.me.z);
    this.crowdNoise(this.state === 'set' ? 0.05 : this.state === 'race' ? lerp(0.25, 0.7, smooth(8, 48, this.me.dist)) : 0.16, dt);
  }

  race(dt) {
    const i = this.in;
    const m = this.me;
    const live = m.fin == null;
    this.clock += dt;
    // ---- השחקן ----
    if (live) {
      if (m.st === 'block') {
        this.early -= dt;
        if (this.early <= 0 && (i.pressed('jump') || (this.buf && this.early > -0.05))) {
          this.react = this.clock;
          m.go(smooth(0.55, 0.14, this.react));
          this.au.push();
          if (this.react < 0.26) this.hud.pop('זינוק מצוין', 0.5, 0.5, INK.sun);
        }
        if (this.clock > 0.7 && !this.nudge) {
          this.nudge = true;
          this.toast('צא!', this.say('לחצו רווח', 'לחצו על הכפתור'), 'gold');
        }
      } else if (m.st === 'swim') this.stroke(dt);
      const st = m.st;
      const vt = this.speedNow();
      m.step(dt, vt, this.r.f / 2);
      if (st === 'dive' && m.st === 'glide') this.entry(m, 1);
      if (st === 'turn' && m.st === 'glide') {
        this.au.splash(0.45);
        this.air = Math.max(0, this.air - 0.04);
      }
      if (st === 'glide' && m.st === 'swim') {
        this.r.ph = 0.02;
        this.r.n = 0;
        this.r.next = 'L';
        this.r.hit = false;
        m.cyc = -0.24;
        this.au.splash(0.3);
        if (m.lap === 0) this.toast(this.say('A ו-D לסירוגין', 'שמאל וימין לסירוגין'), 'בקצב הסמן');
      }
      this.vTop = Math.max(this.vTop, m.v);
      this.breathing(dt);
      this.wallLogic();
      this.showRhythm(m.st === 'swim' && !this.near);
      this.hudAll();
      this.hud.race(clamp(m.dist / 50), this.rivals.map((s) => clamp(s.dist / 50)));
    } else m.step(dt, 0);
    // ---- היריבים ----
    for (const s of this.rivals) {
      if (s.st === 'block') {
        if (this.clock > s.rt) s.go(s.lv);
        continue;
      }
      const st = s.st;
      const sway = 0.06 * Math.sin(this.clock * 0.9 + s.w);
      const tired = smooth(16, 40, s.dist) * (1 - s.lv) * 0.16;
      s.step(dt, vOf(s.lv + sway) * (1 - tired) * (1 - s.br * 0.06), lerp(0.7, 0.86, s.lv));
      if (st === 'dive' && s.st === 'glide') this.entry(s, 0.6);
      if (s.st === 'swim') {
        s.nb -= dt;
        const c = ((s.cyc % 1) + 1) % 1;
        if (s.nb < 0 && c < 0.06) s.nb = 2.2 + Math.random() * 1.6;
        s.br = damp(s.br, s.nb > 1.4 && s.nb < 3 && c > 0.05 && c < 0.4 ? 1 : 0, 11, dt);
        if (s.lap === 0 && s.left < s.tdist) s.flip(s.tq);
        else if (s.lap === 1 && s.left < 1.02) s.finish(this.clock);
      } else s.br = damp(s.br, 0, 9, dt);
    }
    this.place = 1 + this.rivals.filter((s) => (m.fin != null ? s.fin != null && s.fin < m.fin : s.fin != null || s.dist > m.dist)).length;
    const deep = smooth(0, 0.35, this.P.y - this.cam.pos.y);
    this.e.post.fx.water = damp(this.e.post.fx.water, deep * 0.35, 10, dt);
  }
  speedNow() {
    const q = this.r.q;
    const low = 1 - 0.3 * smooth(0.28, 0, this.air);
    return vOf(q) * low * (1 - 0.1 * this.me.br);
  }
  stroke(dt) {
    const m = this.me;
    const f = lerp(1.42, 1.72, smooth(1, 1.9, m.v));
    this.near = m.left < (m.lap === 0 ? 3.1 : 2.0);
    const ev = this.stepRhythm(dt, f, !this.near);
    // ליד הקיר התנועות ממשיכות לבד, והשחקן מתזמן את ההיפוך
    m.cyc = damp(m.cyc, (this.r.n + this.r.ph - 0.5) / 2, 16, dt);
    m.cyc -= dt * (f / 2); // הצעד של השחיין מוסיף אותו חזרה
    const n = Math.floor(this.r.n + this.r.ph + 0.5);
    if (n !== this.sn) {
      this.sn = n;
      const L = n % 2 === 1;
      const side = L ? 'L' : 'R';
      this.au.paddle(L ? -m.dir : m.dir, lerp(0.5, 1, this.r.q));
      this.drops(m.hand[side], 5, 0.8);
      // נשימה בצד ימין, כשיד ימין חוזרת מעל המים
      if (L && this.want) {
        this.want = 0;
        this.brT = 0.62;
        this.air = clamp(this.air + 0.46);
        this.breaths++;
      }
    }
    if (ev?.k === 'wrong') m.v *= 0.95;
  }
  breathing(dt) {
    const m = this.me;
    const i = this.in;
    if (i.pressed('boost') && m.st === 'swim' && !this.want && !(this.brT > 0)) this.want = 1;
    this.brT = Math.max(0, (this.brT ?? 0) - dt);
    m.br = damp(m.br, this.brT > 0.08 ? 1 : 0, 12, dt);
    if (m.st !== 'block' && m.st !== 'dive') this.air = clamp(this.air - (dt * lerp(0.072, 0.056, this.r.q)) / (this.eq.stamina ?? 1));
    this.hud.bar('אוויר', this.air, this.air < 0.28 ? '#ff6a4d' : '#7fd3e6');
    if (this.air < 0.3 && this.t > this.hintT && m.st === 'swim' && !this.want) {
      this.hintT = this.t + 4;
      this.hud.note(this.say('Shift לנשימה', 'לחצו על כפתור ההאצה כדי לנשום'));
    }
    this.e.post.fx.fade = Math.max(0, smooth(0.16, 0, this.air) * (0.16 + 0.08 * Math.sin(this.t * 7)));
  }
  wallLogic() {
    const m = this.me;
    if (m.st !== 'swim') {
      if (m.st !== 'turn') this.hud.meter(null);
      return;
    }
    const d = m.left;
    if (m.lap === 0) {
      if (d < 3.1) {
        // הסמן מתקדם אל אזור ההיפוך
        const at = (x) => clamp((3.1 - x) / (3.1 - 0.85));
        this.hud.meter({ v: at(d), lo: at(1.55), hi: at(1.08), label: this.say('רווח להיפוך', 'כפתור הפעולה להיפוך') });
        if (this.in.pressed('jump')) {
          const e = d > 1.55 ? (d - 1.55) / 0.7 : d < 1.08 ? (1.08 - d) / 0.35 : 0;
          const q = clamp(1 - e);
          this.tq = q;
          m.flip(q);
          this.hud.meter(null);
          this.au.splash(0.6);
          this.drops(m.p, 14, 1.6);
          this.hud.pop(q > 0.95 ? 'היפוך מושלם' : q > 0.5 ? 'היפוך טוב' : d > 1.55 ? 'מוקדם מדי' : 'מאוחר מדי', 0.5, 0.34, q > 0.5 ? INK.sun : '#ffb3a3');
        } else if (d < 0.88) {
          this.tq = 0;
          m.touchTurn();
          this.hud.meter(null);
          this.hud.pop('בלי היפוך', 0.5, 0.34, '#ffb3a3');
        }
      }
    } else if (d < 1.02) this.touch();
  }
  touch() {
    const m = this.me;
    const over = (1.02 - m.left) / Math.max(0.5, m.v);
    m.finish(this.clock - clamp(over, 0, 0.05));
    this.state = 'over';
    this.showRhythm(false);
    this.hud.bar('אוויר', null);
    this.hud.meter(null);
    this.place = 1 + this.rivals.filter((s) => s.fin != null && s.fin < m.fin).length;
    this.hud.main(m.fin.toFixed(2), 'שניות');
    this.hudEnd = true;
    const p = this.place;
    this.toast(m.fin.toFixed(2), `מקום ${PLACES[p]}`, p <= 3 ? 'gold' : '');
    this.zone.screen.show(m.fin.toFixed(2), `מסלול ${ME + 1}, מקום ${PLACES[p]}`, 'swim', p === 1 ? '#0f5a3c' : '#0a3a47');
    this.zone.cheer(p <= 3 ? 1.1 : 0.6);
    this.au.splash(0.5);
    this.au.cheer(p === 1 ? 1 : 0.55);
    this.wait = 3.1;
  }
  results() {
    const m = this.me;
    this.finish(Math.round(m.fin * 100) / 100, [
      ['מקום', `${PLACES[this.place]} מתוך ${this.rivals.length + 1}`],
      ['זמן תגובה', `${this.react.toFixed(2)} שנ׳`],
      ['היפוך', this.tq > 0.95 ? 'מושלם' : this.tq > 0.5 ? 'טוב' : 'איטי'],
      ['דיוק קצב', `${Math.round(this.accuracy * 100)}%`],
    ]);
  }

  // ---- מים ----
  drops(p, n, k) {
    this.fx.burst(n, { p: [p.x, this.P.y + 0.02, p.z], v: [0, 1.5 * k, 0], size: 0.02, grow: 0.3, life: 0.5, alpha: 0.75, color: '#eaf8fb', kind: 1, gravity: 9.8, drag: 0.6 }, 0.9 * k, 0.8 * k);
  }
  entry(s, k) {
    this.au.splash(k);
    const x = s.x + s.dir * 0.5;
    const p = [x, this.P.y + 0.05, s.z];
    this.fx.burst(Math.round(34 * k), { p, v: [0.9 * s.dir, 3.4, 0], size: 0.034, grow: 0.4, life: 0.85, alpha: 0.85, color: '#eefafc', kind: 1, gravity: 9.8, drag: 0.5 }, 1.7, 2.2);
    this.fx.burst(Math.round(9 * k), { p, v: [0.4 * s.dir, 1.5, 0], size: 0.24, grow: 2.4, life: 0.7, alpha: 0.4, color: '#e6f6f9', kind: 0, gravity: 5, drag: 2 }, 0.7, 0.8);
    s.foam = 1;
  }
  water(dt) {
    const y = this.P.y;
    for (const s of [this.me, ...this.rivals]) {
      const swim = s.st === 'swim';
      const under = s.st === 'glide' || s.st === 'turn';
      s.foam = damp(s.foam ?? 0, swim ? 0.9 : 0, swim ? 3 : 0.9, dt);
      s.wake = damp(s.wake ?? 0, swim ? clamp(s.v / 1.6) : 0, 2.5, dt);
      this.zone.pool.swimmer(s.lane, s.x, s.dir, s.foam, s.wake);
      s.fx = (s.fx ?? 0) - dt;
      const near = s === this.me ? 1 : 0.4;
      if (swim && s.fx <= 0) {
        s.fx = s === this.me ? 0.035 : 0.11;
        const f = s.feet;
        this.fx.emit({ p: [f.x + (Math.random() - 0.5) * 0.3, y + 0.03, f.z + (Math.random() - 0.5) * 0.3], v: [-s.dir * 0.4, 0.9 + Math.random() * 1.1, (Math.random() - 0.5) * 0.9], size: 0.024, grow: 0.3, life: 0.42, alpha: 0.8 * near + 0.1, color: '#f0fbfd', kind: 1, gravity: 9.8, drag: 0.6 });
        if (Math.random() < 0.35) this.fx.emit({ p: [f.x, y + 0.04, f.z], v: [-s.dir * 0.3, 0.5, 0], size: 0.12, grow: 1.4, life: 0.4, alpha: 0.32, color: '#e6f6f9', kind: 0, gravity: 3, drag: 2 });
      } else if (under && s.fx <= 0 && s === this.me) {
        // בועות
        s.fx = 0.02;
        const q = [s.hand.L, s.hand.R, s.feet][Math.floor(Math.random() * 3)];
        if (q.y < y - 0.1) this.fx.emit({ p: [q.x, q.y, q.z], v: [s.v * s.dir * 0.3 + (Math.random() - 0.5) * 0.4, 0.25, (Math.random() - 0.5) * 0.4], size: 0.014 + Math.random() * 0.016, grow: 0.5, life: 0.7, alpha: 0.6, color: '#dff6fa', kind: 2, gravity: -1.6, drag: 2.2, floor: null });
      }
    }
    this.au.loop('water', clamp(this.me.v / 2) * 0.5 * (this.me.st === 'swim' || this.me.st === 'glide' ? 1 : 0), 0.9 + this.me.v * 0.12);
  }

  pose(dt) {
    const m = this.me;
    const joy = this.place <= 3 ? 1 : 0;
    m.pose(dt, { joy });
    for (const s of this.rivals) s.pose(dt, { joy: 0 });
  }

  // ---- מצלמה ----
  fit(v, half) {
    const a = this.e.camera.aspect || 1.7;
    return Math.max(v, (2 * Math.atan(Math.tan(half * DEG) / a)) / DEG);
  }
  camera(dt) {
    const m = this.me;
    const { P } = this;
    const y = P.y;
    const mode = m.st === 'block' ? 'block' : m.st === 'dive' ? 'dive' : m.st === 'turn' || (m.st === 'glide' && m.lap > 0 && m.t < 0.42) ? 'turn' : m.st === 'glide' && !(m.first && m.t < 0.12) && m.y < y - 0.3 ? 'under' : m.st === 'done' ? 'end' : 'swim';
    // חיתוך מצלמה רק אל ההיפוך וממנו, ובסיום
    if ((mode === 'turn') !== (this.cm === 'turn') || (mode === 'end' && this.cm !== 'end')) this.cam.snap();
    this.cm = mode;
    const d = m.dir;
    if (mode === 'block') this.cam.shot(dt, V(P.x0 - 4.1, 2.35, m.z + 1.55), V(P.x0 + 2.4, 0.55, m.z - 0.25), { fov: this.fit(50, 20), rate: 3 });
    else if (mode === 'dive') this.cam.shot(dt, V(m.x - 3.5, 1.9, m.z + 1.5), V(m.x + 1.2, 0.5, m.z), { fov: this.fit(52, 20), rate: 5 });
    else if (mode === 'under') this.cam.shot(dt, V(m.x - d * 2.9, y - 0.5, m.z + 0.95), V(m.x + d * 1.2, y - 0.42, m.z), { fov: this.fit(56, 22), rate: 7 });
    else if (mode === 'turn') {
      const w = P.x1;
      this.cam.shot(dt, V(w - 3.5, y - 0.72, m.z + 0.98), V(w - 1.0, y - 0.4, m.z - 0.1), { fov: this.fit(50, 25), rate: 5 });
    } else if (mode === 'end') this.cam.shot(dt, V(P.x0 + 3.0, 0.78, m.z + 1.15), V(P.x0 + 0.5, 0.12, m.z), { fov: this.fit(42, 20), rate: 2.5 });
    else this.cam.shot(dt, V(m.x - d * 3.35, 1.12, m.z + 1.05), V(m.x + d * 1.5, -0.1, m.z + 0.05), { fov: this.fit(50, 21), rate: 6 });
  }
  intro(dt) {
    this.t += dt;
    for (const s of [this.me, ...this.rivals]) s.time += dt;
    this.pose(dt);
    const m = this.me;
    const a = Math.sin(this.t * 0.2) * 0.4;
    this.cam.shot(dt, V(this.P.x0 + 2.6, 1.5, m.z + 2.0 + a), V(this.P.x0 - 0.5, 1.5, m.z + 0.3), { fov: 42, rate: 2 });
  }
  dispose() {
    this.zone.pool.clear();
    this.zone.diving = false;
    this.zone.screen.idle();
    super.dispose();
  }
}
