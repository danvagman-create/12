// המשחק: אזורים, הליכה חופשית, הפעלת ענפים, מדליות וטורניר.
import * as THREE from '../vendor/three.min.js';
import { Engine, QUALITY } from './core/engine.js';
import { Input } from './core/input.js';
import { Audio } from './core/audio.js';
import { Save } from './core/save.js';
import { CameraRig } from './core/camera.js';
import { Particles } from './core/particles.js';
import { Character } from './human/character.js';
import { Walker } from './human/walker.js';
import { outfitFor, lookOf, allItems, unlocked } from './human/outfits.js';
import { SPORTS, ORDER, medalFor, better, normalize } from './sports/registry.js';
import { ZONES } from './world/island.js';
import { shuffle, clamp } from './core/math.js';

const ZONE_MODS = {
  beach: () => import('./world/zone-beach.js'),
  mountain: () => import('./world/zone-mountain.js'),
  park: () => import('./world/zone-park.js'),
  arena: () => import('./world/zone-arena.js'),
};
const AMBIENT = {
  beach: { sea: [0.34, 0.5], wind: [0.07, 0.25], birds: [1, 0] },
  mountain: { wind: [0.2, 0.4] },
  park: { wind: [0.05, 0.3], birds: [1, 1], crowd: [0.025, 0.5] },
  arena: { crowd: [0.14, 0.5], wind: [0.04, 0.2] },
};
const nextFrame = () => new Promise((r) => (document.hidden ? setTimeout(r, 0) : requestAnimationFrame(() => r())));

export class Game {
  constructor(canvas, ui, kept = {}) {
    this.ui = ui;
    this.save = new Save(kept.save);
    if (ZONES[kept.zone]) this.save.d.zone = kept.zone;
    this.engine = new Engine(canvas);
    this.input = new Input(canvas);
    this.audio = new Audio();
    this.cam = new CameraRig(this.engine);
    this.fx = new Particles(this.engine);
    this.engine.scene.add(this.fx.mesh);
    this.state = 'boot';
    this.zone = null;
    this.sport = null;
    this.tour = null;
    this.near = null;
    this.paused = false;
    this.ambientLoops = [];
    this.applyOptions();
    this.engine.onLost = () => ui.fatal('כרטיס המסך הפסיק להגיב. רעננו את הדף כדי להמשיך. ההתקדמות שמורה.');
    this.input.onUnlock = () => {
      if ((this.state === 'roam' || this.state === 'sport') && !this.paused) this.pause();
    };
    this.input.onAny = () => this.audio.start();
    document.addEventListener('visibilitychange', () => {
      this.audio.suspend(document.hidden);
      if (document.hidden && (this.state === 'roam' || this.state === 'sport') && !this.paused) this.pause();
    });
  }

  applyOptions() {
    const o = this.save.d.opt;
    this.input.sens = o.sens;
    this.input.invertY = o.invertY;
    this.cam.shakeOn = o.shake;
    this.audio.setVol({ master: o.master, music: o.music, sfx: o.sfx });
    if (this._q !== o.quality) {
      this._q = o.quality;
      if (QUALITY[o.quality]) this.engine.setQuality(o.quality);
      else this.engine.setAuto();
    }
  }

  async boot(progress) {
    await progress(0.08, 'מכינים את האי');
    const key = ZONES[this.save.d.zone] ? this.save.d.zone : 'beach';
    this.player = new Character(this.engine, { lod: this.engine.q.detail < 0.6 ? 1.45 : 1 });
    this.engine.scene.add(this.player.group);
    this.walker = new Walker(this);
    this.dress(this.walkKind(key));
    await this._load(key, (k) => progress(0.1 + k * 0.72, 'בונים את האזור'));
    await this.player.ready;
    await progress(0.9, 'כמעט מוכן');
    this._spawn();
    this.state = 'menu';
    this.cam.snap();
    this.update(0.016);
    await this._reveal();
    await progress(1, '');
    if (!this.engine.manual) this.engine.start((dt) => this.update(dt));
    else this.engine.start(() => {});
  }

  walkKind(z) {
    return z === 'mountain' ? 'walkSnow' : 'walk';
  }
  dress(kind) {
    this.kind = kind;
    const { outfit, colors } = outfitFor(kind, lookOf(this.save));
    this.player.setColors(colors);
    this.player.u.uWet.value = 0;
    return this.player.dress(outfit);
  }

  // ---- אזורים ----
  async _load(key, onStep = () => {}) {
    const old = this.zone;
    this.zone = null;
    if (old) old.dispose();
    this.fx.clear();
    const Mod = (await ZONE_MODS[key]()).default;
    const z = new Mod(this);
    this.engine.setMood(z.mood);
    this.engine.scene.add(z.group);
    this.zone = z;
    await z.build(async (k) => {
      onStep(k);
      await nextFrame();
    });
    this.cam.floor = (x, zz) => z.cameraFloor?.(x, zz) ?? Math.max(z.ground(x, zz, 1e9), z.waterHeight ? z.waterHeight(x, zz) : -1e9);
    const sun = new THREE.Color(z.mood.sunColor).multiplyScalar(z.mood.sunIntensity);
    this.fx.setLight(sun, new THREE.Color(z.mood.fxAmb ?? '#9fb2c6'));
    this.save.d.zone = key;
    this.save.touch();
    this._ambient();
  }
  _ambient() {
    const a = AMBIENT[this.zone.key];
    this.ambientLoops = Object.keys(a);
    this.audio.stopLoops(this.ambientLoops);
    for (const [k, v] of Object.entries(a)) this.audio.loop(k, ...v);
  }
  // מהדרים הצללות ומציירים פריים ראשון מתחת לכיסוי, ורק אז חושפים. כך אין קפיצה בכניסה
  async _reveal() {
    this.engine.gov.settle();
    await this.engine.prepare();
    this.engine.render(0.016);
    await nextFrame();
    this.engine.hold = false;
  }
  // עומדים בטבעת מול השלט, קצת מהצד, כדי שהוא לא יסתיר את המצלמה
  _before(st) {
    return st && { x: st.x + Math.cos(st.yaw) * 0.55, z: st.z - Math.sin(st.yaw) * 0.55, yaw: st.yaw + Math.PI - 0.3 };
  }
  _spawn(at = this.zone.spawn) {
    this.walker.place(at.x, at.z, at.yaw);
    this.cam.yaw = at.camYaw ?? at.yaw;
    this.cam.pitch = 0.14;
    this.cam.look.copy(this.walker.pos).y += 1.4;
    this.cam.snap();
  }

  async travel(key, { at = null, quiet = false } = {}) {
    if (this.busy) return;
    this.busy = true;
    const same = this.zone?.key === key;
    this.near = null;
    await this.ui.cover(true, same ? '' : ZONES[key].name);
    if (this.sport) this._endSport();
    this.engine.hold = true;
    try {
      if (!same) {
        this.dress(this.walkKind(key));
        await this._load(key, (k) => this.ui.coverProgress(k * 0.85));
      }
      await this.player.ready;
    } catch (err) {
      console.error(err);
      this.ui.fatal('האזור לא נטען. רעננו את הדף ונסו שוב. ההתקדמות שמורה.');
      return;
    }
    this._spawn(at ?? undefined);
    if (!quiet) {
      this.state = 'roam';
      this.paused = false;
      this.input.clear();
      this.input.enabled = true;
      this.input.wantLock = true;
      this.input.lock();
      this.ui.roam();
    }
    this.cam.snap();
    this.update(0.016);
    await this._reveal();
    this.busy = false;
    if (!quiet) await this.ui.cover(false);
  }

  roam() {
    this.state = 'roam';
    this.paused = false;
    this.input.clear();
    this.input.enabled = true;
    this.input.wantLock = true;
    this.input.lock();
    this.cam.ease(1.1);
    this.cam.yaw = this.walker.yaw;
    this.ui.roam();
  }

  // כשחלון ההדרכה או התוצאות פתוח, הדמות מוצגת בחלק הפנוי של המסך
  _panel(on, now = false, up = 0.2) {
    const w = innerWidth;
    const h = innerHeight;
    if (!on) this.cam.shift(0, 0, now);
    else if (w > 700 && w > h) this.cam.shift(Math.min(560, w * 0.56) / w / 2, 0, now);
    else this.cam.shift(0, w > h ? 0 : up, now);
  }

  // ---- ענפים ----
  async play(id, { tour = false } = {}) {
    if (this.busy) return;
    const S = SPORTS[id];
    this.busy = true;
    this.near = null;
    await this.ui.cover(true, S.name);
    this.engine.hold = true;
    try {
      if (this.sport) this._endSport();
      if (this.zone.key !== S.zone) await this._load(S.zone, (k) => this.ui.coverProgress(k * 0.8));
      const Mod = (await S.load()).default;
      const sp = new Mod(this, id);
      this.sport = sp;
      this.inTour = tour;
      await sp.setup();
      await this.player.ready;
      sp.reset();
      this.state = 'sport';
      this.phase = 'intro';
      this.paused = false;
      this.input.clear();
      this.input.enabled = false;
      this._panel(true, true);
      this.cam.snap();
      this.update(0.016);
      this.save.d.plays[id] = (this.save.d.plays[id] ?? 0) + 1;
      await this._reveal();
      this.busy = false;
      this.ui.tutorial(id, { tour: this.tour }, () => {
        this.save.d.seen[id] = 1;
        this.save.touch();
        this.beginSport();
      });
      await this.ui.cover(false);
    } catch (err) {
      console.error(err);
      this.engine.hold = false;
      if (!this.zone) {
        this.ui.fatal('האזור לא נטען. רעננו את הדף ונסו שוב. ההתקדמות שמורה.');
        return;
      }
      this.busy = false;
      if (this.sport) this._endSport();
      this.state = 'roam';
      this._spawn();
      this.ui.roam();
      this.ui.note('הענף לא נטען. נסו שוב בעוד רגע.');
      await this.ui.cover(false);
    }
  }
  beginSport() {
    this.phase = 'play';
    this._panel(false);
    this.input.clear();
    this.input.enabled = true;
    this.input.wantLock = true;
    this.input.lock();
    this.cam.ease(0.9);
    this.ui.sport(this.sport.id);
    this.sport.begin();
  }
  async retry() {
    const sp = this.sport;
    if (!sp) return;
    await this.ui.cover(true, '', 0.18);
    sp.done = false;
    this.fx.clear();
    this.audio.stopLoops(this.ambientLoops);
    this._ambient();
    this.engine.post.fx.speed = 0;
    sp.reset();
    this.paused = false;
    this.cam.snap();
    this.beginSport();
    this.cam.snap();
    await this.ui.cover(false);
  }
  _endSport() {
    this._panel(false, true);
    const sp = this.sport;
    this.sport = null;
    sp.dispose();
    this.player.group.visible = true;
    this.player.group.quaternion.identity();
    this.fx.clear();
    this._ambient();
  }
  async leaveSport() {
    if (this.busy || !this.sport) return;
    this.busy = true;
    const id = this.sport.id;
    this.tour = null;
    await this.ui.cover(true, '');
    this._endSport();
    await this.dress(this.walkKind(this.zone.key));
    const st = this.zone.stations.find((s) => s.id === id);
    this._spawn(this._before(st));
    this.state = 'roam';
    this.paused = false;
    this.input.clear();
    this.input.enabled = true;
    this.input.wantLock = true;
    this.input.lock();
    this.ui.roam();
    this.busy = false;
    await this.ui.cover(false);
  }

  sportDone(sp, value, lines) {
    const id = sp.id;
    this.input.enabled = false;
    this.input.wantLock = false;
    this.input.unlock();
    this.phase = 'done';
    const d = this.save.d;
    const old = d.best[id];
    const medal = medalFor(id, value);
    const oldMedal = d.medals[id] ?? 0;
    const items = allItems();
    const had = new Set(items.filter((i) => unlocked(this.save, i)).map((i) => i.key));
    const isBest = value != null && better(id, value, old);
    if (isBest) d.best[id] = value;
    if (medal > oldMedal) d.medals[id] = medal;
    const fresh = items.filter((i) => unlocked(this.save, i) && !had.has(i.key));
    d.isNew.push(...fresh.map((f) => f.key));
    this.save.flush();
    const res = { id, value, medal, oldMedal, isBest: isBest && old != null, first: old == null, best: d.best[id], lines, fresh, points: normalize(id, value) };
    if (this.tour) {
      this.tour.results.push(res);
      res.tour = this.tour;
    }
    setTimeout(() => {
      if (this.sport !== sp || !sp.done) return;
      this.audio.fanfare(medal);
      this._panel(true);
      this.ui.results(res);
    }, 900);
  }

  // ---- טורניר ----
  startTour() {
    this.tour = { list: shuffle(ORDER).slice(0, 5), results: [], i: 0 };
    this.ui.tourIntro(this.tour, () => this.play(this.tour.list[0], { tour: true }));
  }
  nextTour() {
    const t = this.tour;
    t.i++;
    if (t.i < t.list.length) return this.play(t.list[t.i], { tour: true });
    const total = t.results.reduce((s, r) => s + r.points, 0);
    const d = this.save.d.tour;
    const rec = total > d.best;
    d.runs++;
    if (rec) d.best = total;
    this.save.flush();
    this.audio.fanfare(total >= 4200 ? 3 : total >= 3400 ? 2 : total >= 2400 ? 1 : 0);
    this.ui.tourEnd(t, total, rec);
    return null;
  }

  // ---- השהיה ----
  pause() {
    if (this.paused || this.busy || (this.state === 'sport' && this.phase !== 'play') || (this.state !== 'sport' && this.state !== 'roam')) return;
    this.paused = true;
    this.input.wantLock = false;
    this.input.unlock();
    this.audio.stopLoops([]);
    this.ui.pause();
  }
  resume() {
    this.paused = false;
    this.input.clear();
    this.input.wantLock = true;
    this.input.lock();
    this._ambient();
    this.ui.closeAll();
  }
  toMenu() {
    this.tour = null;
    const go = async () => {
      if (this.sport) {
        this.busy = true;
        await this.ui.cover(true, '');
        this._endSport();
        await this.dress(this.walkKind(this.zone.key));
        this._spawn();
        this.busy = false;
        this.ui.cover(false);
      }
      this.state = 'menu';
      this.paused = false;
      this.input.wantLock = false;
      this.input.unlock();
      this._ambient();
      this.cam.ease(1.4);
      this.ui.menu();
    };
    return go();
  }

  // ---- פריים ----
  update(dt) {
    const inp = this.input;
    inp.begin();
    const z = this.zone;
    if (!z) {
      inp.end();
      return;
    }
    if (inp.now.pause && !this.busy) this.ui.escape();
    const run = !this.paused;
    if (this.state === 'menu' || this.state === 'wardrobe') this._menuFrame(dt);
    else if (this.state === 'roam') {
      if (run) this._roamFrame(dt);
    } else if (this.state === 'sport' && this.sport && run) {
      const sp = this.sport;
      if (this.phase === 'intro') sp.intro(dt);
      else {
        sp.t += dt;
        sp.update(dt);
        sp.camera?.(dt);
      }
      if (this.phase === 'play' && inp.pressed('restart') && !sp.done && !this.tour) this.retry();
    }
    if (run) {
      const f = this.sport?.focus ?? this.walker.pos;
      z.update(dt, f);
      this.fx.update(dt);
      this.player.apply(dt);
    }
    this.cam.apply(dt);
    this.ui.frame(dt, this);
    inp.end();
  }

  _menuFrame(dt) {
    const w = this.walker;
    this._mt = (this._mt ?? 0) + dt;
    w.update(dt, { x: 0, y: 0 }, { camYaw: 0 });
    if (this.state === 'wardrobe') {
      const a = w.yaw + 0.0 + (this.turnTable ?? 0);
      // לאורך: כל הגוף נכנס לשליש העליון, מעל הלוח
      const d = this.engine.camera.aspect < 0.9 ? 5.1 : 3.1;
      const p = new THREE.Vector3(w.pos.x + Math.sin(a) * d, w.pos.y + 1.35, w.pos.z + Math.cos(a) * d);
      const l = new THREE.Vector3(w.pos.x, w.pos.y + 0.95, w.pos.z);
      this.cam.shot(dt, p, l, { fov: 42, rate: 6 });
      return;
    }
    const m = this.zone.menuShot?.(this._mt) ?? null;
    if (m) this.cam.shot(dt, m.p, m.l, { fov: m.fov ?? 50, rate: 3 });
    else {
      const a = w.yaw + Math.PI + Math.sin(this._mt * 0.08) * 0.35 + 0.35;
      const p = new THREE.Vector3(w.pos.x + Math.sin(a) * 5.2, w.pos.y + 1.7, w.pos.z + Math.cos(a) * 5.2);
      const l = new THREE.Vector3(w.pos.x, w.pos.y + 1.5, w.pos.z);
      this.cam.shot(dt, p, l, { fov: 52, rate: 3 });
    }
  }

  _roamFrame(dt) {
    const inp = this.input;
    const w = this.walker;
    const mv = this.busy ? { x: 0, y: 0 } : inp.move;
    w.update(dt, mv, { camYaw: this.cam.yaw, sprint: inp.held('boost'), jump: inp.pressed('jump') });
    const sp = w.speed;
    this.cam.orbit(dt, w.pos, inp, { dist: 3.6 + sp * 0.12, height: 1.42, auto: mv.y > -0.3 ? w.yaw : null, autoK: clamp(sp / 5) * (inp.touch ? 1.6 : 0.9), fov: 56 + sp * 1.0 });
    // תחנה קרובה
    let best = null;
    let bd = 2.6;
    for (const s of this.zone.stations) {
      const d = Math.hypot(s.x - w.pos.x, s.z - w.pos.z);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    if (best?.id !== this.near?.id) {
      this.near = best;
      this.ui.prompt(best);
    }
    if (inp.pressed('map')) {
      this.openMap();
      return;
    }
    if (best && inp.pressed('use')) this.useStation();
  }
  useStation() {
    if (!this.near || this.busy) return;
    if (this.near.id === 'map') this.openMap();
    else this.play(this.near.id);
  }
  openMap() {
    if (this.busy) return;
    this.paused = true;
    this.input.wantLock = false;
    this.input.unlock();
    this.audio.ui('open');
    this.ui.map();
  }
}
