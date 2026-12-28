// סנובורד: ירידה בפארק השלג. חריתה, קפיצות עם סיבובים וסלטות, תפיסות, מעקות ומכשולים.
import * as THREE from '../../vendor/three.min.js';
import { GlideSport, V } from './glide.js';
import { Combo, spinName } from './tricks.js';
import { UP } from './motion.js';
import { ride } from '../human/poses.js';
import { outfitFor, lookOf, equipOf } from '../human/outfits.js';
import { propMats } from '../world/props.js';
import { PB, RUN, RAILS_B, BLOCKS, zOf, mountH } from '../world/slopes.js';
import { Builder, loftGeo } from '../core/geo.js';
import { G, DEG, clamp, lerp, smooth, damp, wrapAngle, fmtTime } from '../core/math.js';

const END = 585;
const SPIN_PTS = { 180: 180, 360: 480, 540: 900, 720: 1450, 900: 2100, 1080: 2900, 1260: 3800, 1440: 4800 };
const GRABS = {
  n: { name: 'אינדי', g: { x: -0.14, z: 0.02, front: false } }, l: { name: 'מלון', g: { x: 0.14, z: 0.02, front: true } }, r: { name: 'סטיילפיש', g: { x: 0.14, z: -0.05, front: false } },
  u: { name: 'נוזגראב', g: { x: 0, z: 0.7, front: true } }, d: { name: 'טיילגראב', g: { x: 0, z: -0.7, front: false } },
};

export function snowboardMesh(engine, [c1, c2]) {
  const b = new Builder();
  const L = 1.54;
  const n = 34;
  const rings = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const z = (t - 0.5) * L;
    const a = Math.abs(z);
    const e = Math.max(0, a - 0.56);
    const y = e * e * 2.5 + e * 0.12;
    const cap = Math.min(1, (L / 2 - a) / 0.15);
    const w = (0.124 + 0.026 * Math.min(1, (a / 0.6) ** 2)) * Math.sqrt(Math.max(0.002, 1 - (1 - cap) * (1 - cap)));
    rings.push([[-w, y + 0.012, z], [w, y + 0.012, z], [w, y + 0.002, z], [w * 0.97, y, z], [-w * 0.97, y, z], [-w, y + 0.002, z]].reverse());
  }
  const A = new THREE.Color(c1);
  const B2 = new THREE.Color(c2);
  const D = new THREE.Color('#22282c');
  b.add('paint', loftGeo(rings, { capStart: true, capEnd: true, smooth: false }), null, null, (x, y, z) => {
    const e = Math.max(0, Math.abs(z) - 0.56);
    if (y < e * e * 2.5 + e * 0.12 + 0.006) return D;
    const s = z * 0.9 + x * 1.3;
    return Math.abs(z) > 0.6 ? B2 : (s > -0.12 && s < 0.02) || (s > 0.08 && s < 0.13) ? B2 : A;
  });
  // כריכות
  for (const [z, ry] of [[0.27, -72], [-0.27, -98]]) {
    const r = ry * DEG;
    b.at([0, 0.012, z], r + Math.PI);
    b.box('matte', 0.13, 0.022, 0.27, [0, 0.012, 0], 0, '#1c2124', 0.008);
    b.box('matte', 0.115, 0.2, 0.025, [0, 0.12, -0.135], [-0.16, 0, 0], '#1c2124', 0.012);
    b.box('matte', 0.16, 0.05, 0.03, [0, 0.045, -0.11], 0, c2, 0.01);
    for (const s of [-1, 1]) b.box('matte', 0.02, 0.05, 0.12, [s * 0.07, 0.04, -0.03], 0, '#1c2124', 0.006);
  }
  b.at([0, 0, 0]);
  return b.build(propMats(engine));
}

export default class Snowboard extends GlideSport {
  touchMode = ['stick', { act: 'jump' }];
  spec = { minR: 5.2, latG: 12.5, grip: 11.5, edge: 5.2, crr: 0.042, cd: 0.0078, tuck: 0.0052, scrub: 6.5 };
  get debugKeys() {
    return ['state', 'dd', 'spd', 'uu', 'pts', 'last'];
  }
  get dd() {
    return this.d;
  }
  get uu() {
    return this.m.p.x - PB.x;
  }
  get spd() {
    return this.m.speed;
  }
  get pts() {
    return this.combo.total;
  }

  async setup() {
    const g = this.g;
    this.eq = equipOf(g.save, 'snow');
    const { outfit, colors } = outfitFor('snow', lookOf(g.save));
    this.pl.setColors(colors);
    await this.pl.dress(outfit);
    g.kind = 'snow';
    this.board = this.add(new THREE.Group());
    this.board.add(snowboardMesh(this.e, this.eq.c));
    this.initGlide();
    this.combo = new Combo(this, { wait: 1.1 });
    this.spec = { ...this.spec, cd: this.spec.cd / (this.eq.speed ?? 1), tuck: this.spec.tuck / (this.eq.speed ?? 1) };
  }
  reset() {
    this.phase = 'ready';
    this.state = 'ride';
    this.time = 0;
    this.combo.reset();
    this.bail = 0;
    this.rag.on = false;
    this.side = 1;
    this.over = 0;
    this.grab = null;
    this.rail = null;
    this.landT = 9;
    this.popT = 9;
    this.cleared = new Set();
    this.falls = 0;
    this.top = 0;
    this.m.place(PB.x, RUN.z0 - 3, 0, 0);
    this.safe = { x: PB.x, z: RUN.z0 - 3, yaw: 0 };
    this.edge = this.skid = this.charge = this.flipA = this.flipV = this.spinV = 0;
    this.zone.tracks?.clear();
    this.pose(0.016);
  }
  begin() {
    this.phase = 'play';
    this.toast('קדימה', this.say('W להאצה', 'ג׳ויסטיק קדימה להאצה'));
    this.au.beep(true);
    this.board1();
  }
  board1() {
    this.hud.main(this.combo.total.toLocaleString('he-IL'), 'נקודות');
    this.hud.side(fmtTime(this.time, 1), 'זמן');
    this.hud.target('snowboard', this.combo.total);
    this.hud.race(clamp(this.d / END), []);
  }

  update(dt) {
    const play = this.phase === 'play' && !this.over;
    if (play && this.d > 1) this.time += dt;
    if (this.crashStep(dt)) this.combo.update(dt, false);
    else {
      this.controls(dt, play);
      this.substeps(dt, (h) => this.phys(h));
      if (!this.bail) {
        this.pose(dt);
        if (this.state === 'ride') {
          this.spray(dt, { len: 1.1 });
          this.trace();
        } else this.zone.tracks.lift('b');
      }
      this.combo.update(dt, this.state !== 'ride');
    }
    this.top = Math.max(this.top, this.m.speed);
    this.board1();
    this.glideSound();
    this.au.loop('grind', this.state === 'rail' ? 0.4 : 0, 0.6);
    if (!this.over && this.d > END && this.state === 'ride' && !this.bail) this.end();
    if (this.over && !this.done) {
      this.over += dt;
      if (this.over > 2.4) this.results();
    }
  }
  end() {
    this.over = 0.001;
    this.combo.bank();
    this.bonus = Math.max(0, Math.round((62 - this.time) * 25));
    this.raw = this.combo.total;
    this.combo.total += this.bonus;
    this.toast('סיום', this.bonus ? `+${this.bonus} על הזמן` : '', 'gold');
    this.au.cheer(0.8);
  }
  results() {
    const c = this.combo;
    const lines = [['הקומבו הטוב ביותר', c.best.toLocaleString('he-IL')]];
    if (c.bestList.length) lines.push(['מה היה בו', c.bestList.slice(0, 5).join(' + ')]);
    lines.push(['זמן', `${fmtTime(this.time)} שנ׳, +${this.bonus} נקודות`], ['מהירות שיא', `${(this.top * 3.6).toFixed(0)} קמ״ש`], ['נפילות', this.falls]);
    this.finish(c.total, lines);
  }

  controls(dt, play) {
    const i = this.in;
    const mv = play ? i.move : { x: 0, y: 0 };
    this.mv = mv;
    this.popT += dt;
    this.landT += dt;
    const jump = play && i.held('jump');
    if (this.state === 'ride') {
      if (jump) this.charge = Math.min(0.5, this.charge + dt);
      if (play && i.released('jump') && this.charge > 0) this.ollie();
      if (!jump) this.charge = 0;
    } else if (this.state === 'air') {
      this.charge = 0;
      if (i.held('boost') && play) {
        if (!this.grab && this.m.airT > 0.12) {
          const k = Math.abs(mv.y) > 0.5 ? (mv.y > 0 ? 'u' : 'd') : Math.abs(mv.x) > 0.5 ? (mv.x > 0 ? 'r' : 'l') : 'n';
          this.grab = { ...GRABS[k], t: 0 };
          this.combo.add(this.grab.name, 150);
          this.pl.blend(0.18);
        }
        if (this.grab) {
          this.grab.t += dt;
          this.combo.hold(330 * dt);
        }
      } else if (this.grab) {
        this.grab = null;
        this.pl.blend(0.18);
      }
    } else if (this.state === 'rail' && play && i.pressed('jump')) this.railExit(true);
  }
  ollie() {
    const m = this.m;
    const k = clamp(this.charge / 0.38);
    m.v.addScaledVector(V().copy(UP).lerp(m.n, 0.5).normalize(), lerp(1.7, 3.5, k) * (this.eq.pop ?? 1));
    m.leave();
    this.takeoff(true);
    this.au.ollie();
  }
  takeoff(pop) {
    this.state = 'air';
    this.popT = pop ? 0 : 9;
    this.grab = null;
    this.charge = 0;
    this.liftOff(pop, this.mv?.y ?? 0);
  }

  phys(h) {
    const m = this.m;
    const mv = this.mv;
    if (this.state === 'ride') {
      const u = m.p.x - PB.x;
      const off = smooth(PB.hw - 0.5, PB.hw + 2.5, Math.abs(u));
      const stop = this.over ? 1 : 0;
      const ev = this.slide(h, { steer: mv.x, tuck: mv.y > 0.3 ? 1 : 0, brake: Math.max(stop, mv.y < -0.3 ? 1 : 0), push: mv.y > 0.3 && this.phase === 'play' ? 1 : 0, soft: off * 0.7 });
      if (this.phase !== 'play') m.v.multiplyScalar(0.9);
      if (ev === 'air') {
        if (m.v.y < 0 && m.p.y - mountH(m.p.x + m.v.x * 0.12, m.p.z + m.v.z * 0.12) < 0.16 && m.speed < 6) {
          m.air = false;
          return true;
        }
        this.takeoff(false);
        return true;
      }
      if (ev === 'wall' && m.impact > 4) return this.fall('התנגשות');
      if (Math.abs(u) > PB.hw + 7) {
        this.toast('יצאתם מהמסלול', '');
        this.safe = { x: PB.x, z: m.p.z, yaw: 0 };
        this.respawn();
        return false;
      }
      if (m.vf < -0.4) {
        m.f.negate();
        this.side *= -1;
      }
      return this.obstacles();
    }
    if (this.state === 'air') {
      const g = this.grab ? 0 : 1;
      const ev = this.soar(h, { spin: mv.x * (this.grab ? 0.8 : 1) * (this.eq.spin ?? 1), flip: this.flipKey(mv.y) * g || (this.grab ? Math.sign(this.flipV) * 0.8 * (Math.abs(this.flipV) > 1) : 0) });
      if (ev === 'land') return this.land();
      if (ev === 'wall') return this.fall('התנגשות');
      if (!this.grab && Math.abs(this.flipA) < 0.5) this.railPull(h);
      if (m.airT > 0.12 && this.flips === 0 && Math.abs(this.flipA) < 0.9) {
        const r = this.findRail(RAILS_B, { reach: 0.62, below: 0.35, above: 0.4 });
        if (r) this.railStart(r);
      }
      return this.obstacles();
    }
    return this.railStep(h);
  }

  obstacles() {
    const m = this.m;
    const d = this.d;
    for (const k of BLOCKS) {
      if (Math.abs(d - k.d) > 2.2) continue;
      const x = PB.x + k.u;
      const z = zOf(k.d);
      const dx = m.p.x - x;
      const dz = m.p.z - z;
      const alt = m.p.y - mountH(m.p.x, m.p.z);
      if (k.kind === 'log') {
        const l = dx * Math.cos(k.ry) - dz * Math.sin(k.ry);
        const t = dx * Math.sin(k.ry) + dz * Math.cos(k.ry);
        if (Math.abs(l) > k.hl + 0.15 || Math.abs(t) > 0.42) continue;
        if (alt > k.h * 0.82) {
          if (!this.cleared.has(k)) {
            this.cleared.add(k);
            this.combo.add('קפיצה מעל בול עץ', 300);
          }
          continue;
        }
        return this.fall('בול עץ');
      }
      if (Math.hypot(dx, dz) < k.r + 0.25 && alt < k.h) return this.fall('סלע');
    }
    const t = this.hitTree();
    if (t && m.speed > 2.5) return this.fall('עץ');
    return true;
  }
  fall(why) {
    this.combo.fail();
    const m = this.m;
    const v = m.v.clone();
    if (why !== 'נחיתה עקומה' && why !== 'הסלטה לא הושלמה') v.multiplyScalar(0.35);
    this.crash(why, { vel: v, time: 2.3 });
    return false;
  }

  land() {
    const m = this.m;
    const a = m.align();
    const fakie = Math.abs(a) > Math.PI / 2;
    const off = fakie ? Math.PI - Math.abs(a) : Math.abs(a);
    const imp = m.impact;
    if (this.flipOff > 1.05) return this.fall('הסלטה לא הושלמה');
    if (m.speed > 2 && off > 1.05) return this.fall('נחיתה עקומה');
    if (imp > 11.5) return this.fall('נחיתה קשה מדי');
    const bad = off > 0.62 || this.flipOff > 0.62;
    const n = this.flips;
    if (n) this.combo.add(`${n > 1 ? (n === 2 ? 'סלטה כפולה' : 'סלטה משולשת') : 'סלטה'} ${this.flipA > 0 ? 'קדימה' : 'אחורה'}`, 700 * n * (1 + 0.35 * (n - 1)));
    const sp = spinName(m.spin);
    if (sp) this.combo.add(sp, SPIN_PTS[sp] ?? 5200);
    const T = m.airT;
    if (T > 0.95) this.combo.add('מעוף ארוך', 90 + 160 * (T - 0.95));
    else if (T > 0.45 && !this.combo.open) this.combo.add('קפיצה', 60);
    if (bad) {
      this.combo.base *= 0.6;
      m.v.multiplyScalar(0.75);
      this.toast('כמעט נפילה', 'ישרו את הלוח לפני הנחיתה');
    }
    const dir = V().copy(m.v).addScaledVector(m.n, -m.v.dot(m.n));
    if (dir.lengthSq() > 0.3) {
      dir.normalize();
      this.tw = fakie ? wrapAngle(a - Math.PI) : a;
      m.f.copy(dir);
      if (fakie) this.side *= -1;
    }
    this.state = 'ride';
    this.grab = null;
    this.spinV = this.flipV = this.flipA = 0;
    this.landT = 0;
    this.cr.kick(3.5 + imp * 0.95);
    this.puffLand(clamp(imp / 8, 0.15, 1));
    this.au.fall(clamp(imp / 26, 0.08, 0.4), true);
    this.cam.shake(0.008 * imp, 0.22);
    this.pl.blend(0.12);
    return true;
  }

  // ---- מעקות ----
  // מעל מעקה: עזרה קלה לרדת ולהתיישר אליו
  railPull(h) {
    const { p, v } = this.m;
    for (const r of RAILS_B) {
      const t = ((p.x - r.a.x) * r.dir.x + (p.z - r.a.z) * r.dir.z) / (r.dir.x ** 2 + r.dir.z ** 2);
      if (t < -0.5 || t > r.len - 1.5) continue;
      const dx = r.a.x + r.dir.x * t - p.x;
      const dy = p.y - r.a.y - r.dir.y * t;
      if (Math.abs(dx) > 0.8 || dy < 0 || dy > 1.5) continue;
      v.y -= 11 * h;
      v.x += (dx * 7 - v.x) * Math.min(1, 7 * h);
      return;
    }
  }
  railStart({ r, t, sign, v }) {
    const m = this.m;
    const ang = Math.abs(wrapAngle(m.yaw - Math.atan2(r.dir.x * sign, r.dir.z * sign)));
    const slide = Math.min(ang, Math.PI - ang) > 0.6;
    const sp = spinName(m.spin);
    if (sp) this.combo.add(sp, SPIN_PTS[sp] ?? 5200);
    this.combo.add(slide ? 'בורדסלייד' : 'פיפטי־פיפטי', slide ? 320 : 240);
    this.rail = { r, t, sign, v: Math.max(v, 4), slide };
    this.bal = { x: (Math.random() - 0.5) * 0.16, v: 0, t: 0, seed: Math.random() * 99 };
    this.state = 'rail';
    this.grab = null;
    this.flipA = this.flipV = 0;
    m.air = false;
    this.au.railHit();
    this.pl.blend(0.14);
  }
  railStep(h) {
    const m = this.m;
    const g = this.rail;
    const d = g.r.dir;
    g.v = Math.max(3, g.v + (-d.y * g.sign * G - 0.7 - 0.006 * g.v * g.v) * h);
    g.t += g.sign * g.v * h;
    this.combo.hold(340 * h);
    m.p.copy(g.r.a).addScaledVector(d, g.t);
    m.v.copy(d).multiplyScalar(g.sign * g.v);
    m.up.lerp(UP, 1 - Math.exp(-10 * h)).normalize();
    m.n.copy(m.up);
    const base = Math.atan2(d.x * g.sign, d.z * g.sign) + (g.slide ? Math.PI / 2 : 0);
    const cur = m.yaw;
    const want = Math.abs(wrapAngle(base - cur)) > Math.PI / 2 ? base + Math.PI : base;
    const y = cur + wrapAngle(want - cur) * (1 - Math.exp(-9 * h));
    m.f.set(Math.sin(y), 0, Math.cos(y)).addScaledVector(m.up, -m.f.dot(m.up)).normalize();
    if (!this.balanceStep(this.bal, h, this.mv.x, { gain: 1.7, noise: 0.7, control: 4.8 * (this.eq.balance ?? 1) })) {
      this.hud.balance(null);
      const s = V(-d.z, 0, d.x).multiplyScalar(Math.sign(this.bal.x) * -g.sign);
      this.combo.fail();
      this.crash('איבדתם שיווי משקל', { vel: m.v.clone().addScaledVector(s, 2).setY(m.v.y + 0.6), time: 2.3 });
      return false;
    }
    if (g.t < 0 || g.t > g.r.len) this.railExit(false);
    return true;
  }
  railExit(pop) {
    const m = this.m;
    this.rail = null;
    this.hud.balance(null);
    m.v.y += pop ? 2.7 * (this.eq.pop ?? 1) : 0.35;
    m.p.y += 0.06;
    m.leave();
    this.takeoff(pop);
    if (pop) this.au.ollie();
  }
  onCrash() {
    this.falls++;
    this.hud.balance(null);
    this.state = 'ride';
    this.rail = this.grab = null;
    this.zone.tracks.lift('b');
    const m = this.m;
    this.safe = { x: PB.x + clamp(m.p.x - PB.x, -9, 9), z: m.p.z, yaw: 0 };
    this.puffLand(1);
  }
  crash(why, o) {
    super.crash(why, o);
    this.pin = this.pl.group.position.clone();
  }
  // הלוח מחובר לרגליים, ולכן הוא עוקב אחרי הנעליים גם בנפילה
  crashProp() {
    const a = this.pl.boneWorld('footL', V(0, 0, 0), V());
    const b = this.pl.boneWorld('footR', V(0, 0, 0), V());
    const z = a.clone().sub(b);
    if (z.lengthSq() < 0.01) z.set(0, 0, 1);
    z.normalize().multiplyScalar(this.side);
    const n = this.m.normal(a.x, a.z, V());
    const x = V().crossVectors(n, z).normalize();
    const y = V().crossVectors(z, x);
    this.board.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    this.board.position.copy(a).add(b).multiplyScalar(0.5).addScaledVector(y, -0.09);
    if (Math.random() < 0.5 && this.fallT < 1.1) this.puffLand(0.12);
  }
  respawn() {
    const m = this.m;
    this.safe = { x: PB.x + clamp(m.p.x - PB.x, -9, 9), z: Math.min(m.p.z, zOf(END - 8)), yaw: 0 };
    // לא חוזרים ישר לפני מכשול
    for (const k of BLOCKS) if (Math.abs(this.safe.x - PB.x - k.u) < (k.hl ?? k.r) + 1.5 && k.d > this.safe.z - RUN.z0 - 1.5 && k.d < this.safe.z - RUN.z0 + 14) this.safe.x = PB.x + (k.u > 0 ? k.u - (k.hl ?? k.r) - 3 : k.u + (k.hl ?? k.r) + 3);
    super.respawn();
    this.m.v.copy(this.m.f).multiplyScalar(4);
    this.state = 'ride';
    this.side = 1;
    this.landT = this.popT = 9;
  }

  // ---- תצוגה ----
  pose(dt) {
    const m = this.m;
    const air = this.state === 'air';
    const rail = this.state === 'rail';
    const want = air || rail ? 0 : clamp(Math.atan(this.lat / G) * 1.12, -0.98, 0.98);
    const lean = this.ln.step(want, dt);
    const toLand = air ? clamp(1 - this.pred.t / 0.3) : 0;
    const cw = air ? (this.grab ? 1.02 : Math.abs(this.flipV) > 1.5 ? 0.95 : lerp(0.62, 0.34, toLand)) : this.charge > 0 ? lerp(0.5, 0.98, clamp(this.charge / 0.35)) : rail ? 0.55 : 0.32 + Math.abs(lean) * 0.42 + (this.mv?.y > 0.3 ? 0.32 : 0) + this.skid * 0.15;
    const cr = clamp(this.cr.step(cw, dt), 0.02, 1.1);
    this.vsk = damp(this.vsk ?? 0, air || rail ? 0 : this.skid * 1.15, 9, dt);
    this.tw = damp(this.tw ?? 0, 0, 9, dt);
    const q0 = m.quat(new THREE.Quaternion());
    // בבלימה הלוח ניצב לכיוון התנועה
    const yawQ = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), this.vsk * -this.side - this.tw);
    const scrubRoll = this.vsk * 0.26 * this.side;
    const bodyUp = V().copy(m.up).lerp(UP, air ? 0 : 0.35).normalize();
    const gq = m.quat(new THREE.Quaternion(), bodyUp).multiply(yawQ).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -lean + scrubRoll));
    const bq = q0.clone().multiply(yawQ).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -lean * 0.86 + this.vsk * 0.34 * this.side));
    if (air && this.popT < 0.5) bq.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -0.36 * smooth(0, 0.1, this.popT) * smooth(0.5, 0.16, this.popT)));
    const c = V(0, 0.95, 0);
    if (air && this.flipA) {
      const f = this.flipQ(new THREE.Quaternion());
      // סיבוב סביב מרכז הגוף
      const w = c.clone().applyQuaternion(gq);
      gq.premultiply(f);
      bq.premultiply(f);
      this.off = w.sub(c.clone().applyQuaternion(gq));
    } else this.off = V();
    const lift = Math.abs(Math.sin(lean)) * 0.105 + Math.abs(Math.sin(this.vsk * 0.3)) * 0.05;
    const g = this.pl.group;
    g.position.copy(m.p).add(this.off).addScaledVector(m.up, lift + (rail ? (this.rail.slide ? 0.012 : 0.01) : 0));
    g.quaternion.copy(gq);
    this.board.position.copy(g.position);
    this.board.quaternion.copy(bq);
    const inv = gq.clone().invert();
    const rel = inv.clone().multiply(bq);
    const s = this.side;
    const look = V().copy(m.v).setY(m.v.y * 0.5);
    if (look.lengthSq() < 0.5) look.copy(m.f);
    look.normalize().applyQuaternion(inv);
    look.y -= 0.05;
    const wob = rail ? this.bal.x : 0;
    const up = air ? 1 : rail ? 0.9 : 0;
    const twist = clamp(this.spinV * (air ? 7 : 0) - this.edge * 20 * (air ? 0 : 1), -46, 46);
    ride(this.pl.rig, {
      bq: rel, bp: V(), deck: 0.036, front: 0.27, back: 0.27, crouch: cr, twist, side: s, look, yaw: 60, fy: 72, by: 98, roll: wob * 16, bend: this.charge > 0 ? 14 : 0,
      shift: this.mv?.y > 0.3 && !air ? 0.35 : air && this.popT < 0.25 ? -0.6 : 0,
      grab: this.grab ? { ...this.grab.g, x: this.grab.g.x * s } : null,
      arms: {
        f: [lerp(20, 30, up) + wob * 22, lerp(34, 74, up) + cr * 14 + this.vsk * 24, 0, lerp(34, 22, up)],
        b: [lerp(-16, -26, up) - wob * 22, lerp(38, 78, up) + cr * 14 + this.vsk * 20, 0, lerp(38, 24, up)],
      },
    });
    this.hud.balance(rail ? this.bal.x : null);
  }
  trace() {
    const t = this.zone.tracks;
    const m = this.m;
    const e = Math.abs(this.ln.x ?? 0);
    const w = lerp(0.115, 0.045, smooth(0.1, 0.5, e)) + this.skid * 0.3;
    const s = Math.sign(this.edge) * smooth(0.1, 0.5, e) * 0.1;
    t.line('b', m.p.x - m.f.z * s, m.p.z + m.f.x * s, w, 0.6 + 0.4 * e);
  }
  camera(dt) {
    this.glideCam(dt, { dist: 3.8, stiff: 3 });
  }
  intro(dt) {
    this.t += dt;
    this.pose(dt);
    const p = this.m.p;
    const a = 0.5 + Math.sin(this.t * 0.2) * 0.1;
    this.cam.shot(dt, V(p.x + Math.sin(a) * 4.6, p.y + 1.3, p.z + Math.cos(a) * 4.6), V(p.x, p.y + 0.95, p.z), { fov: 46, rate: 2 });
  }
}
