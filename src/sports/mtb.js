// אופני הרים: ירידה בשביל היער נגד השעון. בלימה, קווי רכיבה, קירות משופעים, קפיצות וסיבולת.
import { BikeSport, V } from './bike.js';
import { UP } from './motion.js';
import { outfitFor, lookOf, equipOf } from '../human/outfits.js';
import { TR, FEATS, TW, trailAt, mountH } from '../world/slopes.js';
import { fmtTime, clamp, damp, lerp, smooth, sign, wrapAngle } from '../core/math.js';

const START = 5;
const FROM = 9; // שער הזינוק
const END = TR.len - 16;
const LAP = END - FROM;

export default class Mtb extends BikeSport {
  kind = 'mtb';
  touchMode = ['stick', { act: 'jump', boost: 'bolt' }];
  spec = { maxTurn: 2.4, minR: 2.8, latG: 10.2, crr: 0.028, cd: 0.0088, grip: 11.5, steerRate: 7.5, pivot: 1.2 };
  get debugKeys() {
    return ['state', 's', 'off', 'spd', 'time', 'st', 'falls', 'last'];
  }
  get spd() {
    return this.m.speed;
  }
  height(x, z) {
    return mountH(x, z);
  }

  async setup() {
    const g = this.g;
    this.eq = equipOf(g.save, 'bike');
    const { outfit, colors } = outfitFor('mtb', lookOf(g.save));
    this.pl.setColors(colors);
    await this.pl.dress(outfit);
    g.kind = 'mtb';
    this.initBike(this.eq.c, { eps: 0.42, stick: 1.1 });
    this.tr = { s: 0, o: 0, d: 0, y: 0, k: 0, i: 0 };
  }
  at(s) {
    const u = clamp(s / TR.st, 0, TR.n - 1.001);
    const i = Math.floor(u);
    const a = TR.pts[i];
    const b = TR.pts[i + 1];
    return { x: lerp(a.x, b.x, u - i), z: lerp(a.z, b.z, u - i), yaw: Math.atan2(b.x - a.x, b.z - a.z), k: TR.k[i] };
  }
  reset() {
    this.phase = 'ready';
    this.state = 'ride';
    this.time = this.falls = this.over = this.top = this.air = 0;
    this.bail = 0;
    this.rag.on = false;
    this.st = 1;
    this.tired = false;
    this.charge = 0;
    this.lost = 0;
    this.last = '';
    this.off = 0;
    this.split = 0;
    this.s = this.best = START;
    this.resetBike();
    const a = this.at(START);
    this.m.place(a.x, a.z, a.yaw, 0);
    this.safe = { x: a.x, z: a.z, yaw: a.yaw };
    this.vyy = 0;
    this.zone.tracks?.clear();
    this.pl.group.quaternion.identity();
    this.poseRide(0.016, { c: 0.25 });
  }
  begin() {
    this.phase = 'count';
    this.board();
    this.countdown(3, 0.4);
  }
  board() {
    this.hud.main(fmtTime(this.time, 1), 'זמן');
    this.hud.target('mtb', this.time);
    this.hud.race(clamp((this.s - FROM) / LAP), []);
    this.hud.speed(this.m.speed * 3.6);
    this.hud.bar('כוח', this.st, this.tired ? '#ff6a4d' : null);
  }

  update(dt) {
    if (this.phase === 'count' && this.tickCountdown(dt)) this.phase = 'play';
    const play = this.phase === 'play' && !this.over;
    if (play) this.time += dt;
    if (!this.crashStep(dt)) {
      this.controls(dt, play);
      this.substeps(dt, (h) => this.phys(h));
      if (!this.bail) {
        this.follow(dt, play);
        this.pose(dt);
      }
    }
    this.top = Math.max(this.top, this.m.speed);
    this.board();
    this.bikeSound(this.off > TW ? 1.25 : 1);
    this.e.post.fx.speed = damp(this.e.post.fx.speed, smooth(9, 17, this.m.speed) * 0.27, 4, dt);
    if (play && !this.bail && this.s > END) {
      this.over = 0.001;
      this.toast('סיום', `${fmtTime(this.time)} ${this.time < 60 ? 'שניות' : ''}`, 'gold');
      this.au.cheer(0.7);
    }
    if (this.over && !this.done) {
      this.over += dt;
      if (this.over > 2.2) this.finish(this.time, [['מהירות שיא', `${(this.top * 3.6).toFixed(0)} קמ״ש`], ['מהירות ממוצעת', `${((LAP / this.time) * 3.6).toFixed(0)} קמ״ש`], ['זמן באוויר', `${this.air.toFixed(1)} שנ׳`], ['נפילות', this.falls]]);
    }
  }

  // מיקום על השביל, קיצורי דרך ונקודות ביניים
  follow(dt, play) {
    const t = trailAt(this.m.p.x, this.m.p.z, this.tr);
    const near = t && t.d < 7.5 && Math.abs(t.s - this.s) < 14;
    if (near) {
      this.s = t.s;
      this.off = t.d;
      this.lost = Math.max(0, this.lost - dt * 2);
      if (t.d < 2 && !this.m.air) this.best = Math.max(this.best, t.s);
    } else this.lost += dt;
    if (!play) return;
    if (this.lost > 1.3) {
      this.lost = 0;
      this.toast('מחוץ למסלול', 'חוזרים אל השביל', 'bad');
      this.au.bad();
      this.setSafe(this.best);
      super.respawn();
      this.state = 'ride';
      this.s = this.best;
      return;
    }
    const k = Math.floor(((this.s - FROM) / LAP) * 3);
    if (k > this.split && k < 3) {
      this.split = k;
      this.hud.note?.(`${k === 1 ? 'שליש' : 'שני שלישים'} מהדרך: ${fmtTime(this.time, 1)}`);
      this.au.good(k + 1);
    }
  }
  setSafe(s) {
    const a = this.at(clamp(s, START, END - 6));
    this.safe = { x: a.x, z: a.z, yaw: a.yaw };
  }

  controls(dt, play) {
    const i = this.in;
    const mv = play ? i.move : { x: 0, y: this.over ? -1 : 0 };
    this.mv = mv;
    this.go = mv.y > 0.3 && !this.over;
    const run = this.go && i.held('boost') && !this.tired && this.state === 'ride';
    this.run = run;
    this.st = clamp(this.st + (run ? -0.2 : this.go ? 0.055 : 0.13) * dt * (run ? 1 : this.eq.stamina ?? 1));
    if (this.st <= 0) this.tired = true;
    else if (this.st > 0.28) this.tired = false;
    if (this.state !== 'ride') {
      this.charge = 0;
      return;
    }
    if (play && i.held('jump')) this.charge = Math.min(0.5, this.charge + dt);
    else if (this.charge > 0) {
      if (this.m.speed > 1.5) {
        this.m.v.addScaledVector(V().copy(UP).lerp(this.m.n, 0.5).normalize(), lerp(1.7, 2.9, clamp(this.charge / 0.35)));
        this.m.leave();
        this.takeoff(true);
        this.au.ollie();
        this.cr.kick(-2.5);
      }
      this.charge = 0;
    }
  }
  takeoff(pop) {
    this.state = 'air';
    this.liftOff(pop, 1);
    this.pl.blend(0.12);
  }

  // אחיזה צידית: קיר משופע מחזיק, מחוץ לשביל מחליקים
  turning(h) {
    const m = this.m;
    const s = this.spec;
    const left = V().crossVectors(UP, m.f).normalize();
    const bank = clamp(m.n.dot(left), -0.7, 0.7); // חיובי: המשטח נוטה שמאלה
    const st = this.mv.x;
    const b = bank * -sign(st) * (Math.abs(st) > 0.1 ? 1 : 0);
    const lg = s.latG * (this.off > 2.2 ? 0.72 : 1) * (this.brk ? 0.8 : 1);
    s.latG_ = Math.max(4, lg + 15 * b);
    const v = Math.abs(m.vf);
    this.steer = damp(this.steer, st, s.steerRate, h);
    const k = Math.min(1 / s.minR, s.latG_ / Math.max(0.5, v * v));
    return clamp(this.steer * (v * k + s.pivot * clamp(1 - v / 1.4)), -s.maxTurn, s.maxTurn);
  }
  kicker() {
    const s = this.s;
    return FEATS.jumps.some((j) => s > j.s - 1.5 && s < j.s + 1.5) || FEATS.drops.some((j) => s > j.s - 1 && s < j.s + 1.2);
  }
  roller() {
    const s = this.s;
    return FEATS.rolls.some((j) => s > j.s && s < j.s + j.n * j.l);
  }
  phys(h) {
    const m = this.m;
    if (this.phase === 'ready' || this.phase === 'count') {
      m.v.set(0, 0, 0);
      return true;
    }
    if (this.state === 'ride') {
      const rough = smooth(TW + 0.6, 4, this.off);
      const [r0, r1] = FEATS.rocks;
      const rock = this.s > r0 && this.s < r1 ? 1 : 0;
      this.brk = this.mv.y < -0.3;
      const turn = -this.turning(h);
      // הרוכב סופג את הגבשושיות ברגליים. רק מקפצות ודרופים מעיפים לאוויר
      m.stick = this.kicker() ? 0.75 : this.roller() ? 2.2 : 5;
      this.yr = turn;
      const drv = this.drive(this.go, this.run, { top: 10.4 * (this.eq.speed ?? 1), stop: 13.2 * (this.eq.speed ?? 1), a: 2.9, b: 4.6 });
      const ev = m.ground(h, { crr: this.spec.crr + rough * 0.13 + rock * 0.02, cd: this.spec.cd / (this.eq.speed ?? 1), grip: Math.max(5, (this.spec.latG_ ?? 9) + 1.6), turn, drive: drv, brake: this.brk ? (this.over ? 7 : 6.8) : 0 });
      if (rock || rough > 0.3) {
        this.jolt = (this.jolt ?? 0) + h * m.speed;
        if (this.jolt > 0.55) {
          this.jolt = 0;
          this.sus.kick((0.35 + Math.random() * 0.4) * (rock ? 1 : 0.6));
        }
      }
      if (ev === 'air') {
        if (m.speed < 3.2) {
          m.air = false;
          return true;
        }
        if (this.charge > 0.1) {
          m.v.y += 1.3 * clamp(this.charge / 0.3);
          this.charge = 0;
        }
        this.takeoff(false);
      }
      if (ev === 'wall' && m.impact > 4) return this.fall('התנגשות');
      if (m.vf < -0.5) {
        m.f.negate();
        m.v.multiplyScalar(0.4);
      }
      if (m.impact > 0.9) this.sus.kick(clamp(m.impact * 0.12, 0, 0.5));
    } else {
      this.air += h;
      const ev = this.soar(h, { spin: this.mv.x * 0.16, flip: 0 });
      if (ev === 'land') return this.land();
      if (ev === 'wall') return this.fall('התנגשות');
    }
    const t = this.hitTree(0.26);
    if (t) {
      const l = Math.hypot(t[0], t[1]) || 1;
      const into = -(m.v.x * t[0] + m.v.z * t[1]) / l;
      if (into > 3.4) return this.fall('עץ');
      if (into > 0) {
        m.v.x += (t[0] / l) * into * 1.3;
        m.v.z += (t[1] / l) * into * 1.3;
      }
      m.p.x += (t[0] / l) * 0.02;
      m.p.z += (t[1] / l) * 0.02;
    }
    return true;
  }
  land() {
    const m = this.m;
    const a = Math.abs(m.align());
    const imp = m.impact;
    this.last = `${this.s.toFixed(0)} T${m.airT.toFixed(2)} i${imp.toFixed(1)} v${m.speed.toFixed(1)}`;
    this.state = 'ride';
    if (m.speed > 4 && a > 0.85) return this.fall('נחיתה עקומה');
    if (imp > 11) return this.fall('נחיתה קשה מדי');
    if (m.airT > 0.12) {
      this.cr.kick(1 + imp * 0.65);
      this.sus.kick(clamp(imp * 0.28, 0, 2.4));
      this.au.thud?.(clamp(imp / 13, 0.05, 0.7));
      this.cam.shake(0.007 * imp, 0.2);
      this.puff(clamp(imp / 9, 0.1, 1));
      if (imp > 7.5) m.v.multiplyScalar(0.93);
    }
    if (m.airT > 0.75) this.hud.pop(`${m.airT.toFixed(1)} שנ׳ באוויר`, 0.5, 0.62, '#ffd15c');
    this.pl.blend(0.12);
    return true;
  }
  puff(k) {
    const m = this.m;
    const snow = this.off > 3;
    this.fx.burst(Math.round(6 + 12 * k), { p: [m.p.x, m.p.y + 0.05, m.p.z], v: [m.v.x * 0.35, 0.5, m.v.z * 0.35], size: 0.16, grow: 4, life: 0.9, alpha: 0.2, color: snow ? [0.9, 0.93, 0.97] : [0.42, 0.35, 0.28], kind: 0, gravity: 0.8, drag: 2 }, 1.5 * k + 0.3, 0.8);
  }
  dust(k) {
    this.puff(k);
  }
  fall(why) {
    this.falls++;
    this.crash(why, { vel: this.m.v.clone().multiplyScalar(why === 'עץ' || why === 'התנגשות' ? 0.35 : 0.8), time: 2 });
    return false;
  }
  onCrash(v) {
    super.onCrash(v);
    this.state = 'ride';
    this.setSafe(this.best - 5);
  }
  respawn() {
    super.respawn();
    this.m.v.copy(this.m.f).multiplyScalar(4.5);
    this.state = 'ride';
    this.lost = 0;
    this.s = clamp(this.best - 5, START, END);
  }

  pose(dt) {
    const m = this.m;
    const air = this.state === 'air';
    const up = air ? smooth(0, 0.25, m.airT) * smooth(0.02, 0.3, this.pred?.t ?? 0) : 0;
    const steep = clamp(-m.f.y * 1.5, 0, 0.5);
    const c = air ? 0.26 + 0.34 * up : this.charge > 0 ? 0.4 + 0.45 * clamp(this.charge / 0.35) : this.pedal ? 0.16 : 0.36 + 0.22 * smooth(5, 13, m.speed) + (this.brk ? 0.08 : 0);
    this.poseRide(dt, { c, hz: -(this.brk ? 0.09 : 0) - steep * 0.14 - 0.04 * up, under: 0.3, elbow: 1.15 });
    if (!air && m.speed > 2) {
      const skid = clamp((Math.abs(m.slip) - 0.5) / 2);
      if (this.off < 3) this.dirt(dt, 0.12 * smooth(3, 10, m.speed) + (this.brk ? 0.5 : 0) + skid * 0.7, [0.42, 0.35, 0.28]);
      else this.dirt(dt, 0.7, [0.9, 0.93, 0.97]);
      if (this.brk && m.speed > 3) this.au.every('brake', 260) && this.au.brake();
      this.zone.tracks?.line('w', m.p.x - m.f.x * 0.3, m.p.z - m.f.z * 0.3, 0.035, 0.7);
    } else this.zone.tracks?.lift('w');
  }
  camera(dt) {
    const m = this.m;
    const crash = this.bail > 0;
    const t = crash ? V().copy(this.rag.pel).setY(this.rag.pel.y - 0.5) : m.p;
    // המצלמה מסתכלת אל המשך השביל, כך שרואים את הפנייה לפני שמגיעים אליה
    const v = m.speed;
    let yaw = v > 1 ? Math.atan2(m.v.x, m.v.z) : m.yaw;
    if (this.off < 6 && !crash) {
      const a = this.at(this.s + 5 + v * 0.55);
      yaw += wrapAngle(Math.atan2(a.x - m.p.x, a.z - m.p.z) - yaw) * 0.55;
    }
    if (crash) yaw = this.cyaw ?? yaw;
    this.cyaw = yaw;
    const fall = clamp(-m.v.y / Math.max(4, v), -0.4, 0.6);
    this.vyy = damp(this.vyy, fall, 2.4, dt);
    this.cam.chase(dt, t, {
      yaw, dist: crash ? 4.6 : 3.75, height: 0.28, lookUp: 1.12, lookAhead: crash ? 0 : 1.7, speed: v, stretch: 0.05, fov: 60, fovK: 17, stiff: crash ? 1.5 : 3.6,
      pitch: crash ? 0.5 : 0.2 + this.vyy * 0.62, followY: 11, roll: crash ? 0 : clamp(this.yr * v * 0.0065, -0.075, 0.075), input: this.in, clear: 0.7,
    });
  }
  intro(dt) {
    this.t += dt;
    this.poseRide(dt, { c: 0.22 });
    const p = this.m.p;
    const a = this.m.yaw + 0.8 + Math.sin(this.t * 0.2) * 0.1;
    this.cam.shot(dt, V(p.x + Math.sin(a) * 3.9, p.y + 1.25, p.z + Math.cos(a) * 3.9), V(p.x, p.y + 0.9, p.z), { fov: 46, rate: 2 });
  }
}
