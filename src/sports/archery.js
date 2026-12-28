// חץ וקשת: תשעה חצים משלושה מרחקים. מתיחה, נשימה, רוח וטבעות.
import * as THREE from '../../vendor/three.min.js';
import { AimSport, solveDir } from './ballistic.js';
import { Bow, arrowMesh, ARROW } from './bow.js';
import { Ball } from './balls.js';
import { REST, BI } from '../human/skeleton.js';
import { eq } from '../human/rig.js';
import { outfitFor, lookOf, equipOf } from '../human/outfits.js';
import { DEG, clamp, damp, lerp, smooth, spline, noise2 } from '../core/math.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const N = 9;
const VMAX = 56; // מטר לשנייה במתיחה מלאה
const FACE = 0.61;
const RING = FACE / 10;
const WIND = [1.1, 2.4, 3.6];
const ANCHOR = V(0.066, 1.572, 0.062); // המיתר בסנטר
const REACH = 0.69;
const YAW = Math.PI; // פונה ל- -z, כך שצד שמאל אל המטרה
const _a = V();
const _q = new THREE.Quaternion();

export default class Archery extends AimSport {
  touchMode = ['aim', { act: 'archery', boost: true, stick: false }];
  get debugKeys() {
    return ['state', 'n', 'pts', 'last', 'ws'];
  }

  async setup() {
    const g = this.g;
    this.eq = equipOf(g.save, 'bow');
    const { outfit, colors } = outfitFor('archery', lookOf(g.save));
    this.pl.setColors(colors);
    await this.pl.dress(outfit);
    g.kind = 'archery';
    this.bow = new Bow(this.e, this.eq);
    this.add(this.bow.group);
    this.extra.push(this.bow);
    const src = arrowMesh(this.e, this.eq);
    this.arrows = Array.from({ length: N }, () => {
      const m = this.add(new THREE.Mesh(src.geometry, src.material));
      m.castShadow = true;
      m.visible = false;
      return m;
    });
    this.quiver = this.add(new THREE.InstancedMesh(src.geometry, src.material, N));
    this.quiver.castShadow = false;
    this.quiver.frustumCulled = false;
    this.body = new Ball(0.004, 0.022, { cd: 2.7, cl: 0 });
    this.sim = new Ball(0.004, 0.022, { cd: 2.7, cl: 0 });
    this.body.wind = V();
    const tm = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false });
    const tg = new THREE.CylinderGeometry(0.006, 0.0005, 1, 5, 1, true);
    tg.translate(0, -0.5, 0);
    this.trail = this.add(new THREE.Mesh(tg, tm));
    this.extra.push(tm);
    this.R = this.zone.range;
    this.focus = V(this.R.x, 0, -72);
    this.initPower();
  }

  reset() {
    this.phase = 'ready';
    this.n = 0;
    this.pts = 0;
    this.tens = 0;
    this.list = [];
    this.sets = [0, 0, 0];
    this.last = '';
    this.r = 0;
    this.kd = 0;
    this.vib = 0;
    this.fadeIn = 0;
    this.breath = 1;
    this.w0 = Math.random() * 99;
    for (const a of this.arrows) a.visible = false;
    this.stage(0);
    this.arrow();
    this.state = 'aim';
    this.at = 1;
    this.zone.screen.show('חץ וקשת', 'תשעה חצים', 'archery');
    this.blow(0);
    this.pose(0.016);
  }
  begin() {
    this.phase = 'play';
    this.board();
    this.toast(`${this.T.d} מטר`, this.say('כוונו והחזיקו רווח למתיחה', 'גררו כדי לכוון והחזיקו את כפתור הירייה'));
  }
  board() {
    this.hud.main(this.pts, 'נקודות');
    this.hud.side(`${Math.min(N, this.n + 1)}/${N}`, 'חץ');
    this.hud.target('archery', this.pts);
    this.hud.dots(this.list, N);
  }
  stage(i) {
    this.si = i;
    this.T = this.zone.targets[i];
    this.P = V(this.R.x + 0.42, 0, this.T.z);
    this.ws0 = WIND[i] * (0.7 + Math.random() * 0.6);
    // בעיקר רוח צד
    this.wa = (Math.random() < 0.5 ? 1 : -1) * (Math.PI / 2 + (Math.random() - 0.5) * 1.0);
    const g = this.pl.group;
    g.position.copy(this.P);
    g.rotation.set(0, YAW, 0);
    this.pl.blend(0);
  }
  // הכנת חץ חדש
  arrow() {
    this.state = 'nock';
    this.at = 0;
    this.m = this.arrows[this.n];
    this.m.visible = false;
    this.pw.on = false;
    this.pw.armed = false;
    this.sw = Math.random() * 99;
    const a = Math.random() * 6.28;
    this.ty = this.T.y + Math.sin(a) * 0.45 + 0.1;
    this.tz = this.T.z + Math.cos(a) * 0.7;
    this.ay = this.ty;
    this.az = this.tz;
    this.hitV = null;
    this.q0 = this.wr ? this.wr.clone() : null;
  }

  // רוח: עוצמה משתנה לאט. ang על המסך: 0 קדימה אל המטרה
  blow(dt) {
    this.ws = this.ws0 * (1 + 0.3 * noise2(this.t * 0.33 + this.w0, 5.5));
    const s = Math.sin(this.wa) * this.ws;
    const f = Math.cos(this.wa) * this.ws;
    this.body.wind.set(-f, 0, -s); // קדימה הוא -x, ימינה במסך הוא -z
    this.zone.setWind?.(this.body.wind.x, this.body.wind.z, dt);
  }

  update(dt) {
    this.t += dt;
    this.at += dt;
    this.blow(dt);
    const play = this.phase === 'play';
    if (play) this.hud.wind(this.wa, this.ws);
    if (this.state === 'nock') {
      if (this.at > 0.95) {
        this.state = 'aim';
        this.at = 0;
      }
      this.aiming(dt, play, false);
    } else if (this.state === 'aim') this.aiming(dt, play, true);
    else if (this.state === 'fly') this.fly(dt);
    else if (!this.done) this.after(dt);
    this.pose(dt);
    this.cross();
    if (this.fadeIn > 0) {
      this.fadeIn = Math.max(0, this.fadeIn - dt * 3.6);
      this.e.post.fx.fade = this.fadeIn;
    }
  }

  // ---- כיוון ומתיחה ----
  aiming(dt, play, ready) {
    const D = this.T.d;
    const l = this.smoothLook(dt, 24);
    const view = 2 * (D + 12) * Math.tan((this.e.camera.fov * DEG) / 2); // גובה התמונה במטרים ליד המטרה
    if (play) {
      this.tz = clamp(this.tz - l.x * view * 1.15, this.T.z - 2.4, this.T.z + 2.4);
      this.ty = clamp(this.ty - l.y * view * 1.15, 0.2, 3.3);
    }
    const ev = this.power(dt, { time: 1.05, hold: 7, enabled: play && ready });
    if (ev === 'start') {
      this.au.draw();
      this.sw = Math.random() * 99;
    }
    const p = this.pw;
    const over = p.on ? Math.max(0, p.t - 1.05) : 0;
    // נשימה
    const hold = p.on && this.in.held('boost') && this.breath > 0 && !this.winded;
    this.breath = clamp(this.breath + (hold ? -dt / 2.8 : dt / 3.5));
    if (this.breath <= 0) this.winded = true;
    if (this.winded && this.breath > 0.4) this.winded = false;
    this.calm = damp(this.calm ?? 0, hold ? 1 : 0, 6, dt);
    if (play && (p.on || this.breath < 0.99)) this.hud.bar('נשימה', this.breath, this.winded ? '#e5482d' : '#7fd3e6');
    else this.hud.bar('נשימה', null);
    const tired = smooth(2.2, 6, over);
    let amp = D * 0.0036 * (p.on ? lerp(1.5, 1, smooth(0.6, 1, p.v)) : 0.6);
    amp *= lerp(1, 0.24, this.calm) * (1 + 2.4 * tired) * (this.winded ? 1.5 : 1) / (this.eq.aim ?? 1);
    const s = this.sway(this.t, amp * 1.5, this.sw);
    // הנשימה מזיזה מעט למעלה ולמטה
    this.az = this.tz + s.x;
    this.ay = Math.max(0.05, this.ty + s.y + Math.sin(this.t * 1.9) * amp * 0.45 * (1 - this.calm));
    if (p.on) this.hud.meter({ v: p.v, lo: 0.94, hi: 1, label: p.v >= 1 ? (tired > 0.3 ? 'הידיים מתעייפות' : 'מתיחה מלאה') : 'מתיחה' });
    if (ev === 'release') {
      this.hud.meter(null);
      if (p.v < 0.3) {
        // מתיחה קצרה מדי: מחזירים את המיתר לאט
        this.toast('מתחו עוד', this.say('החזיקו את הרווח עד שהמד מתמלא', 'החזיקו את הכפתור עד שהמד מתמלא'));
        return;
      }
      this.shoot(p.v);
    }
  }
  shoot(k) {
    const b = this.body;
    const from = this.bow.group.localToWorld(V(0.004, 0, 0.02));
    const e = this.T.d * 0.0009;
    const rnd = () => Math.random() + Math.random() - 1;
    const T = V(this.T.x, this.ay + rnd() * e, this.az + rnd() * e);
    // הכוונת מתוקנת לגובה במתיחה מלאה בלי רוח
    const q = solveDir(this.sim, from, T, VMAX, V(), { h: 1 / 240 });
    b.p.copy(from);
    b.v.copy(q.v).multiplyScalar(lerp(0.42, 1, k));
    b.w.set(0, 0, 0);
    this.p0 = from.clone();
    this.m.visible = true;
    this.state = 'fly';
    this.at = 0;
    this.kr = this.kd; // המתיחה ברגע השחרור
    this.pow = k;
    this.miss = null;
    this.au.bow();
    this.cam.shake(0.004, 0.12);
    this.hud.bar('נשימה', null);
  }

  // ---- מעוף ----
  fly(dt) {
    const b = this.body;
    const n = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / n;
    const T = this.T;
    for (let i = 0; i < n; i++) {
      const px = b.p.x;
      const py = b.p.y;
      const pz = b.p.z;
      b.step(h);
      if (px > T.x && b.p.x <= T.x) {
        const k = (px - T.x) / (px - b.p.x);
        const y = lerp(py, b.p.y, k);
        const z = lerp(pz, b.p.z, k);
        const r = Math.hypot(y - T.y, z - T.z);
        if (r < 0.65) {
          b.p.set(T.x, y, z);
          this.stick(r, 0.2);
          return;
        }
      }
      if (b.p.y <= 0.005) {
        b.p.y = 0.005;
        this.stick(9, 0.12, 'בדשא');
        return;
      }
      const wall = this.R.back - 0.7;
      if (b.p.x < wall && b.p.y < 1.36) {
        b.p.x = wall;
        this.stick(9, 0.2, 'בחבילות החציר');
        return;
      }
      if (b.p.x < wall - 25) {
        this.m.visible = false;
        this.stick(9, 0, 'מעל המטרה');
        return;
      }
    }
    this.arrowAt(b.p, b.v, 0);
    this.m.rotateZ(this.at * 40);
    // שובל דק שעוזר לעקוב אחרי החץ
    const s = b.v.length();
    this.trail.position.copy(b.p);
    this.trail.quaternion.setFromUnitVectors(V(0, 1, 0), _a.copy(b.v).divideScalar(s));
    this.trail.scale.set(1 + this.T.d * 0.05, Math.min(5, this.at * s * 0.7), 1 + this.T.d * 0.05);
    this.trail.material.opacity = 0.34;
  }
  // tip: מיקום החוד
  arrowAt(tip, dir, deep) {
    _a.copy(dir).normalize();
    this.m.quaternion.setFromUnitVectors(V(0, 0, 1), _a);
    this.m.position.copy(tip).addScaledVector(_a, -ARROW + deep);
  }
  stick(r, deep, why = '') {
    const b = this.body;
    const s = r > FACE ? 0 : 10 - Math.min(9, Math.floor(Math.max(0, r - 0.004) / RING));
    this.dir = b.v.clone().normalize();
    this.tip = b.p.clone();
    this.deep = deep;
    this.arrowAt(this.tip, this.dir, deep);
    this.hitV = { q: this.m.quaternion.clone(), p: this.m.position.clone(), t: 0 };
    this.trail.material.opacity = 0;
    this.score = s;
    this.pts += s;
    this.sets[this.si] += s;
    if (s === 10) this.tens++;
    this.list.push(s || false);
    this.state = 'hit';
    this.at = 0;
    this.shown = false;
    this.why = why || (r > FACE ? 'בשולי המטרה' : '');
    this.last = `${s} r${r.toFixed(2)} dz${(b.p.z - this.T.z).toFixed(2)} dy${(b.p.y - this.T.y).toFixed(2)} k${this.pow.toFixed(2)}`;
    this.au.arrowHit(r < 1);
    if (r < 1) this.fx.burst(7, { p: [this.tip.x + 0.02, this.tip.y, this.tip.z], v: [1.4, 0.5, 0], size: 0.012, grow: 0, life: 0.6, alpha: 0.9, color: '#d9bd84', kind: 2, gravity: 8, drag: 1 }, 0.7, 0.4);
  }
  after(dt) {
    // רעידת החץ אחרי הפגיעה
    const h = this.hitV;
    if (h && this.deep) {
      h.t += dt;
      const a = 0.05 * Math.exp(-h.t * 5.5) * Math.sin(h.t * 95);
      this.m.quaternion.copy(h.q).multiply(_q.setFromAxisAngle(V(1, 0, 0), a));
      _a.set(0, 0, 1).applyQuaternion(this.m.quaternion);
      this.m.position.copy(this.tip).addScaledVector(_a, -ARROW + this.deep);
    }
    if (!this.shown && this.at > 0.12) {
      this.shown = true;
      const s = this.score;
      const t = s === 10 ? 'במרכז!' : s >= 9 ? 'כמעט במרכז' : s >= 7 ? 'פגיעה טובה' : s ? 'פגיעה' : 'החטאה';
      this.toast(s ? String(s) : t, s ? t : this.why, s >= 9 ? 'gold' : s ? '' : 'bad');
      if (s >= 9) this.au.good(s - 6);
      this.zone.cheer(s === 10 ? 1 : s >= 8 ? 0.6 : s >= 5 ? 0.25 : 0);
      if (s === 10) this.au.cheer(0.7);
      else if (!s) this.au.aww(0.5);
      this.zone.screen.show(s ? String(s) : t, `${this.pts} נקודות`, 'archery', s >= 9 ? '#123f2c' : '#0b3a47');
      this.board();
    }
    const last = this.n + 1 >= N;
    const T = this.score ? 2.0 : 1.5;
    const move = (this.n + 1) % 3 === 0;
    if (!last && move) this.e.post.fx.fade = Math.max(this.fadeIn, smooth(T - 0.28, T, this.at));
    if (this.at < T + (last ? 0.5 : move ? 0.03 : 0)) return;
    if (last) {
      this.zone.screen.idle();
      this.finish(this.pts, [['חצים במרכז', this.tens], ['ממוצע לחץ', (this.pts / N).toFixed(1)], ...this.zone.targets.map((t, i) => [`${t.d} מטר`, `${this.sets[i]} מתוך 30`])]);
      return;
    }
    this.n++;
    if (move) {
      this.stage(this.n / 3);
      this.fadeIn = 1;
      this.r = 0;
      this.wr = null;
      this.toast(`${this.T.d} מטר`, this.si === 2 ? 'רחוק, והרוח חזקה' : 'הרוח מתחזקת');
    }
    this.arrow();
    this.cam.snap();
    this.board();
  }

  cross() {
    const on = this.phase === 'play' && (this.state === 'aim' || this.state === 'nock');
    if (!on) return this.hud.cross(null);
    _a.set(this.T.x, this.ay, this.az).project(this.e.camera);
    this.hud.cross((_a.x + 1) / 2, (1 - _a.y) / 2, this.pw.on ? lerp(52, 26, this.pw.v) : 52, this.state === 'aim' ? 1 : 0.5);
    return null;
  }

  // ---- הקשת ----
  pose(dt) {
    const rig = this.pl.rig;
    const g = this.pl.group;
    const p = this.pw;
    const st = this.state;
    const up = st === 'aim' ? p.on : st === 'fly' || (st === 'hit' && this.at < 0.35);
    this.r = damp(this.r, up ? 1 : 0, up ? 9 : 4.5, dt);
    const r = this.r;
    const want = st === 'aim' && p.on ? smooth(0.12, 1, p.v) : 0;
    const shot = st === 'fly' || st === 'hit';
    this.kd = shot ? 0 : damp(this.kd, want, want ? 22 : 9, dt);
    const k = this.kd;
    const since = shot ? (st === 'fly' ? this.at : this.at + 1) : 9;
    const br = Math.sin(this.t * 1.9) * (1 - (this.calm ?? 0));

    rig.reset();
    rig.hip.set(-0.008, -0.022, 0.004);
    const open = lerp(16, 24 * (1 - k), r); // הכתפיים נפתחות אל המטרה עד המתיחה
    rig.rot('hips', 1, -5 + open * 0.2, 0);
    rig.rot('spine', 1 + br * 0.5, open * 0.35, -1.5 * r);
    rig.rot('chest', 2 + br * 0.7 + (1 - r) * 5, open * 0.45, -2 * r - 1.5 * k);
    rig.torso();

    // כיוון החץ במרחב הדמות
    _a.set(this.T.x, this.ay + this.T.d * 0.02, this.az).sub(g.position);
    const aim = V(-_a.x, 0, -_a.z).setY(_a.y - ANCHOR.y).normalize();
    const low = V(0.84, -0.46, 0.3).normalize();
    const dir = low.clone().lerp(aim, smooth(0, 1, r)).normalize();
    // נקודת הקשת (קו החץ)
    const A = ANCHOR.clone().add(rig.pos('head')).sub(V(...REST[BI.head]));
    const hi = A.clone().addScaledVector(aim, lerp(0.5, REACH, smooth(0, 0.8, shot ? 1 : k)));
    const G = V(0.35, 1.13, 0.31).lerp(hi, smooth(0, 1, r));
    if (shot) G.addScaledVector(aim, 0.02 * (1 - Math.exp(-since * 20)));
    const bd = dir.clone();
    // הקשת נופלת קדימה אחרי הירייה
    if (shot) bd.y -= 0.3 * smooth(0.05, 0.4, since) * r;
    bd.normalize();
    const vib = shot ? 0.05 * Math.exp(-since * 11) * Math.sin(since * 130) : 0;
    this.bow.set(k, vib);
    this.bow.group.position.set(0, 0, 0);
    this.bow.place(G, bd, lerp(-0.5, -0.05, r));
    const bq = this.bow.group.quaternion;
    const upB = V(0, 1, 0).applyQuaternion(bq);
    const grip = G.clone().add(V(0, -0.072, 0).applyQuaternion(bq));
    const nock = this.bow.nock.clone().applyQuaternion(bq).add(G);

    rig.look(V().copy(aim).lerp(V(0.7, -0.35, 0.6), (1 - r) * 0.5), 1, 82, 40);
    for (const [s, q] of [['L', 1], ['R', -1]]) rig.leg(s, V(q * 0.17, 0.085, q > 0 ? -0.02 : 0.03), eq(0, q * 14, 0), V(q * 0.25, 0, 1));

    // יד הקשת
    rig.grip('L', grip, upB, V().crossVectors(bd, upB), V(0.1, -0.8, -0.65), 0.72);
    rig.fingers('L', 52, 66);
    // יד המיתר
    const f = dir;
    const pz = V(0.1, 0.12, -1);
    const onStr = nock.clone().addScaledVector(f, -0.122).add(V(0, -0.012, 0.012));
    let w = onStr;
    let hq = rig.handQ('R', f, pz);
    let el = V(-1, lerp(-0.5, -0.02, r), 0.25);
    let curl = [34, 76];
    let arrow = null; // [נקודת נוק, כיוון]
    if (st === 'nock') {
      const t = this.at;
      const q0 = this.q0 ?? V(-0.24, 1.0, 0.12);
      const K = [[0, q0], [0.3, V(-0.2, 1.6, -0.13)], [0.5, V(-0.3, 1.74, 0.16)], [0.82, onStr]];
      w = V(spline(K.map(([a, v]) => [a, v.x]), t), spline(K.map(([a, v]) => [a, v.y]), t), spline(K.map(([a, v]) => [a, v.z]), t));
      const m = smooth(0.4, 0.8, t);
      const fd = V(0.25, lerp(-0.4, -0.9, smooth(0, 0.3, t)), -0.35).lerp(f, m).normalize();
      hq = rig.handQ('R', fd, V(0.6, 0, -0.8).lerp(pz, m));
      el = V(-0.9, lerp(0.5, el.y, m), 0.5);
      curl = [40, 60];
      if (t > 0.3) {
        const n = w.clone().addScaledVector(fd, 0.122);
        arrow = [n.lerp(nock, smooth(0.55, 0.82, t)), V(0.1, -1, 0.06).lerp(dir, smooth(0.42, 0.8, t)).normalize()];
      }
    } else if (shot) {
      // המשך תנועה: היד ממשיכה אחורה לאורך הלסת
      const a = 1 - Math.exp(-since * 16);
      const d = smooth(0.7, 1.4, since);
      w = A.clone().addScaledVector(aim, -0.122 - 0.13 * a).add(V(0, -0.01, 0.02)).lerp(V(-0.26, 1.02, 0.14), d);
      hq = rig.handQ('R', V().copy(aim).lerp(V(0.1, -1, 0.2), d), pz);
      el = V(-1, lerp(0.05, -0.1, d), lerp(0.25, -0.5, d));
      curl = [14, 20];
    } else arrow = [nock, dir];
    rig.arm('R', w, el, hq);
    rig.fingers('R', curl[0], curl[1]);
    this.wr = w.clone();

    // מהדמות אל העולם
    g.updateMatrixWorld();
    const Q = g.quaternion;
    const bg = this.bow.group;
    bg.position.copy(G).applyQuaternion(Q).add(g.position);
    bg.quaternion.copy(bq.clone()).premultiply(Q);
    bg.updateMatrixWorld();
    if (st === 'nock' || st === 'aim') {
      this.m.visible = !!arrow;
      if (arrow) {
        const [n, d] = arrow;
        const on = st === 'aim' ? 0.012 : 0;
        this.m.position.copy(n).addScaledVector(V(1, 0, 0).applyQuaternion(bq), on).applyQuaternion(Q).add(g.position);
        this.m.quaternion.setFromUnitVectors(V(0, 0, 1), _a.copy(d).applyQuaternion(Q));
      }
    }
    // חצים באשפה
    const left = N - this.n - (st === 'nock' && this.at < 0.3 ? 0 : 1);
    const cq = rig.quat('chest');
    const cp = rig.pos('chest');
    const rc = REST[BI.chest];
    const o = new THREE.Object3D();
    o.scale.set(1, 1, 0.66); // מוסתרים בתוך האשפה
    this.quiver.count = Math.max(0, left);
    for (let i = 0; i < left; i++) {
      const a = i * 2.4;
      const rr = 0.012 + 0.006 * (i % 4);
      o.position.set(-0.11 + Math.cos(a) * rr - rc[0], 1.535 + (i % 3) * 0.02 - rc[1], -0.186 + Math.sin(a) * rr - rc[2]).applyQuaternion(cq).add(cp).applyQuaternion(Q).add(g.position);
      o.quaternion.setFromUnitVectors(V(0, 0, 1), V(0.36, -0.93, 0.03).normalize()).premultiply(cq).premultiply(Q);
      o.updateMatrix();
      this.quiver.setMatrixAt(i, o.matrix);
    }
    this.quiver.instanceMatrix.needsUpdate = true;
  }

  // ---- מצלמה: עדשה ארוכה מאחורי הקשת, כמו בשידור ----
  fit(v, half) {
    const a = this.e.camera.aspect || 1.7;
    return Math.max(v, (2 * Math.atan(Math.tan(half * DEG) / a)) / DEG);
  }
  camera(dt) {
    const T = this.T;
    const P = this.P;
    if (this.state === 'hit' && this.score && this.at > 0.3) {
      if (!this.cut) {
        this.cut = true;
        this.cam.snap();
      }
      const u = this.at * 0.1;
      // המטרה בצד התמונה, כדי שההודעה במרכז לא תסתיר את הפגיעה
      const wide = this.e.camera.aspect > 1.1;
      this.cam.shot(dt, V(T.x + 2.5 - u, T.y + 0.3, T.z - 0.95 + u * 0.4), V(T.x, T.y + (wide ? 0.04 : 0.42), T.z - (wide ? 0.72 : 0)), { fov: this.fit(38, 16), rate: 6 });
      return;
    }
    this.cut = false;
    const z = this.pw.on ? smooth(0, 1, this.pw.v) : this.state === 'fly' || this.state === 'hit' ? 1 : 0;
    const f = [10.5, 8.6, 6.6][this.si] * lerp(1, 0.76, z);
    // במסך צר המצלמה קרובה יותר לקו הירי, כדי שהקשת לא ייחתך
    const slim = this.e.camera.aspect < 0.8;
    const side = slim ? -0.92 : -1.12;
    this.cam.shot(dt, V(P.x + 11.6, 1.82, P.z + side), V(T.x, T.y - 0.05 + T.d * 0.004, T.z + (this.e.camera.aspect > 1 ? 0.012 * T.d : 0)), { fov: this.fit(f, (slim ? [4.4, 3.2, 2.4] : [3.3, 2.6, 2.1])[this.si]), rate: 5 });
  }
  intro(dt) {
    this.t += dt;
    this.blow(dt);
    this.pose(dt);
    const P = this.P;
    const a = Math.sin(this.t * 0.25) * 0.12;
    this.cam.shot(dt, V(P.x - 2.1 + a, 1.45, P.z - 2.3), V(P.x - 0.1, 1.2, P.z), { fov: 40, rate: 2 });
  }
  dispose() {
    this.zone.screen.idle();
    super.dispose();
  }
}
