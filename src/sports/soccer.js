// בעיטות עונשין: שמונה בעיטות מול שוער שלומד. כיוון, עוצמה, סיבוב, קורות ורשת.
import * as THREE from '../../vendor/three.min.js';
import { AimSport, solveDir } from './ballistic.js';
import { Ball, ballMesh, soccerMaterial } from './balls.js';
import { Keeper } from './keeper.js';
import { Locomotion } from '../human/moves.js';
import { eq } from '../human/rig.js';
import { outfitFor, lookOf, equipOf } from '../human/outfits.js';
import { groundRing, INK } from '../world/props.js';
import { DEG, clamp, damp, lerp, smooth, spline, dampAngle } from '../core/math.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const N = 8;
const R = 0.11;
const SPOT = 11;
const RUN_T = 0.98; // מהשחרור ועד הבעיטה
const HI = 0.82; // מעל זה הבעיטה בורחת
const RINGS = [[3.02, 1.92], [-3.02, 1.92], [3.08, 0.55], [-3.08, 0.55], [2.35, 1.25], [-2.35, 1.25], [1.5, 2.02], [-1.5, 2.02]];
const RR = 0.52;
const _a = V();
const _b = V();
// תנועת הרגל הבועטת ביחס לזמן הבעיטה. x לשמאל, y למעלה, z קדימה
const FX = [[-0.34, -0.12], [-0.17, -0.17], [-0.05, -0.17], [0, -0.13], [0.09, -0.06], [0.22, 0.07], [0.46, -0.05], [0.72, -0.11]];
const FY = [[-0.34, 0.16], [-0.17, 0.6], [-0.05, 0.31], [0, 0.17], [0.09, 0.5], [0.22, 0.95], [0.46, 0.46], [0.72, 0.085]];
const FZ = [[-0.34, -0.4], [-0.17, -0.6], [-0.05, -0.28], [0, 0.12], [0.09, 0.56], [0.22, 0.68], [0.46, 0.36], [0.72, 0.1]];
const FP = [[-0.34, 42], [-0.17, 72], [-0.05, 62], [0, 48], [0.09, 18], [0.22, -20], [0.46, 4], [0.72, 0]];

export default class Soccer extends AimSport {
  touchMode = ['aim', { act: 'soccer' }];
  get debugKeys() {
    return ['state', 'n', 'pts', 'goals', 'last'];
  }

  async setup() {
    const g = this.g;
    this.eq = equipOf(g.save, 'ball');
    const { outfit, colors } = outfitFor('soccer', lookOf(g.save));
    this.pl.setColors(colors);
    g.kind = 'soccer';
    const low = this.e.q.detail < 0.6;
    this.gx = this.zone.goal.x;
    this.hw = this.zone.goal.w / 2;
    this.gh = this.zone.goal.h;
    this.keeper = new Keeper(this.e, { x: this.gx + 0.34, lod: low ? 2.0 : 1.4 });
    this.group.add(this.keeper.ch.group);
    this.extra.push(this.keeper);
    await Promise.all([this.pl.dress(outfit), this.keeper.ready]);
    const mat = soccerMaterial(this.eq.id === 'ball0' ? ['#f4f2ea', '#1b2226'] : ['#f6f3e8', '#d8391f']);
    this.extra.push(mat, mat.map, mat.normalMap);
    this.ball = new Ball(R, 0.43, { cd: 0.23, cl: 0.85 });
    this.ball.mesh = this.add(ballMesh(this.ball, mat));
    this.sim = new Ball(R, 0.43, { cd: 0.23, cl: 0.85 });
    this.ring = this.add(groundRing(RR, INK.sun));
    this.ring.rotation.z = -Math.PI / 2;
    this.ring.renderOrder = 7;
    this.loco = new Locomotion();
    this.focus = V(this.gx + 5.5, 0, 0);
    this.bp = V(this.gx + SPOT, R + 0.012, 0);
    this.initPower();
  }

  reset() {
    this.phase = 'ready';
    this.n = 0;
    this.pts = this.goals = this.saves = this.streak = this.best = this.fast = 0;
    this.list = [];
    this.hist = 0;
    this.last = '';
    this.post = this.cut = this.gotRing = false;
    this.fadeIn = 0;
    this.zone.goalNet.busy = true;
    this.zone.screen.show('דו־קרב', 'שמונה בעיטות', 'soccer');
    this.round();
    this.pose(0.016);
  }
  begin() {
    this.phase = 'play';
    this.board();
    this.au.whistle();
    this.toast('בעיטה 1', this.say('כוונו עם העכבר והחזיקו רווח', 'גררו כדי לכוון והחזיקו את כפתור הבעיטה'));
  }
  board() {
    this.hud.main(this.pts, 'נקודות');
    this.hud.side(`${Math.min(N, this.n + 1)}/${N}`, 'בעיטה');
    this.hud.target('soccer', this.pts);
    this.hud.dots(this.list, N);
  }
  round() {
    this.state = 'aim';
    this.at = 0;
    this.kt = -9;
    this.res = null;
    this.spin = 0;
    this.pw.on = false;
    this.pw.armed = false;
    this.ty = 1.1;
    this.tz = 0;
    this.sw = Math.random() * 99;
    this.hit = null;
    this.net = 0;
    this.ball.p.copy(this.bp);
    this.ball.v.set(0, 0, 0);
    this.ball.w.set(0, 0, 0);
    this.ball.q.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, 0));
    this.keeper.reset();
    // מיקום פתיחה לבועט ימני: מאחור ומשמאל לכדור
    this.kp = V(this.bp.x + 2.75, 0, 1.3);
    this.ky = Math.atan2(this.bp.x - this.kp.x, this.bp.z - this.kp.z);
    this.k0 = this.kp.clone();
    const [z, y] = RINGS[Math.floor(Math.random() * RINGS.length)];
    this.rz = z;
    this.ry = y;
    this.ring.position.set(this.gx - 0.02, y, z);
    this.ringT = 0;
    // תוכנית השוער: ניחוש לפני הבעיטה, או תגובה אחריה
    const L = this.n / (N - 1);
    const guess = Math.random() < lerp(0.42, 0.62, L);
    const ps = clamp(0.5 + this.hist * 0.3, 0.2, 0.8);
    this.kplan = { guess, side: Math.random() < ps ? 1 : -1, y: lerp(0.35, 1.45, Math.random()), z: lerp(1.9, 2.75, Math.random()), react: lerp(0.33, 0.2, L), v: lerp(3.7, 4.6, L), err: lerp(0.42, 0.2, L), told: false, went: false };
    this.pl.blend(0);
  }

  update(dt) {
    this.at += dt;
    this.t += dt;
    const play = this.phase === 'play';
    if (this.state === 'aim') this.aiming(dt, play);
    else if (this.state === 'run') {
      this.curl(dt);
      this.kt += dt;
      const kp = this.kplan;
      if (kp.guess && !kp.told && this.kt > -0.42) {
        kp.told = true;
        this.keeper.tell(kp.side);
      }
      if (this.kt >= 0) this.strike();
    } else {
      this.kt += dt;
      this.flight(dt);
    }
    this.keep(dt);
    this.net_(dt);
    this.pose(dt);
    this.ball.mesh.position.copy(this.ball.p);
    this.ball.mesh.quaternion.copy(this.ball.q);
    this.ringT += dt;
    const on = this.state === 'aim' || this.state === 'run' || this.state === 'ball';
    this.ring.material.opacity = damp(this.ring.material.opacity, on ? 0.62 + 0.2 * Math.sin(this.ringT * 4) : this.gotRing ? 0.9 : 0, on ? 6 : 3, dt);
    this.cross();
    if (this.state === 'after' && !this.done) this.after();
    if (this.fadeIn > 0) {
      this.fadeIn = Math.max(0, this.fadeIn - dt * 3.6);
      this.e.post.fx.fade = this.fadeIn;
    }
  }

  // ---- כיוון ועוצמה ----
  curl(dt) {
    this.spin = damp(this.spin, clamp(-this.in.move.x, -1, 1), 7, dt);
  }
  aiming(dt, play) {
    const i = this.in;
    const low = i.held('boost');
    const l = this.smoothLook(dt, 24);
    if (play) {
      this.tz = clamp(this.tz - l.x * 14, -4.7, 4.7);
      this.ty = clamp(this.ty - l.y * 14, 0.12, 3.1);
      this.curl(dt);
    }
    if (low) this.ty = damp(this.ty, Math.min(this.ty, 0.75), 5, dt);
    const ev = this.power(dt, { time: 1.02, hold: 0.3, enabled: play && this.at > 0.35 });
    if (ev === 'start') this.sw = Math.random() * 99;
    const amp = (this.pw.on ? 0.1 + 0.22 * this.pw.v : 0.05) * (low ? 0.3 : 1) / (this.eq.aim ?? 1);
    const s = this.sway(this.t, amp, this.sw);
    this.az = this.tz + s.x;
    this.ay = Math.max(0.12, this.ty + s.y);
    if (this.pw.on) {
      const v = this.speedAt(this.pw.v, low);
      this.hud.meter({ v: this.pw.v, lo: 0.46, hi: HI, label: `${Math.round(v * 3.6)} קמ״ש${this.spinName()}` });
    }
    if (ev === 'release') {
      this.shot = { v: this.pw.v, low, y: this.ay, z: this.az };
      this.state = 'run';
      this.at = 0;
      this.kt = -RUN_T;
      this.hud.meter({ v: this.pw.v, lo: 0.46, hi: HI, label: this.pw.v > HI ? 'חזק מדי' : this.pw.v < 0.3 ? 'חלש' : 'טוב' });
      this.zone.cheer(0.2);
    }
  }
  spinName() {
    return Math.abs(this.spin) < 0.35 ? '' : `, סיבוב ${this.spin > 0 ? 'שמאלה' : 'ימינה'}`;
  }
  speedAt(v, low) {
    return low ? lerp(13, 21.5, v) : lerp(14.5, 31, v);
  }
  strike() {
    const s = this.shot;
    const b = this.ball;
    const over = clamp((s.v - HI) / (1 - HI));
    const rnd = () => Math.random() + Math.random() - 1;
    const e = (0.13 + 0.5 * over) * (s.low ? 0.45 : 1) / (this.eq.aim ?? 1);
    const T = V(this.gx, Math.max(0.12, s.y + rnd() * e * 0.8 + over * over * 1.9), s.z + rnd() * e);
    const sp = this.speedAt(s.v, s.low);
    const cu = Math.abs(this.spin) > 0.25 ? this.spin : 0;
    const w = V(0, cu * lerp(44, 58, s.v), sp * 0.6);
    const q = solveDir(this.sim, this.bp, T, sp, w);
    b.p.copy(this.bp);
    b.v.copy(q.v);
    b.w.copy(w);
    this.state = 'ball';
    this.at = 0;
    this.kt = 0;
    this.T = q.t;
    this.sp = sp;
    this.cu = cu;
    this.fast = Math.max(this.fast, sp);
    this.au.kick(clamp(sp / 28, 0.4, 1));
    this.cam.shake(0.012 + sp * 0.0006, 0.16);
    this.fx.burst(9, { p: [this.bp.x, 0.05, this.bp.z], v: [-1.2, 0.9, 0], size: 0.03, grow: 0.4, life: 0.6, alpha: 0.9, color: [0.24, 0.38, 0.14], kind: 2, gravity: 9, drag: 1 }, 1.2, 0.8);
    this.hist = this.hist * 0.7 + Math.sign(T.z) * 0.3 * clamp(Math.abs(T.z));
    if (this.kplan.guess) this.predictGuess();
  }

  // ---- השוער ----
  // נקודת החצייה בקו השוער, לפי מה שרואים כרגע
  cross_(spin) {
    const s = this.sim;
    s.copy(this.ball);
    if (!spin) s.w.set(0, 0, 0);
    let t = 0;
    const X = this.keeper.x + 0.3;
    while (s.p.x > X && t < 2.2) {
      s.step(1 / 120);
      s.ground(0.012, 0.5, 0.4, 1 / 120);
      t += 1 / 120;
    }
    return { y: s.p.y, z: s.p.z, t };
  }
  predictGuess() {
    const k = this.kplan;
    const c = this.cross_(true);
    k.went = true;
    this.keeper.go(k.side * k.z, k.y, Math.max(0.3, c.t), k.v);
  }
  keep(dt) {
    const K = this.keeper;
    const k = this.kplan;
    if (this.state === 'ball' && this.ball.p.x > K.x) {
      if (!k.guess && !k.went && this.kt >= k.react) {
        k.went = true;
        const c = this.cross_(false); // הסיבוב עדיין לא נראה
        const r = () => Math.random() + Math.random() - 1;
        const z = clamp(c.z + r() * k.err, -3.5, 3.5);
        const y = clamp(c.y + r() * k.err * 0.7, 0.12, 2.5);
        K.go(z, y, c.t, k.v);
        this.kSeen = { z, y };
      }
      // תיקון ידיים כשהכדור קרוב
      if (this.kt > k.react + 0.1) {
        const c = this.cross_(true);
        K.read(c.z, c.y);
      }
    }
    K.lost = this.res === 'goal';
    K.update(dt, this.ball);
    if (K.landed) {
      K.landed = false;
      this.au.thud(0.35);
    }
    if (K.has) K.carry(this.ball, dt);
  }

  // ---- הכדור ----
  flight(dt) {
    const b = this.ball;
    if (this.keeper.has) return;
    const n = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / n;
    const gx = this.gx;
    const W = this.hw + 0.06;
    const H = this.gh + 0.06;
    for (let i = 0; i < n; i++) {
      const px = b.p.x;
      const py = b.p.y;
      const pz = b.p.z;
      b.step(h);
      const g = b.ground(0.012, 0.55, 0.45, h);
      if (g > 1) this.au.bounce(clamp(g / 12, 0.05, 0.4));
      // קורות
      let c = 0;
      for (const s of [-1, 1]) c = Math.max(c, b.rod(_a.set(gx, 0, s * W), _b.set(gx, H, s * W), 0.06, 0.62, 0.2));
      c = Math.max(c, b.rod(_a.set(gx, H, -W), _b.set(gx, H, W), 0.06, 0.62, 0.2));
      if (c > 0.8) {
        this.au.post();
        this.post = true;
        this.cam.shake(0.03, 0.25);
      }
      // חציית קו השער
      if (!this.res && px >= gx - R && b.p.x < gx - R) {
        const k = (px - gx + R) / Math.max(1e-6, px - b.p.x);
        const y = lerp(py, b.p.y, k);
        const z = lerp(pz, b.p.z, k);
        if (Math.abs(z) < this.hw && y < this.gh) this.goal(y, z);
        else this.out(y, z);
      }
      if (this.res !== 'goal' || b.p.x > gx - 0.1) {
        const t = this.keeper.touch(b);
        if (t) {
          if (!this.hit) {
            this.hit = t.part;
            this.hitT = this.kt;
            this.au.glove();
            this.zone.cheer(0.3);
          }
          if (t.part === 'catch') {
            this.stop('catch');
            return;
          }
        }
      }
      // עומק הרשת עוצר את הכדור
      if (b.p.x < gx - 0.2 && Math.abs(b.p.z) < this.hw + 0.4 && b.p.y < this.gh + 0.2) {
        const dp = gx - 0.86 - 0.98 * (1 - b.p.y / this.gh) - b.p.x;
        if (dp > 0) {
          b.v.x += dp * 120 * h;
          b.v.multiplyScalar(1 - 15 * h);
        }
        const sz = Math.abs(b.p.z) - (this.hw - R);
        if (sz > 0) {
          b.v.z -= Math.sign(b.p.z) * sz * 130 * h;
          b.v.multiplyScalar(1 - 13 * h);
        }
        const sy = b.p.y - (this.gh - R);
        if (sy > 0) {
          b.v.y -= sy * 130 * h;
          b.v.multiplyScalar(1 - 10 * h);
        }
      }
    }
    if (this.res) return;
    // כדור שלא ייכנס
    const slow = b.v.length() < 1.2 && b.p.x < this.bp.x - 1;
    if (this.hit && (b.v.x > 0.4 || slow) && this.kt > this.hitT + 0.35) this.stop('save');
    else if (this.post && b.v.x > 0.2) this.stop('post');
    else if (slow || this.kt > 3.2) this.stop(this.hit ? 'save' : 'weak');
  }
  net_(dt) {
    const n = this.zone.goalNet;
    const b = this.ball;
    const near = b.p.x < this.gx - 0.02 && b.p.x > this.gx - 2.6 && Math.abs(b.p.z) < 4.4 && b.p.y < 3 && !this.keeper.has;
    if (near) {
      const h = n.step(dt, { p: _a.set(-b.p.z, b.p.y, b.p.x - this.gx), r: R });
      if (h && !this.net && b.v.length() > 1) {
        this.net = 1;
        this.au.goalNet();
      }
    } else n.step(dt);
  }

  // ---- תוצאות ----
  goal(y, z) {
    this.res = 'goal';
    this.goals++;
    this.streak++;
    this.best = Math.max(this.best, this.streak);
    let p = 100;
    const parts = [];
    const cz = smooth(1.5, 3.3, Math.abs(z));
    const cy = Math.max(smooth(1.5, 2.2, y), smooth(0.7, 0.25, y) * 0.6);
    const c = Math.round((25 * cz + 25 * cz * cy) / 5) * 5;
    if (c >= 15) {
      p += c;
      parts.push(y > 1.55 ? 'חיבור' : 'פינה');
    }
    this.gotRing = Math.hypot(z - this.rz, y - this.ry) < RR + 0.05;
    if (this.gotRing) {
      p += 50;
      parts.push('טבעת');
    }
    if (this.post) {
      p += 20;
      parts.push('מהקורה פנימה');
    }
    if (this.cu) {
      p += 10;
      parts.push('כדור מסובב');
    }
    this.pts += p;
    this.list.push(true);
    this.last = `goal ${p} y${y.toFixed(2)} z${z.toFixed(2)} v${this.sp.toFixed(0)}`;
    this.toast('גול!', `${p} נקודות${parts.length ? ': ' + parts.join(', ') : ''}`, 'gold');
    this.zone.cheer(1);
    this.au.cheer(0.75 + 0.05 * Math.min(5, this.streak));
    this.au.good(Math.min(6, this.streak));
    this.zone.screen.show('גול!', `${this.goals} מתוך ${this.n + 1}`, 'soccer', '#123f2c');
    this.end();
  }
  out(y, z) {
    this.res = 'miss';
    const why = y > this.gh ? 'מעל המשקוף' : Math.abs(z) > this.hw ? 'ליד הקורה' : 'החוצה';
    this.fail('החטאה', why);
  }
  stop(k) {
    if (this.res) return;
    this.res = k;
    if (k === 'catch' || k === 'save') {
      this.saves++;
      this.fail('השוער עצר', k === 'catch' ? 'ותפס את הכדור' : this.kplan.guess ? 'הוא ניחש את הצד' : 'הכדור היה בהישג ידו');
    } else this.fail(k === 'post' ? 'קורה!' : 'חלש מדי', k === 'post' ? 'קרוב מאוד' : this.say('החזיקו את הרווח יותר זמן', 'החזיקו את הכפתור יותר זמן'));
  }
  fail(a, b) {
    this.streak = 0;
    this.list.push(false);
    this.last = `${a} ${b} v${this.sp.toFixed(0)}`;
    this.toast(a, b, 'bad');
    this.au.aww(0.8);
    this.zone.screen.show(a, `${this.goals} מתוך ${this.n + 1}`, 'soccer', '#5a2018');
    this.end();
  }
  end() {
    this.state = 'after';
    this.at = 0;
    this.board();
    this.hud.meter(null);
  }
  after() {
    const last = this.n + 1 >= N;
    const T = this.res === 'goal' ? 2.75 : 2.5;
    if (!last) this.e.post.fx.fade = Math.max(this.fadeIn ?? 0, smooth(T - 0.28, T, this.at));
    if (this.at < T + (last ? 0.3 : 0.03)) return;
    if (last) {
      this.zone.screen.idle();
      this.finish(this.pts, [['שערים', `${this.goals} מתוך ${N}`], ['עצירות של השוער', this.saves], ['הרצף הארוך ביותר', this.best], ['הבעיטה החזקה ביותר', `${Math.round(this.fast * 3.6)} קמ״ש`]]);
      return;
    }
    this.n++;
    this.post = false;
    this.cut = false;
    this.gotRing = false;
    this.kSeen = null;
    this.round();
    this.board();
    this.cam.snap();
    this.fadeIn = 1;
    this.au.whistle();
  }

  // ---- הכיוון על המסך ----
  cross() {
    const on = (this.state === 'aim' && this.phase === 'play') || this.state === 'run';
    if (!on) return this.hud.cross(null);
    const s = this.state === 'run' ? this.shot : { y: this.ay, z: this.az };
    _a.set(this.gx, s.y, s.z).project(this.e.camera);
    this.hud.cross((_a.x + 1) / 2, (1 - _a.y) / 2, this.pw.on ? lerp(54, 38, this.pw.v) : 46, this.state === 'run' ? 0.55 : 1);
    return null;
  }

  // ---- הבועט ----
  pose(dt) {
    const rig = this.pl.rig;
    const g = this.pl.group;
    const k = this.kt;
    const B = this.bp;
    // נקודת האגן ברגע הבעיטה
    const tz = this.shot?.z ?? this.tz;
    const yk = Math.atan2(this.gx - B.x, tz * 0.7 - B.z);
    const f = _a.set(Math.sin(yk), 0, Math.cos(yk)).clone();
    const l = V(f.z, 0, -f.x);
    const K = V(B.x, 0, B.z).addScaledVector(f, -0.2).addScaledVector(l, 0.16);
    if (this.state === 'aim' || this.state === undefined) {
      this.ky = Math.atan2(B.x - this.kp.x, B.z - this.kp.z);
      g.position.set(this.k0.x, 0, this.k0.z);
      g.rotation.set(0, this.ky, 0);
      const c = this.pw.on ? smooth(0, 0.3, this.pw.t) : 0;
      _b.set(this.gx - g.position.x, 0.2, (this.az ?? 0) - g.position.z).applyAxisAngle(V(0, 1, 0), -this.ky).normalize();
      this.loco.update(rig, { speed: 0, accel: 0, turn: 0, air: false, vy: 0, dt, look: _b, lean: 9 * c });
      // ידיים על המותניים בזמן ההמתנה
      const w = 1 - c;
      if (w > 0.5) for (const [s, q] of [['L', 1], ['R', -1]]) {
        rig.arm(s, V(q * 0.185, 1.03, 0.03), V(q, 0.1, -0.55), rig.handQ(s, V(-q * 0.35, -0.25, 0.75), V(-q * 0.9, 0, -0.35)));
        rig.fingers(s, 22, 26);
      }
      return;
    }
    if (k < -0.32) {
      // ריצת גישה
      const t = clamp((k + RUN_T) / (RUN_T - 0.02));
      const s = Math.pow(t, 1.55);
      const L = K.distanceTo(this.k0);
      const p = this.k0.clone().lerp(K, s);
      const v = ((1.55 * L) / RUN_T) * Math.pow(t, 0.55);
      const y = Math.atan2(K.x - this.k0.x, K.z - this.k0.z);
      this.ky = dampAngle(this.ky, y, 12, dt);
      g.position.copy(p);
      g.rotation.set(0, this.ky, 0);
      _b.set(B.x - p.x, -1.35, B.z - p.z).applyAxisAngle(V(0, 1, 0), -this.ky).normalize();
      this.loco.update(rig, { speed: v, accel: 3, turn: 0, air: false, vy: 0, dt, look: _b });
      this.kicked = false;
      return;
    }
    if (k < 0.78) {
      if (!this.kicked) {
        this.kicked = true;
        this.pl.blend(0.12);
        this.y0 = this.ky;
      }
      this.kickPose(k, K, f, l, yk);
      return;
    }
    // אחרי הבעיטה: שמחה או אכזבה
    if (this.kicked) {
      this.kicked = false;
      this.pl.blend(0.28);
      this.joyT = 0;
    }
    this.joyT += dt;
    const j = this.joyT;
    g.position.copy(this.kEnd);
    g.rotation.set(0, dampAngle(g.rotation.y, yk, 5, dt), 0);
    const joy = this.res === 'goal';
    const hop = joy ? Math.abs(Math.sin(j * 6.2)) * 0.16 * smooth(1.9, 1.2, j) : 0;
    g.position.y = hop;
    _b.copy(this.ball.p).sub(g.position).setY(joy ? 0.2 : -0.5).applyAxisAngle(V(0, 1, 0), -g.rotation.y).normalize();
    this.loco.update(rig, { speed: 0, accel: 0, turn: 0, air: false, vy: 0, dt, look: _b, lean: joy ? -5 : 5 });
    if (!this.res) return;
    for (const [s, q] of [['L', 1], ['R', -1]]) {
      if (joy) {
        rig.arm(s, V(q * 0.36, 1.98 + Math.sin(j * 12.4 + q) * 0.03, 0.06), V(q, -0.2, -0.3), rig.handQ(s, V(q * 0.15, 1, 0), V(-q * 0.8, 0, 0.5)));
        rig.fingers(s, 80, 92);
      } else {
        rig.arm(s, V(q * 0.125, 1.72, -0.02), V(q, -0.1, 0.35), rig.handQ(s, V(-q * 0.7, 0.55, -0.35), V(-q * 0.35, -0.8, -0.1)));
        rig.fingers(s, 14, 18);
      }
    }
  }
  kickPose(k, K, f, l, yk) {
    const rig = this.pl.rig;
    const g = this.pl.group;
    // האגן ממשיך קדימה ונבלם על הרגל הדורכת
    const L = K.distanceTo(this.k0);
    const v = (1.55 * L) / RUN_T;
    const dir = V().subVectors(K, this.k0).normalize();
    const p = K.clone();
    if (k < 0) p.addScaledVector(dir, k * v * 0.78);
    else p.addScaledVector(f, 0.34 * (1 - Math.exp(-5 * k)));
    const y = this.y0 + (yk - this.y0) * smooth(-0.3, -0.02, k);
    this.ky = y;
    g.position.copy(p);
    g.rotation.set(0, y, 0);
    this.kEnd = p.clone();
    const S = (a) => spline(a, k);
    const back = smooth(-0.32, -0.16, k) * smooth(0, -0.1, k);
    const fol = smooth(0, 0.18, k) * smooth(0.75, 0.4, k);
    rig.reset();
    const cr = spline([[-0.32, 0.05], [-0.1, 0.1], [0, 0.075], [0.2, 0.02], [0.5, 0.05], [0.78, 0.03]], k);
    rig.hip.set(0, -cr, 0);
    const pit = spline([[-0.32, 10], [-0.16, -9], [0, 13], [0.14, 25], [0.4, 13], [0.78, 5]], k);
    const lean = spline([[-0.32, -3], [-0.1, -13], [0, -16], [0.2, -9], [0.5, -2], [0.78, 0]], k);
    const tw = spline([[-0.32, -4], [-0.16, -24], [0, 4], [0.18, 24], [0.5, 8], [0.78, 0]], k);
    rig.rot('hips', pit * 0.35, tw, lean * 0.6);
    rig.rot('spine', pit * 0.4, -tw * 0.5, lean * 0.25);
    rig.rot('chest', pit * 0.25, -tw * 0.7, lean * 0.1);
    rig.torso();
    const loc = (w) => w.sub(g.position).applyAxisAngle(V(0, 1, 0), -y);
    const lk = loc(k < 0.12 ? this.bp.clone() : this.ball.p.clone()).sub(V(0, 1.6, 0)).normalize();
    rig.look(lk, 0.95, 70, 60);
    // רגל דורכת ליד הכדור
    const plant = loc(V(this.bp.x, 0.085, this.bp.z).addScaledVector(l, 0.27).addScaledVector(f, -0.02));
    const pre = smooth(-0.32, -0.16, k);
    const lift = smooth(0.12, 0.34, k) * smooth(0.78, 0.6, k);
    const free = smooth(0.5, 0.78, k);
    const pf = V(0.13, 0.12, 0.42).lerp(plant, pre).lerp(V(0.12, 0.085, 0.02), free);
    pf.y += lift * 0.05 + Math.sin(clamp((k + 0.32) / 0.16) * Math.PI) * 0.12;
    rig.leg('L', pf, eq(lift * 26 - (1 - pre) * 12, (yk - y) / DEG + 4, 0), V(0.22, 0, 1));
    const an = V(S(FX), S(FY), S(FZ));
    rig.leg('R', an, eq(S(FP), -6 + 18 * fol, 0), V(-0.35 - back * 0.5, 0.1, 1));
    // זרועות מאזנות
    rig.armFK('L', spline([[-0.32, 25], [-0.16, 52], [0, 12], [0.2, -34], [0.6, 5]], k), spline([[-0.32, 40], [-0.16, 74], [0, 66], [0.2, 44], [0.7, 18]], k), 0, 26, 0);
    rig.armFK('R', spline([[-0.32, -20], [-0.16, -46], [0, -10], [0.2, 48], [0.7, 8]], k), spline([[-0.32, 26], [-0.16, 36], [0.1, 34], [0.7, 16]], k), 0, 44, 0);
    rig.fingers('L', 16, 20);
    rig.fingers('R', 16, 20);
  }

  // ---- מצלמה ----
  fit(deg, min) {
    // רוחב השער חייב להיכנס גם במסך צר
    const a = this.e.camera.aspect || 1.7;
    return Math.max(min, (2 * Math.atan(Math.tan((deg * DEG) / 2) / a)) / DEG);
  }
  camera(dt) {
    const B = this.bp;
    const cz = this.e.camera.aspect < 0.8 ? -0.12 : -0.7;
    if (this.state === 'aim' || this.state === 'run') {
      const k = this.state === 'run' ? smooth(0, RUN_T, this.at) : 0;
      const z = this.az ?? 0;
      // גובה המצלמה נבחר כך שהבועט לא מסתיר את השער
      this.cam.shot(dt, V(B.x + lerp(7.6, 6.9, k), lerp(2.95, 2.85, k), cz), V(this.gx, lerp(-0.42, -0.3, k), clamp(z, -3, 3) * 0.12), { fov: this.fit(30, 31), rate: 5 });
      return;
    }
    // אחרי הבעיטה: קודם השער, ואז הבועט
    if (this.state === 'after' && this.at > 1.3) {
      if (!this.cut) {
        this.cut = true;
        this.cam.snap();
      }
      const p = this.pl.group.position;
      const q = (this.at - 1.3) * 0.12;
      this.cam.shot(dt, V(p.x - 2.9 + q, 1.42, p.z - 1.25 + q), V(p.x, 1.28, p.z), { fov: this.fit(34, 38), rate: 6 });
      return;
    }
    const b = this.ball.p;
    const u = smooth(0, 1.6, this.kt);
    const out = this.res === 'miss';
    const tx = this.keeper.has ? this.keeper.p : b;
    const lz = clamp(tx.z, -3.4, 3.4);
    this.cam.shot(dt, V(lerp(B.x + 6.9, B.x - 1.6, u), lerp(2.85, 1.75, u), lerp(cz, lz * 0.3 - 0.5, u)), V(this.gx, lerp(-0.3, clamp(out ? 1.4 : tx.y, 0.7, 1.6), smooth(0, 0.5, this.kt)), lerp(0, lz * 0.6, smooth(0, 0.35, this.kt))), { fov: lerp(this.fit(30, 31), this.fit(34, 40), u), rate: 4.5 });
  }
  intro(dt) {
    this.t += dt;
    this.keeper.update(dt, this.ball);
    this.pose(dt);
    this.ball.mesh.position.copy(this.ball.p);
    this.ball.mesh.quaternion.copy(this.ball.q);
    const p = this.k0;
    const a = 2.5 + Math.sin(this.t * 0.2) * 0.1;
    this.cam.shot(dt, V(p.x + Math.cos(a) * 3.4, 1.35, p.z - Math.sin(a) * 3.4), V(p.x, 1.05, p.z), { fov: 44, rate: 2 });
  }
  dispose() {
    this.zone.goalNet.busy = false;
    this.zone.screen.idle();
    super.dispose();
  }
}
