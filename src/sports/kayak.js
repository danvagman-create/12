// קיאקים: מרוץ בין מצופים במפרץ. כל משיכה דוחפת ומסובבת, הגלים מנענעים, והתנגשות יכולה להפוך.
import * as THREE from '../../vendor/three.min.js';
import { RaceSport } from './race.js';
import { Kayaker, LEN } from './boat.js';
import { WakeMap } from '../world/wake.js';
import { Character } from '../human/character.js';
import { outfitFor, lookOf, equipOf, SKINS, HAIRC } from '../human/outfits.js';
import { INK, board, text, flag, propMats } from '../world/props.js';
import { Builder, loftGeo, mergeGeos, cylGeo } from '../core/geo.js';
import { DEG, clamp, damp, lerp, smooth, rng, wrapAngle, fmtTime } from '../core/math.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const PLACES = ['', 'ראשון', 'שני', 'שלישי', 'רביעי'];
const HW = 3.7; // חצי רוחב שער
const PEN = 5;
const START = { x: 57, yaw: -Math.PI / 2, lanes: [66, 62, 70, 74] };
const FIN = { x: 60, z: 93 };
// נקודות המסלול: x, z וכיוון המעבר במעלות (0 = לים, 90 = שמאלה על המפה)
const GATES = [
  [36, 61], [16, 72], [-4, 60], [-25, 71], [-45, 66], [-59, 80], [-46, 95], [-24, 88], [-3, 99], [19, 88], [40, 97],
];
const COL = [['#e5482d', '#f3efe4', '#f4b73f'], ['#17899a', '#f3efe4', '#f4b73f'], ['#f4b73f', '#1b2a30', '#f3efe4'], ['#5d3f8c', '#f3efe4', '#8fcbe0']];

export default class Kayak extends RaceSport {
  touchMode = ['pads', { act: 'hand', boost: true, labels: ['שמאל', 'ימין'] }];
  get debugKeys() {
    return ['state', 'x', 'z', 'v', 'gate', 'miss', 'st', 'clock', 'place', 'caps'];
  }
  get x() {
    return this.me?.p.x;
  }
  get z() {
    return this.me?.p.z;
  }
  get v() {
    return this.me?.v;
  }

  async setup() {
    const g = this.g;
    this.eq = equipOf(g.save, 'race');
    const { outfit, colors } = outfitFor('kayak', lookOf(g.save));
    this.pl.setColors(colors);
    g.kind = 'kayak';
    const low = this.e.q.detail < 0.6;
    this.low = low;
    this.me = new Kayaker(this.e, this.pl, COL[0], { low: false });
    this.group.add(this.me.root);
    const r = rng(41);
    this.rivals = (low ? [1, 2] : [1, 2, 3]).map((i) => {
      const of = outfitFor('kayak', { body: i % 2 ? 'B' : 'A', skin: r.int(0, SKINS.length - 1), hair: i % 2 ? 'pony' : 'short', hairC: r.int(0, HAIRC.length - 1), kit: ['island', 'lagoon', 'storm', 'forest'][i], head: 'none' });
      const ch = new Character(this.e, { lod: low ? 2.6 : 2.0, colors: of.colors });
      ch.ready = ch.dress(of.outfit);
      this.group.add(ch.group);
      this.extra.push(ch);
      const k = new Kayaker(this.e, ch, COL[i], { low: true });
      this.group.add(k.root);
      return k;
    });
    this._course();
    this.wake = new WakeMap(this.e, this.zone.water, { size: low ? 52 : 64, boats: this.rivals.length + 1, length: LEN });
    await Promise.all([this.pl.dress(outfit), ...this.rivals.map((q) => q.ch.ready)]);
    this.focus = V(START.x, 0, START.lanes[0]);
  }

  // ---- המסלול: מצופים, שער סיום ורציף צף ----
  _course() {
    const P = [[START.x, 66], ...GATES, [FIN.x, FIN.z]];
    this.path = new THREE.CatmullRomCurve3([[START.x + 14, 67], ...P, [FIN.x + 26, FIN.z - 2]].map(([x, z]) => V(x, 0, z)), false, 'centripetal');
    this.path.arcLengthDivisions = 600;
    this.len = this.path.getLength();
    // טבלת נקודות לאורך המסלול
    this.pts = this.path.getSpacedPoints(400);
    const near = (x, z) => {
      let b = 0;
      let bd = 1e9;
      this.pts.forEach((p, i) => {
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < bd) {
          bd = d;
          b = i;
        }
      });
      return b;
    };
    this.gates = GATES.map(([x, z]) => {
      const i = near(x, z);
      const t = V().subVectors(this.pts[Math.min(400, i + 3)], this.pts[Math.max(0, i - 3)]).normalize();
      return { x, z, nx: t.x, nz: t.z, i, hw: HW };
    });
    this.gates.push({ x: FIN.x, z: FIN.z, nx: 1, nz: 0, i: near(FIN.x, FIN.z), hw: 6.2, finish: true });
    this.i0 = near(START.x, 66);
    this.i1 = this.gates[this.gates.length - 1].i;

    // מצופים מתנפחים: גליל עם כיפה, ופס בהיר
    const ring = (y, r) => Array.from({ length: 18 }, (_, i) => [Math.cos((-i / 18) * 6.2832) * r, y, Math.sin((-i / 18) * 6.2832) * r]);
    const body = loftGeo([[-0.42, 0.3], [-0.3, 0.52], [0.1, 0.58], [0.6, 0.55], [1.05, 0.47], [1.3, 0.36], [1.45, 0.2], [1.52, 0.05]].map(([y, q]) => ring(y, q)), { capStart: true, capEnd: true });
    const band = loftGeo([ring(0.52, 0.572), ring(0.86, 0.525)]);
    const eye = cylGeo(0.05, 0.05, 0.16, 8);
    eye.translate(0, 1.58, 0);
    const mat = new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 });
    const n = GATES.length * 2 + 4;
    this.bodies = this.add(new THREE.InstancedMesh(body, mat, n));
    this.bands = this.add(new THREE.InstancedMesh(mergeGeos([{ g: band }, { g: eye }]), new THREE.MeshStandardMaterial({ roughness: 0.5, color: INK.foam }), n));
    for (const m of [this.bodies, this.bands]) {
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
    }
    this.buoys = [];
    const put = (x, z, gate) => this.buoys.push({ x, z, x0: x, z0: z, vx: 0, vz: 0, a: 0, va: 0, dx: 0, dz: 1, gate, w: x * 1.7 + z });
    this.gates.forEach((q, i) => {
      if (q.finish) return;
      put(q.x + q.nz * HW, q.z - q.nx * HW, i);
      put(q.x - q.nz * HW, q.z + q.nx * HW, i);
    });
    for (const z of [58.6, 77.4]) put(START.x - 3, z, -1);
    for (const z of [FIN.z - 9, FIN.z + 9]) put(FIN.x + 3, z, -1);
    this.colK = -1;

    // חץ צף מעל השער הבא
    const chev = new THREE.Shape([[0, -0.5], [0.62, 0.22], [0.62, 0.62], [0, -0.1], [-0.62, 0.62], [-0.62, 0.22]].map(([x, y]) => new THREE.Vector2(x, y)));
    this.arrow = this.add(new THREE.Mesh(new THREE.ExtrudeGeometry(chev, { depth: 0.14, bevelEnabled: false }).translate(0, 0, -0.07), new THREE.MeshStandardMaterial({ color: INK.sun, emissive: INK.sun, emissiveIntensity: 0.55, roughness: 0.5 })));

    // קשת סיום מתנפחת
    const arch = (this.arch = this.add(new THREE.Group()));
    const mats = propMats(this.e);
    const b = new Builder();
    const S = 6.9;
    const H = 4.7;
    const pts = [];
    for (let i = 0; i <= 26; i++) {
      const a = Math.PI * (i / 26);
      const c = Math.cos(a);
      const s = Math.sin(a);
      pts.push([0, -0.25 + H * Math.pow(s, 0.52), Math.sign(c) * Math.pow(Math.abs(c), 0.52) * S]);
    }
    for (let i = 0; i < 26; i += 2) b.tube('paint', pts.slice(i, i + 3), 0.46, (i / 2) % 2 ? INK.foam : INK.signal, 16);
    for (const s of [1, -1]) {
      b.box('rubber', 2.6, 0.34, 1.7, [0, 0.0, s * S], 0, '#20282c', 0.12);
      for (const k of [1, -1]) b.rod('rubber', [k * 1.15, 0.12, s * S], [k * 0.3, 2.6, s * (S - 0.05)], 0.018, '#20282c', 5);
    }
    arch.add(b.build(mats));
    const sign = board(6.2, 1.0, (c, w, h) => {
      c.fillStyle = INK.deep;
      c.fillRect(0, 0, w, h);
      text(c, 'סיום', w / 2, h / 2, 0.86, INK.foam);
      c.fillStyle = INK.sun;
      c.fillRect(0, h - 0.07, w, 0.07);
    }, { double: true });
    for (const s of [1, -1]) {
      const m = s > 0 ? sign : sign.clone();
      m.position.set(s * 0.5, H - 0.28, 0);
      m.rotation.y = (s * Math.PI) / 2;
      arch.add(m);
    }
    arch.position.set(FIN.x, 0, FIN.z);

    // רציף שופטים צף
    const dock = (this.dock = this.add(new THREE.Group()));
    const d = new Builder();
    for (let i = 0; i < 14; i++) d.box('plank', 0.42, 0.06, 3.0, [-2.95 + i * 0.454, 0.36, 0], 0, ['#c9ad86', '#bfa17a', '#d3b992', '#b89a74'][(i * 7) % 4], 0.01);
    for (const z of [-1.1, 0, 1.1]) for (const x of [-2.2, -0.75, 0.75, 2.2]) d.box('rubber', 1.3, 0.42, 0.8, [x, 0.1, z], 0, '#1f5a68', 0.1);
    for (const x of [-2.9, 2.9]) for (const z of [-1.35, 1.35]) d.cyl('metal', 0.03, 0.03, 1.1, [x, 0.9, z], 0, '#dfe3e4', 8);
    for (const z of [-1.35, 1.35]) d.rod('fabric', [-2.9, 1.4, z], [2.9, 1.4, z], 0.012, INK.foam, 5);
    d.box('paint', 1.5, 0.78, 0.06, [0, 0.8, -1.42], 0, INK.sun, 0.02);
    dock.add(d.build(mats));
    for (const [x, c] of [[-2.9, INK.signal], [2.9, INK.sun]]) {
      const f = flag(0.95, 0.6, (q, w, h) => {
        q.fillStyle = c;
        q.fillRect(0, 0, w, h);
        q.fillStyle = INK.foam;
        q.fillRect(0, h * 0.4, w, h * 0.2);
      });
      f.position.set(x + 0.02, 2.4, 1.35);
      dock.add(f);
      const m = new THREE.Mesh(cylGeo(0.022, 0.022, 1.6, 8), new THREE.MeshStandardMaterial({ color: '#dfe3e4', metalness: 0.6, roughness: 0.35 }));
      m.position.set(x, 2.1, 1.35);
      dock.add(m);
    }
    dock.position.set(58, 0, 81.6);
  }

  reset() {
    this.phase = 'ready';
    this.state = 'line';
    this.clock = 0;
    this.gate = 0;
    this.miss = 0;
    this.caps = 0;
    this.place = 1;
    this.flow = 0.4;
    this.next = 1;
    this.flash = null;
    this.flashT = 0;
    this.sumQ = 0;
    this.nS = 0;
    this.vTop = 0;
    this.rush = 0;
    this.fin = null;
    this.wait = 0;
    this.k = 0;
    this.seaT = 0;
    this.far = 0;
    this.initStamina();
    this.me.reset(START.x, START.lanes[0], START.yaw);
    const R = Math.random;
    const lv = [0.24, 0.55, 0.86].slice(3 - this.rivals.length).map((q) => q + (R() - 0.5) * 0.16).sort(() => R() - 0.5);
    this.rivals.forEach((q, i) => {
      q.reset(START.x, START.lanes[i + 1], START.yaw);
      q.lv = clamp(lv[i]);
      q.power = lerp(0.66, 0.985, q.lv);
      q.off = (START.lanes[i + 1] - 66) * 0.9;
      q.side0 = (i - 1) * 1.1;
      q.i = this.i0;
      q.fin = null;
      q.rt = 0.1 + R() * 0.3;
      q.nx = 1;
      q.gate = 0;
    });
    for (const b of this.buoys) Object.assign(b, { x: b.x0, z: b.z0, vx: 0, vz: 0, a: 0, va: 0 });
    this.wake.reset();
    this.all = [this.me, ...this.rivals];
    this.water = (x, z) => this.zone.water.height(x, z);
    this.step(0.016);
    this.cam.snap();
  }
  begin() {
    this.phase = 'play';
    this.countdown(3, 0.8);
    this.hudAll();
  }
  hudAll() {
    this.hud.main(fmtTime(this.clock, 1), this.miss ? `כולל ${this.miss * PEN} שנ׳ עונש` : 'זמן');
    this.hud.target('kayak', this.clock);
    this.hud.side(`${this.place}/${this.all.length}`, 'מקום');
  }

  update(dt) {
    this.t += dt;
    if (this.phase === 'play' && this.state === 'line' && this.tickCountdown(dt)) {
      this.state = 'race';
      this.au.whistle(true);
    }
    if (this.state === 'race') {
      this.clock += dt;
      this.control(dt);
      this.checkGate();
      if (this.state === 'race') this.hudRace();
    } else if (this.state === 'over') {
      this.wait -= dt;
      this.me.joy = damp(this.me.joy, this.wait < 2.9 && this.place < 4 ? 1 : 0, 3, dt);
      if (this.wait <= 0 && !this.done) this.results();
    }
    this.rivalsStep(dt);
    this.step(dt);
    this.crowdNoise(this.state === 'race' ? lerp(0.05, 0.3, smooth(60, 15, Math.hypot(this.me.p.x - FIN.x, this.me.p.z - FIN.z))) : 0.16, dt);
  }

  // ---- השחקן ----
  control(dt) {
    const i = this.in;
    const m = this.me;
    this.flashT -= dt;
    if (this.flashT <= 0) this.flash = null;
    this.rush = Math.max(0, this.rush - dt);
    if (m.cap) {
      if (m.cap.t > 0.75 && m.cap.up == null) {
        if (!this.capT) {
          this.capT = true;
          this.toast('התהפכתם', this.say('רווח כדי להתיישר', 'לחצו על כפתור היד כדי להתיישר'), 'bad');
        }
        if (i.pressed('jump') || i.pressed('left') || i.pressed('right') || m.cap.t > 5) m.righting();
      }
      return;
    }
    this.capT = false;
    const L = i.held('left');
    const R = i.held('right');
    const brake = i.held('down') || i.held('jump');
    if (brake) {
      // בלימה: הלהב נגד התנועה, בצד שנלחץ
      this.side = L && !R ? 1 : R && !L ? -1 : (this.side ?? (Math.sin(m.time * 5) > 0 ? 1 : -1));
      if (!L && !R) this.side = Math.sin(m.time * 4.5) > 0 ? 1 : -1;
      if (!this.brk) this.au.paddle(m.side, 0.7);
      this.brk = this.side;
      m.sk = null;
      this.st = clamp(this.st + dt * 0.04);
      return;
    }
    this.brk = 0;
    const u = m.u;
    let want = i.pressed('left') ? 1 : i.pressed('right') ? -1 : 0;
    let q = 1;
    if (want) {
      if (u < 0.52) {
        // משיכה שנקטעת באמצע לא דוחפת
        this.rush = 0.5;
        this.flow *= 0.8;
        this._fl('bad');
        want = 0;
      } else if (u < 0.82) {
        this.buf = want;
        this.bufQ = lerp(0.62, 0.9, smooth(0.52, 0.82, u));
        this._fl('mid');
        want = 0;
      } else if (u < 1.22) {
        this.flow = clamp(this.flow + 0.16);
        this._fl('ok');
        q = 0.96 + 0.13 * this.flow;
      } else {
        this.flow *= 0.9;
        q = 0.94;
      }
    }
    if (!want && this.buf && u >= 0.94) {
      want = this.buf;
      q = this.bufQ;
      this.flow *= 0.92;
    }
    // החזקה: משיכות רצופות, מעט חלשות יותר
    if (!want && !this.buf && u >= 1.12 && (L || R)) {
      want = L && R ? -m.last : L ? 1 : -1;
      q = 0.88;
    }
    const boost = i.held('boost') && this.st > 0.04;
    if (want) {
      this.buf = 0;
      if (this.rush > 0) q *= 0.8;
      q *= lerp(0.8, 1, smooth(0, 0.25, this.st));
      m.stroke(want, q, boost ? 0.52 : 0.64, boost);
      this.next = -want;
      this.sumQ += Math.min(1, q);
      this.nS++;
      if (boost) this.st = clamp(this.st - 0.062 / (this.eq.stamina ?? 1));
    }
    this.st = clamp(this.st + dt * (boost ? 0 : 0.034));
    this.drain(0, 0);
    this.vTop = Math.max(this.vTop, m.v);
  }
  _fl(k) {
    this.flash = k;
    this.flashT = 0.22;
  }
  hudRace() {
    this.hudAll();
    const m = this.me;
    const g = this.gates[this.gate];
    if (!m.cap && !this.brk) {
      const u = clamp(m.sk ? m.u : 1);
      const nx = this.next > 0 ? 'L' : 'R';
      const t = nx === 'L' ? 1 - u : u;
      this.hud.rhythm({ t, next: nx, lo: nx === 'L' ? 0 : 0.82, hi: nx === 'L' ? 0.18 : 1, keys: ['A', 'D'], flash: this.flash });
    }
    if (g) {
      const dx = g.x - m.p.x;
      const dz = g.z - m.p.z;
      const a = wrapAngle(Math.atan2(dx, dz) - m.yaw);
      this.hud.guide(-a, `${g.finish ? 'סיום' : `שער ${this.gate + 1} מתוך ${GATES.length}`}, ${Math.round(Math.hypot(dx, dz))} מ׳`);
    }
    const K = (q) => clamp((q - this.i0) / (this.i1 - this.i0));
    this.hud.race(K(this.meI ?? this.i0), this.rivals.map((q) => K(q.i)));
  }

  checkGate() {
    const m = this.me;
    const g = this.gates[this.gate];
    // התקדמות על קו המסלול
    this.meI = this.track(m.p, this.meI ?? this.i0, 14);
    this.place = 1 + this.rivals.filter((q) => q.fin != null || q.i > this.meI + 0.5).length;
    if (!g) return;
    const nose = 1.6;
    const px = m.p.x + m.F.x * nose - g.x;
    const pz = m.p.z + m.F.z * nose - g.z;
    const d = px * g.nx + pz * g.nz;
    const lat = Math.abs(px * g.nz - pz * g.nx);
    const was = this.gd ?? d;
    this.gd = d;
    if (was < 0 && d >= 0 && lat < 34) {
      if (lat < g.hw) {
        if (g.finish) return this.crossed();
        this.gate++;
        this.gd = null;
        this.au.good(Math.min(7, this.gate % 8));
        this.hud.pop(`${this.gate}/${GATES.length}`, 0.5, 0.36, INK.sun);
      } else if (g.finish) {
        this.toast('הסיום בתוך הקשת', '', 'bad');
      } else {
        this.gate++;
        this.gd = null;
        this.miss++;
        this.au.bad();
        this.toast('שער הוחמץ', `${PEN} שניות עונש`, 'bad');
      }
    }
    // סטייה גדולה מהמסלול
    const near = this.pts[Math.round(clamp(this.meI, 0, 400))];
    this.far = Math.hypot(near.x - m.p.x, near.z - m.p.z);
    if (this.far > 26 && this.t > this.seaT) {
      this.seaT = this.t + 6;
      this.hud.note('התרחקתם מהמסלול. החץ מראה את הכיוון');
    }
    return null;
  }
  // הנקודה הקרובה על המסלול, סביב i
  track(p, i, span = 8) {
    let b = i;
    let bd = 1e9;
    for (let k = Math.max(0, Math.floor(i) - 4); k <= Math.min(400, Math.floor(i) + span); k++) {
      const d = (this.pts[k].x - p.x) ** 2 + (this.pts[k].z - p.z) ** 2;
      if (d < bd) {
        bd = d;
        b = k;
      }
    }
    return b;
  }
  crossed() {
    const m = this.me;
    const over = this.gd / Math.max(0.5, m.v);
    this.fin = Math.max(0, this.clock - clamp(over, 0, 0.03)) + this.miss * PEN;
    this.state = 'over';
    this.wait = 3.7;
    this.place = 1 + this.rivals.filter((q) => q.fin != null && q.fin < this.fin).length;
    this.gate = this.gates.length;
    this.brk = 0;
    this.hud.rhythm(null);
    this.hud.guide(null);
    this.hud.bar('כוח', null);
    this.hud.main(fmtTime(this.fin, 2), this.miss ? `כולל ${this.miss * PEN} שנ׳ עונש` : 'זמן');
    this.hud.side(`${this.place}/${this.all.length}`, 'מקום');
    this.toast(fmtTime(this.fin, 2), `מקום ${PLACES[this.place]}`, this.place === 1 ? 'gold' : '');
    this.au.cheer(this.place === 1 ? 0.9 : 0.5);
    this.au.beep(true);
    this.cam.snap();
    return null;
  }
  results() {
    this.finish(Math.round(this.fin * 100) / 100, [
      ['מקום', `${PLACES[this.place]} מתוך ${this.all.length}`],
      ['שערים', `${GATES.length - this.miss} מתוך ${GATES.length}`],
      ['מהירות שיא', `${(this.vTop * 3.6).toFixed(1)} קמ״ש`],
      ['קצב', `${Math.round((this.sumQ / Math.max(1, this.nS)) * 100)}%`],
    ]);
  }

  // ---- היריבים: מכוונים לנקודה לפנים על המסלול, באותה פיזיקה ----
  rivalsStep(dt) {
    for (const r of this.rivals) {
      r.as = 0;
      if (this.state === 'line' || (this.state === 'race' && this.clock < r.rt)) continue;
      r.i = this.track(r.p, r.i);
      const lap = r.i >= this.i1 - 1;
      if (lap && r.fin == null) r.fin = this.clock;
      const k = Math.min(400, r.i + 7 + r.v * 1.1);
      const q = this.pts[Math.floor(k)];
      const q2 = this.pts[Math.min(400, Math.floor(k) + 1)];
      const tx = q2.x - q.x;
      const tz = q2.z - q.z;
      const l = Math.hypot(tx, tz) || 1;
      r.off = damp(r.off, r.side0, 0.22, dt);
      const X = q.x + (tz / l) * r.off;
      const Z = q.z - (tx / l) * r.off;
      const err = wrapAngle(Math.atan2(X - r.p.x, Z - r.p.z) - r.yaw);
      r.as = clamp(err * 3.4 - r.w * 1.2, -1.6, 1.6);
      if (r.cap) {
        if (r.cap.t > 1.5) r.righting();
        continue;
      }
      if (r.u >= lerp(1.18, 1.0, r.lv) && !(r.fin != null && this.clock > r.fin + 1.2)) {
        const side = Math.abs(err) > 0.16 ? (err > 0 ? -1 : 1) : -r.last;
        const push = r.lv > 0.5 && this.meI > r.i + 6;
        r.stroke(side, 0.92 + Math.random() * 0.12, push ? 0.58 : 0.66, push && Math.random() < 0.6);
      }
    }
  }

  // ---- עולם: צעד משותף ----
  step(dt) {
    const H = this.water;
    const m = this.me;
    this.collide(dt);
    for (const k of this.all) {
      const mine = k === m;
      const ev = k.capStep(dt);
      if (ev === 'in') this.splash(k.p, 1, mine ? 1 : 0.4);
      if (ev === 'up') {
        this.splash(k.p, 0.7, mine ? 0.7 : 0.2);
        if (mine) this.hud.pop('חזרתם', 0.5, 0.4, INK.sun);
      }
      const s0 = k.sk ? [k.sk.in, k.sk.out] : null;
      k.step(dt, { brake: mine ? this.brk || 0 : 0, assist: mine ? 0 : (k.as ?? 0) }, H);
      const g = mine ? this.gates[this.gate] : null;
      k.pose(dt, { look: g && !k.cap ? V(g.x - k.p.x, 0.4 - k.root.position.y, g.z - k.p.z) : null });
      this.strokeFx(k, mine, s0, dt);
      const n = LEN / 2 - 0.25;
      this.wake.trail(this.all.indexOf(k), k.p.x + k.F.x * n, k.p.z + k.F.z * n, k.F.x, k.F.z, k.over > 0.3 ? 0.4 : Math.max(0, k.v), dt);
    }
    this.floaters(dt);
    this.focus.copy(m.p);
    const ah = this.low ? 14 : 18;
    this.wake.update(dt, this.cam.pos.x + (m.p.x - this.cam.pos.x) * 1.6 + m.F.x * (ah - 12), this.cam.pos.z + (m.p.z - this.cam.pos.z) * 1.6 + m.F.z * (ah - 12));
    this.au.loop('water', clamp(m.v / 4.5) * 0.45, 0.8 + m.v * 0.07);
    this.e.post.fx.speed = smooth(4.2, 5.6, m.v) * 0.14;
    this.e.post.fx.water = damp(this.e.post.fx.water, m.over > 0.5 ? 0.22 : 0, 3, dt);
  }
  strokeFx(k, mine, s0, dt) {
    const H = this.water;
    const s = k.sk;
    if (s) {
      if (!s.in && k.u > 0.12) {
        s.in = true;
        if (mine) this.au.paddle(s.side, 0.55 + 0.45 * s.q);
        this.drops(k.blade, mine ? 7 : 3, 0.8);
      }
      if (!s.out && k.u > 0.6) {
        s.out = true;
        this.wake.puddle(k.blade.x - k.F.x * 0.2, k.blade.z - k.F.z * 0.2, 0.9);
        this.drops(k.blade, mine ? 9 : 3, 1.1, k.F, -0.8);
      }
      // טיפות מהלהב שיוצא מהמים
      if (s.out && mine && k.u < 1.1 && (k.drip -= dt) < 0) {
        k.drip = 0.03;
        this.fx.emit({ p: [k.blade.x, k.blade.y, k.blade.z], v: [k.vx * 0.5, 0.2, k.vz * 0.5], size: 0.014, grow: 0.1, life: 0.5, alpha: 0.7, color: '#eaf6fa', kind: 1, gravity: 9.8, drag: 0.3 });
      }
    }
    // חרטום שחותך גל
    const n = LEN / 2 - 0.2;
    const x = k.p.x + k.F.x * n;
    const z = k.p.z + k.F.z * n;
    if (k.v > 2.2 && (k.cut -= dt) < 0) {
      k.cut = mine ? 0.045 : 0.12;
      const y = H(x, z);
      const f = smooth(2.2, 5, k.v) * (1 + clamp(k.vp * 0.03, 0, 1));
      for (const sd of [1, -1]) {
        const lx = k.F.z * sd;
        const lz = -k.F.x * sd;
        this.fx.emit({ p: [x + lx * 0.08, y + 0.03, z + lz * 0.08], v: [k.vx * 0.7 + lx * 0.9 * f, 0.7 * f + Math.random() * 0.5, k.vz * 0.7 + lz * 0.9 * f], size: 0.02, grow: 0.35, life: 0.4, alpha: 0.7, color: '#eef8fb', kind: 1, gravity: 9.8, drag: 0.7 });
      }
    }
    if (mine && this.brk && Math.random() < 0.5) this.fx.emit({ p: [k.blade.x, H(k.blade.x, k.blade.z) + 0.02, k.blade.z], v: [k.vx * 0.6, 1.1, k.vz * 0.6], size: 0.024, grow: 0.4, life: 0.4, alpha: 0.75, color: '#eef8fb', kind: 1, gravity: 9.8, drag: 0.6 });
  }
  drops(p, n, k, F = null, b = 0) {
    const y = this.water(p.x, p.z);
    this.fx.burst(n, { p: [p.x, y + 0.03, p.z], v: [F ? F.x * b : 0, 1.3 * k, F ? F.z * b : 0], size: 0.018, grow: 0.3, life: 0.5, alpha: 0.75, color: '#eaf6fa', kind: 1, gravity: 9.8, drag: 0.5 }, 0.7 * k, 0.8 * k);
  }
  splash(p, k, vol) {
    const y = this.water(p.x, p.z);
    if (vol > 0.05) this.au.splash(vol);
    this.fx.burst(Math.round(40 * k), { p: [p.x, y + 0.1, p.z], v: [0, 2.8 * k, 0], size: 0.034, grow: 0.4, life: 0.85, alpha: 0.85, color: '#eef8fb', kind: 1, gravity: 9.8, drag: 0.5 }, 1.8, 1.8);
    this.fx.burst(Math.round(10 * k), { p: [p.x, y + 0.1, p.z], v: [0, 1.1, 0], size: 0.3, grow: 2, life: 0.8, alpha: 0.4, color: '#e6f3f7', kind: 0, gravity: 4, drag: 2 }, 0.9, 0.6);
    this.wake.puddle(p.x, p.z, 0.99);
  }

  // ---- התנגשויות: כל סירה היא שלושה עיגולים לאורכה ----
  collide(dt) {
    const S = [1.5, 0, -1.5];
    for (const k of this.all) {
      k.bump = Math.max(0, (k.bump ?? 0) - dt);
      for (const b of this.buoys)
        for (const o of S) {
          const dx = k.p.x + k.F.x * o - b.x;
          const dz = k.p.z + k.F.z * o - b.z;
          const d = Math.hypot(dx, dz);
          const R = 0.86;
          if (d > R || d < 1e-4) continue;
          this.push(k, dx / d, dz / d, R - d, o, 0.45);
          // המצוף נדחף ונוטה, והעוגן מחזיר אותו
          const v = Math.hypot(k.vx, k.vz);
          b.vx -= (dx / d) * (0.6 + v * 0.35);
          b.vz -= (dz / d) * (0.6 + v * 0.35);
          b.dx = -dx / d;
          b.dz = -dz / d;
          b.va += v * 0.7;
        }
    }
    for (let i = 0; i < this.all.length; i++)
      for (let j = i + 1; j < this.all.length; j++) {
        const A = this.all[i];
        const B = this.all[j];
        if (Math.hypot(A.p.x - B.p.x, A.p.z - B.p.z) > 5) continue;
        for (const o of S)
          for (const q of S) {
            const dx = A.p.x + A.F.x * o - B.p.x - B.F.x * q;
            const dz = A.p.z + A.F.z * o - B.p.z - B.F.z * q;
            const d = Math.hypot(dx, dz);
            const R = 0.82;
            if (d > R || d < 1e-4) continue;
            this.push(A, dx / d, dz / d, (R - d) * 0.5, o, 0.2);
            this.push(B, -dx / d, -dz / d, (R - d) * 0.5, q, 0.2);
          }
      }
  }
  // דחיפה החוצה, איבוד מהירות, סיבוב והטיה. מכה חזקה מהצד יכולה להפוך
  push(k, nx, nz, pen, o, hard) {
    k.p.x += nx * pen;
    k.p.z += nz * pen;
    const vn = k.vx * nx + k.vz * nz;
    if (vn >= 0) return;
    k.vx -= nx * vn * (1 + hard * 0.5);
    k.vz -= nz * vn * (1 + hard * 0.5);
    const left = nx * k.F.z - nz * k.F.x; // חיובי: הדחיפה שמאלה
    k.w += left * o * -vn * 0.16;
    const hit = -vn;
    if (k.bump > 0 || hit < 0.5) return;
    k.bump = 0.45;
    k.vr += left * hit * 34 * (0.6 + hard);
    k.vp -= hit * 8;
    const mine = k === this.me;
    if (mine) {
      this.au.board(clamp(hit / 3, 0.25, 1));
      this.cam.shake(clamp(hit * 0.05, 0.03, 0.14), 0.25);
      this.flow *= 0.4;
      this.g.input.rumble?.(0.4, 90);
    }
    // גל, מכה ומשיכה חזקה באותו זמן
    const risk = hit * (0.55 + Math.abs(left) * 0.75) + (this.brk ? -0.8 : 0) + (k.sk?.boost ? 0.5 : 0);
    if (mine && this.state === 'race' && risk > 3.5 && !k.cap) {
      this.caps++;
      k.capsize(left >= 0 ? -1 : 1);
      this.au.aww(0.5);
    }
  }

  floaters(dt) {
    const H = this.water;
    const M = new THREE.Matrix4();
    const Q = new THREE.Quaternion();
    const q2 = new THREE.Quaternion();
    const S = V(1, 1, 1);
    this.buoys.forEach((b, i) => {
      b.vx += (-(b.x - b.x0) * 2.2 - b.vx * 1.8) * dt;
      b.vz += (-(b.z - b.z0) * 2.2 - b.vz * 1.8) * dt;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.va += (-b.a * 26 - b.va * 2.6) * dt;
      b.a = clamp(b.a + b.va * dt, -0.9, 0.9);
      const y = H(b.x, b.z);
      const sx = (H(b.x + 0.7, b.z) - H(b.x - 0.7, b.z)) / 1.4;
      const sz = (H(b.x, b.z + 0.7) - H(b.x, b.z - 0.7)) / 1.4;
      Q.setFromUnitVectors(V(0, 1, 0), V(-sx * 1.2 + 0.05 * Math.sin(this.t * 1.1 + b.w), 1, -sz * 1.2 + 0.05 * Math.sin(this.t * 0.9 + b.w * 2)).normalize());
      if (Math.abs(b.a) > 0.002) Q.premultiply(q2.setFromAxisAngle(V(b.dz, 0, -b.dx), b.a));
      M.compose(V(b.x, y - 0.04, b.z), Q, S);
      this.bodies.setMatrixAt(i, M);
      this.bands.setMatrixAt(i, M);
    });
    this.bodies.instanceMatrix.needsUpdate = this.bands.instanceMatrix.needsUpdate = true;
    if (this.colK !== this.gate) {
      this.colK = this.gate;
      const c = new THREE.Color();
      this.buoys.forEach((b, i) => this.bodies.setColorAt(i, c.set(b.gate < 0 ? '#17899a' : b.gate < this.gate ? '#b9c6c8' : b.gate === this.gate ? '#ff4a1c' : '#f4b73f')));
      this.bodies.instanceColor.needsUpdate = true;
    }
    const g = this.gates[Math.min(this.gate, this.gates.length - 1)];
    this.arrow.visible = this.state === 'race';
    const y = H(g.x, g.z);
    this.arrow.position.set(g.x, y + (g.finish ? 6.6 : 3.1) + 0.22 * Math.sin(this.t * 3.4), g.z);
    this.arrow.rotation.y = Math.atan2(this.cam.pos.x - g.x, this.cam.pos.z - g.z);
    const s = clamp(Math.hypot(this.me.p.x - g.x, this.me.p.z - g.z) / 26, 0.8, 1.9);
    this.arrow.scale.setScalar(s);
    for (const [o, r] of [[this.arch, 5], [this.dock, 2]]) {
      const { x, z } = o.position;
      const a = H(x, z + r);
      const b = H(x, z - r);
      const c = H(x + 1.4, z);
      const d = H(x - 1.4, z);
      o.position.y = damp(o.position.y, (a + b + c + d) / 4, 5, dt);
      o.rotation.x = damp(o.rotation.x, -Math.atan((a - b) / (2 * r)) * 0.8, 3, dt);
      o.rotation.z = damp(o.rotation.z, Math.atan((c - d) / 2.8) * 0.35, 3, dt);
    }
  }

  // ---- מצלמה ----
  camera(dt) {
    const m = this.me;
    if (this.state === 'over') {
      const a = m.yaw + (155 - (3.7 - this.wait) * 9) * DEG;
      this.cam.shot(dt, V(m.p.x + Math.sin(a) * 5.4, 1.5 + this.water(m.p.x, m.p.z), m.p.z + Math.cos(a) * 5.4).addScaledVector(m.F, 1.4), V(m.p.x, m.root.position.y + 0.72, m.p.z), { fov: this.e.camera.aspect < 0.8 ? 58 : 40, rate: 5 });
      return;
    }
    const narrow = this.e.camera.aspect < 0.8;
    this.k = damp(this.k ?? 0, clamp(m.w * 0.9, -0.6, 0.6), 2, dt);
    this.cam.chase(dt, V(m.p.x, m.root.position.y * 0.45 + 0.42, m.p.z), {
      yaw: m.yaw + this.k * 0.35, dist: (narrow ? 6.8 : 5.7) + clamp(m.v, 0, 6) * 0.14, height: 2.1, lookUp: -0.2, lookAhead: 1.5 + clamp(m.v, 0, 6) * 0.2, speed: m.v * 3, fov: narrow ? 66 : 54, fovK: 7, roll: clamp(-m.w * 0.05, -0.05, 0.05), stiff: 3.0, input: this.in, clear: 0.6,
    });
  }
  intro(dt) {
    this.t += dt;
    this.step(dt);
    const m = this.me;
    const a = m.yaw + (148 + 14 * Math.sin(this.t * 0.16)) * DEG;
    this.cam.shot(dt, V(m.p.x + Math.sin(a) * -6.2, 1.55, m.p.z + Math.cos(a) * -6.2), V(m.p.x + m.F.x * 0.6, 0.62, m.p.z), { fov: 42, rate: 2 });
  }
  dispose() {
    this.wake.dispose();
    super.dispose();
  }
}
