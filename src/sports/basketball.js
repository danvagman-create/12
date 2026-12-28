// כדורסל: 60 שניות של זריקות. כדרור, קליטת מסירה, זריקה בניתור, לייאפ, טבעת, לוח ורשת.
import * as THREE from '../../vendor/three.min.js';
import { AimSport, solveLaunch } from './ballistic.js';
import { Ball, ballMesh, basketballMaterial } from './balls.js';
import { outfitFor, lookOf, equipOf } from '../human/outfits.js';
import { eq } from '../human/rig.js';
import { propMats, groundRing, INK } from '../world/props.js';
import { Builder } from '../core/geo.js';
import { G, DEG, clamp, lerp, smooth, damp, dampAngle, wrapAngle, fmtTime } from '../core/math.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TIME = 60;
const ARC = 6.75;
const R = 0.121;
const REL_T = 0.15; // מהשחרור ועד שהכדור עוזב את היד
const JUMP = 2.35;
// נקודות חמות סביב הסל: זווית ומרחק
const SPOTS = [[0, 4.7], [-0.85, 5.1], [0.85, 5.1], [-1.3, 7.05], [1.3, 7.05], [0, 7.25], [0.62, 7.25], [-0.62, 7.25], [0.4, 3.6], [-0.4, 3.6]];
const _a = V();
const _b = V();
const _n = V();
const _f = V();
const _p = V();
const UP = V(0, 1, 0);

export default class Basketball extends AimSport {
  touchMode = ['stick', { act: 'basketball' }];
  get debugKeys() {
    return ['pts', 'made', 'shots', 'streak', 'dist', 'last'];
  }

  async setup() {
    const g = this.g;
    this.eq = equipOf(g.save, 'ball');
    const { outfit, colors } = outfitFor('basketball', lookOf(g.save));
    this.pl.setColors(colors);
    await this.pl.dress(outfit);
    g.kind = 'basketball';
    this.C = this.zone.court;
    this.hoop = this.zone.hoops[0];
    this.rimC = V(this.hoop.x, this.hoop.y, this.hoop.z);
    const mat = basketballMaterial(this.eq.id === 'ball0' ? [this.eq.c[0]] : this.eq.c);
    this.extra.push(mat, mat.map, mat.normalMap);
    this.balls = [0, 1, 2, 3].map(() => {
      const b = new Ball(R, 0.62, { cd: 0.5, cl: 0.7 });
      b.mesh = this.add(ballMesh(b, mat));
      return b;
    });
    this.sim = new Ball(R, 0.62, { cd: 0.5, cl: 0.7 });
    this.spot = this.add(groundRing(1.05, INK.sun));
    this.feeder();
    this.initPower();
  }
  // מתקן שמוסר כדורים
  feeder() {
    const b = new Builder();
    b.box('paint', 0.62, 0.5, 0.72, [0, 0.5, 0], 0, INK.signal, 0.04);
    b.box('paint', 0.5, 0.36, 0.5, [0, 0.93, -0.04], 0, '#20313a', 0.04);
    b.cyl('metal', 0.155, 0.155, 0.5, [0, 1.02, 0.34], [Math.PI / 2 - 0.2, 0, 0], '#20313a', 24);
    b.tube('metal', [[-0.42, 2.0, -0.42], [0.42, 2.0, -0.42], [0.42, 2.0, 0.42], [-0.42, 2.0, 0.42], [-0.42, 2.0, -0.42]], 0.018, INK.sun, 6);
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      b.rod('metal', [x * 0.42, 2.0, z * 0.42], [x * 0.16, 1.12, z * 0.16], 0.014, INK.sun, 6);
      b.cyl('rubber', 0.07, 0.07, 0.05, [x * 0.26, 0.07, z * 0.3], [0, 0, Math.PI / 2], '#1c1f21', 14);
      b.rod('metal', [x * 0.26, 0.07, z * 0.3], [x * 0.26, 0.3, z * 0.3], 0.016, '#20313a', 6);
    }
    const g = b.build(propMats(this.e));
    const m = this.balls[0].mesh;
    for (const [x, y, z] of [[0, 1.5, 0], [0.13, 1.68, 0.1], [-0.13, 1.69, -0.08], [0.02, 1.85, -0.12], [-0.1, 1.9, 0.13]]) {
      const c = new THREE.Mesh(m.geometry, m.material);
      c.position.set(x, y, z);
      c.rotation.set(x * 30, y * 9, z * 30);
      c.castShadow = true;
      g.add(c);
    }
    this.feed = this.add(g);
    this.feed.position.set(this.C.x + 13.1, 0, this.C.z - 5.3);
  }

  reset() {
    this.phase = 'ready';
    this.time = TIME;
    this.pts = 0;
    this.made = 0;
    this.shots = 0;
    this.threes = 0;
    this.streak = 0;
    this.bestRun = 0;
    this.swishes = 0;
    this.spin = 0;
    this.act = 'free';
    this.at = 9;
    this.over = false;
    this.endT = 0;
    this.dr = 0;
    this.dk = 0;
    this.last = '';
    this.initPower();
    const w = this.g.walker;
    w.place(this.hoop.x - 5.4, this.hoop.z + 0.6, Math.PI / 2);
    this.cam.yaw = Math.PI / 2;
    this.cam.pitch = 0.02;
    this.cam.look.set(w.pos.x, 1.7, w.pos.z);
    for (const b of this.balls) {
      b.on = false;
      b.mesh.visible = false;
      b.v.set(0, 0, 0);
      b.shot = null;
    }
    this.cur = this.balls[0];
    this.take(this.cur);
    this.setSpot(0);
    this.board();
    this.move(0.016, false);
    this.ballInHand(0.016);
  }
  board() {
    this.hud.main(this.pts, 'נקודות');
    this.hud.side(fmtTime(this.time, 0), 'זמן');
    this.hud.target('basketball', this.pts);
    this.hud.combo(null);
    this.hud.meter(null);
  }
  begin() {
    this.phase = 'play';
    this.board();
    this.toast('60 שניות', 'נקודה נוספת על קליעה מהטבעת הצהובה');
    this.au.whistle();
  }
  setSpot(i = null) {
    let k = i;
    if (k == null) do k = Math.floor(Math.random() * SPOTS.length); while (k === this.si);
    this.si = k;
    const [a, d] = SPOTS[k];
    this.spot.position.set(this.hoop.x - Math.cos(a) * d, 0.02, this.hoop.z + Math.sin(a) * d);
    this.spotT = 0;
  }
  get dist() {
    const w = this.g.walker.pos;
    return Math.hypot(w.x - this.hoop.x, w.z - this.hoop.z);
  }

  take(b) {
    this.cur = b;
    b.on = true;
    b.held = true;
    b.shot = null;
    b.mesh.visible = true;
    b.v.set(0, 0, 0);
    this.act = 'hold';
    this.dr = 0;
  }

  update(dt) {
    const play = this.phase === 'play';
    if (play && !this.over) {
      const t0 = this.time;
      this.time = Math.max(0, this.time - dt);
      if (this.time < 10 && Math.ceil(t0) !== Math.ceil(this.time) && this.time > 0) this.au.beep();
      if (this.time <= 0) {
        this.over = true;
        this.au.whistle(true);
        this.toast('הזמן נגמר', this.balls.some((b) => b.shot && !b.shot.done) ? 'הזריקה באוויר עוד נחשבת' : '');
        this.pw.on = false;
        this.hud.meter(null);
        if (this.act === 'charge') this.act = 'hold';
      }
      this.hud.side(fmtTime(this.time, this.time < 10 ? 1 : 0), 'זמן');
    }
    this.at += dt;
    this.move(dt, play && !this.over);
    this.shooting(dt, play && !this.over);
    this.passing(dt);
    this.stepBalls(dt);
    this.ballInHand(dt);
    // הנקודה החמה
    this.spotT += dt;
    const w = this.g.walker.pos;
    this.inSpot = Math.hypot(w.x - this.spot.position.x, w.z - this.spot.position.z) < 1.15;
    this.spot.material.opacity = (this.over ? 0 : 0.5 + 0.2 * Math.sin(this.spotT * 4) + (this.inSpot ? 0.25 : 0)) * smooth(0, 0.4, this.spotT);
    const s = 1 + 0.35 * smooth(0.4, 0, this.spotT);
    this.spot.scale.set(s, 1, s);
    if (this.over && !this.done) {
      this.endT += dt;
      const live = this.balls.some((b) => b.shot && !b.shot.done);
      if ((!live && this.endT > 0.8 && this.act !== 'shoot') || this.endT > 4.5) {
        const pct = this.shots ? Math.round((this.made / this.shots) * 100) : 0;
        this.finish(this.pts, [['קליעות', `${this.made} מתוך ${this.shots} (${pct}%)`], ['שלשות', this.threes], ['הרצף הארוך ביותר', this.bestRun], ['קליעות נקיות', this.swishes]]);
      }
    }
  }

  // ---- תנועה ----
  move(dt, on) {
    const w = this.g.walker;
    const i = this.in;
    const busy = this.act === 'charge' || this.act === 'shoot' || this.act === 'layup';
    if (this.act === 'layup') {
      // קפיצה לסל: התנופה ממשיכה
      const v = w.vel;
      w.pos.x += v.x * dt;
      w.pos.z += v.z * dt;
      this.zone.collide(w.pos, 0.3);
      if (this.at > 0.62) {
        v.multiplyScalar(0.5);
      }
      w.speed = Math.hypot(v.x, v.z);
      return;
    }
    const mv = on && !busy ? i.move : { x: 0, y: 0 };
    const toH = Math.atan2(this.hoop.x - w.pos.x, this.hoop.z - w.pos.z);
    const m = Math.hypot(mv.x, mv.y);
    const face = busy ? this.shotYaw : m < 0.1 && w.speed < 1.4 ? (this.act === 'hold' ? this.cam.yaw : toH) : undefined;
    w.maxRun = 3.5;
    w.maxSprint = 5.8;
    if (busy) {
      // בלימה חדה לפני הזריקה
      w.vel.x = damp(w.vel.x, 0, 12, dt);
      w.vel.z = damp(w.vel.z, 0, 12, dt);
    }
    const look = _a.set(this.hoop.x, 2.6, this.hoop.z).sub(w.pos).setY(1.0).applyAxisAngle(UP, -w.yaw).normalize().clone();
    w.update(dt, mv, { camYaw: this.cam.yaw, sprint: i.held('boost'), jump: false, face, look: m < 0.1 || busy ? look : null });
    w.maxRun = 3.7;
    w.maxSprint = 6.6;
    // מחוץ למגרש אין מעבר דרך הפתח בגדר
    w.pos.z = Math.min(w.pos.z, this.C.z + 8.6);
  }

  // ---- זריקה ----
  windowAt(d) {
    const c = lerp(0.44, 0.88, clamp((d - 1.2) / 9.2));
    let k = lerp(0.085, 0.05, clamp((d - 2) / 6));
    if (d > 8.2) k *= lerp(1, 0.45, clamp((d - 8.2) / 5));
    return { c, w: k * (this.eq.aim ?? 1) };
  }
  shooting(dt, on) {
    const w = this.g.walker;
    const pw = this.power(dt, { time: 0.92, hold: 0.2, enabled: on && this.act === 'hold' && this.at > 0.08 });
    if (pw === 'start') {
      this.act = 'charge';
      this.at = 0;
      this.pl.blend(0.14);
      this.runIn = w.speed;
      const v = w.vel;
      const d = this.dist;
      const dirK = (v.x * (this.hoop.x - w.pos.x) + v.z * (this.hoop.z - w.pos.z)) / (d * Math.max(0.1, w.speed));
      this.win = this.windowAt(d);
      this.shotYaw = Math.atan2(this.hoop.x - w.pos.x, this.hoop.z - w.pos.z);
      if (d < 3.3 && d > 0.9 && w.speed > 2.2 && dirK > 0.55) return this.startLayup();
    }
    if (this.act === 'charge') {
      if (!on) return null;
      // אזור המטרה זז קצת בזמן ריצה פנימה
      this.win = this.windowAt(this.dist);
      const { c, w: k } = this.win;
      this.hud.meter({ v: this.pw.v, lo: c - k, hi: c + k, label: this.dist > ARC ? 'שלוש נקודות' : 'שתי נקודות' });
      // כיוון הזריקה: מה שרואים במרכז המסך
      const off = this.offCenter(this.rimC);
      const a = Math.abs(off);
      const e = Math.sign(off) * (a < 0.1 ? a * 0.08 : 0.008 + (a - 0.1) * 0.9);
      const toH = Math.atan2(this.hoop.x - w.pos.x, this.hoop.z - w.pos.z);
      this.shotYaw = toH - e;
      if (pw === 'release') {
        this.act = 'shoot';
        this.at = 0;
        this.err = (this.pw.v - c) / k;
        this.pl.blend(0.05);
        this.shots++;
        this.from3 = this.dist > ARC;
        this.hot = this.inSpot;
        this.hud.meter({ v: this.pw.v, lo: c - k, hi: c + k, label: Math.abs(this.err) <= 0.4 ? 'מושלם' : Math.abs(this.err) <= 1 ? 'טוב' : this.err < 0 ? 'חלש מדי' : 'חזק מדי' });
        this.meterT = 0.9;
      }
    }
    if (this.meterT > 0) {
      this.meterT -= dt;
      if (this.meterT <= 0 && this.act !== 'charge') this.hud.meter(null);
    }
    if (this.act === 'shoot') {
      if (this.cur && this.at >= REL_T) this.release();
      if (this.at > 0.7) {
        this.act = 'free';
        this.at = 0;
        this.pl.blend(0.2);
      }
    }
    if (this.act === 'layup') {
      if (this.cur && this.at >= 0.36) this.release(true);
      if (this.at > 0.74) {
        this.act = 'free';
        this.at = 0;
        this.g.walker.loco.impact(-2.6);
        this.au.step('hard', 6);
        this.pl.blend(0.16);
      }
    }
    return null;
  }
  startLayup() {
    const w = this.g.walker;
    this.act = 'layup';
    this.at = 0;
    this.pw.on = false;
    this.hud.meter(null);
    this.shots++;
    this.from3 = false;
    this.hot = this.inSpot;
    this.err = clamp((w.speed - 3) * 0.12, 0, 0.5) * (Math.random() - 0.4);
    const d = this.dist;
    // עוצרים לפני העמוד: המהירות נבחרת כך שהקפיצה מסתיימת מתחת לסל
    const s = clamp((d - 0.75) / 0.55, 1.2, Math.max(2.4, w.speed));
    const yaw = Math.atan2(this.hoop.x - w.pos.x, this.hoop.z - w.pos.z);
    w.vel.set(Math.sin(yaw) * s, 0, Math.cos(yaw) * s);
    w.yaw = yaw;
    this.au.step('hard', 6);
    return null;
  }

  release(layup = false) {
    const b = this.cur;
    this.cur = null;
    b.held = false;
    const p0 = b.p.clone();
    const e = this.err;
    const a = Math.abs(e);
    const d = Math.hypot(p0.x - this.hoop.x, p0.z - this.hoop.z);
    const ang = layup ? 66 * DEG : lerp(60, 48.5, clamp((d - 1.5) / 6.5)) * DEG;
    const target = this.rimC.clone();
    // כיוון
    const yaw = Math.atan2(target.x - p0.x, target.z - p0.z);
    const toH = Math.atan2(this.hoop.x - this.g.walker.pos.x, this.hoop.z - this.g.walker.pos.z);
    const side = layup ? 0 : wrapAngle(this.shotYaw - toH) + (Math.random() - 0.5) * 0.008 * (0.35 + a);
    const spin = layup ? 4 : 13;
    const S = solveLaunch(this.sim, p0, target, ang, { spin });
    const k = 1 + (a <= 1 ? e * 0.0065 : Math.sign(e) * (0.0065 + Math.min(0.3, (a - 1) * (this.win?.w ?? 0.06) * 0.62)));
    const y = yaw + side;
    const h = Math.hypot(S.v.x, S.v.z) * k;
    b.v.set(Math.sin(y) * h, S.v.y * k, Math.cos(y) * h);
    b.w.set(-Math.cos(y) * spin, (Math.random() - 0.5) * 1.5, Math.sin(y) * spin);
    b.shot = { t: 0, three: this.from3, hot: this.hot, touched: false, done: false, side: 0, perfect: a <= 0.4, buzzer: this.over };
    this.au.push();
    this.want = 0.28; // זמן עד המסירה הבאה
  }

  // ---- מסירות ----
  passing(dt) {
    if (this.cur || this.over) return;
    this.want -= dt;
    const w = this.g.walker;
    if (!this.inc && this.want <= 0 && this.act === 'free') {
      // כדור שכבר סיים את תפקידו
      const b = this.balls.filter((q) => !q.held && (!q.shot || q.shot.done)).sort((p, q) => (q.idle ?? 99) - (p.idle ?? 99))[0];
      if (!b) return;
      this.inc = b;
      b.on = true;
      b.mesh.visible = true;
      b.shot = null;
      b.passed = true;
      const f = this.feed.position;
      const y = Math.atan2(w.pos.x - f.x, w.pos.z - f.z);
      b.p.set(f.x + Math.sin(y) * 0.6, 1.1, f.z + Math.cos(y) * 0.6);
      b.w.set(Math.cos(y) * 12, 0, -Math.sin(y) * 12);
      this.inT = clamp(Math.hypot(w.pos.x - f.x, w.pos.z - f.z) / 11.5, 0.42, 1.1);
      this.au.kick(0.35);
    }
    if (this.inc) {
      const b = this.inc;
      this.inT -= dt;
      const sy = Math.sin(w.yaw);
      const cy = Math.cos(w.yaw);
      _a.set(w.pos.x + sy * 0.34 + w.vel.x * Math.max(0, this.inT), w.pos.y + 1.2, w.pos.z + cy * 0.34 + w.vel.z * Math.max(0, this.inT));
      const T = Math.max(dt, this.inT);
      b.v.subVectors(_a, b.p).divideScalar(T);
      b.v.y += 0.5 * G * T;
      if (this.inT <= 0.02) {
        this.inc = null;
        b.passed = false;
        this.take(b);
        this.at = 0;
        this.catchT = 0;
        this.pl.blend(0.12);
        this.au.glove();
      }
    }
    this.feedYaw = Math.atan2(w.pos.x - this.feed.position.x, w.pos.z - this.feed.position.z);
    this.feed.rotation.y = dampAngle(this.feed.rotation.y, this.feedYaw, 6, dt);
  }

  // ---- כדורים ----
  stepBalls(dt) {
    const n = 4;
    const h = dt / n;
    const C = this.C;
    for (const b of this.balls) {
      if (!b.on || b.held) continue;
      if (b.passed) {
        b.v.y -= G * dt;
        b.p.addScaledVector(b.v, dt);
        b.turn(dt);
        b.mesh.position.copy(b.p);
        b.mesh.quaternion.copy(b.q);
        continue;
      }
      b.idle = b.v.lengthSq() < 0.2 ? (b.idle ?? 0) + dt : 0;
      const s = b.shot;
      if (s) s.t += dt;
      for (let i = 0; i < n; i++) {
        const py = b.p.y;
        b.step(h);
        for (const [hi, H] of this.zone.hoops.entries()) {
          if (Math.abs(b.p.x - H.x) > 1.2 || Math.abs(b.p.z - H.z) > 1.4 || b.p.y < 2.2) continue;
          _b.set(H.x, H.y, H.z);
          const r1 = b.ring(_b, H.r + 0.009, 0.0105, 0.56, 0.35);
          if (r1 > 0.25) {
            this.au.rim(clamp(r1 / 5, 0.15, 1));
            if (s) s.touched = true;
          }
          // הלוח והזרוע שמחזיקה את הטבעת
          const r2 = b.box(H.bx + H.s * 0.0, 2.9 + 0.525, H.z, 0.022, 0.525, 0.9, 0.66, 0.4);
          if (r2 > 0.25) {
            this.au.board(clamp(r2 / 6, 0.2, 1));
            if (s) s.touched = true;
          }
          b.box((H.bx + H.x + H.s * H.r) / 2, H.y - 0.005, H.z, Math.abs(H.bx - H.x - H.s * H.r) / 2, 0.02, 0.06, 0.5, 0.3);
          const rr = Math.hypot(b.p.x - H.x, b.p.z - H.z);
          if (py > H.y && b.p.y <= H.y && rr < H.r - 0.01 && b.v.y < 0) this.basket(b, H);
          // הרשת מאטה ומרכזת
          const under = H.y - b.p.y;
          if (under > 0 && under < 0.5 && rr < H.r + 0.04) {
            const k = 1 - Math.exp(-13 * h);
            b.v.x += ((H.x - b.p.x) * 7 - b.v.x) * k;
            b.v.z += ((H.z - b.p.z) * 7 - b.v.z) * k;
            if (b.v.y < -2.4) b.v.y += (-2.4 - b.v.y) * (1 - Math.exp(-16 * h));
          }
          this.zone.nets?.[hi]?.touch(b);
        }
        const g1 = b.ground(0, 0.77, 0.55, h);
        if (g1 > 0.6) {
          this.au.bounce(clamp(g1 / 6, 0.08, 1));
          if (s && !s.done) this.miss(b);
        }
        // גדרות
        const x1 = C.x + 16.1 - R;
        const x0 = C.x - 16.1 + R;
        const z1 = C.z + 9.55 - R;
        const z0 = C.z - 9.55 + R;
        if (b.p.x > x1) b.hit(_n.set(-1, 0, 0), b.p.x - x1, 0.4, 0.3);
        if (b.p.x < x0) b.hit(_n.set(1, 0, 0), x0 - b.p.x, 0.4, 0.3);
        if (b.p.z > z1) b.hit(_n.set(0, 0, -1), b.p.z - z1, 0.4, 0.3);
        if (b.p.z < z0) b.hit(_n.set(0, 0, 1), z0 - b.p.z, 0.4, 0.3);
      }
      if (s && !s.done && s.t > 5) this.miss(b);
      b.mesh.position.copy(b.p);
      b.mesh.quaternion.copy(b.q);
    }
  }

  basket(b, H) {
    this.au.net();
    const s = b.shot;
    if (!s || s.done || H !== this.hoop) return;
    s.done = true;
    this.made++;
    this.streak++;
    this.bestRun = Math.max(this.bestRun, this.streak);
    if (s.three) this.threes++;
    const clean = !s.touched;
    if (clean) this.swishes++;
    let p = s.three ? 3 : 2;
    const parts = [s.three ? 'שלשה' : clean ? 'נקי' : 'סל'];
    if (s.hot) {
      p++;
      parts.push('טבעת +1');
      this.setSpot();
    }
    if (this.streak >= 3) {
      p++;
      parts.push('רצף +1');
    }
    this.pts += p;
    this.last = parts.join(' ');
    this.hud.main(this.pts, 'נקודות');
    this.hud.target('basketball', this.pts);
    this.hud.combo(this.streak >= 2 ? `רצף ${this.streak}` : null, this.streak >= 3 ? 'נקודה נוספת לכל קליעה' : 'עוד קליעה לבונוס');
    const c = V(H.x, H.y + 0.25, H.z).project(this.e.camera);
    this.hud.pop(`+${p}`, (c.x + 1) / 2, (1 - c.y) / 2, s.three ? INK.sun : '#ffffff');
    if (s.buzzer) this.toast('על הבאזר', `+${p}`, 'gold');
    else if (clean && s.three) this.toast('שלשה נקייה', s.hot ? 'מהטבעת הצהובה' : '');
    this.au.good(Math.min(5, this.streak));
    if (this.streak >= 3 || s.buzzer) this.au.cheer(clamp(0.18 + this.streak * 0.05, 0, 0.6));
  }
  miss(b) {
    b.shot.done = true;
    if (this.streak >= 3) this.au.aww(0.3);
    this.streak = 0;
    this.hud.combo(null);
  }

  // ---- הכדור ביד ותנוחות ----
  // כף יד על הכדור: n מהיד אל מרכז הכדור, f כיוון האצבעות (מרחב הדמות)
  palm(side, c, n, f, pole) {
    const rig = this.pl.rig;
    _n.copy(n).normalize();
    _f.copy(f).addScaledVector(_n, -f.dot(_n)).normalize();
    const hq = rig.handQ(side, _f, _n);
    _p.copy(c).addScaledVector(_n, -(R + 0.018)).addScaledVector(_f, -0.085);
    rig.arm(side, _p, pole, hq);
    rig.fingers(side, 16, 24);
  }
  ballInHand(dt) {
    const grp = this.pl.group;
    const b = this.cur;
    if (this.act === 'charge' || this.act === 'shoot') this.shootPose(dt);
    else if (this.act === 'layup') this.layupPose(dt);
    else if (b) this.dribble(dt);
    else if (this.inc && this.inT < 0.3) {
      // ידיים מוכנות לקליטה
      const k = smooth(0.3, 0.05, this.inT);
      const c = V(0, 1.2, lerp(0.3, 0.42, k));
      this.palm('L', c, V(-0.9, 0, 0.3), V(0.1, 0.9, 0.5), V(0.6, -0.8, -0.2));
      this.palm('R', c, V(0.9, 0, 0.3), V(-0.1, 0.9, 0.5), V(-0.6, -0.8, -0.2));
    }
    if (b && this.bl) {
      // מהמרחב של הדמות אל העולם
      _a.copy(this.bl).applyQuaternion(grp.quaternion).add(grp.position);
      b.p.copy(_a);
      if (this.spinQ) b.turn(dt);
      b.mesh.position.copy(b.p);
      b.mesh.quaternion.copy(b.q);
    }
  }
  dribble(dt) {
    const w = this.g.walker;
    const moving = smooth(0.5, 1.4, w.speed);
    this.catchT = (this.catchT ?? 9) + dt;
    const want = moving > 0.3 && this.catchT > 0.12 ? 1 : 0;
    this.dk = damp(this.dk, want, want ? 9 : 7, dt);
    const T = lerp(0.62, 0.46, smooth(2, 5.5, w.speed));
    const pd = this.dr;
    if (this.dk > 0.05 || (this.dr > 0.02 && this.dr < 0.98)) this.dr += dt / T;
    if (pd < 0.58 && this.dr >= 0.58 && this.dk > 0.4) this.au.bounce(0.5);
    if (this.dr >= 1) this.dr = this.dk > 0.3 ? this.dr - 1 : 0;
    const f = this.dr;
    // גובה הכדור: ליווי ביד, דחיפה, רצפה וחזרה
    const top = 0.98;
    const lo = 0.74;
    let y;
    if (f < 0.34) y = lerp(lo, top, Math.sin((f / 0.34) * Math.PI));
    else if (f < 0.58) {
      const t = (f - 0.34) / 0.24;
      y = lerp(lo, R, t * (0.75 + 0.25 * t));
    } else {
      const t = (f - 0.58) / 0.42;
      y = lerp(R, lo, 1 - (1 - t) * (1 - t) * 0.75 - (1 - t) * 0.25);
    }
    const lean = smooth(1, 5, w.speed);
    const dribX = V(-0.36, y, 0.3 + lean * 0.16);
    const hold = V(-0.02, 1.13, 0.33);
    const k = this.dk;
    const c = hold.clone().lerp(dribX, smooth(0, 1, k));
    this.bl = c;
    this.spinQ = f > 0.34;
    this.cur.w.set(2, 0, 0);
    // יד ימין: על הכדור כשהוא למעלה, מחכה לו כשהוא יורד
    const handY = Math.max(y, 0.8) + 0.01;
    const hc = V(c.x, lerp(c.y, handY, k), c.z);
    this.palm('R', hc, V(lerp(0.85, 0.12, k), lerp(0.1, -1, k), lerp(0.45, 0.1, k)), V(lerp(-0.1, 0.05, k), lerp(0.75, 0.05, k), lerp(0.6, 1, k)), V(-0.7, -0.4, -0.7));
    if (k < 0.6) this.palm('L', c, V(-0.85, 0.1, 0.45), V(0.1, 0.75, 0.6), V(0.7, -0.6, -0.4));
  }

  // k: טעינה. מהשחרור: at
  shootPose(dt) {
    const w = this.g.walker;
    const rig = this.pl.rig;
    const grp = this.pl.group;
    const rel = this.act === 'shoot' ? this.at : -1;
    const c = this.act === 'charge' ? smooth(0, 0.26, this.at) : 1;
    w.yaw = dampAngle(w.yaw, this.shotYaw, 14, dt);
    const tk = clamp(rel - 0.05, 0, 9);
    const hy = Math.max(0, JUMP * tk - 0.5 * G * tk * tk);
    const air = hy > 0.002 && rel > 0 ? 1 : 0;
    const landed = rel > 0.05 + (2 * JUMP) / G;
    if (landed && !this.landed) {
      this.landed = true;
      this.au.step('hard', 5);
    }
    if (!landed) this.landed = false;
    const ext = rel < 0 ? 0 : smooth(-0.02, 0.09, rel);
    const land = landed ? Math.sin(clamp((rel - 0.53) / 0.17) * Math.PI) : 0;
    const crouch = lerp(0.03, 0.17, c) * (1 - ext) + land * 0.1;
    grp.position.set(w.pos.x, w.pos.y + hy, w.pos.z);
    grp.rotation.set(0, w.yaw, 0);
    rig.reset();
    rig.hip.set(0, -crouch, -0.05 * c * (1 - ext));
    const br = Math.sin(this.t * 2.2) * 0.4;
    rig.rot('hips', lerp(10, -2, ext) * c, -7, 0);
    rig.rot('spine', lerp(7, 0, ext) + br, 3, 0);
    rig.rot('chest', lerp(3, -4, ext), 4, 0);
    rig.torso();
    _a.set(this.hoop.x - w.pos.x, this.hoop.y - 1.7, this.hoop.z - w.pos.z).applyAxisAngle(UP, -w.yaw).normalize();
    rig.look(_a, 0.95);
    // רגליים
    const dang = air * smooth(0.02, 0.16, hy);
    for (const [s, sg, z] of [['L', 1, -0.05], ['R', -1, 0.07]]) {
      const heel = rel >= 0 && !air && !landed ? 28 * ext : 0;
      const pit = heel + dang * 38;
      _p.set(sg * 0.12, 0.085 + Math.sin(heel * DEG) * 0.125 - dang * 0.03, z - dang * 0.05);
      rig.leg(s, _p, eq(pit, sg * 8, 0), _f.set(sg * 0.16, 0, 1));
    }
    // הכדור: מהחזה אל מעל המצח, ואז קדימה ולמעלה
    const chest = V(-0.03, 1.12 - crouch, 0.33);
    const set = V(-0.09, 1.83 - crouch, 0.21);
    const mid = V(-0.05, 1.45 - crouch, 0.38);
    const u = this.act === 'charge' ? smooth(0.05, 0.42, this.at) : 1;
    const bl = chest.multiplyScalar((1 - u) * (1 - u)).addScaledVector(mid, 2 * u * (1 - u)).addScaledVector(set, u * u);
    if (rel >= 0) bl.lerp(V(-0.09, 2.2, 0.36), smooth(0, REL_T, rel) * 0.92 + clamp(rel / REL_T) * 0.08);
    this.bl = bl;
    this.spinQ = false;
    const gone = rel >= REL_T;
    if (!gone) {
      const q = u;
      this.palm('R', bl, V(lerp(0.75, 0.12, q), lerp(0.1, lerp(0.75, 0.3, ext), q), lerp(0.6, lerp(0.62, 0.95, ext), q)), V(lerp(-0.1, 0.05, q), lerp(0.8, lerp(0.6, 0.95, ext), q), lerp(0.4, lerp(-0.8, -0.2, ext), q)), V(-0.35, lerp(-0.9, -0.3, q), lerp(-0.2, 0.7, q)));
      this.palm('L', bl, V(-0.95, 0.1, lerp(0.3, 0.05, q)), V(0.05, 0.9, lerp(0.5, 0.1, q)), V(0.8, -0.4, lerp(-0.1, 0.35, q)));
    } else {
      // המשך תנועה: שורש כף היד נשבר קדימה
      const t = rel - REL_T;
      const drop = smooth(0.32, 0.55, t);
      const fl = smooth(0, 0.09, t) * (1 - drop * 0.6);
      _a.set(-0.1, lerp(2.05, 1.5, drop), lerp(0.33, 0.36, drop));
      _f.set(0.02, lerp(0.9, -0.62, fl), lerp(0.3, 0.8, fl));
      _n.set(0, lerp(0.2, -0.75, fl), lerp(0.95, -0.55, fl));
      rig.arm('R', _a.clone(), V(-0.5, -0.2, 0.6), rig.handQ('R', _f, _n));
      rig.fingers('R', 12, 14);
      _a.set(lerp(0.12, 0.24, smooth(0, 0.2, t)), lerp(1.95, 1.35, drop), lerp(0.3, 0.32, drop));
      rig.arm('L', _a.clone(), V(0.8, -0.4, 0.3), rig.handQ('L', V(-0.1, 0.95, 0.25), V(-0.9, -0.1, 0.2)));
      rig.fingers('L', 10, 12);
    }
  }
  layupPose() {
    const w = this.g.walker;
    const rig = this.pl.rig;
    const grp = this.pl.group;
    const t = this.at;
    const v0 = 3.05;
    const tk = clamp(t - 0.05, 0, 9);
    const hy = Math.max(0, v0 * tk - 0.5 * G * tk * tk);
    grp.position.set(w.pos.x, w.pos.y + hy, w.pos.z);
    grp.rotation.set(0, w.yaw, 0);
    const up = smooth(0, 0.24, t);
    const dn = smooth(0.45, 0.66, t);
    rig.reset();
    rig.hip.set(0, -0.09 * (1 - up) - 0.05 * dn, 0);
    rig.rot('hips', lerp(12, 1, up), 9 * up * (1 - dn), 0);
    rig.rot('spine', 2, 6 * up * (1 - dn), 3 * up);
    rig.rot('chest', -4 * up, 8 * up * (1 - dn), 4 * up);
    rig.torso();
    _a.set(this.hoop.x - w.pos.x, this.hoop.y - 1.5 - hy, this.hoop.z - w.pos.z).applyAxisAngle(UP, -w.yaw).normalize();
    rig.look(_a, 0.9, 70, 55);
    // ברך ימין מונפת, רגל שמאל נדחפת מהקרקע
    const kn = up * (1 - dn);
    rig.leg('R', V(-0.12, 0.085 + 0.42 * kn, 0.2 * kn + 0.02), eq(18 * kn, -4, 0), V(-0.1, 0.2, 1));
    rig.leg('L', V(0.1, 0.085 + 0.02 * up * (1 - dn), -0.14 * up * (1 - dn)), eq(46 * up * (1 - dn), 4, 0), V(0.1, 0, 1));
    const bl = V(-0.05, 1.15, 0.36).lerp(V(-0.2, 2.22, 0.3), smooth(0.02, 0.34, t));
    this.bl = bl;
    this.spinQ = false;
    if (this.cur) {
      this.palm('R', bl, V(0.05, lerp(0.4, 0.75, up), lerp(0.7, 0.55, up)), V(0, lerp(0.7, 0.7, up), lerp(0.5, -0.5, up)), V(-0.6, -0.4, 0.4));
      if (t < 0.2) this.palm('L', bl, V(-0.9, 0.2, 0.2), V(0, 0.9, 0.4), V(0.8, -0.5, 0.1));
      else rig.armFK('L', lerp(60, 20, dn), 34, 0, 62, 0);
    } else {
      rig.arm('R', V(-0.2, lerp(2.02, 1.3, dn), 0.3), V(-0.6, -0.3, 0.3), null);
      rig.armFK('L', lerp(60, 14, dn), 34, 0, 50, 0);
    }
  }

  camera(dt) {
    const w = this.g.walker;
    const i = this.in;
    const aim = this.act === 'charge' || this.act === 'shoot' || this.act === 'layup';
    // המצלמה נמשכת אל הסל כשלא מזיזים אותה
    const toH = Math.atan2(this.hoop.x - this.cam.pos.x, this.hoop.z - this.cam.pos.z);
    const near = smooth(1.2, 2.6, this.dist);
    this.zoom = damp(this.zoom ?? 0, aim ? 1 : 0, 4, dt);
    const idle = this.cam.idle;
    if (idle > (i.touch ? 0.35 : 0.8)) this.cam.pitch = damp(this.cam.pitch, lerp(0.05, -0.08, smooth(6, 2.5, this.dist)), 1.6, dt);
    this.cam.orbit(dt, w.pos, i, { dist: lerp(4.3, 3.7, this.zoom), height: 1.86, side: lerp(-0.42, -0.55, this.zoom), auto: idle > (i.touch ? 0.35 : 0.8) ? toH : null, autoK: (i.touch ? 3.2 : 1.8) * near, fov: lerp(58, 51, this.zoom), minPitch: -0.45, maxPitch: 0.7, follow: 11 });
  }
  intro(dt) {
    this.move(dt, false);
    this.ballInHand(dt);
    const w = this.g.walker.pos;
    this.introT = (this.introT ?? 0) + dt;
    const q = -0.9 + this.introT * 0.03;
    this.cam.shot(dt, V(w.x + Math.cos(q) * 3.6, 1.5, w.z - Math.sin(q) * 3.6), V(w.x + 0.6, 1.55, w.z), { fov: 46, rate: 3 });
  }
  dispose() {
    for (const b of this.balls) b.on = false;
    super.dispose();
  }
}
