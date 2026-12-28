// גלישת גלים. הגולש נע על פני הגל בקואורדינטות של הגל עצמו:
// a = מרחק לפני הקצף לאורך הגל, v = מיקום על החתך (5 שפה, 13 שפל).
import * as THREE from '../../vendor/three.min.js';
import { Sport } from './base.js';
import { ride, paddle, sitBoard } from '../human/poses.js';
import { Ragdoll } from '../human/ragdoll.js';
import { outfitFor, lookOf, equipOf } from '../human/outfits.js';
import { surfboardGeo } from '../world/zone-beach.js';
import { propMats } from '../world/props.js';
import { G, clamp, lerp, smooth, damp, dampAngle, wrapAngle, Spring, DEG } from '../core/math.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const DIR = -1; // הגל מתקלף לצד ימין של המסך
const C = 3.7;
const WAIT = V(26, 0, 98);
const PADDLE = 1.75;

export default class Surf extends Sport {
  touchMode = ['stick', { act: 'jump' }];

  async setup() {
    this.eq = equipOf(this.g.save, 'surf');
    const { outfit, colors } = outfitFor('surf', lookOf(this.g.save));
    this.pl.setColors(colors);
    await this.pl.dress(outfit);
    this.pl.u.uWet.value = 0.75;
    this.g.kind = 'surf';
    // גלשן
    const L = this.eq.id === 'surf0' ? 2.05 : 1.86;
    const geo = surfboardGeo(L, 0.52);
    const [c1, c2] = this.eq.c.map((c) => new THREE.Color(c));
    const p = geo.attributes.position;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i) / L;
      const x = p.getX(i);
      const c = Math.abs(z - 0.12) < 0.055 || Math.abs(x) < 0.006 ? c2 : c1;
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.board = new THREE.Group();
    const m = new THREE.Mesh(geo, propMats(this.e).paint);
    m.castShadow = m.receiveShadow = true;
    this.board.add(m);
    for (const [x, z] of [[0, -L * 0.42], [0.13, -L * 0.33], [-0.13, -L * 0.33]]) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.14, 4), propMats(this.e).paint);
      f.scale.x = 0.1;
      f.rotation.x = Math.PI - 0.35;
      f.position.set(x, -0.075, z);
      this.board.add(f);
    }
    this.add(this.board);
    this.L = L;
    this.water = this.zone.water;
    this.wave = this.water.wave;
    this.rag = new Ragdoll();
    this.pos = V();
    this.focus = this.pos;
    this.bq = new THREE.Quaternion();
    this.up = V(0, 1, 0);
    this.fwd = V(0, 0, -1);
    this.rq = new THREE.Quaternion();
    this.pt = { x: 0, y: 0, z: 0 };
  }

  reset() {
    this.n = 0;
    this.scores = [];
    this.t = 0;
    this.phase = 'ready';
    this.wave.on = false;
    this.wave.power = 0;
    this.rag.on = false;
    this.board.visible = true;
    this._line();
    this.hud.dots([], 3);
    this.hud.combo(null);
    this.hud.speed(null);
    this.hud.meter(null);
  }
  begin() {
    this.phase = 'play';
    this._next();
  }
  _line() {
    this.pos.copy(WAIT);
    this.pos.x += (this.n % 2) * 8;
    this.yaw = Math.PI; // פונה לחוף
    this.pv = 0;
    this.ph = 0;
    this.state = 'wait';
    this.st = 0;
    this.pl.blend(0.4);
  }
  _next() {
    this._line();
    const H = [1.95, 2.3, 2.6][this.n] ?? 2.3;
    const peel = [5.0, 5.5, 5.9][this.n] ?? 5.5;
    const z0 = 128;
    this.wave.start({ H, x: this.pos.x - DIR * this._gap(z0 - this.pos.z), z: z0, dir: DIR, peel });
    this.wave.fading = false;
    this.ride = null;
    this.hud.main(`${this.n + 1}/3`, 'גל');
    this.hud.dots(this.scores.map((s) => s.toFixed(1)), 3);
    this.toast(`גל ${this.n + 1}`, 'חתרו אל החוף כשהגל מתקרב');
    this.cue = 0;
  }

  // ---- גאומטריה של הגל ----
  // מחזיר נקודה, כיוון מעלה הגל, כיוון לאורך הגל ונורמל
  frame(a, v) {
    const w = this.wave;
    const t = this.water.u.uTime.value;
    const P = w.point(a, v, t, {});
    const e = 0.18;
    const A = w.point(a, v - e, t, {});
    const B = w.point(a, v + e, t, {});
    const up = V(A.x - B.x, A.y - B.y, A.z - B.z);
    const m = up.length() / (2 * e);
    up.divideScalar(m * 2 * e || 1);
    const R = w.point(a + 0.5, v, t, {});
    const Q = w.point(a - 0.5, v, t, {});
    const al = V(R.x - Q.x, R.y - Q.y, R.z - Q.z).normalize();
    const n = V().crossVectors(up, al).multiplyScalar(-DIR).normalize();
    if (n.y < 0 && v > 9) n.negate();
    return { p: V(P.x, P.y, P.z), up, al, n, m };
  }
  // v שבו חתך הגל נמצא במרחק z נתון (רק על הפנים)
  faceV(a, z) {
    let best = 13;
    let bd = 1e9;
    for (let v = 7.4; v <= 13; v += 0.1) {
      const p = this.wave.point(a, v, this.water.u.uTime.value, {});
      const d = Math.abs(p.z - z);
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    return best;
  }

  update(dt) {
    this.st += dt;
    const w = this.wave;
    if (this.state === 'wait') this._paddle(dt);
    else if (this.state === 'ride') this._ride(dt);
    else if (this.state === 'air') this._air(dt);
    else if (this.state === 'fall') this._fall(dt);
    else if (this.state === 'exit') this._exit(dt);
    this.au.loop('surf', w.on ? 0.5 * w.power * clamp(1.4 - Math.abs(w.z - this.pos.z) / 60) : 0, 0.45);
  }

  // המרחק הרצוי של הקצף מהגולש, כשהגל עוד במרחק d מאחוריו
  _gap(d) {
    return 11 + Math.max(0, d) * 1.2;
  }
  // ---- לפני הגל ----
  _paddle(dt) {
    const w = this.wave;
    // הגל מגיע תמיד באותו שלב של שבירה, גם אם התחילו לחתור מוקדם או מאוחר
    const gap = (this.pos.x - w.x) * DIR;
    w.x -= DIR * clamp((this._gap(w.z - this.pos.z) - gap) * 1.6, -5, 5) * dt;
    const mv = this.in.move;
    const go = clamp(mv.y);
    this.pv = damp(this.pv, go * PADDLE, go > this.pv / PADDLE ? 1.3 : 0.8, dt);
    this.pos.z -= this.pv * dt;
    this.pos.x += mv.x * DIR * dt * 0.7 * (0.3 + go);
    if (go > 0.1) {
      const p0 = this.ph;
      this.ph = (this.ph + dt * (0.55 + 0.45 * go)) % 1;
      if (Math.floor(p0 * 2) !== Math.floor(this.ph * 2)) {
        this.au.paddle(this.ph < 0.5 ? 1 : -1);
        this.fx.burst(3, { p: [this.pos.x + (this.ph < 0.5 ? 0.4 : -0.4), this.pos.y, this.pos.z - 0.4], v: [0, 0.3, 0.4], size: 0.12, grow: 2, life: 0.5, alpha: 0.4, kind: 1 }, 0.5, 0.8);
      }
    }
    const a = (this.pos.x - w.x) * DIR;
    const ahead = w.z - this.pos.z; // חיובי: הגל עוד מאחורי הגולש
    const near = ahead < 9 && w.on;
    this.ahead = ahead;
    this.a = a;
    let v = 13;
    let y;
    let n = V(0, 1, 0);
    if (near && ahead > -12) {
      v = this.faceV(Math.max(a, 4), this.pos.z);
      const f = this.frame(Math.max(a, 4), v);
      y = f.p.y;
      n = f.n;
    } else y = this.water.height(this.pos.x, this.pos.z);
    this.pos.y = damp(this.pos.y, y, 14, dt);
    this.up.lerp(n, 1 - Math.exp(-7 * dt)).normalize();
    // הגל מאיץ את מי שחותר
    const lift = near ? smooth(11.6, 8.6, v) * smooth(-7, 0, ahead + 4) : 0;
    if (lift > 0.05 && this.pv > 1.0) this.pv = damp(this.pv, 3.9, 1.15 * lift, dt);
    // חלון הקימה
    if (near && ahead > -4) {
      const k = clamp((12.4 - v) / 5);
      this.kk = k;
      this.v = v;
      this.hud.meter({ v: k, lo: 0.36, hi: 0.74, label: this.pv > 1.05 ? this.say('רווח לקימה באזור הכתום', 'כפתור הפעולה לקימה באזור הכתום') : 'חתרו חזק יותר' });
      if (this.in.actPressed) {
        if (this.pv < 1.0) this.toast('לאט מדי', 'צריך יותר חתירה לפני הקימה', 'bad');
        else if (k < 0.26) {
          this.toast('מוקדם מדי', 'חכו שהגל ירים אתכם');
          this.pv *= 0.55;
        } else if (k > 0.84) this._wipe('הגל זרק אתכם', V(0, 1, -C));
        else this._popup(a, v, 1 - Math.abs(k - 0.55) / 0.3);
      }
    } else this.hud.meter(null);
    if (this.state === 'wait' && ahead < -6 && w.on) {
      // הגל עבר
      this.toast('הגל עבר', 'חתרו מוקדם יותר', 'bad');
      this._done(0);
      return;
    }
    if (this.state !== 'wait') return;
    // מיקום ותנוחה
    this._basis(V(0, 0, -1), this.up);
    this.board.position.copy(this.pos).addScaledVector(this.up, 0.0);
    this.board.quaternion.copy(this.bq);
    this.pl.group.position.copy(this.board.position);
    this.pl.group.quaternion.copy(this.bq);
    if (go > 0.08 || this.pv > 0.7 || near) paddle(this.pl.rig, { ph: this.ph, k: clamp(go + 0.15), rise: near ? 0.9 : 0.5 });
    else sitBoard(this.pl.rig, this.t, V(0.5, 0.1, -0.8));
    const sitting = !(go > 0.08 || this.pv > 0.7 || near);
    if (sitting !== this._sit) {
      this._sit = sitting;
      this.pl.blend(0.35);
    }
  }
  // כיוון הלוח: קדימה ונורמל
  _basis(fwd, up, out = this.bq) {
    const z = V().copy(fwd).addScaledVector(up, -fwd.dot(up)).normalize();
    const x = V().crossVectors(up, z).normalize();
    return out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, V().copy(up), z));
  }

  _popup(a, v, q) {
    this.state = 'ride';
    this.st = 0;
    this.a = a;
    this.v = v;
    this.phi = -52 * DEG; // יורדים בפנים הגל
    this.V = 5.2 + clamp(q) * 1.6;
    this.om = 0;
    this.crouch = new Spring(0.9, 2.2, 0.8);
    this.leanS = new Spring(0, 2.0, 0.75);
    this.ride = { raw: 0, list: [], count: {}, tube: 0, tubeT: 0, best: '', t: 0 };
    this.cut = 0;
    this.low = 0;
    this.pl.blend(0.3);
    this.hud.meter(null);
    this.au.n({ dur: 0.2, f: 900, f1: 2000, q: 0.5, g: 0.2, a: 0.04 });
    if (q > 0.72) {
      this._score('קימה מושלמת', 0.6);
    } else this.toast('על הגל!', '');
    this.cam.ease(0.9);
  }

  _score(name, pts, sub = '') {
    const r = this.ride;
    const n = (r.count[name] = (r.count[name] ?? 0) + 1);
    const p = pts * Math.pow(0.78, n - 1);
    r.raw += p;
    r.list.push([name, p]);
    this.toast(name, sub || `+${p.toFixed(1)}`, p > 1.4 ? 'gold' : '');
    this.au.good(Math.min(9, r.list.length));
    if (p > 1.2) this.au.cheer(0.25);
  }
  get debugKeys() {
    return ['a', 'v', 'V', 'phi', 'ahead', 'pv', 'kk', 'hh', 'raw'];
  }
  get raw() {
    return this.ride?.raw ?? 0;
  }
  get rideScore() {
    return this.ride ? 10 * (1 - Math.exp(-this.ride.raw / 6.2)) : 0;
  }

  // ---- על הגל ----
  _ride(dt) {
    const w = this.wave;
    const r = this.ride;
    r.t += dt;
    const mv = this.in.move;
    const tuck = this.in.held('boost');
    const hs = w.hs;
    const st = w.stage(this.a);
    const F = this.frame(this.a, this.v);
    const h = clamp((F.p.y - w.base(F.p.x, F.p.z, this.water.u.uTime.value)) / (w.H * Math.max(0.3, w.env(this.a)))); // גובה יחסי על הפנים
    const steep = clamp(F.up.y);
    this.hh = h;

    // כיוון רצוי לפי הקלט: ימינה = לאורך הגל, למעלה = במעלה הפנים
    const ix = mv.x;
    const iy = mv.y;
    let want;
    const m = Math.hypot(ix, iy);
    if (m > 0.2) want = Math.atan2(iy, Math.max(ix, iy !== 0 && ix === 0 ? 0.55 : ix) || 0.001);
    else want = lerp(0.10, -0.16, smooth(0.35, 0.75, h)); // בלי קלט: קו ישר באמצע הגל
    let d = wrapAngle(want - this.phi);
    // סיבוב אחורה תמיד דרך שפת הגל
    if (ix < -0.3 && Math.abs(d) > 2.2 && this.phi > -0.4) d = Math.abs(d);
    const rate = (2.6 + 1.5 * smooth(3, 8, this.V)) * (this.eq.turn ?? 1) * (tuck ? 0.62 : 1);
    this.om = damp(this.om, clamp(d * 4.2, -rate, rate), 9, dt);
    const phi0 = this.phi;
    this.phi = wrapAngle(this.phi + this.om * dt);

    // כוחות לאורך הגלשן
    const inTube = st > 1.75 && st < 3.7 && this.v > 7.8 && this.v < 11.4 && h < 0.8;
    const pocket = smooth(17, 5, this.a / hs) * smooth(0.06, 0.4, h) * (0.5 + 0.5 * steep);
    const push = 0.7 + 4.3 * pocket * w.power + (inTube ? 1.2 : 0);
    const grav = -G * F.up.y * Math.sin(this.phi) * 0.8;
    const cd = (tuck ? 0.041 : 0.05) / ((this.eq.speed ?? 1) ** 2);
    const turnLoss = Math.abs(this.om) * this.V * 0.075;
    this.V = Math.max(0.4, this.V + (push + grav - cd * this.V * this.V - turnLoss) * dt);
    const peel = w.peel * (1 + 0.16 * Math.sin(w.t * 0.7 + w.H * 5));
    this.a += (this.V * Math.cos(this.phi) - peel) * dt;
    const flow = 0.55 * steep * smooth(4, 7, this.V); // המים נמשכים במעלה הפנים
    const sink = 1.6 * steep * smooth(4.2, 1.5, this.V); // איטי מדי: מחליקים למטה
    const dq = this.V * Math.sin(this.phi) + flow - sink;
    this.v = clamp(this.v - (dq / Math.max(F.m, 0.2)) * dt, 4.6, 12.6);
    if (this.v >= 12.55 && this.phi < 0) this.phi = damp(this.phi, 0, 3, dt);

    // ---- זיהוי תמרונים ----
    this._moves(dt, h, phi0, inTube);

    // ---- גבולות ----
    const lipV = st < 1.6 ? 5.5 : 7.4;
    const upv = this.V * Math.sin(this.phi);
    if (this.in.actReleased || this.in.actPressed) this.jumpT = 0.22;
    this.jumpT = Math.max(0, (this.jumpT ?? 0) - dt);
    if (this.v < 7.3 && st < 2.5 && upv > 2.2 && this.jumpT > 0) {
      this._launch(F, upv);
      return;
    }
    if (this.v <= lipV) {
      if (st < 1.6) {
        // יוצאים מעל שפת הגל
        this.state = 'exit';
        this.st = 0;
        this.ev = V(DIR * this.V * Math.cos(this.phi) * 0.6, 1.2, C * -0.2);
        this.pos.copy(F.p);
        this.toast('יציאה נקייה', '');
        this._end(true);
        return;
      }
      if (upv > 0.6) {
        this._wipe('שפת הגל הפילה אתכם', V(DIR * this.V * 0.6, 1, -C - 2));
        return;
      }
      this.v = lipV;
    }
    if (st > 3.72 || (st > 3.15 && !inTube)) {
      this._wipe('הקצף תפס אתכם', V(DIR * this.V * 0.6, 1.4, -C - 1));
      return;
    }
    this.low = this.V < 2.4 || this.a > 62 ? this.low + dt : 0;
    if (this.low > 1.1 || w.z < 34 || w.power < 0.4) {
      this.state = 'exit';
      this.st = 0;
      this.pos.copy(F.p);
      this.ev = V(DIR * this.V * 0.5, 0.2, -C * 0.6);
      this.toast(w.z < 36 ? 'סוף הגל' : 'איבדתם את הגל', w.z < 36 ? '' : 'הישארו קרוב יותר לקצף');
      this._end(true);
      return;
    }

    // ---- מיקום הגוף ----
    // הלוח מונח על שתי נקודות, חרטום וזנב, כדי שלא יחתוך את שפת הגל
    const hl = this.L * 0.42;
    const wt = this.water.u.uTime.value;
    const ca = Math.cos(this.phi) * hl;
    const sa = (Math.sin(this.phi) * hl) / Math.max(F.m, 0.25);
    const N = w.point(this.a + ca, clamp(this.v - sa, 4.4, 13), wt, {});
    const T = w.point(this.a - ca, clamp(this.v + sa, 4.4, 13), wt, {});
    const f = V(N.x - T.x, N.y - T.y, N.z - T.z).normalize();
    this.fwd.lerp(f, 1 - Math.exp(-22 * dt)).normalize();
    this.up.lerp(F.n, 1 - Math.exp(-14 * dt)).addScaledVector(this.fwd, 0).normalize();
    const mid = V(N.x + T.x, N.y + T.y, N.z + T.z).multiplyScalar(0.5);
    const sag = Math.max(0, V().copy(F.p).sub(mid).dot(this.up));
    this.pos.copy(mid).addScaledVector(this.up, sag);
    this._rider(dt, tuck, inTube);
    this._spray(dt);
    const k = smooth(6, 12, this.V);
    this.e.post.fx.speed = damp(this.e.post.fx.speed, k * 0.5, 4, dt);
    this.hud.speed(this.V * 3.6);
    this.hud.main(this.rideScore.toFixed(1), 'ניקוד הגל');
    this.hud.combo(inTube ? 'בתוך הצינור' : null, inTube ? `${r.tubeT.toFixed(1)} שניות` : '');
    this.au.loop('water', 0.12 + 0.34 * smooth(2, 9, this.V) + Math.abs(this.om) * 0.05, smooth(2, 11, this.V));
    if (this.e.post.fx.water > 0) this.e.post.fx.water = Math.max(0, this.e.post.fx.water - dt * 0.8);
  }

  _rider(dt, tuck, inTube) {
    const turn = clamp(this.om / 3.2, -1, 1);
    const lean = this.leanS.step(turn, dt);
    const cr = this.crouch.step((inTube ? 0.95 : tuck ? 0.85 : 0.36) + Math.abs(turn) * 0.3 + (this.in.actHeld ? 0.35 : 0), dt);
    this._basis(this.fwd, this.up);
    // הגלשן מוטה על השפה. om חיובי = פנייה במעלה הגל, שהוא צד שמאל של הגולש (DIR=-1)
    const roll = -lean * 34 * DEG;
    const bq = this.bq.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), roll)).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), (-0.05 - Math.abs(lean) * 0.07)));
    this.board.position.copy(this.pos).addScaledVector(this.up, 0.03);
    this.board.quaternion.copy(bq);
    // הגוף: בין הנורמל לבין האנך, ונשען לתוך הפנייה
    const bodyUp = V().copy(this.up).lerp(V(0, 1, 0), 0.62).normalize();
    this._basis(this.fwd, bodyUp, this.rq);
    this.rq.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -lean * 27 * DEG));
    const g = this.pl.group;
    g.position.copy(this.board.position);
    g.quaternion.copy(this.rq);
    const iq = this.rq.clone().invert();
    const rel = iq.clone().multiply(bq);
    const look = V().copy(this.fwd).addScaledVector(V(DIR, 0.05, 0), 0.7).normalize().applyQuaternion(iq);
    ride(this.pl.rig, {
      bq: rel, bp: V(0, 0, 0), deck: 0.05, front: 0.24, back: 0.46, crouch: cr, twist: lean * 34, shift: tuck ? 0.5 : -0.15 + lean * 0.1, look, side: -1,
      roll: lean * 8, arms: { f: [26 + lean * 20, 52 + Math.abs(lean) * 16, 0, 26], b: [-20 - lean * 24, 66 + Math.abs(lean) * 14, 0, 34] },
      grab: inTube && tuck ? { x: 0.2, z: 0.1, front: false } : null,
    });
  }

  _spray(dt) {
    const k = Math.abs(this.om) / 3 * smooth(3, 8, this.V);
    const tail = V().copy(this.pos).addScaledVector(this.fwd, -0.75);
    const side = V().crossVectors(this.up, this.fwd).multiplyScalar(this.om > 0 ? -1 : 1);
    const n = (k * 90 + this.V * 1.6) * dt;
    const cnt = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
    for (let i = 0; i < cnt; i++) {
      const p = 0.3 + Math.random() * 0.8;
      const v = V().copy(side).multiplyScalar((1.2 + 4.6 * k) * p).addScaledVector(this.up, (0.8 + 3.4 * k) * p).addScaledVector(this.fwd, this.V * 0.3).add(V(0, 0, -C * 0.6));
      this.fx.emit({ p: [tail.x + (Math.random() - 0.5) * 0.4, tail.y + 0.04, tail.z + (Math.random() - 0.5) * 0.4], v: v.toArray(), size: 0.1 + 0.16 * k * Math.random(), grow: 2.8, life: 0.5 + 0.5 * k, alpha: 0.35 + 0.35 * k, kind: Math.random() < 0.6 ? 1 : 0, gravity: 9.8, drag: 0.8 });
    }
    // ערפל מהשפה הנשברת
    if (Math.random() < dt * 26) {
      const q = this.wave.point(-2 - Math.random() * 7, 6.6, this.water.u.uTime.value, {});
      this.fx.emit({ p: [q.x, q.y, q.z], v: [0, 1.4 + Math.random(), 1.5], size: 0.5, grow: 3.4, life: 1.1, alpha: 0.2, gravity: 4, drag: 1.2 });
    }
  }

  _moves(dt, h, phi0, inTube) {
    const r = this.ride;
    const p = this.phi;
    // פנייה תחתונה
    if (h < 0.3 && p < -0.3) this.bt = 1;
    if (this.bt === 1 && p > 0.4 && h < 0.62) {
      this.bt = 0;
      this.btBonus = 1.6;
      if ((r.count['פנייה תחתונה'] ?? 0) < 1) this._score('פנייה תחתונה', 0.35);
    }
    this.btBonus = Math.max(0, (this.btBonus ?? 0) - dt);
    // סנאפ בשפה: עלייה חדה וירידה מהירה
    if (h > 0.62 && p > 0.45) {
      this.sn = 0.9;
      this.snV = this.V;
      this.snO = 0;
    }
    if (this.sn > 0) {
      this.sn -= dt;
      this.snO = Math.max(this.snO, -this.om);
      if (p < -0.22) {
        this.sn = 0;
        const q = clamp((this.snV - 3) / 6) * 0.9 + clamp((this.snO - 1.6) / 2.6) * 0.8;
        this._score(q > 1.05 ? 'סנאפ אנכי' : 'סנאפ בשפה', 0.7 + q + (this.btBonus > 0 ? 0.35 : 0));
        this._burst(1 + q);
      }
    }
    // קאטבק: חזרה אל הקצף והסתובבות
    if (Math.abs(p) > 1.95 && h > 0.18) this.cut = 1;
    if (this.cut && Math.abs(p) < 0.75) {
      this.cut = 0;
      const c = smooth(16, 4, this.a / this.wave.hs);
      this._score('קאטבק', 0.8 + 0.9 * c);
    }
    // צינור
    if (inTube) {
      r.tubeT += dt;
      r.raw += dt * 1.15;
      this.cam.shake(0.012, 0.1);
    } else if (r.tubeT > 0) {
      if (r.tubeT > 0.7) {
        const t = r.tubeT;
        r.tube = Math.max(r.tube, t);
        this._score('יציאה מהצינור', 0.8 + Math.min(2, t * 0.6), `${t.toFixed(1)} שניות בפנים`);
        this.e.post.fx.flash = 0.25;
      }
      r.tubeT = 0;
    }
    r.raw += dt * 0.05;
  }
  _burst(k) {
    this.au.n({ dur: 0.45, f: 1500, f1: 3200, q: 0.4, g: 0.25 * k, a: 0.03 });
    const side = V().crossVectors(this.up, this.fwd);
    for (let i = 0; i < 34 * k; i++) {
      const s = Math.random();
      const v = V().copy(side).multiplyScalar((Math.random() - 0.3) * 5).add(V(0, 2.4 + 3.6 * s, 2.5 * s)).addScaledVector(this.fwd, 2);
      this.fx.emit({ p: [this.pos.x, this.pos.y + 0.1, this.pos.z], v: v.toArray(), size: 0.16 + 0.2 * Math.random(), grow: 2.6, life: 0.8, alpha: 0.55, kind: Math.random() < 0.55 ? 1 : 0, drag: 0.7 });
    }
  }

  // ---- אוויר ----
  _launch(F, upv) {
    this.state = 'air';
    this.st = 0;
    this.jumpT = 0;
    this.pos.copy(F.p);
    this.av = V(DIR * this.V * Math.cos(this.phi) * 0.92, Math.min(6.6, upv * 0.86 + 1.9), -C - 1.7);
    this.spin = 0;
    this.spinV = 0;
    this.grabT = 0;
    this.airYaw = Math.atan2(this.fwd.x, this.fwd.z);
    this.au.n({ dur: 0.3, f: 1200, f1: 2600, q: 0.5, g: 0.24, a: 0.02 });
    this.hud.combo(null);
  }
  _air(dt) {
    const mv = this.in.move;
    this.av.y -= G * 1.02 * dt;
    this.pos.addScaledVector(this.av, dt);
    this.spinV = damp(this.spinV, -mv.x * 8.4, 5, dt);
    this.spin += this.spinV * dt;
    const grab = this.in.held('boost');
    if (grab) this.grabT += dt;
    const a = (this.pos.x - this.wave.x) * DIR;
    const vv = this.faceV(a, this.pos.z);
    const y = this.wave.point(a, vv, this.water.u.uTime.value, {}).y;
    // הלוח מתיישר עם כיוון המעוף
    const yaw = dampAngle(this.airYaw, Math.atan2(DIR, -0.35), 2.2, dt);
    this.airYaw = yaw;
    const q = yaw + this.spin;
    this.fwd.set(Math.sin(q), clamp(this.av.y * 0.07, -0.45, 0.4), Math.cos(q)).normalize();
    this.up.lerp(V(0, 1, 0), 1 - Math.exp(-5 * dt)).normalize();
    this._basis(this.fwd, this.up);
    this.board.position.copy(this.pos).addScaledVector(this.up, 0.05);
    this.board.quaternion.copy(this.bq);
    this.pl.group.position.copy(this.board.position);
    this.pl.group.quaternion.copy(this.bq);
    ride(this.pl.rig, { deck: 0.05, front: 0.24, back: 0.42, crouch: grab ? 1 : 0.72, twist: clamp(this.spinV * 3, -40, 40), side: -1, grab: grab ? { x: 0.22, z: 0.12, front: false } : null, arms: { f: [40, 74, 0, 22], b: [-30, 82, 0, 26] }, look: V(0, -0.3, 1) });
    this.hud.combo('באוויר', `${Math.abs(Math.round(((this.spin / DEG) * 1) / 10) * 10)}°`);
    if (this.pos.y <= y && this.av.y < 0) {
      const off = Math.abs(wrapAngle(this.spin));
      const deg = Math.round(Math.abs(this.spin) / Math.PI) * 180;
      if (off > 1.05 && Math.abs(off - Math.PI) > 0.75) {
        this._wipe('נחיתה עקומה', V(this.av.x, 0.5, this.av.z));
        return;
      }
      this.state = 'ride';
      this.a = a;
      this.v = clamp(vv, 8.4, 12);
      this.phi = -0.35;
      this.om = 0;
      this.V = clamp(Math.hypot(this.av.x, this.av.z) * 0.92, 4, 9);
      this.crouch.kick(6);
      this.pl.blend(0.12);
      const g = this.grabT > 0.22;
      const nm = deg >= 180 ? `אייר ${deg}` : 'אייר';
      this._score(g ? `${nm} עם גראב` : nm, 1.3 + (deg / 180) * 1.0 + (g ? 0.6 : 0) + clamp(this.st - 0.6) * 1.2);
      this.au.splash(0.5);
      this._burst(0.7);
      this.cam.shake(0.05);
    }
  }

  // ---- נפילה ויציאה ----
  _wipe(why, vel) {
    this.state = 'fall';
    this.st = 0;
    this.hud.meter(null);
    this.hud.combo(null);
    this.hud.speed(null);
    this.pl.apply(1);
    this.rag.start(this.pl, vel, V(3 * (Math.random() - 0.5), 2, 4 * DIR), () => -60, { water: (x, z) => this.surfaceY(x, z) });
    this.bv = V(vel.x * 0.8, 2.6, vel.z * 0.6);
    this.toast('נפילה', why, 'bad');
    this.au.splash(1);
    this.cam.shake(0.14, 0.5);
    this.fx.burst(46, { p: [this.pos.x, this.pos.y, this.pos.z], v: [vel.x * 0.3, 1, vel.z * 0.3], size: 0.22, grow: 3, life: 0.9, alpha: 0.6, kind: 1 }, 3.4, 3.2);
    this.e.post.fx.water = 0.8;
    this._end(false);
  }
  surfaceY(x, z) {
    const w = this.wave;
    const d = (w.z - z) / (w.H * 1.22);
    let y = this.water.height(x, z);
    if (w.on && d > -8 && d < 7) {
      const a = (x - w.x) * DIR;
      const v = d < 0.4 ? 5 + d * 0.5 : this.faceV(a, z);
      y = w.point(a, clamp(v, 0, 13), this.water.u.uTime.value, {}).y;
    }
    return y;
  }
  _fall(dt) {
    this.rag.step(dt);
    this.rag.pose(this.pl);
    this.pos.copy(this.rag.pel);
    const b = this.board;
    const y = this.surfaceY(b.position.x, b.position.z);
    this.bv.y -= 9.8 * dt;
    if (b.position.y < y) {
      this.bv.y = damp(this.bv.y, 1.5, 8, dt);
      b.position.y = damp(b.position.y, y + 0.03, 10, dt);
      this.bv.x *= 1 - dt;
    } else b.rotateX(dt * 3).rotateZ(dt * 2);
    b.position.addScaledVector(this.bv, dt);
    if (Math.random() < dt * 14) this.fx.burst(3, { p: [this.pos.x, y, this.pos.z], v: [0, 0.6, 0], size: 0.2, grow: 2.6, life: 0.7, alpha: 0.4, kind: 0, gravity: 4 }, 1.4, 1);
    this.e.post.fx.water = Math.max(0, this.e.post.fx.water - dt * 0.5);
    if (this.st > 2.9) this._after();
  }
  _exit(dt) {
    this.ev.x = damp(this.ev.x, 0, 0.8, dt);
    this.ev.z = damp(this.ev.z, 0, 0.8, dt);
    this.pos.addScaledVector(this.ev, dt);
    const y = this.surfaceY(this.pos.x, this.pos.z);
    this.pos.y = damp(this.pos.y, y, 9, dt);
    this.up.lerp(V(0, 1, 0), 1 - Math.exp(-4 * dt)).normalize();
    this.crouch.step(0.25, dt);
    this.om = damp(this.om, 0, 5, dt);
    this.V = damp(this.V, 0.6, 1, dt);
    this.fwd.lerp(V(DIR, 0, 0.35), 1 - Math.exp(-1.5 * dt)).normalize();
    this._rider(dt, false, false);
    this.hud.speed(null);
    this.hud.combo(null);
    this.e.post.fx.speed = damp(this.e.post.fx.speed, 0, 3, dt);
    if (this.st > 2.4) this._after();
  }
  _end(clean) {
    if (this.ended) return;
    this.ended = true;
    this.au.loop('water', 0, 0.5);
    if (this.ride && clean && this.ride.t > 4) this.ride.raw += 0.4;
  }
  _after() {
    this._done(this.rideScore);
  }
  _done(score) {
    this.ended = false;
    this.rag.on = false;
    this.pl.group.quaternion.identity();
    this.scores.push(+score.toFixed(1));
    this.runs = this.runs ?? [];
    this.hud.dots(this.scores.map((s) => s.toFixed(1)), 3);
    this.n++;
    if (this.n >= 3) {
      const top = [...this.scores].sort((a, b) => b - a);
      this.state = 'over';
      this.finish(+(top[0] + top[1]).toFixed(1), this.scores.map((s, i) => [`גל ${i + 1}`, s.toFixed(1)]));
      return;
    }
    if (score > 0) this.toast(score.toFixed(1), 'ניקוד הגל', score >= 6 ? 'gold' : '');
    if (score >= 5) this.au.cheer(score / 10);
    this.wave.on = false;
    this.wave.power = 0;
    this._next();
    this.cam.ease(1.3);
  }

  camera(dt) {
    const w = this.wave;
    if (this.state === 'wait' || this.phase === 'ready') {
      // מאחור ומהצד, רואים גם את הגולש וגם את הגל שמגיע
      const k = w.on ? smooth(26, 5, w.z - this.pos.z) : 0;
      const p = V(this.pos.x + lerp(4.2, 5.2, k), this.pos.y + lerp(1.5, 1.7, k), this.pos.z - lerp(5.4, 6.8, k));
      const l = V(this.pos.x - 1.2, this.pos.y + 0.75, this.pos.z + lerp(4, 0.6, k));
      this.cam.shot(dt, p, l, { fov: 54, rate: 3 });
      return;
    }
    if (this.state === 'over') {
      this.cam.shot(dt, V(this.pos.x + 4, 2.4, this.pos.z - 6), V(this.pos.x, 0.8, this.pos.z), { fov: 50, rate: 2 });
      return;
    }
    // בצד החוף, מעט מאחורי הגולש. בצינור מתקרבים ורואים את הפתח
    const tube = this.state === 'ride' ? clamp((this.ride.tubeT ?? 0) * 1.4) : 0;
    const base = w.on ? 0.55 : 0;
    const p = V(this.pos.x - DIR * lerp(3.4, -2.6, tube), Math.max(this.pos.y * 0.55 + lerp(1.75, 0.85, tube), base + 0.6), this.pos.z - lerp(6.4, 2.9, tube));
    const l = V(this.pos.x + DIR * lerp(1.5, -0.4, tube), this.pos.y + lerp(0.72, 0.6, tube), this.pos.z);
    const fl = this.water.height(p.x, p.z) + 0.7;
    if (p.y < fl) p.y = fl;
    this.cam.shot(dt, p, l, { fov: lerp(56, 64, tube) + smooth(6, 11, this.V ?? 0) * 6, rate: 7, roll: -(this.leanS?.x ?? 0) * 0.035 });
  }
  dispose() {
    this.wave.on = false;
    this.wave.power = 0;
    this.water.sheet.visible = false;
    super.dispose();
  }
}
