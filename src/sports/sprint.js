// ריצת 100 מטר: מקומות, היכון, ירייה. קצב צעדים מדויק נותן מהירות, והטיית חזה בסוף חוסכת מאיות.
import * as THREE from '../../vendor/three.min.js';
import { RaceSport } from './race.js';
import { Character } from '../human/character.js';
import { Locomotion } from '../human/moves.js';
import { eq } from '../human/rig.js';
import { outfitFor, lookOf, equipOf, SKINS, HAIRC } from '../human/outfits.js';
import { propMats, INK } from '../world/props.js';
import { TRACK, laneZ } from '../world/stadium.js';
import { Builder } from '../core/geo.js';
import { clamp, lerp, smooth, damp, rng } from '../core/math.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const LEN = 100;
const TAUA = 1.3;
const ME = 3; // המסלול של השחקן (מתחיל מאפס)
const PLACES = ['', 'ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שביעי', 'שמיני'];
const RIVAL_COL = [['#17899a', '#f3efe4'], ['#f4b73f', '#0d4a58'], ['#7d3b34', '#f3efe4'], ['#f3efe4', '#e5482d'], ['#2f3a44', '#f4b73f'], ['#4d6b57', '#f3efe4'], ['#8fcbe0', '#0a333e']];

// תנוחות זינוק. k: 0 על הברך, 1 היכון
function blocks(rig, k, t) {
  const br = Math.sin(t * 2.4) * 0.006;
  rig.reset();
  rig.hip.set(0, lerp(-0.4, -0.17, k) + br, lerp(-0.3, -0.14, k));
  rig.rot('hips', lerp(48, 72, k), 0, 0);
  rig.rot('spine', lerp(20, 14, k), 0, 0);
  rig.rot('chest', lerp(8, 6, k), 0, 0);
  rig.torso();
  rig.rot('neck', lerp(-6, 4, k), 0, 0);
  rig.rot('head', lerp(-8, 2, k), 0, 0);
  rig.leg('L', V(0.1, 0.2, -0.2), eq(lerp(46, 40, k), 0, 0), V(0.12, -0.1, 1));
  rig.leg('R', V(-0.1, 0.22, -0.52), eq(lerp(78, 58, k), 0, 0), V(-0.12, -0.7, 1));
  rig.arm('L', V(0.27, 0.1, lerp(0.36, 0.38, k)), V(0.5, 0.1, -0.7), rig.handQ('L', V(0.35, -0.8, 0.4), V(-0.2, -0.3, -0.8)));
  rig.arm('R', V(-0.27, 0.1, lerp(0.36, 0.38, k)), V(-0.5, 0.1, -0.7), rig.handQ('R', V(-0.35, -0.8, 0.4), V(0.2, -0.3, -0.8)));
  rig.fingers('L', 8, 12);
  rig.fingers('R', 8, 12);
}

export default class Sprint extends RaceSport {
  touchMode = ['pads', { act: 'bolt', boost: false, labels: ['שמאל', 'ימין'] }];
  get debugKeys() {
    return ['x', 'v', 'st', 'q', 'time', 'place'];
  }
  get q() {
    return this.r?.q;
  }

  async setup() {
    const g = this.g;
    this.eq = equipOf(g.save, 'race');
    const look = lookOf(g.save);
    const { outfit, colors } = outfitFor('sprint', look);
    this.pl.setColors({ ...colors, shoe: this.eq.c[0], number: ME + 1 });
    g.kind = 'sprint';
    const low = this.e.q.detail < 0.6;
    // יריבים
    const r = rng(17);
    const lanes = low ? [1, 2, 4, 5, 6] : [0, 1, 2, 4, 5, 6, 7];
    this.rivals = lanes.map((lane, i) => {
      const body = i % 2 ? 'B' : 'A';
      const c = RIVAL_COL[i % RIVAL_COL.length];
      const of = outfitFor('sprint', { body, skin: r.int(0, SKINS.length - 1), hair: body === 'B' ? 'pony' : 'short', hairC: r.int(0, HAIRC.length - 1), kit: 'island', head: 'none' });
      const ch = new Character(this.e, { lod: low ? 2.6 : 2.0, colors: { ...of.colors, top: c[0], topB: c[1], bottom: c[0], shoe: c[1], number: lane + 1, numberDark: false } });
      ch.ready = ch.dress(of.outfit);
      this.group.add(ch.group);
      this.extra.push(ch);
      return { ch, lane, loco: new Locomotion() };
    });
    await Promise.all([this.pl.dress(outfit), ...this.rivals.map((q) => q.ch.ready)]);
    // בלוקי זינוק
    const b = new Builder();
    for (let i = 0; i < TRACK.n; i++) {
      b.at([TRACK.start, 0.015, laneZ(i)], Math.PI / 2);
      b.box('metal', 0.05, 0.04, 0.8, [0, 0.025, -0.42], 0, '#c9ccce', 0.006);
      for (const [sx, z] of [[0.1, -0.28], [-0.1, -0.6]]) {
        b.box('paint', 0.11, 0.17, 0.025, [sx, 0.1, z - 0.05], [-0.75, 0, 0], INK.signal, 0.006);
        b.box('metal', 0.06, 0.03, 0.12, [sx * 0.5, 0.05, z - 0.06], 0, '#8b9296', 0.004);
      }
    }
    this.blk = this.add(b.build(propMats(this.e)));
    this.loco = new Locomotion();
    this.focus = V();
  }

  reset() {
    this.phase = 'ready';
    this.state = 'marks';
    this.t0 = 0;
    this.falseN = 0;
    this.zone.screen.show('100 מטר', 'על הקו', 'sprint');
    this.line();
  }
  // חזרה לקו הזינוק
  line() {
    this.state = 'marks';
    this.wait = 2.6;
    this.clock = 0;
    this.x = 0;
    this.v = 0;
    this.vTop = 0;
    this.place = 1;
    this.run = false;
    this.react = null;
    this.fin = null;
    this.dip = 0;
    this.dipT = 0;
    this.stum = 0;
    this.nudge = false;
    this.initRhythm({ first: 'R' });
    this.initStamina();
    const r = Math.random;
    this.rivals.forEach((q, i) => {
      // רמות שונות: מאיטי עד מהיר מאוד
      q.goal = 10.25 + (i / this.rivals.length) * 1.9 + r() * 0.35;
      q.x = 0;
      q.v = 0;
      q.react = 0.13 + r() * 0.12;
      q.fin = null;
      q.vm = LEN / (q.goal - q.react - TAUA * 0.985);
      q.ph = r();
      q.w = r() * 9;
    });
    // ערבוב סדר המסלולים
    const gl = this.rivals.map((q) => [q.goal, q.vm]).sort(() => r() - 0.5);
    this.rivals.forEach((q, i) => ([q.goal, q.vm] = gl[i]));
    this.pl.blend(0.25);
    this.pose(0.016);
  }
  begin() {
    this.phase = 'play';
    this.toast('על הקו', '');
    this.hudAll();
    this.au.whistle();
  }
  hudAll() {
    this.hud.main(this.clock.toFixed(2), 'שניות');
    this.hud.target('sprint', this.clock);
    this.hud.side(this.state === 'run' || this.state === 'over' ? `${this.place}/${this.rivals.length + 1}` : 'מסלול 4', 'מקום');
  }

  update(dt) {
    const i = this.in;
    if (this.state === 'marks') {
      this.wait -= dt;
      if (this.wait <= 0) {
        this.state = 'set';
        this.wait = 1.25 + Math.random() * 1.15;
        this.toast('היכון', '');
        this.pl.blend(0.35);
        for (const q of this.rivals) q.ch.blend(0.3 + Math.random() * 0.15);
        this.crowdLow = true;
      }
    } else if (this.state === 'set') {
      this.wait -= dt;
      if (i.pressed('jump')) this.falseStart();
      else if (this.wait <= 0) {
        this.state = 'run';
        this.crowdLow = false;
        this.au.gun();
        this.toast('צא!', '', 'gold');
        this.zone.cheer(0.8);
        this.fx.burst(9, { p: [TRACK.start - 3, 2.3, TRACK.r - 1.6], v: [0, 0.8, 0], size: 0.18, grow: 3, life: 1.3, alpha: 0.4, kind: 0, color: '#ffffff' }, 0.5, 0.5);
        this.zone.screen.show('100 מטר', 'המרוץ יצא לדרך', 'sprint');
      }
    } else if (this.state === 'false') {
      this.wait -= dt;
      if (this.wait <= 0) {
        if (this.falseN >= 2) {
          this.finish(null, [['פסילה', 'שני זינוקים מוקדמים']]);
          this.state = 'out';
        } else {
          this.toast('חוזרים לקו', 'זינוק מוקדם נוסף יפסול');
          this.line();
        }
      }
    }
    if (this.state === 'run' || this.state === 'over') this.race(dt);
    if (this.state === 'over' && !this.done) {
      this.wait -= dt;
      if (this.wait <= 0) this.results();
    }
    this.pose(dt);
    this.crowdNoise(this.crowdLow ? 0.05 : this.state === 'run' ? lerp(0.3, 0.75, smooth(20, 95, this.x)) : 0.2, dt);
    if (this.state === 'run' && this.x > 50) this.zone.cheer(lerp(0.4, 1, smooth(50, 100, this.x)));
  }
  falseStart() {
    this.falseN++;
    this.state = 'false';
    this.wait = 1.9;
    this.au.gun();
    this.toast('זינוק מוקדם', this.falseN >= 2 ? 'פסילה' : 'מחכים לירייה', 'bad');
    this.au.aww(0.5);
  }

  race(dt) {
    const i = this.in;
    const live = this.fin == null;
    this.clock += dt;
    if (live) {
      if (!this.run) {
        const go = i.pressed('jump') || i.pressed('left') || i.pressed('right');
        if (go) {
          this.run = true;
          this.react = this.clock;
          this.v = 2.4 + 1.3 * smooth(0.4, 0.13, this.react);
          this.pl.blend(0.16);
          this.r.ph = 0.05;
          this.au.push();
          if (this.react < 0.24) this.hud.pop('זינוק מצוין', 0.5, 0.5, INK.sun);
        }
      } else {
        const f = lerp(2.9, 4.15, smooth(1.5, 10, this.v));
        const ev = this.stepRhythm(dt, f, true);
        if (ev?.k === 'wrong') {
          this.stum = 1;
          this.v *= 0.94;
        }
        const n = Math.floor(this.r.n + this.r.ph + 0.5);
        if (n !== this.sn) {
          this.sn = n;
          this.au.step('hard', 5.5, n % 2 ? 1 : -1);
        }
        this.stum = damp(this.stum, 0, 4, dt);
        // כוח: תזמון טוב, פחות עייפות
        const tired = smooth(0.3, 0, this.st);
        const vm = lerp(7.3, 11.5, this.r.q) * (1 - tired * 0.09) * (1 - this.dipK() * 0.03);
        this.v += ((vm - this.v) / TAUA) * dt;
        this.vTop = Math.max(this.vTop, this.v);
        this.drain(dt, lerp(0.05, 0.1, smooth(5, 11, this.v)) * lerp(1.35, 0.9, this.r.q) / (this.eq.stamina ?? 1));
        this.x += this.v * dt;
        // הטיית חזה
        if (i.pressed('jump') && this.x > 60 && !this.dipT) this.dipT = 0.0001;
        if (this.dipT) {
          this.dipT += dt;
          if (this.dipT > 0.75) this.v -= 2.4 * dt;
        }
        const reach = 0.12 + 0.3 * this.dipK();
        if (this.x + reach >= LEN) {
          const over = (this.x + reach - LEN) / this.v;
          this.fin = this.clock - clamp(over, 0, dt + 0.05);
          this.done1();
        }
      }
    } else {
      // בלימה אחרי הקו
      this.v = Math.max(1.4, this.v - (this.v > 6 ? 3.2 : 2.1) * dt);
      this.x += this.v * dt;
      this.r.ph += dt * lerp(1.8, 3.8, smooth(2, 9, this.v));
      if (this.r.ph >= 1) this._next();
    }
    for (const q of this.rivals) {
      if (this.clock < q.react) continue;
      if (q.v === 0) {
        q.v = 3.2;
        q.ch.blend(0.16);
      }
      const vm = q.fin == null ? q.vm * (1 + 0.012 * Math.sin(this.clock * 1.7 + q.w)) : 1.5;
      if (q.fin == null) q.v += ((vm - q.v) / TAUA) * dt;
      else q.v = Math.max(1.3, q.v - (q.v > 6 ? 3 : 2) * dt);
      q.x += q.v * dt;
      q.ph += dt * lerp(1.5, 2.15, smooth(1.5, 10, q.v)) * (q.v < 2 ? 0.7 : 1);
      if (q.fin == null && q.x + 0.12 >= LEN) q.fin = this.clock - (q.x + 0.12 - LEN) / q.v;
    }
    this.place = 1 + this.rivals.filter((q) => (this.fin != null ? q.fin != null && q.fin < this.fin : q.x > this.x)).length;
    if (live) {
      this.hudAll();
      this.hud.race(clamp(this.x / LEN), this.rivals.map((q) => clamp(q.x / LEN)));
      this.showRhythm(this.run && this.fin == null);
      if (!this.run && this.clock > 0.6 && !this.nudge) {
        this.nudge = true;
        this.toast('צא!', this.say('לחצו רווח', 'לחצו על הכפתור'), 'gold');
      }
    }
    this.e.post.fx.speed = damp(this.e.post.fx.speed, smooth(7, 12, this.v) * 0.42, 3, dt);
  }
  dipK() {
    return this.dipT ? smooth(0, 0.16, this.dipT) * smooth(1.0, 0.6, this.dipT) : 0;
  }
  done1() {
    this.state = 'over';
    this.showRhythm(false);
    this.hud.main(this.fin.toFixed(2), 'שניות');
    const p = this.place;
    this.toast(this.fin.toFixed(2), `מקום ${PLACES[p]}`, p <= 3 ? 'gold' : '');
    this.zone.screen.show(this.fin.toFixed(2), `מסלול 4, מקום ${PLACES[p]}`, 'sprint', p === 1 ? '#0f5a3c' : '#0a3a47');
    this.zone.cheer(p <= 3 ? 1.2 : 0.7);
    this.au.cheer(p === 1 ? 1 : 0.6);
    this.hud.bar('כוח', null);
    this.wait = 2.4;
  }
  results() {
    this.finish(Math.round(this.fin * 100) / 100, [
      ['מקום', `${PLACES[this.place]} מתוך ${this.rivals.length + 1}`],
      ['זמן תגובה', `${this.react.toFixed(3)} שנ׳`],
      ['מהירות שיא', `${(this.vTop * 3.6).toFixed(1)} קמ״ש`],
      ['דיוק קצב', `${Math.round(this.accuracy * 100)}%`],
    ]);
  }

  // ---- תצוגה ----
  runner(ch, loco, lane, x, v, cyc, dt, { lean = 0, reach = 0, moving = 1, cad = 2 } = {}) {
    // אחרי הקו נסחפים עם העיקול
    const wx = TRACK.start + x;
    ch.group.position.set(wx, 0.015, laneZ(lane));
    ch.group.rotation.set(0, Math.PI / 2, 0);
    loco.update(ch.rig, { speed: v, accel: 0, turn: 0, air: false, vy: 0, dt, ph: cyc, cad, lean, reach, moving });
    ch.rig.rot('head', -lean * 0.35 - 2, 0, 0);
  }
  pose(dt) {
    const me = this.pl;
    const pre = this.state === 'marks' || this.state === 'set' || this.state === 'false' || this.state === 'out' || ((this.state === 'run' || this.state === 'over') && !this.run);
    const kset = this.state === 'marks' ? 0 : 1;
    const drive = (x) => smooth(26, 0.5, x);
    if (pre) {
      me.group.position.set(TRACK.start - 0.42, 0.015, laneZ(ME));
      me.group.rotation.set(0, Math.PI / 2, 0);
      blocks(me.rig, kset, this.t);
    } else {
      const r = this.r;
      const cyc = (r.n + r.ph - 0.5) / 2;
      const d = drive(this.x);
      this.runner(me, this.loco, ME, this.x - 0.42 * smooth(4, 0, this.x), Math.max(this.v, 3), cyc, dt, { lean: d * 36 + this.dipK() * 34 + this.stum * 8 + (this.fin != null ? -4 : 0), reach: -d * 0.2, moving: 1, cad: this.r.f / 2 });
      if (this.dipK() > 0.05) for (const s of ['L', 'R']) me.rig.armFK(s, lerp(20, -58, this.dipK()), 22, 0, 40);
      if (this.fin != null && this.place === 1 && this.v < 8) {
        // חגיגת ניצחון
        const k = smooth(8, 5.5, this.v);
        for (const [s, q] of [['L', 1], ['R', -1]]) me.rig.armFK(s, 30 + 120 * k, 26 + 20 * k, 0, 26 + 8 * Math.sin(this.t * 7 + q));
      }
    }
    for (const q of this.rivals) {
      if (q.v === 0) {
        q.ch.group.position.set(TRACK.start - 0.42, 0.015, laneZ(q.lane));
        q.ch.group.rotation.set(0, Math.PI / 2, 0);
        blocks(q.ch.rig, kset, this.t + q.w);
      } else {
        const d = drive(q.x);
        this.runner(q.ch, q.loco, q.lane, q.x - 0.42 * smooth(4, 0, q.x), Math.max(q.v, 1.3), q.ph, dt, { lean: d * 36, reach: -d * 0.2, cad: lerp(1.5, 2.15, smooth(1.5, 10, q.v)) });
      }
      q.ch.apply(dt);
    }
    this.focus.copy(me.group.position);
  }

  camera(dt) {
    const p = this.pl.group.position;
    const z = laneZ(ME);
    if (this.state === 'marks' || this.state === 'false' || this.state === 'out') {
      this.cam.shot(dt, V(TRACK.start + 2.7, 0.95, z - 2.3), V(TRACK.start - 0.5, 0.62, z + 0.4), { fov: 44, rate: 2.4 });
      return;
    }
    if (this.state === 'set') {
      this.cam.shot(dt, V(p.x - 3.6, 2.5, z - 3.1), V(p.x + 3.6, 0.7, z + 0.5), { fov: 52, rate: 3.2 });
      return;
    }
    const a = V(p.x - lerp(3.7, 4.6, smooth(2, 10, this.v)), lerp(1.75, 2.05, smooth(0, 20, this.x)), z - 1.05);
    const al = V(p.x + 4.2, 1.15, z + 0.1);
    if (this.x > 93) {
      // סיום: מצלמה מלפנים, מעבר לקו
      if (!this.cut) {
        this.cut = true;
        this.cam.ease(0.3);
      }
      const cx = Math.max(TRACK.finish + 6.2, p.x + 4.4);
      this.cam.shot(dt, V(cx, 1.55, z - 1.5), V(p.x, 1.08, z + 0.15), { fov: 40, rate: 30 });
    } else {
      this.cut = false;
      this.cam.shot(dt, a, al, { fov: lerp(52, 63, smooth(3, 11, this.v)), rate: lerp(6, 16, smooth(0, 3, this.clock)) });
    }
  }
  intro(dt) {
    this.t += dt;
    this.pose(dt);
    const z = laneZ(ME);
    this.cam.shot(dt, V(TRACK.start + 3.0, 1.0, z - 2.5), V(TRACK.start - 0.4, 0.7, z + 0.35), { fov: 44, rate: 2 });
  }
}
