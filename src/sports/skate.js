// סקייטבורד: דחיפות, אולי, פליפים, תפיסות, גריינד, מניואל ואוויר מהרבע צינור.
import * as THREE from '../../vendor/three.min.js';
import { WheelSport } from './wheels.js';
import { Combo, spinName } from './tricks.js';
import { UP } from './motion.js';
import { ride } from '../human/poses.js';
import { outfitFor, lookOf, equipOf } from '../human/outfits.js';
import { propMats } from '../world/props.js';
import { SP, skateH, sdRound, RAILS } from '../world/skatepark.js';
import { Builder, loftGeo } from '../core/geo.js';
import { G, DEG, clamp, lerp, smooth, damp, wrapAngle, Spring, fmtTime } from '../core/math.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TIME = 90;
const FLIPS = {
  n: { name: 'קיקפליפ', pts: 220, roll: 1, yaw: 0 }, l: { name: 'הילפליפ', pts: 240, roll: -1, yaw: 0 }, r: { name: 'הילפליפ', pts: 240, roll: -1, yaw: 0 },
  u: { name: '360 פליפ', pts: 420, roll: 1, yaw: 2 }, d: { name: 'שאב־איט', pts: 180, roll: 0, yaw: 1 },
};
const GRABS = {
  n: { name: 'אינדי', g: { x: -0.12, z: 0.02, front: false } }, l: { name: 'מלון', g: { x: 0.12, z: 0.0, front: true } }, r: { name: 'סטיילפיש', g: { x: 0.12, z: -0.05, front: false } },
  u: { name: 'נוזגראב', g: { x: 0, z: 0.36, front: true } }, d: { name: 'טיילגראב', g: { x: 0, z: -0.37, front: false } },
};
const dirKey = (mv) => (Math.abs(mv.y) > 0.5 && Math.abs(mv.y) >= Math.abs(mv.x) ? (mv.y > 0 ? 'u' : 'd') : Math.abs(mv.x) > 0.5 ? (mv.x > 0 ? 'r' : 'l') : 'n');
const SPIN_PTS = { 180: 150, 360: 420, 540: 850, 720: 1400, 900: 2100, 1080: 3000 };

// לוח סקייט. ציר z לאורך, אפס בגובה הקרקע
export function skateboard(engine, [c1, c2]) {
  const b = new Builder();
  const L = 0.81;
  const W = 0.105;
  const n = 26;
  const rings = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const z = (t - 0.5) * L;
    const e = Math.abs(z) - 0.25;
    const kick = e > 0 ? e * e * 1.7 + e * 0.17 : 0;
    const cap = Math.min(1, (L / 2 - Math.abs(z)) / 0.1);
    const w = W * Math.sqrt(Math.max(0.0015, 1 - (1 - cap) * (1 - cap)));
    const y = 0.093 + kick;
    const cc = 0.007 * smooth(0, 0.1, e < 0 ? 0.1 : 0.05);
    rings.push([[-w, y + 0.011 + cc, z], [-w * 0.6, y + 0.011, z], [w * 0.6, y + 0.011, z], [w, y + 0.011 + cc, z], [w, y + cc, z], [w * 0.6, y, z], [-w * 0.6, y, z], [-w, y + cc, z]].reverse());
  }
  const col1 = new THREE.Color(c1);
  const col2 = new THREE.Color(c2);
  const grip = new THREE.Color('#1b1c1e');
  const g = loftGeo(rings, { capStart: true, capEnd: true, smooth: false });
  b.add('matte', g, null, null, (x, y, z) => {
    const e = Math.abs(z) - 0.25;
    const top = 0.093 + (e > 0 ? e * e * 1.7 + e * 0.17 : 0);
    return y > top + 0.0085 ? grip : Math.abs(z) < 0.12 && Math.abs(x) < 0.07 ? col2 : col1;
  });
  for (const s of [-1, 1]) {
    const z = s * 0.215;
    b.box('metal', 0.056, 0.012, 0.085, [0, 0.086, z], 0, '#c9ccce', 0.003);
    b.box('metal', 0.03, 0.035, 0.03, [0, 0.063, z], 0, '#c9ccce', 0.006);
    b.cyl('metal', 0.0085, 0.0085, 0.19, [0, 0.0285, z], [0, 0, Math.PI / 2], '#c9ccce', 8);
    b.box('metal', 0.12, 0.02, 0.022, [0, 0.036, z], 0, '#c9ccce', 0.006);
    for (const q of [-1, 1]) {
      b.cyl('paint', 0.0275, 0.0275, 0.036, [q * 0.085, 0.0275, z], [0, 0, Math.PI / 2], '#f3efe4', 16);
      b.cyl('metal', 0.011, 0.011, 0.038, [q * 0.085, 0.0275, z], [0, 0, Math.PI / 2], '#555b5e', 8);
    }
  }
  return b.build(propMats(engine));
}

export default class Skate extends WheelSport {
  touchMode = ['stick', { act: 'jump' }];
  spec = { maxTurn: 3.6, minR: 1.5, latG: 9.5, crr: 0.011, cd: 0.0055, grip: 20, steerRate: 8 };
  get debugKeys() {
    return ['st', 'spd', 'pos', 'pts', 'list'];
  }
  get st() {
    return this.state;
  }
  get spd() {
    return this.m.speed;
  }
  get pos() {
    return this.m.p;
  }
  get pts() {
    return this.combo.total;
  }
  get list() {
    return this.combo.list.join(',');
  }

  async setup() {
    const g = this.g;
    this.eq = equipOf(g.save, 'skate');
    const { outfit, colors } = outfitFor('skate', lookOf(g.save));
    this.pl.setColors(colors);
    await this.pl.dress(outfit);
    g.kind = 'skate';
    this.board = this.add(new THREE.Group());
    this.board.add(skateboard(this.e, this.eq.c));
    this.initMotion({ eps: 0.09, stick: 1.35 });
    this.combo = new Combo(this);
    this.cr = new Spring(0.2, 3.2, 0.72);
    this.ln = new Spring(0, 2.6, 0.8);
  }
  height(x, z) {
    const u = x - SP.x;
    const w = z - SP.z;
    const s = sdRound(u, w);
    // בפתח הכניסה אין רמפה, רק קיר בלתי נראה בקצה
    if (w > 8 && Math.abs(u) < SP.gate) {
      if (w > SP.hz + 3.4) return 3;
    } else if (s > SP.deck - 0.24) return 4;
    return skateH(x, z);
  }
  reset() {
    this.phase = 'ready';
    this.state = 'roll';
    this.time = TIME;
    this.combo.reset();
    this.bail = 0;
    this.rag.on = false;
    this.side = 1;
    this.push = -1;
    this.charge = 0;
    this.flip = null;
    this.grab = null;
    this.grind = null;
    this.manual = null;
    this.vert = null;
    this.popT = 9;
    this.landT = 9;
    this.over = false;
    this.m.place(SP.x - 1, SP.z + 12.5, Math.PI, 0);
    this.safe = { x: SP.x - 1, z: SP.z + 12.5, yaw: Math.PI };
    this.hud.main('0', 'נקודות');
    this.hud.side(fmtTime(TIME, 0), 'זמן');
    this.hud.target('skate', 0);
    this.pose(0.016);
  }
  begin() {
    this.phase = 'play';
    this.toast('90 שניות', 'טריקים ברצף מכפילים את הניקוד');
    this.au.whistle();
  }

  update(dt) {
    if (this.phase === 'play' && !this.over) {
      const t0 = this.time;
      this.time = Math.max(0, this.time - dt);
      if (this.time < 10 && Math.ceil(t0) !== Math.ceil(this.time) && this.time > 0) this.au.beep();
      if (this.time <= 0) {
        this.over = true;
        this.endT = 4.5;
        this.au.whistle(true);
        this.toast('הזמן נגמר', this.combo.open ? 'סיימו את הקומבו' : '');
      }
      this.hud.side(fmtTime(this.time, this.time < 10 ? 1 : 0), 'זמן');
    }
    if (this.crashStep(dt)) {
      this.combo.update(dt, false);
    } else {
      this.controls(dt);
      this.substeps(dt, (h) => this.phys(h));
      if (!this.bail) this.pose(dt);
      const busy = this.state !== 'roll' || !!this.manual;
      this.combo.update(dt, busy);
    }
    this.hud.main(this.combo.total.toLocaleString('he-IL'), 'נקודות');
    this.hud.target('skate', this.combo.total);
    this.sound();
    if (this.over && !this.done) {
      this.endT -= dt;
      if ((this.state === 'roll' && !this.manual && !this.bail) || this.endT <= 0) {
        this.combo.bank();
        this.hud.balance(null);
        const c = this.combo;
        const lines = [['הקומבו הטוב ביותר', c.best.toLocaleString('he-IL')]];
        if (c.bestList.length) lines.push(['מה היה בו', c.bestList.slice(0, 5).join(' + ')]);
        lines.push(['קומבואים שנחתו', c.count]);
        this.finish(c.total, lines);
      }
    }
  }

  // ---- קלט ----
  controls(dt) {
    const i = this.in;
    const m = this.m;
    const mv = i.move;
    const play = this.phase === 'play' && !this.over;
    this.mv = play ? mv : { x: 0, y: 0 };
    const jump = play && i.held('jump');
    this.popT += dt;
    this.landT += dt;
    if (jump) this.charge = Math.min(0.42, this.charge + dt);
    const rel = play && i.released('jump');
    if (this.state === 'roll') {
      if (rel && this.charge > 0) this.ollie();
      // מניואל
      const want = play && i.held('boost') && !jump && Math.abs(m.vf) > 1.4 && m.n.y > 0.94;
      if (want && !this.manual) {
        this.manual = { x: (Math.random() - 0.5) * 0.16, v: 0, t: 0, seed: Math.random() * 99, named: false };
      }
      if (this.manual && !want) {
        if (this.manual.t > 0.35) this.combo.hold(0);
        this.manual = null;
        this.hud.balance(null);
      }
    } else if (this.state === 'air') {
      if (rel && this.vert && m.airT < 0.16 && !this.vert.popped) {
        this.vert.popped = true;
        m.v.y += 1.5 * (this.eq.pop ?? 1);
        this.vert.T = (2 * m.v.y) / G;
        this.au.ollie();
      }
      this.airTricks(dt, i, mv);
    } else if (this.state === 'grind') {
      if (play && i.pressed('jump')) this.exitGrind(true);
    }
    if (!jump) this.charge = 0;
    // דחיפות
    const max = 7.7 * (this.eq.speed ?? 1);
    const can = this.state === 'roll' && !this.manual && !jump && this.mv.y > 0.25 && m.n.y > 0.955 && m.vf < max - 0.15;
    if (can && this.push < 0) {
      this.push = 0;
      this.pl.blend(0.14);
    }
    if (this.push >= 0) {
      const p0 = this.push;
      this.push += dt / 0.82;
      if (p0 < 0.16 && this.push >= 0.16) this.au.push();
      if (this.push >= 1) this.push = can ? 0 : -1;
      if (this.state !== 'roll' || jump || this.manual || m.n.y < 0.9) this.push = -1;
      if (this.push < 0) this.pl.blend(0.14);
    }
  }

  ollie() {
    const m = this.m;
    const k = clamp(this.charge / 0.34);
    const pop = lerp(2.5, 4.25, k) * (this.eq.pop ?? 1);
    const d = V().copy(UP).lerp(m.n, 0.35).normalize();
    m.v.addScaledVector(d, pop);
    if (m.n.y < 0.75) this.goVert();
    m.leave();
    this.startAir(true);
    this.au.ollie();
  }
  startAir(pop) {
    this.state = 'air';
    this.popped = pop;
    this.popT = pop ? 0 : 9;
    this.push = -1;
    this.manual = null;
    this.hud.balance(null);
    this.flip = null;
    this.grab = null;
    this.shiftT = 0;
    this.peak = this.m.p.y;
    this.airTricksDone = 0;
    this.pred = this.m.predict();
    this.pl.blend(0.1);
  }
  // יציאה מרבע צינור: המהירות עולה כלפי מעלה, והגוף נשאר צמוד לשפה
  goVert() {
    const m = this.m;
    const n = m.n;
    const h = Math.hypot(n.x, n.z) || 1;
    const ix = n.x / h;
    const iz = n.z / h;
    const out = -(m.v.x * ix + m.v.z * iz); // רכיב אל מחוץ לקערה
    const up = Math.hypot(Math.max(0, m.v.y), Math.max(0, out)) * 0.985;
    m.v.x += ix * (out + 0.42);
    m.v.z += iz * (out + 0.42);
    m.v.y = up;
    m.p.x += ix * 0.05;
    m.p.z += iz * 0.05;
    m.n.set(ix * 0.96, 0.28, iz * 0.96).normalize();
    m.up.copy(m.n);
    const side = m.v.x * -iz + m.v.z * ix;
    this.vert = { dir: Math.abs(this.mv.x) > 0.3 ? -Math.sign(this.mv.x) : side >= 0 ? 1 : -1, T: (2 * up) / G, done: 0, y: m.p.y, n: m.n.clone(), popped: false };
  }

  airTricks(dt, i, mv) {
    // לחיצה קצרה: פליפ. החזקה: תפיסה
    if (i.held('boost')) {
      this.shiftT += dt;
      if (this.shiftT > 0.17 && !this.grab && !this.flip && this.m.airT > 0.08) {
        const g = GRABS[dirKey(mv)];
        this.grab = { ...g, t: 0 };
        this.combo.add(g.name, 110, { mult: 1 });
        this.airTricksDone++;
        this.pl.blend(0.16);
      }
    } else {
      if (i.released('boost') && this.shiftT > 0 && this.shiftT <= 0.17 && !this.flip && !this.grab) {
        const f = FLIPS[dirKey(mv)];
        this.flip = { ...f, k: 0 };
        this.airTricksDone++;
        this.au.ui('hover');
      }
      if (this.grab) {
        this.grab = null;
        this.pl.blend(0.16);
      }
      this.shiftT = 0;
    }
    if (this.grab) {
      this.grab.t += dt;
      this.combo.hold(260 * dt);
    }
    if (this.flip) {
      this.flip.k += dt / 0.42;
      if (this.flip.k >= 1) {
        this.combo.add(this.flip.name, this.flip.pts);
        this.flip = null;
      }
    }
  }

  // ---- פיזיקה ----
  phys(h) {
    const m = this.m;
    const mv = this.mv;
    if (this.state === 'roll') {
      const pushing = this.push > 0.12 && this.push < 0.52;
      const tr = -this.turnRate(mv.x, h) * Math.sign(m.vf || 1) * (this.manual ? 0.35 : 1);
      // כיווץ במעבר הקשת מוסיף מהירות, כמו פאמפ
      const pump = this.charge > 0.02 && m.n.y < 0.95 && m.load > 1.05 ? 2.6 : 0;
      const ev = m.ground(h, { ...this.spec, drive: (pushing ? 4.3 * (this.eq.accel ?? 1) : 0) + pump * Math.sign(m.vf || 1), brake: mv.y < -0.3 ? 5.5 : 0, turn: tr });
      this.lat = tr * m.vf;
      if (ev === 'air') {
        if (m.fromN.y < 0.66 && m.v.y > 1.4) this.goVert();
        else if (m.v.y < 0.6 && m.p.y - m.H(m.p.x, m.p.z) < 0.02 && m.speed < 1.2) return true;
        this.startAir(false);
        if (this.vert && this.charge > 0.1) {
          this.vert.popped = false;
        }
        return true;
      }
      if (ev === 'wall') return this.wall();
      // בלוח: מתגלגלים לאחור => סיבוב מהיר של הלוח
      if (m.vf < -0.7) {
        this.rev = (this.rev ?? 0) + h;
        if (this.rev > 0.1) {
          this.kick = { t: 0, dir: this.mv.x < 0 ? 1 : -1 };
          this.flipBoard();
        }
      } else this.rev = 0;
      if (this.manual) {
        const b = this.manual;
        if (!this.balanceStep(b, h, mv.x, { gain: 2.0, noise: 0.7, control: 5.2 * (this.eq.balance ?? 1) })) {
          this.crash('איבדתם שיווי משקל');
          return false;
        }
        if (!b.named && b.t > 0.3) {
          b.named = true;
          this.combo.add('מניואל', 90);
        }
        if (b.named) this.combo.hold(150 * h);
        if (Math.abs(m.vf) < 0.9) this.manual = null;
      }
      return true;
    }
    if (this.state === 'air') {
      const max = (this.vert ? 5.6 : 6.4) * (this.eq.spin ?? 1);
      this.spinV = damp(this.spinV ?? 0, -mv.x * max, 7, h);
      let extra = 0;
      if (this.vert) {
        const q = Math.PI * smooth(0.12, 0.92, m.airT / this.vert.T);
        extra = (q - this.vert.done) * this.vert.dir;
        this.vert.done = q;
        m.target.copy(this.vert.n).lerp(UP, 0.35 * Math.sin(Math.PI * clamp(m.airT / this.vert.T))).normalize();
        if (m.airT > this.vert.T * 0.6) m.target.copy(this.pred.n);
      } else m.target.copy(this.pred.n).lerp(UP, 0.35).normalize();
      if (extra) m.f.applyAxisAngle(m.up, extra);
      this.peak = Math.max(this.peak, m.p.y);
      this.predT = (this.predT ?? 0) - h;
      if (this.predT <= 0) {
        this.predT = 0.06;
        this.pred = m.predict();
      }
      const ev = m.fly(h, { spin: this.spinV, level: this.vert ? 6 : 5, cd: 0.002 });
      if (ev === 'land') return this.land();
      if (ev === 'wall') return this.wall();
      const r = m.airT > 0.12 && !this.vert && this.findRail(RAILS);
      if (r) this.startGrind(r);
      return true;
    }
    if (this.state === 'grind') return this.grindStep(h);
    return true;
  }

  flipBoard() {
    // הלוח סימטרי: מחליפים חרטום וזנב, והרוכב עובר לעמידה הפוכה
    this.m.f.negate();
    this.side *= -1;
    this.rev = 0;
  }

  wall() {
    const hit = this.m.impact;
    if (hit > 3.6) {
      this.combo.fail();
      this.crash('התנגשות');
      return false;
    }
    this.au.boardLand(0.5);
    if (this.state === 'air') return true;
    return true;
  }

  land() {
    const m = this.m;
    const a = m.align();
    const fakie = Math.abs(a) > Math.PI / 2;
    const off = fakie ? Math.PI - Math.abs(a) : Math.abs(a);
    const imp = m.impact;
    const moving = m.speed > 1.3;
    if (this.flip && this.flip.k < 0.8) {
      this.combo.fail();
      this.crash('הלוח עוד הסתובב');
      return false;
    }
    if (this.flip) this.combo.add(this.flip.name, this.flip.pts);
    if (moving && off > 1.0) {
      this.combo.fail();
      this.crash('נחיתה עקומה');
      return false;
    }
    if (imp > 8.6) {
      this.combo.fail();
      this.crash('נחיתה קשה מדי');
      return false;
    }
    const sketchy = moving && (off > 0.6 || (this.grab && this.grab.t > 0.1));
    const sp = spinName(m.spin);
    const high = this.vert ? Math.max(0, this.peak - this.vert.y) : 0;
    if (this.vert && high > 0.25) this.combo.add(high > 1.4 ? 'אייר גבוה' : 'אייר', 130 + high * 170);
    if (sp) this.combo.add(sp, SPIN_PTS[sp] ?? 3000);
    if (!this.vert && !this.airTricksDone && !sp && this.popped && m.airT > 0.3) this.combo.add('אולי', 50);
    if (sketchy) {
      this.combo.base *= 0.65;
      m.v.multiplyScalar(0.7);
      this.toast('כמעט נפילה', 'ישרו את הלוח לפני הנחיתה');
    }
    // הלוח מתיישר לכיוון הנסיעה
    const dir = V().copy(m.v).addScaledVector(m.n, -m.v.dot(m.n));
    if (dir.lengthSq() > 0.3) {
      dir.normalize();
      if (fakie) {
        dir.negate();
      }
      this.twist = wrapAngle(a) * (fakie ? 0 : 1);
      m.f.copy(dir);
      if (fakie) this.flipBoard();
    }
    this.state = 'roll';
    this.vert = null;
    this.flip = null;
    this.grab = null;
    this.spinV = 0;
    this.landT = 0;
    this.landK = clamp(imp / 6, 0.15, 1);
    this.cr.kick(5 + imp * 1.3);
    this.au.boardLand(clamp(imp / 5, 0.3, 1));
    this.cam.shake(0.012 * imp, 0.2);
    this.pl.blend(0.1);
    this.fx.burst(Math.round(imp * 2), { p: [m.p.x, m.p.y + 0.03, m.p.z], v: [m.v.x * 0.2, 0.4, m.v.z * 0.2], size: 0.12, grow: 2.4, life: 0.5, alpha: 0.22, kind: 0 }, 0.8, 0.5);
    return true;
  }

  startGrind({ r, t, sign, v }) {
    const m = this.m;
    const ang = Math.abs(wrapAngle(m.yaw - Math.atan2(r.dir.x * sign, r.dir.z * sign)));
    const cross = Math.min(ang, Math.PI - ang);
    const slide = cross > 0.62;
    const y = this.mv.y;
    const name = slide ? 'בורדסלייד' : y > 0.5 ? 'נוזגריינד' : y < -0.5 ? 'טיילגריינד' : 'פיפטי־פיפטי';
    if (this.flip && this.flip.k > 0.6) this.combo.add(this.flip.name, this.flip.pts);
    const sp = spinName(m.spin);
    if (sp) this.combo.add(sp, SPIN_PTS[sp] ?? 3000);
    this.flip = null;
    this.grab = null;
    this.grind = { r, t, sign, v: Math.max(v, 2.2), slide, tilt: name === 'נוזגריינד' ? 1 : name === 'טיילגריינד' ? -1 : 0, rev: ang > Math.PI / 2, x: (Math.random() - 0.5) * 0.24, w: 0, t2: 0 };
    this.bal = { x: (Math.random() - 0.5) * 0.22, v: 0, t: 0, seed: Math.random() * 99 };
    this.combo.add(name, slide ? 190 : 140);
    this.state = 'grind';
    m.air = false;
    this.au.railHit();
    this.cam.shake(0.03, 0.15);
    this.pl.blend(0.12);
  }
  grindStep(h) {
    const m = this.m;
    const g = this.grind;
    g.v = Math.max(1.4, g.v - (r2(g.r.kind) + 0.01 * g.v) * h);
    g.t += g.sign * g.v * h;
    g.t2 += h;
    this.combo.hold(270 * h);
    const d = g.r.dir;
    m.p.set(g.r.a.x + d.x * g.t, g.r.a.y + d.y * g.t, g.r.a.z + d.z * g.t);
    m.v.copy(d).multiplyScalar(g.sign * g.v);
    m.n.set(0, 1, 0);
    m.up.lerp(UP, 1 - Math.exp(-14 * h)).normalize();
    // כיוון הלוח: לאורך המעקה, או בניצב בסלייד
    const base = Math.atan2(d.x * g.sign, d.z * g.sign) + (g.rev ? Math.PI : 0) + (g.slide ? Math.PI / 2 : 0);
    const cur = m.yaw;
    const want = Math.abs(wrapAngle(base - cur)) > Math.PI / 2 ? base + Math.PI : base;
    const y = cur + wrapAngle(want - cur) * (1 - Math.exp(-12 * h));
    m.f.set(Math.sin(y), 0, Math.cos(y));
    if (!this.balanceStep(this.bal, h, this.mv.x, { gain: 2.1, noise: 0.8, control: 5.2 * (this.eq.balance ?? 1) })) {
      this.combo.fail();
      this.hud.balance(null);
      const side = V(-d.z, 0, d.x).multiplyScalar(Math.sign(this.bal.x) * -g.sign);
      this.crash('איבדתם שיווי משקל', { vel: m.v.clone().addScaledVector(side, 1.6).setY(1) });
      return false;
    }
    if (g.t < 0 || g.t > g.r.len) this.exitGrind(false);
    return true;
  }
  exitGrind(pop) {
    const m = this.m;
    const g = this.grind;
    this.grind = null;
    this.hud.balance(null);
    m.v.y = pop ? 3.3 * (this.eq.pop ?? 1) : 0.7;
    if (pop && Math.abs(this.mv.x) > 0.25) {
      // קפיצה הצידה מהמעקה
      const s = -this.mv.x * g.sign;
      m.v.x += -g.r.dir.z * 1.5 * -s;
      m.v.z += g.r.dir.x * 1.5 * -s;
    }
    m.p.y += 0.06;
    m.leave();
    this.startAir(pop);
    // יישור חזרה מסלייד
    if (g.slide) {
      const a = m.align(UP);
      this.straight = { a: Math.abs(a) > Math.PI / 2 ? a - Math.sign(a) * Math.PI : a, t: 0 };
    }
    this.popT = pop ? 0 : 9;
    if (pop) this.au.ollie();
  }

  onCrash() {
    const m = this.m;
    this.combo.fail();
    this.hud.balance(null);
    this.state = 'roll';
    this.grind = this.manual = this.vert = this.flip = this.grab = null;
    this.push = -1;
    this.charge = 0;
    this.bv = m.v.clone().multiplyScalar(0.9);
    this.bv.y += 1.6;
    this.bw = V(Math.random() * 8 - 4, Math.random() * 6 - 3, Math.random() * 14 - 7);
  }
  crashProp(dt) {
    const b = this.board;
    this.bv.y -= G * dt;
    b.position.addScaledVector(this.bv, dt);
    const h = this.height(b.position.x, b.position.z);
    if (b.position.y < h + 0.03) {
      if (h - b.position.y > 0.6) {
        this.bv.x *= -0.4;
        this.bv.z *= -0.4;
        b.position.addScaledVector(this.bv, dt * 2);
      }
      b.position.y = Math.max(b.position.y, Math.min(h + 0.03, b.position.y + 0.5));
      if (Math.abs(this.bv.y) > 1) this.au.boardLand(0.35);
      this.bv.y = Math.abs(this.bv.y) * 0.3;
      this.bv.multiplyScalar(0.82);
      this.bw.multiplyScalar(0.6);
    }
    b.rotateX(this.bw.x * dt).rotateY(this.bw.y * dt).rotateZ(this.bw.z * dt);
  }
  respawn() {
    super.respawn();
    this.state = 'roll';
    this.side = 1;
    this.landT = 9;
    this.popT = 9;
  }

  // ---- תצוגה ----
  pose(dt) {
    const m = this.m;
    // נקודת חזרה בטוחה
    if (this.state === 'roll' && m.n.y > 0.995 && m.p.y < 0.02 && sdRound(m.p.x - SP.x, m.p.z - SP.z) < -4) {
      this.safeT = (this.safeT ?? 0) + dt;
      if (this.safeT > 1.2) {
        this.safeT = 0;
        this.safe = { x: m.p.x, z: m.p.z, yaw: Math.atan2(SP.x - m.p.x, SP.z - m.p.z + 0.01) };
      }
    }
    const air = this.state === 'air';
    const sp = Math.abs(m.vf);
    const lean = this.ln.step(air ? 0 : clamp(Math.atan((this.lat ?? 0) / G), -0.75, 0.75), dt); // חיובי: פנייה שמאלה
    const toLand = air ? clamp(1 - (this.pred.t - 0.0) / 0.22) : 0;
    const want = air ? (this.grab ? 0.95 : lerp(0.62, 0.3, toLand)) : this.charge > 0 ? lerp(0.45, 0.92, clamp(this.charge / 0.3)) : this.state === 'grind' ? 0.52 : this.manual ? 0.3 : this.push >= 0 ? 0.24 : 0.2 + Math.abs(lean) * 0.35 + smooth(5, 9, sp) * 0.2 + (m.n.y < 0.9 ? 0.25 : 0);
    const cr = clamp(this.cr.step(want, dt), 0, 1.05);

    // הלוח
    const q = m.quat(new THREE.Quaternion());
    const bodyUp = V().copy(m.up).lerp(UP, air ? (this.vert ? 0.12 : 0.3) : m.n.y < 0.9 ? 0.25 : 0.1).normalize();
    // גוף נוטה לתוך הפנייה
    const gq = m.quat(new THREE.Quaternion(), bodyUp).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -lean * 0.82));
    const pt = this.popT;
    let pitch = 0;
    if (air && pt < 0.6) pitch = -34 * DEG * smooth(0, 0.07, pt) * (1 - smooth(0.12, 0.34, pt)) + 7 * DEG * smooth(0.3, 0.42, pt) * (1 - smooth(0.45, 0.6, pt));
    if (this.manual) pitch = (-11 - this.manual.x * 6) * DEG;
    if (this.state === 'grind') pitch = this.grind.tilt * 13 * DEG;
    const bq = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), pitch)).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -lean * 0.16));
    const g = this.pl.group;
    g.position.copy(m.p);
    g.quaternion.copy(gq);
    const inv = gq.clone().invert();
    const rel = inv.clone().multiply(bq);
    const bp = V(0, 0, 0);
    let deck = 0.106;
    if (this.state === 'grind') {
      bp.y = this.grind.slide ? -0.09 : -0.03;
    }
    if (this.manual || (air && pt < 0.4)) bp.y += Math.sin(Math.abs(pitch)) * 0.2;
    const lift = [0, 0];
    const show = rel.clone();
    const bpos = bp.clone();
    if (this.flip) {
      const k = this.flip.k;
      const e = k * k * (3 - 2 * k);
      show.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), this.flip.yaw * Math.PI * e * this.side)).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), this.flip.roll * Math.PI * 2 * e * this.side));
      const a = Math.sin(Math.PI * clamp(k * 1.05));
      lift[0] = lift[1] = 0.17 * a;
      // הסיבוב סביב מרכז הלוח
      const c = V(0, 0.09, 0);
      bpos.add(c).sub(c.clone().applyQuaternion(rel.clone().invert().multiply(show))).add(V(0, -0.03 * a, 0));
    }
    this.board.position.copy(bpos).applyQuaternion(gq).add(m.p);
    this.board.quaternion.copy(gq).multiply(show);
    const s = this.side;
    const twist = clamp((this.spinV ?? 0) * (air ? 5 : 0) + lean * 40, -44, 44);
    const look = V().copy(m.v).setY(m.v.y * 0.3);
    if (look.lengthSq() < 0.5) look.copy(m.f);
    look.normalize().applyQuaternion(inv);
    look.y -= 0.12;
    const wob = this.manual ? this.manual.x : this.state === 'grind' ? this.bal.x : 0;
    const up = air ? 1 : this.state === 'grind' || this.manual ? 0.8 : 0;
    ride(this.pl.rig, {
      bq: rel, bp, deck, front: 0.23, back: 0.27, crouch: cr, twist, side: s, look, lift: this.flip ? lift : null, roll: wob * 16,
      shift: this.manual ? -0.7 : this.state === 'grind' ? this.grind.tilt * 0.6 : 0,
      push: this.push >= 0 ? this.push : null, yaw: this.push >= 0 ? 30 : 66, fy: this.push >= 0 ? 18 : 62, by: 88,
      grab: this.grab ? { ...this.grab.g, x: this.grab.g.x * s } : null,
      arms: {
        f: [lerp(16, 34, up) + wob * 20, lerp(38, 80, up) + cr * 14, 0, lerp(30, 20, up)],
        b: [lerp(-12, -26, up) - wob * 20, lerp(40, 84, up) + cr * 14, 0, lerp(34, 24, up)],
      },
    });
    this.hud.balance(this.manual ? this.manual.x : this.state === 'grind' ? this.bal.x : null);
    if (this.state === 'grind') this.sparks(dt);
  }
  sparks(dt) {
    const m = this.m;
    if (this.grind.r.kind === 'none') return;
    for (let i = 0; i < 90 * dt * 1; i++) {
      if (Math.random() > 0.75) continue;
      this.fx.emit({ p: [m.p.x + (Math.random() - 0.5) * 0.12, m.p.y, m.p.z + (Math.random() - 0.5) * 0.12], v: [m.v.x * 0.3 + (Math.random() - 0.5) * 1.6, Math.random() * 1.6, m.v.z * 0.3 + (Math.random() - 0.5) * 1.6], size: 0.014, grow: 0.4, life: 0.3, alpha: 1, kind: 2, color: '#ffb35a', emit: 5, stretch: 0.03 });
    }
  }
  sound() {
    const m = this.m;
    const on = !this.bail && this.state === 'roll' ? smooth(0.3, 7, m.speed) : 0;
    this.au.loop('wheels', on * 0.5, 0.25 + on * 0.75);
    this.au.loop('grind', this.state === 'grind' ? 0.5 : 0, this.state === 'grind' ? clamp(this.grind.v / 8) : 0);
    this.au.loop('wind', 0.05 + smooth(4, 11, m.speed) * 0.16, 0.4);
    this.e.post.fx.speed = damp(this.e.post.fx.speed, smooth(7, 12, m.speed) * 0.4, 4, 1 / 60);
  }

  camera(dt) {
    const m = this.m;
    const t = this.bail > 0 ? V().copy(this.rag.pel).setY(this.rag.pel.y - 0.6) : m.p;
    // הכיוון: לפי המהירות האופקית. באוויר מעל הקשת שומרים על הזווית
    const h = Math.hypot(m.v.x, m.v.z);
    if (this.bail <= 0) {
      if (this.vert) this.cy = this.cy ?? m.yaw;
      else if (h > 1.1 && (m.n.y > 0.7 || this.state !== 'roll')) this.cy = Math.atan2(m.v.x, m.v.z);
      else if (this.cy == null) this.cy = m.yaw;
    }
    const vk = this.vert ? 1 : 0;
    this.vk = damp(this.vk ?? 0, vk, 3, dt);
    this.cam.chase(dt, t, {
      yaw: this.cy ?? m.yaw, dist: this.bail > 0 ? 4.6 : lerp(3.7, 5.6, this.vk), height: 0.25, lookUp: lerp(0.95, 0.7, this.vk), speed: m.speed, stretch: 0.09, fov: 58, fovK: 12,
      stiff: this.vert ? 0.6 : 3.1, pitch: this.bail > 0 ? 0.55 : lerp(0.2, 0.36, this.vk), followY: 8, roll: -(this.ln.x ?? 0) * 0.05, input: this.in, clear: 0.6,
    });
  }
}
const r2 = (k) => (k === 'rail' ? 0.35 : 0.7);
