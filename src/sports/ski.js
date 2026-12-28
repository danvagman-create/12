// סקי סלאלום: שערים, חריתה על שתי קצוות, תנוחת טיל, מחרשה ודחיפה במקלות.
import * as THREE from '../../vendor/three.min.js';
import { GlideSport, V } from './glide.js';
import { UP } from './motion.js';
import { outfitFor, lookOf, equipOf } from '../human/outfits.js';
import { propMats, INK } from '../world/props.js';
import { PS, RUN, GATES, zOf, mountH } from '../world/slopes.js';
import { Builder, loftGeo } from '../core/geo.js';
import { G, DEG, clamp, lerp, smooth, damp, wrapAngle, fmtTime } from '../core/math.js';

const END = 585;
const Q = () => new THREE.Quaternion();
const AX = { x: V(1, 0, 0), y: V(0, 1, 0), z: V(0, 0, 1) };
const about = (a, r) => Q().setFromAxisAngle(AX[a], r);

function skiMesh(engine, [c1, c2]) {
  const b = new Builder();
  const L = 1.72;
  const n = 36;
  const rings = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const z = -0.78 + t * L; // הכריכה מעט מאחורי האמצע
    const tip = Math.max(0, z - 0.62);
    const y = tip * tip * 1.75 + Math.max(0, -0.7 - z) * 0.35;
    const w0 = 0.034 + 0.021 * smooth(0, 0.72, z) + 0.012 * smooth(0, -0.7, z);
    const w = w0 * Math.sqrt(Math.max(0.003, 1 - Math.pow(Math.max(0, (z - 0.8) / 0.145), 2))) * (z < -0.76 ? 0.9 : 1);
    const h = 0.008 + 0.012 * smooth(0.8, 0.05, Math.abs(z));
    rings.push([[-w, y + 0.004, z], [-w * 0.8, y + h, z], [w * 0.8, y + h, z], [w, y + 0.004, z], [w, y, z], [-w, y, z]]);
  }
  const A = new THREE.Color(c1);
  const B2 = new THREE.Color(c2);
  const D = new THREE.Color('#1d2327');
  b.add('paint', loftGeo(rings, { capStart: true, capEnd: true, smooth: false }), null, null, (x, y, z) => (Math.abs(z) < 0.16 ? D : z > 0.46 || (z < -0.3 && z > -0.42) ? B2 : A));
  // כריכה
  b.box('matte', 0.062, 0.022, 0.5, [0, 0.026, -0.02], 0, '#1d2327', 0.006);
  b.box('matte', 0.075, 0.045, 0.085, [0, 0.05, 0.17], 0, c2, 0.014);
  b.box('matte', 0.07, 0.07, 0.075, [0, 0.06, -0.21], 0, '#1d2327', 0.014);
  b.box('matte', 0.04, 0.02, 0.09, [0, 0.092, -0.26], [0.5, 0, 0], c2, 0.006);
  return b.build(propMats(engine));
}
const PL = 1.16;
function poleMesh(engine, c) {
  const b = new Builder();
  b.cyl('rubber', 0.017, 0.014, 0.13, [0, 0, 0], 0, '#1d2327', 10);
  b.sphere('rubber', 0.02, [0, 0.068, 0], '#1d2327', [1, 0.7, 1], 10, 8);
  b.cyl('paint', 0.0085, 0.006, PL - 0.1, [0, -0.055 - (PL - 0.1) / 2, 0], 0, c, 8);
  b.cyl('matte', 0.012, 0.045, 0.02, [0, -PL + 0.1, 0], 0, '#1d2327', 14);
  b.cyl('metal', 0.006, 0.002, 0.05, [0, -PL + 0.045, 0], 0, '#c9d0d3', 6);
  return b.build(propMats(engine));
}

export default class Ski extends GlideSport {
  touchMode = ['stick', { act: 'jump', boost: 'bolt' }];
  spec = { minR: 7, latG: 19, grip: 19, edge: 7.5, crr: 0.036, cd: 0.0078, tuck: 0.0049, scrub: 5.4 };
  get debugKeys() {
    return ['dd', 'spd', 'ok', 'miss', 'time'];
  }
  get dd() {
    return this.d;
  }
  get spd() {
    return this.m.speed;
  }

  async setup() {
    const g = this.g;
    this.eq = equipOf(g.save, 'snow');
    const { outfit, colors } = outfitFor('ski', lookOf(g.save));
    this.pl.setColors(colors);
    await this.pl.dress(outfit);
    g.kind = 'ski';
    this.skis = [1, -1].map(() => {
      const s = this.add(new THREE.Group());
      s.add(skiMesh(this.e, this.eq.c));
      return s;
    });
    this.sticks = [1, -1].map(() => {
      const s = this.add(new THREE.Group());
      s.add(poleMesh(this.e, this.eq.c[1]));
      return s;
    });
    // חץ מעל השער הבא
    this.mark = this.add(new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.42, 4, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(INK.sun).multiplyScalar(1.6) })));
    this.mark.rotation.x = Math.PI;
    this.initGlide();
    const k = this.eq.speed ?? 1;
    this.spec = { ...this.spec, cd: this.spec.cd / k, tuck: this.spec.tuck / k, latG: this.spec.latG * (this.eq.turn ?? 1) };
  }
  reset() {
    this.phase = 'ready';
    this.time = 0;
    this.miss = this.ok = this.next = 0;
    this.bail = this.over = this.falls = this.top = 0;
    this.rag.on = false;
    this.loose = null;
    this.tk = this.wedge = this.vsk = this.pushT = 0;
    this.plantT = [9, 9];
    this.lastEdge = 0;
    this.edge = this.skid = this.charge = this.lat = 0;
    this.scr = 0;
    this.m.place(PS.x, RUN.z0 - 2.1, 0, 0);
    this.safe = { x: PS.x, z: RUN.z0 - 2.1, yaw: 0 };
    this.zone.tracks?.clear();
    this.zone.gates.reset();
    this.hitAt = new Map();
    this.cr.x = 0.3;
    this.ln.x = this.ln.v = 0;
    this.pose(0.016);
  }
  begin() {
    this.phase = 'count';
    this.board();
    this.countdown(3, 0.4);
  }
  board() {
    this.hud.main(fmtTime(this.total, 1), 'זמן');
    this.hud.side(`${this.ok}/${GATES.length}`, 'שערים');
    this.hud.target('ski', this.total);
    this.hud.race(clamp(this.d / END), []);
    this.hud.speed(this.m.speed * 3.6);
  }
  get total() {
    return this.time + this.miss * 2;
  }

  update(dt) {
    if (this.phase === 'count' && this.tickCountdown(dt)) {
      this.phase = 'play';
      this.au.cheer(0.3);
    }
    const play = this.phase === 'play' && !this.over;
    if (play) this.time += dt;
    if (!this.crashStep(dt)) {
      this.controls(dt, play);
      const z0 = this.m.p.z;
      const x0 = this.m.p.x;
      this.substeps(dt, (h) => this.phys(h));
      if (!this.bail) {
        this.checkGates(x0, z0);
        this.pose(dt);
        if (!this.m.air) {
          this.spray(dt, { len: 1.2, k: this.scr * 0.85 });
          this.trace();
        } else for (const id of ['l', 'r']) this.zone.tracks.lift(id);
      }
    }
    this.top = Math.max(this.top, this.m.speed);
    this.board();
    this.glideSound();
    const g = GATES[this.next];
    this.mark.visible = !!g && !this.over;
    if (g) {
      this.t += dt;
      const x = (g.x + g.out) / 2;
      this.mark.position.set(x, mountH(x, zOf(g.d)) + 2.35 + Math.sin(this.t * 5) * 0.1, zOf(g.d));
      this.mark.rotation.y = this.t * 1.6;
    }
    if (play && !this.bail && this.d > END) {
      this.over = 0.001;
      this.toast('סיום', fmtTime(this.total) + ' שניות', 'gold');
      this.au.cheer(0.9);
    }
    if (this.over && !this.done) {
      this.over += dt;
      if (this.over > 2.3) {
        const lines = [['זמן במסלול', `${fmtTime(this.time)} שנ׳`], ['שערים', `${this.ok} מתוך ${GATES.length}`]];
        if (this.miss) lines.push(['עונשין', `${this.miss * 2} שנ׳`]);
        lines.push(['מהירות שיא', `${(this.top * 3.6).toFixed(0)} קמ״ש`]);
        this.finish(this.total, lines);
      }
    }
  }

  controls(dt, play) {
    const i = this.in;
    const mv = play ? i.move : { x: 0, y: 0 };
    this.mv = mv;
    const fast = play && (mv.y > 0.3 || i.held('boost'));
    this.go = fast;
    this.tk = damp(this.tk, fast && this.m.speed > 5.5 ? 1 : 0, 6, dt);
    this.wedge = damp(this.wedge, mv.y < -0.3 && !this.over ? 1 : 0, 7, dt);
    // דחיפה במקלות בתחילת הדרך
    if ((fast || (play && i.held('jump'))) && this.m.speed < 5.6 && !this.m.air) {
      this.pushT += dt / 0.78;
      if (this.pushT >= 1) this.pushT = 0;
      if (this.pushT > 0.2 && !this._pk) {
        this._pk = 1;
        this.au.push?.();
      }
      if (this.pushT < 0.2) this._pk = 0;
    } else this.pushT = this.pushT > 0.02 ? Math.max(0, this.pushT - dt * 2.4) : 0;
    if (play && i.pressed('jump') && !this.m.air && this.m.speed > 4) {
      this.m.v.addScaledVector(this.m.n, 2.5);
      this.m.leave();
      this.liftOff(true);
      this.cr.kick(-2);
      this.au.ollie();
    }
    // נעיצת מקל בחילוף קצה
    const s = Math.sign(mv.x);
    if (s && s !== this.lastEdge && this.m.speed > 4) this.plantT[s > 0 ? 1 : 0] = 0;
    if (s) this.lastEdge = s;
    this.plantT[0] += dt;
    this.plantT[1] += dt;
  }

  phys(h) {
    const m = this.m;
    if (this.phase !== 'play') {
      m.v.set(0, 0, 0);
      return true;
    }
    const u = m.p.x - PS.x;
    if (m.air) {
      const ev = this.soar(h, { spin: this.mv.x * 0.25, flip: 0 });
      if (ev === 'land') {
        const a = Math.abs(m.align());
        if (a > 1.2 && m.speed > 4) return this.fall('נחיתה עקומה');
        this.cr.kick(2 + m.impact);
        this.puffLand(clamp(m.impact / 10, 0.1, 0.7));
        this.au.fall(clamp(m.impact / 30, 0.05, 0.3), true);
        this.pl.blend(0.12);
      }
      if (ev === 'wall') return this.fall('התנגשות');
    } else {
      const off = smooth(PS.hw - 0.5, PS.hw + 2, Math.abs(u));
      const pk = this.pushT > 0.18 && this.pushT < 0.62 ? 1 : 0;
      const ev = this.slide(h, { steer: this.over ? 0 : this.mv.x * (1 - 0.34 * this.tk), tuck: this.tk, brake: this.over ? 1 : this.wedge * 0.85, push: pk * 2.2, soft: off * 0.6 });
      if (ev === 'air') {
        if (m.speed < 6) m.air = false;
        else this.liftOff(false);
        return true;
      }
      if (ev === 'wall' && m.impact > 4) return this.fall('התנגשות');
      if (m.vf < -0.4) return this.fall('איבדתם שליטה');
    }
    // רשתות הביטחון
    const lim = PS.hw + 0.15;
    if (Math.abs(u) > lim) {
      const s = Math.sign(u);
      const into = m.v.x * s;
      if (into > 6.5) return this.fall('רשת הביטחון');
      if (into > 0) {
        m.v.x -= s * into * 1.35;
        m.v.multiplyScalar(0.9);
      }
      m.p.x = PS.x + s * lim;
      if (!m.air) m.p.y = mountH(m.p.x, m.p.z);
      m.f.x -= s * 0.05;
      m.f.normalize();
    }
    const t = this.hitTree(0.3);
    if (t && m.speed > 2.5) return this.fall('עץ');
    return true;
  }
  fall(why) {
    this.falls++;
    const m = this.m;
    this.crash(why, { vel: m.v.clone().multiplyScalar(why === 'רשת הביטחון' ? 0.45 : 0.85), time: 2.1 });
    return false;
  }
  onCrash() {
    const v = this.m.v;
    this.zone.tracks.lift('l');
    this.zone.tracks.lift('r');
    const j = () => V((Math.random() - 0.5) * 3, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 3);
    this.loosen([...this.skis.map((o) => ({ o, v: v.clone().multiplyScalar(0.6 + Math.random() * 0.4).add(j()), fr: 0.9, r: 0.01 })), ...this.sticks.map((o) => ({ o, v: v.clone().multiplyScalar(0.5).add(j()), fr: 2.5, r: 0.02 }))]);
    this.puffLand(1);
    // חוזרים בין השער האחרון לבא, במרכז המסלול
    const g = GATES[this.next];
    const p = GATES[this.next - 1];
    const z = clamp(this.m.p.z, p ? zOf(p.d) + 1 : RUN.z0 - 1, g ? zOf(g.d) - 9 : zOf(END - 12));
    this.safe = { x: g ? lerp(PS.x, g.x, 0.3) : PS.x, z, yaw: 0 };
  }
  crashProp(dt) {
    this.stepLoose(dt);
    if (this.fallT < 0.9 && Math.random() < 0.5) this.puffLand(0.15);
  }
  respawn() {
    super.respawn();
    this.m.v.copy(this.m.f).multiplyScalar(4.5);
    this.tk = this.wedge = this.vsk = 0;
  }

  checkGates(x0, z0) {
    const m = this.m;
    const g = GATES[this.next];
    if (g) {
      const gz = zOf(g.d);
      if (m.p.z >= gz) {
        const t = clamp((gz - z0) / Math.max(1e-4, m.p.z - z0));
        const x = lerp(x0, m.p.x, t);
        const a = Math.min(g.x, g.out) - 0.12;
        const b = Math.max(g.x, g.out) + 0.12;
        this.next++;
        if (x > a && x < b) {
          this.ok++;
          this.au.good(Math.min(6, this.ok % 7));
        } else {
          this.miss++;
          this.toast('שער הוחמץ', '2 שניות עונש', 'bad');
          this.au.bad();
        }
      }
    }
    // פגיעה במוטות
    const ps = this.zone.gates.poles;
    const c = clamp((this.next - 2) * 2, 0, ps.length);
    for (let i = c; i < Math.min(ps.length, c + 8); i++) {
      const p = ps[i];
      const dz = p.z - m.p.z;
      const dx = p.x - m.p.x;
      if (Math.abs(dz) > 0.6 || Math.abs(dx) > 0.52 || this.time - (this.hitAt.get(i) ?? -9) < 1) continue;
      this.hitAt.set(i, this.time);
      this.zone.gates.hit(i, m.v.x, m.v.z);
      this.au.gate();
      m.v.multiplyScalar(Math.abs(dx) < 0.22 ? 0.94 : 0.985);
      this.cam.shake(0.012, 0.15);
    }
  }

  // ---- תצוגה ----
  pose(dt) {
    const m = this.m;
    const rig = this.pl.rig;
    const air = m.air;
    const want = air ? 0 : clamp(Math.atan(this.lat / G) * 1.1, -1.02, 1.02);
    const lean = this.ln.step(want, dt);
    const al = Math.abs(lean);
    this.vsk = damp(this.vsk, this.over && !air ? 1.25 * smooth(0.4, 3, m.speed) : 0, 6, dt);
    const tk = this.tk;
    const pu = this.pushT;
    const push = pu > 0 ? smooth(0, 0.14, pu) * smooth(1, 0.8, pu) : 0;
    const c = clamp(this.cr.step(0.26 + al * 0.3 + tk * 0.56 + this.wedge * 0.16 + (air ? 0.12 : 0) + push * 0.16 * Math.sin(clamp(pu / 0.6) * Math.PI) + this.vsk * 0.2, dt), 0.05, 1.05);
    const bodyUp = V().copy(m.up).lerp(UP, air ? 0.1 : 0.3).normalize();
    const vy = this.vsk;
    const gq = m.quat(Q(), bodyUp).multiply(about('y', -vy * 0.55)).multiply(about('z', -lean * 0.9)).multiply(about('x', -vy * 0.22));
    const g = this.pl.group;
    g.quaternion.copy(gq);
    g.position.copy(m.p).addScaledVector(m.up, 0.012);
    const inv = gq.clone().invert();
    const F = m.f;
    const L = V().crossVectors(m.up, F).normalize();
    const base = m.quat(Q());
    // מגלשיים: כל אחד עם הטיית קצה משלו, והפנימי מקדים מעט
    const feet = [];
    [1, -1].forEach((k, i) => {
      const w = 0.105 + al * 0.05 + this.wedge * 0.13;
      const roll = -lean * 1.04 + k * this.wedge * 0.4 + vy * 0.42 * (vy ? 1 : 0) * 0;
      const q = base.clone().multiply(about('y', -k * this.wedge * 0.32 - vy)).multiply(about('z', roll)).multiply(about('x', 0));
      if (vy) q.multiply(about('z', -vy * 0.3));
      const side = V().copy(L).applyQuaternion(Q().setFromAxisAngle(m.up, -vy));
      const fwd = V().copy(F).applyQuaternion(Q().setFromAxisAngle(m.up, -vy));
      const p = m.p.clone().addScaledVector(side, k * w).addScaledVector(fwd, k * lean * 0.12 - this.wedge * 0.05).addScaledVector(m.up, Math.abs(Math.sin(roll)) * 0.03 + (air ? 0.01 : 0));
      this.skis[i].position.copy(p);
      this.skis[i].quaternion.copy(q);
      const cq = inv.clone().multiply(q);
      const cp = p.sub(g.position).applyQuaternion(inv);
      const up = V(0, 1, 0).applyQuaternion(cq);
      const zf = V(0, 0, 1).applyQuaternion(cq);
      feet.push({ q: cq, p: cp.addScaledVector(up, 0.04 + 0.03 + 0.085).addScaledVector(zf, -0.045), z: zf });
    });
    rig.reset();
    const tw = clamp(-wrapAngle(m.yaw) * 0.6 + vy * 0.7, -0.85, 0.85) * (1 - tk * 0.5) / DEG;
    const ang = lean / DEG; // שלילי: פנייה ימינה
    rig.hip.set(-lean * 0.05, 0.965 - 0.055 - c * 0.42 + 0.05 - 0.965, -0.03 - 0.17 * c - this.wedge * 0.04);
    rig.rot('hips', 14 + 27 * c + push * 10, tw * 0.25, ang * 0.1);
    rig.rot('spine', 7 + 13 * c + tk * 13 + push * 9, tw * 0.35, ang * 0.2);
    rig.rot('chest', 4 + 7 * c + tk * 6 + push * 6, tw * 0.4, ang * 0.18);
    rig.torso();
    const look = V(-Math.sin(m.yaw) * 0.6, 0, 1);
    look.copy(V(Math.sin(m.yaw * 0.35), -0.24, Math.cos(m.yaw * 0.35))).applyQuaternion(inv);
    rig.look(look, 1, 70, 55);
    for (const [i, side] of [[0, 'L'], [1, 'R']]) rig.leg(side, feet[i].p, feet[i].q, V(feet[i].z.x * 0.6 - lean * 0.25 - (i ? -1 : 1) * this.wedge * 0.25, 0.2, 1));
    // מקלות
    const C = rig.pos('chest').clone();
    const Y = about('y', tw * DEG);
    [1, -1].forEach((k, i) => {
      const side = k > 0 ? 'L' : 'R';
      const pt = this.plantT[i];
      const pl = pt < 0.42 ? Math.sin((pt / 0.42) * Math.PI) * (1 - tk) : 0;
      const h = V(k * lerp(0.36, 0.12, tk), lerp(-0.3, -0.13, tk), lerp(0.4, 0.47, tk));
      h.y += al * 0.05 + (k * lean > 0 ? -0.05 : 0.04) * al;
      h.z += pl * 0.14;
      const d = V(k * 0.2, 0, -0.6);
      if (push) {
        const a = smooth(0.12, 0.62, pu);
        const b = smooth(0.62, 0.98, pu);
        const f = a - b;
        h.lerp(V(k * 0.27, lerp(0.02, -0.34, f), lerp(0.5, -0.06, f)), push);
      }
      h.applyQuaternion(Y).add(C);
      const dy = -clamp((h.y - 0.1) / PL, 0.05, 0.93);
      d.set(k * 0.2, lerp(dy * 0.94, -0.02, tk), 0);
      d.y = lerp(d.y, -0.96, pl * 0.7);
      d.z = -Math.sqrt(Math.max(0.02, 1 - d.x * d.x - d.y * d.y)) * (1 - pl * 1.15);
      d.normalize();
      rig.grip(side, h, d.clone().negate(), V(-k, 0, 0.15), V(k * 0.75, -0.6, -0.5), 1);
      const s = this.sticks[i];
      s.position.copy(h).applyQuaternion(gq).add(g.position);
      s.quaternion.copy(gq).multiply(Q().setFromUnitVectors(V(0, -1, 0), d));
    });
  }
  trace() {
    const t = this.zone.tracks;
    const m = this.m;
    const sk = Math.max(this.wedge * 0.12, this.vsk * 0.5);
    for (const [i, id] of [[0, 'l'], [1, 'r']]) {
      const p = this.skis[i].position;
      t.line(id, p.x - m.f.x * 0.3, p.z - m.f.z * 0.3, 0.042 + sk, 0.62 + 0.35 * Math.abs(this.ln.x));
    }
  }
  camera(dt) {
    this.glideCam(dt, { dist: 4.1, stiff: 3.4, follow: 0.5, roll: 0.07, ahead: 2.2 });
  }
  intro(dt) {
    this.t += dt;
    this.pose(dt);
    const p = this.m.p;
    const a = 0.62 + Math.sin(this.t * 0.2) * 0.1;
    this.cam.shot(dt, V(p.x + Math.sin(a) * 4.4, p.y + 1.35, p.z + Math.cos(a) * 4.4), V(p.x, p.y + 0.95, p.z), { fov: 46, rate: 2 });
  }
}
