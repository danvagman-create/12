// BMX: שלוש ריצות על תלוליות העפר. סיבובים, סלטות וטריקים באוויר, ונחיתה נקייה על הרמפה.
import { BikeSport, V } from './bike.js';
import { Combo, spinName } from './tricks.js';
import { UP } from './motion.js';
import { outfitFor, lookOf, equipOf } from '../human/outfits.js';
import { BX, JUMPS, bmxS } from '../world/skatepark.js';
import { TAU, clamp, damp, lerp, smooth, wrapAngle } from '../core/math.js';

const RUNS = 3;
const YAW = -Math.PI / 2;
const SPIN_PTS = { 180: 220, 360: 600, 540: 1000, 720: 1650, 900: 2300, 1080: 3000 };
const FEET = { L: { p: [0.15, 0.7, 0.03], r: [-14, 8, 0] }, R: { p: [-0.15, 0.74, -0.05], r: [-14, -8, 0] } };
// hold: אפשר להחזיק את הטריק ולצבור נקודות
const TRICKS = {
  whip: { name: 'טייל־וויפ', T: 0.6, pts: 650 }, bar: { name: 'ברספין', T: 0.44, pts: 450 },
  super: { name: 'סופרמן', T: 0.3, pts: 420, hold: 520 }, free: { name: 'בלי ידיים', T: 0.24, pts: 320, hold: 480 },
};

export default class Bmx extends BikeSport {
  kind = 'bmx';
  touchMode = ['stick', { act: 'jump', boost: 'bolt' }];
  spec = { maxTurn: 2.2, minR: 2.4, latG: 7.5, crr: 0.012, cd: 0.0032, grip: 15, steerRate: 7, pivot: 1 };
  get debugKeys() {
    return ['state', 's', 'spd', 'run', 'pts', 'last'];
  }
  get s() {
    return bmxS(this.m.p.x);
  }
  get spd() {
    return this.m.speed;
  }
  get pts() {
    return this.combo.total;
  }
  height(x, z) {
    return this.zone.terrain(x, z);
  }

  async setup() {
    const g = this.g;
    this.eq = equipOf(g.save, 'bike');
    const { outfit, colors } = outfitFor('bmx', lookOf(g.save));
    this.pl.setColors(colors);
    await this.pl.dress(outfit);
    g.kind = 'bmx';
    this.initBike(this.eq.c, { eps: 0.14, stick: 1.2 });
    this.combo = new Combo(this, { wait: 0.75 });
  }
  reset() {
    this.phase = 'ready';
    this.run = 1;
    this.combo.reset();
    this.falls = 0;
    this.big = 0;
    this.last = '';
    this.toStart();
  }
  toStart() {
    this.state = 'ride';
    this.bail = this.over = 0;
    this.rag.on = false;
    this.resetBike();
    this.charge = 0;
    this.trick = null;
    this.popK = 0;
    this.runPts = this.combo.total;
    this.m.place(BX.x0 + 0.4, BX.z, YAW, 0);
    this.safe = { x: BX.x0 + 0.4, z: BX.z, yaw: YAW };
    this.cy = YAW;
    this.pl.group.quaternion.identity();
    this.poseRide(0.016, { c: 0.25 });
  }
  begin() {
    this.phase = 'play';
    this.toast('ריצה 1', this.say('W לדיווש', 'ג׳ויסטיק קדימה לדיווש'));
    this.au.beep(true);
    this.board();
  }
  board() {
    this.hud.main(this.combo.total.toLocaleString('he-IL'), 'נקודות');
    this.hud.side(`${this.run}/${RUNS}`, 'ריצה');
    this.hud.target('bmx', this.combo.total);
    this.hud.race(clamp(this.s / 148), []);
  }

  update(dt) {
    const play = this.phase === 'play' && !this.over;
    if (this.crashStep(dt)) this.combo.update(dt, false);
    else {
      this.controls(dt, play);
      this.substeps(dt, (h) => this.phys(h));
      if (!this.bail) this.pose(dt);
      this.combo.update(dt, this.state === 'air');
    }
    this.board();
    this.bikeSound(1);
    this.e.post.fx.speed = damp(this.e.post.fx.speed, smooth(8, 13, this.m.speed) * 0.35, 4, 1 / 60);
    if (this.phase !== 'play') return;
    if (!this.over && !this.bail && this.s > 146 && this.state === 'ride') {
      this.over = 0.001;
      this.combo.bank();
      const r = this.combo.total - this.runPts;
      this.toast(`ריצה ${this.run}`, `${r.toLocaleString('he-IL')} נקודות`, 'gold');
      this.au.cheer(clamp(0.35 + r / 9000));
    }
    if (this.over && !this.done) {
      this.over += dt;
      const last = this.run >= RUNS;
      if (!last) this.e.post.fx.fade = Math.max(smooth(1.55, 1.85, this.over), 0);
      if (this.over > 1.9) {
        if (last) {
          const c = this.combo;
          const lines = [['הקומבו הטוב ביותר', c.best.toLocaleString('he-IL')]];
          if (c.bestList.length) lines.push(['מה היה בו', c.bestList.slice(0, 5).join(' + ')]);
          lines.push(['האוויר הארוך ביותר', `${this.big.toFixed(1)} שנ׳`], ['נפילות', this.falls]);
          this.finish(c.total, lines);
        } else {
          this.run++;
          this.toStart();
          this.pl.blend(0);
          this.cam.snap();
          this.fadeIn = 1;
          this.toast(`ריצה ${this.run}`, this.run === RUNS ? 'הריצה האחרונה' : this.say('W לדיווש', 'ג׳ויסטיק קדימה לדיווש'));
          this.au.beep(true);
        }
      }
    }
    if (this.fadeIn > 0) {
      this.fadeIn = Math.max(0, this.fadeIn - dt * 3.5);
      this.e.post.fx.fade = this.fadeIn;
    }
  }

  controls(dt, play) {
    const i = this.in;
    const mv = play ? i.move : { x: 0, y: this.over ? -1 : 0 };
    this.mv = mv;
    if (this.state === 'ride') {
      const jump = play && i.held('jump');
      if (jump) this.charge = Math.min(0.5, this.charge + dt);
      else if (this.charge > 0) {
        // שחרור ליד השפה נשמר לרגע הניתוק. במקום אחר: קפיצת ארנב
        const s = this.s;
        const j = JUMPS.find((q) => s > q.lip - 2.4 && s < q.lip + 0.3);
        if (j) this.popK = clamp(1.05 - (j.lip - s) / 2.4) * clamp(this.charge / 0.25);
        else if (this.m.speed > 1.5 && !JUMPS.some((q) => s > q.s0 - 0.5 && s < q.lip)) this.hop();
        this.charge = 0;
      }
      return;
    }
    this.charge = 0;
    const boost = play && i.held('boost');
    if (boost && !this.trick && !this.boostWas && this.m.airT > 0.05) this.startTrick(mv);
    this.boostWas = boost;
    if (this.trick) this.stepTrick(dt, boost);
  }
  hop() {
    const m = this.m;
    m.v.addScaledVector(V().copy(UP).lerp(m.n, 0.4).normalize(), lerp(1.8, 2.9, clamp(this.charge / 0.35)));
    m.leave();
    this.takeoff(false);
    this.au.ollie();
  }
  takeoff(pop) {
    this.state = 'air';
    this.liftOff(pop, this.mv.y);
    this.pl.blend(0.1);
    this.boostWas = this.in.held('boost');
    this.popK = 0;
  }
  startTrick(mv) {
    const k = Math.abs(mv.x) > 0.5 ? 'bar' : mv.y > 0.5 ? 'super' : mv.y < -0.5 ? 'free' : 'whip';
    this.trick = { ...TRICKS[k], k, t: 0, out: 0, dir: mv.x < 0 ? 1 : -1 };
    this.au.push?.();
  }
  stepTrick(dt, held) {
    const t = this.trick;
    t.t += dt;
    if (t.hold) {
      if (t.t > t.T && !t.named) {
        t.named = 1;
        this.combo.add(t.name, t.pts);
      }
      if (t.t > t.T && held && !t.out) this.combo.hold(t.hold * dt);
      else if (t.t > t.T) t.out += dt;
      t.v = smooth(0, t.T, t.t) * (1 - smooth(0, 0.2, t.out));
      if (t.out > 0.2) this.trick = null;
      return;
    }
    const u = t.t / t.T;
    if (u >= 1) {
      this.combo.add(t.name, t.pts);
      this.whip = this.barspin = 0;
      this.trick = null;
      return;
    }
    const e = u * u * (3 - 2 * u);
    if (t.k === 'whip') this.whip = TAU * e * t.dir;
    else this.barspin = TAU * e * t.dir;
    t.v = smooth(0, 0.16, u) * smooth(1, 0.84, u);
  }

  phys(h) {
    const m = this.m;
    const mv = this.mv;
    const w = m.p.z - BX.z;
    const lim = BX.hw - 0.5;
    if (this.state === 'ride') {
      if (this.phase !== 'play') {
        m.v.set(0, 0, 0);
        return true;
      }
      const go = mv.y > 0.3 && !this.over;
      const drv = this.drive(go, this.in.held('boost'), { top: 12.2, stop: 13.4, a: 3.3, b: 4.3 });
      let turn = -this.turnRate(mv.x * 0.8, h);
      // יישור עדין לאורך המסלול ודחיפה פנימה מהשוליים
      const e = wrapAngle(YAW - m.yaw);
      if (Math.abs(mv.x) < 0.2) turn += clamp(e * 1.6, -1, 1);
      if (Math.abs(w) > lim) turn += clamp(e * 3 + Math.sign(w) * -1.4, -2, 2) * clamp(m.speed / 4);
      this.yr = turn;
      const ev = m.ground(h, { crr: this.spec.crr, cd: this.spec.cd / (this.eq.speed ?? 1), grip: this.spec.grip, turn, drive: drv, brake: mv.y < -0.3 ? (this.over ? 9 : 5.5) : 0 });
      if (ev === 'air') {
        if (m.speed < 2.5) {
          m.air = false;
          return true;
        }
        const s = this.s;
        const j = JUMPS.find((q) => s > q.lip - 1 && s < q.lip + 1.5);
        if (j) {
          const k = Math.max(this.popK, this.charge > 0.12 ? 0.25 : 0);
          m.v.y += 1.35 * k;
          this.takeoff(k > 0.3);
          if (k > 0.72) this.combo.add('פופ מושלם', 110, { mult: 0.5 });
          this.charge = 0;
        } else this.takeoff(false);
      }
      if (ev === 'wall' && m.impact > 3) return this.fall('התנגשות');
      if (m.vf < -0.3) {
        m.f.negate();
        m.v.multiplyScalar(0.5);
      }
      return true;
    }
    // אוויר
    const t = this.trick;
    if (Math.abs(w) > lim * 0.7) m.v.z -= Math.sign(w) * 3 * h;
    const ev = this.soar(h, { spin: t ? 0 : mv.x, flip: t ? 0 : this.flipKey(mv.y), rate: 7.4, flipRate: 6.6 });
    if (ev === 'land') return this.land();
    if (ev === 'wall') return this.fall('קצר מדי');
    return true;
  }

  land() {
    const m = this.m;
    const a = m.align();
    const fakie = Math.abs(a) > Math.PI / 2;
    const off = fakie ? Math.PI - Math.abs(a) : Math.abs(a);
    const imp = m.impact;
    this.big = Math.max(this.big, m.airT);
    this.last = `${this.s.toFixed(1)} T${m.airT.toFixed(2)} i${imp.toFixed(1)} v${m.speed.toFixed(1)}`;
    const t = this.trick;
    if (t && (t.hold ? (t.v ?? 0) > 0.45 : t.t / t.T < 0.84)) return this.fall('הטריק לא הושלם');
    if (t && !t.hold) this.combo.add(t.name, t.pts * 0.8);
    this.trick = null;
    this.whip = this.barspin = 0;
    if (this.flipOff > 0.95) return this.fall('הסלטה לא הושלמה');
    if (m.speed > 2 && off > 0.8) return this.fall('נחיתה עקומה');
    if (imp > 10.5) return this.fall('נחיתה קשה מדי');
    const n = this.flips;
    if (n) this.combo.add(`${n > 1 ? 'סלטה כפולה' : 'סלטה'} ${this.flipA > 0 ? 'קדימה' : 'אחורה'}`, (this.flipA > 0 ? 850 : 750) * n * (1 + 0.45 * (n - 1)));
    const sp = spinName(m.spin);
    if (sp) this.combo.add(sp, SPIN_PTS[sp] ?? 3600);
    if (this.combo.open && off < 0.2 && imp < 6.6 && this.flipOff < 0.3) this.combo.add('נחיתה חלקה', 140);
    else if (!this.combo.open && m.airT > 0.6) this.combo.add('קפיצה', 80);
    if (off > 0.45 || this.flipOff > 0.5) {
      this.combo.base *= 0.65;
      m.v.multiplyScalar(0.8);
      this.toast('כמעט נפילה', 'ישרו את האופניים לפני הנחיתה');
    }
    const d = V().copy(m.v).addScaledVector(m.n, -m.v.dot(m.n));
    if (d.lengthSq() > 0.3) {
      m.f.copy(d.normalize());
      if (fakie) m.v.multiplyScalar(0.82);
    }
    this.state = 'ride';
    this.spinV = this.flipV = this.flipA = 0;
    this.cr.kick(2.6 + imp * 0.75);
    this.au.thud?.(clamp(imp / 14, 0.1, 0.7));
    this.cam.shake(0.009 * imp, 0.22);
    this.dust(clamp(imp / 9, 0.2, 1));
    this.pl.blend(fakie ? 0.35 : 0.12);
    return true;
  }
  dust(k) {
    const m = this.m;
    this.fx.burst(Math.round(8 + 14 * k), { p: [m.p.x, m.p.y + 0.05, m.p.z], v: [m.v.x * 0.35, 0.4, m.v.z * 0.35], size: 0.16, grow: 4, life: 0.9, alpha: 0.2, color: [0.5, 0.4, 0.3], kind: 0, gravity: 0.8, drag: 2 }, 1.6 * k + 0.3, 0.7);
  }
  fall(why) {
    this.combo.fail();
    this.falls++;
    this.trick = null;
    this.crash(why, { vel: this.m.v.clone().multiplyScalar(why === 'קצר מדי' ? 0.45 : 0.75), time: 2 });
    return false;
  }
  onCrash(v) {
    super.onCrash(v);
    this.state = 'ride';
    // חוזרים לקטע הישר הבא
    const s = this.s;
    let at = 14.6;
    for (const j of JUMPS) if (s > j.lip + 0.5) at = j.end + 0.6;
    this.safe = { x: BX.x0 - at, z: BX.z, yaw: YAW };
  }
  respawn() {
    super.respawn();
    this.m.v.copy(this.m.f).multiplyScalar(9);
    this.state = 'ride';
    this.trick = null;
    this.whip = this.barspin = 0;
  }

  pose(dt) {
    const m = this.m;
    const air = this.state === 'air';
    const t = this.trick;
    const up = air ? smooth(0, 0.3, m.airT) * smooth(0.02, 0.34, this.pred?.t ?? 0) : 0;
    const fl = Math.abs(this.flipV) > 1.5 ? 0.25 : 0;
    const c = air ? 0.32 + 0.42 * up + fl : this.charge > 0 ? 0.35 + 0.5 * clamp(this.charge / 0.35) : this.pedal ? 0.16 : 0.32 + 0.2 * smooth(3, 10, m.speed);
    const k = t?.v ?? 0;
    this.poseRide(dt, {
      c, barAir: 0, elbow: 0.9, tw: clamp(this.spinV * 5, -24, 24),
      feet: t && (t.k === 'whip' || t.k === 'super') ? (t.k === 'whip' ? { k, ...FEET } : { k, L: { p: [0.14, 1.16, -1.36], r: [78, 0, 0] }, R: { p: [-0.14, 1.26, -1.32], r: [78, 0, 0] } }) : null,
      hands: t && (t.k === 'bar' || t.k === 'free') ? (t.k === 'bar' ? { k, L: [0.4, 1.3, 0.22], R: [-0.4, 1.3, 0.22] } : { k, L: [0.74, 1.55, -0.12], R: [-0.74, 1.55, -0.12] }) : null,
      body: t?.k === 'super' ? { k, y: 1.24, z: -0.46, pitch: 84 } : t?.k === 'free' ? { k: k * 0.7, y: 1.02, z: -0.2, pitch: 14 } : null,
      hz: air ? -0.05 * up : 0,
    });
    if (!air && m.speed > 2) this.dirt(dt, 0.12 + (this.mv.y < -0.3 ? 0.5 : 0));
  }
  camera(dt) {
    const m = this.m;
    const t = this.bail > 0 ? V().copy(this.rag.pel).setY(this.rag.pel.y - 0.5) : m.p;
    const air = this.state === 'air' && !this.bail;
    const hi = air ? smooth(0, 2.5, m.p.y - this.height(m.p.x, m.p.z)) : 0;
    this.hi = damp(this.hi ?? 0, hi, 3, dt);
    const vy = damp(this.vyy ?? 0, clamp(-m.v.y / Math.max(4, m.speed), -0.5, 0.6), 2.5, dt);
    this.vyy = vy;
    this.cam.chase(dt, t, {
      yaw: YAW + 0.34, dist: this.bail > 0 ? 4.8 : 4.1 + this.hi * 0.5, height: 0.25, lookUp: 1.15 + this.hi * 0.25, lookAhead: this.bail > 0 ? 0 : 1.2, speed: m.speed, stretch: 0.05, fov: 57, fovK: 12, stiff: 3,
      pitch: this.bail > 0 ? 0.5 : 0.17 + vy * 0.42, followY: 9, roll: 0, input: this.in, clear: 0.6,
    });
  }
  intro(dt) {
    this.t += dt;
    this.poseRide(dt, { c: 0.22 });
    const p = this.m.p;
    const a = YAW + 0.95 + Math.sin(this.t * 0.2) * 0.1;
    this.cam.shot(dt, V(p.x + Math.sin(a) * 3.7, p.y + 1.15, p.z + Math.cos(a) * 3.7), V(p.x, p.y + 0.85, p.z), { fov: 46, rate: 2 });
  }
}

