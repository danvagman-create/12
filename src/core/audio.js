// סאונד: הכול מסונתז בקוד. רוח, ים, גלגלים, שלג, כדור, קהל, משרוקית ומנגינות קצרות.
import { clamp, lerp } from './math.js';

const R = Math.random;

export class Audio {
  constructor() {
    this.ctx = null;
    this.vol = { master: 0.8, music: 0.5, sfx: 0.9 };
    this.loops = {};
    this.want = {};
    this.muted = false;
    this.last = {};
  }

  // חייב להיקרא מתוך לחיצה של המשתמש
  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC({ latencyHint: 'interactive' });
    } catch {
      return;
    }
    const c = this.ctx;
    this.master = c.createGain();
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.18;
    this.master.connect(comp).connect(c.destination);
    this.sfx = c.createGain();
    this.sfx.connect(this.master);
    this.music = c.createGain();
    this.music.connect(this.master);
    // הדהוד קצר של מרחב פתוח
    this.rev = c.createConvolver();
    this.rev.buffer = this._impulse(1.5, 2.6);
    const rg = c.createGain();
    rg.gain.value = 0.22;
    this.rev.connect(rg).connect(this.master);
    this.noise = this._noise(3.1, 'white');
    this.pink = this._noise(5.3, 'pink');
    this.brown = this._noise(6.7, 'brown');
    this.setVol(this.vol);
    for (const [k, v] of Object.entries(this.want)) this.loop(k, ...v);
  }
  setVol(v) {
    Object.assign(this.vol, v);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.vol.master * 1.15, t, 0.05);
    this.sfx.gain.setTargetAtTime(this.vol.sfx, t, 0.05);
    this.music.gain.setTargetAtTime(this.vol.music * 0.6, t, 0.05);
  }
  mute(m) {
    this.muted = m;
    this.setVol({});
  }
  suspend(p) {
    if (!this.ctx) return;
    (p ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  _noise(sec, kind) {
    const c = this.ctx;
    const n = Math.floor(sec * c.sampleRate);
    const b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let l = 0;
      for (let i = 0; i < n; i++) {
        const w = R() * 2 - 1;
        if (kind === 'white') d[i] = w;
        else if (kind === 'pink') {
          b0 = 0.99765 * b0 + w * 0.099046;
          b1 = 0.963 * b1 + w * 0.2965164;
          b2 = 0.57 * b2 + w * 1.0526913;
          d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
        } else {
          l = (l + 0.02 * w) / 1.02;
          d[i] = l * 3.4;
        }
      }
      // תפר חלק בלולאה
      const f = Math.floor(0.05 * c.sampleRate);
      for (let i = 0; i < f; i++) {
        const k = i / f;
        d[i] = d[i] * k + d[n - f + i] * (1 - k);
      }
    }
    return b;
  }
  _impulse(sec, dec) {
    const c = this.ctx;
    const n = Math.floor(sec * c.sampleRate);
    const b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let l = 0;
      for (let i = 0; i < n; i++) {
        const k = Math.pow(1 - i / n, dec);
        l += ((R() * 2 - 1) * k - l) * lerp(0.7, 0.15, i / n);
        d[i] = l * 0.9;
      }
    }
    return b;
  }

  // ---- צלילים קצרים ----
  // רעש מסונן עם מעטפת
  n({ dur = 0.2, f = 1200, f1 = null, q = 0.8, type = 'bandpass', g = 0.4, a = 0.002, pan = 0, rev = 0, buf = 'noise', delay = 0, rate = 1 }) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = this[buf];
    s.playbackRate.value = rate;
    const fl = c.createBiquadFilter();
    fl.type = type;
    fl.Q.value = q;
    fl.frequency.setValueAtTime(f, t);
    if (f1) fl.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const e = c.createGain();
    e.gain.setValueAtTime(0.0001, t);
    e.gain.exponentialRampToValueAtTime(Math.max(0.0002, g), t + a);
    e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl).connect(e);
    this._out(e, pan, rev);
    s.start(t, R() * 2);
    s.stop(t + dur + 0.05);
  }
  // צליל עם גובה
  o({ dur = 0.2, f = 440, f1 = null, type = 'sine', g = 0.3, a = 0.002, pan = 0, rev = 0, delay = 0, bus = null, lp = 0, vib = 0 }) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + delay;
    const s = c.createOscillator();
    s.type = type;
    s.frequency.setValueAtTime(f, t);
    if (f1) s.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    if (vib) {
      const l = c.createOscillator();
      const lg = c.createGain();
      l.frequency.value = 26;
      lg.gain.value = vib;
      l.connect(lg).connect(s.frequency);
      l.start(t);
      l.stop(t + dur + 0.05);
    }
    const e = c.createGain();
    e.gain.setValueAtTime(0.0001, t);
    e.gain.exponentialRampToValueAtTime(Math.max(0.0002, g), t + a);
    e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let last = s;
    if (lp) {
      const fl = c.createBiquadFilter();
      fl.type = 'lowpass';
      fl.frequency.value = lp;
      s.connect(fl);
      last = fl;
    }
    last.connect(e);
    this._out(e, pan, rev, bus);
    s.start(t);
    s.stop(t + dur + 0.05);
  }
  _out(node, pan, rev, bus = null) {
    const c = this.ctx;
    let out = node;
    if (pan && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      node.connect(p);
      out = p;
    }
    out.connect(bus ? this[bus] : this.sfx);
    if (rev) {
      const r = c.createGain();
      r.gain.value = rev;
      out.connect(r).connect(this.rev);
    }
  }
  // מגבלת קצב לצלילים שחוזרים
  every(key, ms) {
    const n = performance.now();
    if (n - (this.last[key] ?? -1e9) < ms) return false;
    this.last[key] = n;
    return true;
  }

  // ---- לולאות רציפות ----
  // loop('wind', עוצמה 0..1, גובה 0..1)
  loop(name, g = 0, p = 0.5) {
    this.want[name] = [g, p];
    if (!this.ctx) return;
    let l = this.loops[name];
    if (!l) {
      if (g < 0.003) return;
      l = this.loops[name] = this._make(name);
      if (!l) return;
    }
    const t = this.ctx.currentTime;
    l.out.gain.setTargetAtTime(g, t, 0.08);
    l.set?.(p, t);
  }
  _src(buf, rate = 1) {
    const s = this.ctx.createBufferSource();
    s.buffer = this[buf];
    s.loop = true;
    s.loopEnd = s.buffer.duration - 0.05; // הקטע האחרון כבר מעורבב בהתחלה, ולכן אין נקישה בתפר
    s.playbackRate.value = rate;
    s.start(0, R() * 2);
    return s;
  }
  _f(type, f, q = 0.7) {
    const b = this.ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  }
  _lfo(freq, depth, param) {
    const c = this.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.value = freq;
    g.gain.value = depth;
    o.connect(g).connect(param);
    o.start();
    return o;
  }
  _make(name) {
    const c = this.ctx;
    const out = c.createGain();
    out.gain.value = 0;
    out.connect(this.sfx);
    const G = (v) => {
      const g = c.createGain();
      g.gain.value = v;
      return g;
    };
    switch (name) {
      case 'sea': {
        // שלושה גלים בקצב שונה, ורעם נמוך
        const low = G(0.5);
        this._src('brown').connect(this._f('lowpass', 220)).connect(low).connect(out);
        this._lfo(0.07, 0.2, low.gain);
        [[0.093, 900, 0.42], [0.061, 1500, 0.3], [0.127, 600, 0.35]].forEach(([r, f, g]) => {
          const gg = G(g * 0.55);
          const fl = this._f('lowpass', f, 0.4);
          this._src('pink', 0.9 + R() * 0.2).connect(fl).connect(gg).connect(out);
          this._lfo(r, g * 0.5, gg.gain);
          this._lfo(r, f * 0.5, fl.frequency);
        });
        return { out };
      }
      case 'surf': {
        // הגל הנשבר מאחורי הגולש
        const f = this._f('lowpass', 900, 0.5);
        this._src('pink').connect(f).connect(out);
        const lo = G(1.1);
        this._src('brown').connect(this._f('lowpass', 160)).connect(lo).connect(out);
        this._lfo(1.7, 0.25, lo.gain);
        return { out, set: (p, t) => f.frequency.setTargetAtTime(500 + p * 3400, t, 0.1) };
      }
      case 'wind': {
        const f = this._f('bandpass', 500, 0.7);
        const g = G(1);
        this._src('pink').connect(f).connect(g).connect(out);
        this._lfo(0.21, 0.28, g.gain);
        this._lfo(0.13, 110, f.frequency);
        const h = this._f('highpass', 2500, 0.3);
        const hg = G(0.12);
        this._src('noise').connect(h).connect(hg).connect(out);
        return { out, set: (p, t) => {
          f.frequency.setTargetAtTime(260 + p * 1100, t, 0.15);
          hg.gain.setTargetAtTime(0.02 + p * 0.16, t, 0.15);
        } };
      }
      case 'birds': return this._birds(out);
      case 'crowd': {
        const g = G(0.8);
        [[420, 1.1], [760, 1.4], [1250, 1.2]].forEach(([f, q], i) => {
          const fl = this._f('bandpass', f, q);
          const gg = G([1, 0.75, 0.4][i]);
          this._src('pink', 0.8 + i * 0.1).connect(fl).connect(gg).connect(g);
          this._lfo(0.31 + i * 0.17, 0.22, gg.gain);
          this._lfo(2.3 + i * 1.9, 0.12, gg.gain);
        });
        g.connect(out);
        return { out };
      }
      case 'wheels': {
        // גלגלי סקייט על בטון
        const f = this._f('bandpass', 420, 0.9);
        const hi = this._f('highpass', 2100, 0.5);
        const hg = G(0.1);
        this._src('brown', 1.6).connect(f).connect(out);
        this._src('noise').connect(hi).connect(hg).connect(out);
        const am = G(1);
        return { out, am, set: (p, t) => {
          f.frequency.setTargetAtTime(170 + p * 720, t, 0.05);
          hg.gain.setTargetAtTime(0.015 + p * 0.05, t, 0.05);
        } };
      }
      case 'tyre': {
        const f = this._f('bandpass', 300, 0.6);
        this._src('pink', 0.8).connect(f).connect(out);
        const lo = G(0.7);
        this._src('brown', 1.3).connect(this._f('lowpass', 180)).connect(lo).connect(out);
        return { out, set: (p, t) => f.frequency.setTargetAtTime(200 + p * 900, t, 0.06) };
      }
      case 'freewheel': {
        const o = c.createOscillator();
        o.type = 'square';
        const f = this._f('bandpass', 3800, 3.5);
        o.connect(f).connect(out);
        o.start();
        return { out, set: (p, t) => o.frequency.setTargetAtTime(8 + p * 62, t, 0.05) };
      }
      case 'grind': {
        const g = G(1);
        [[1900, 7], [3100, 9], [4700, 8]].forEach(([f, q], i) => {
          const b = this._f('bandpass', f, q);
          this._src('noise').connect(b).connect(G([0.9, 0.6, 0.4][i])).connect(g);
          this._lfo(9 + i * 5, f * 0.03, b.frequency);
        });
        this._src('brown', 2).connect(this._f('bandpass', 240, 1)).connect(G(0.8)).connect(g);
        g.connect(out);
        return { out };
      }
      case 'snow': {
        const f = this._f('bandpass', 1500, 0.55);
        const g = G(1);
        this._src('noise').connect(f).connect(g).connect(out);
        this._src('brown', 1.2).connect(this._f('lowpass', 210)).connect(G(0.55)).connect(out);
        this._lfo(13, 0.16, g.gain);
        return { out, set: (p, t) => f.frequency.setTargetAtTime(600 + p * 3000, t, 0.05) };
      }
      case 'water': {
        // מים שזורמים לאורך הגלשן או הקיאק
        const f = this._f('bandpass', 1100, 0.6);
        const g = G(0.9);
        this._src('noise').connect(f).connect(g).connect(out);
        this._lfo(5.3, 0.22, g.gain);
        this._lfo(3.1, 260, f.frequency);
        return { out, set: (p, t) => f.frequency.setTargetAtTime(480 + p * 2300, t, 0.07) };
      }
      default: return null;
    }
  }
  _birds(out) {
    // קריאות אקראיות לפי האזור
    const L = { out, kind: 0 };
    const tick = () => {
      if (!this.ctx) return;
      setTimeout(tick, 1800 + R() * 5200);
      const g = this.want.birds?.[0] ?? 0;
      if (g < 0.02 || this.ctx.state !== 'running' || document.hidden) return;
      const p = R() * 1.6 - 0.8;
      if ((this.want.birds?.[1] ?? 0) < 0.5) {
        // שחפים
        const n = 2 + Math.floor(R() * 3);
        for (let i = 0; i < n; i++) this.o({ type: 'sawtooth', f: 1500 - i * 60, f1: 850, dur: 0.24, g: 0.11 * g, a: 0.04, pan: p, rev: 0.7, delay: i * 0.31, lp: 2600 });
      } else {
        const n = 2 + Math.floor(R() * 4);
        const b = 2600 + R() * 1700;
        for (let i = 0; i < n; i++) this.o({ f: b * (1 + R() * 0.2), f1: b * (0.8 + R() * 0.5), dur: 0.09, g: 0.085 * g, a: 0.012, pan: p, rev: 0.5, delay: i * (0.1 + R() * 0.06) });
      }
    };
    setTimeout(tick, 900);
    return L;
  }
  stopLoops(except = []) {
    for (const k of Object.keys(this.want)) if (!except.includes(k)) this.loop(k, 0, this.want[k][1]);
  }

  // ---- אפקטים בעלי שם ----
  step(surface, speed = 1, side = 0) {
    const g = 0.22 + clamp(speed / 9) * 0.34;
    const pan = side * 0.12;
    if (surface === 'sand') this.n({ dur: 0.14, f: 900, f1: 420, q: 0.6, g, a: 0.01, pan });
    else if (surface === 'wet') {
      this.n({ dur: 0.13, f: 1500, f1: 500, q: 0.7, g, a: 0.006, pan });
      this.n({ dur: 0.08, f: 3200, q: 1.5, g: g * 0.4, a: 0.01, pan, delay: 0.03 });
    } else if (surface === 'snow') {
      this.n({ dur: 0.17, f: 2300, f1: 1100, q: 1.1, g: g * 0.9, a: 0.02, pan });
      this.n({ dur: 0.1, f: 480, q: 0.8, g: g * 0.8, a: 0.008, pan });
    } else if (surface === 'wood') {
      this.o({ f: 170, f1: 90, dur: 0.1, g: g * 1.1, pan });
      this.n({ dur: 0.07, f: 1100, q: 1, g: g * 0.6, pan });
    } else if (surface === 'grass') this.n({ dur: 0.15, f: 1700, f1: 700, q: 0.5, g: g * 0.55, a: 0.015, pan });
    else {
      this.n({ dur: 0.06, f: 1900, f1: 800, q: 0.8, g: g * 0.7, pan });
      this.o({ f: 130, f1: 70, dur: 0.07, g: g * 0.8, pan });
    }
  }
  thud(k = 1) {
    this.o({ f: 120, f1: 42, dur: 0.24, g: 0.55 * k });
    this.n({ dur: 0.18, f: 500, f1: 160, q: 0.6, g: 0.34 * k });
  }
  fall(k = 1, soft = false) {
    this.thud(0.8 * k);
    this.n({ dur: 0.45, f: soft ? 1500 : 900, f1: 260, q: 0.4, g: 0.3 * k, a: 0.01, delay: 0.03 });
    if (!soft) this.n({ dur: 0.1, f: 2600, q: 1.5, g: 0.16 * k, delay: 0.12 });
  }
  ollie() {
    this.n({ dur: 0.05, f: 1700, q: 1.2, g: 0.6 });
    this.o({ f: 330, f1: 150, dur: 0.07, type: 'triangle', g: 0.5 });
  }
  boardLand(k = 1) {
    for (const d of [0, 0.022]) {
      this.n({ dur: 0.07, f: 1200, f1: 500, q: 0.9, g: 0.55 * k, delay: d });
      this.o({ f: 210, f1: 95, dur: 0.09, type: 'triangle', g: 0.5 * k, delay: d });
    }
  }
  railHit() {
    for (const f of [1130, 1870, 2940, 4210]) this.o({ f, dur: 0.34, g: 0.07, rev: 0.2 });
    this.n({ dur: 0.06, f: 2600, q: 1, g: 0.4 });
  }
  push() {
    this.n({ dur: 0.2, f: 700, f1: 1500, q: 0.7, g: 0.17, a: 0.05 });
  }
  bounce(k = 1) {
    this.o({ f: 190, f1: 92, dur: 0.13, g: 0.6 * k });
    this.o({ f: 420, f1: 250, dur: 0.05, type: 'triangle', g: 0.18 * k });
    this.n({ dur: 0.03, f: 1800, q: 0.7, g: 0.2 * k });
  }
  rim(k = 1) {
    for (const [f, g] of [[437, 0.2], [1012, 0.12], [1730, 0.09], [2480, 0.05]]) this.o({ f: f * (0.98 + R() * 0.04), dur: 0.5, g: g * k, rev: 0.15 });
    this.o({ f: 150, f1: 90, dur: 0.12, g: 0.3 * k });
  }
  board(k = 1) {
    this.o({ f: 118, f1: 88, dur: 0.2, g: 0.5 * k });
    this.n({ dur: 0.08, f: 520, q: 1.2, g: 0.3 * k });
  }
  net() {
    this.n({ dur: 0.24, f: 3000, f1: 1200, q: 0.8, g: 0.36, a: 0.03 });
    this.n({ dur: 0.12, f: 5200, q: 0.8, g: 0.15, a: 0.02, delay: 0.05 });
  }
  goalNet() {
    this.n({ dur: 0.4, f: 2200, f1: 700, q: 0.6, g: 0.4, a: 0.02 });
  }
  kick(k = 1) {
    this.o({ f: 170, f1: 55, dur: 0.16, g: 0.85 * k });
    this.n({ dur: 0.05, f: 1500, f1: 600, q: 0.7, g: 0.5 * k });
  }
  post() {
    for (const [f, g] of [[322, 0.25], [877, 0.2], [1530, 0.12], [2210, 0.06]]) this.o({ f, dur: 1.1, g, rev: 0.4 });
  }
  glove() {
    this.n({ dur: 0.08, f: 900, f1: 400, q: 0.6, g: 0.6 });
    this.o({ f: 140, f1: 70, dur: 0.1, g: 0.5 });
  }
  whistle(long = false) {
    const d = long ? 0.85 : 0.28;
    for (const f of [2350, 2440]) this.o({ f, dur: d, type: 'triangle', g: 0.13, a: 0.012, vib: 120, rev: 0.5 });
    this.n({ dur: d, f: 2400, q: 5, g: 0.1, a: 0.012 });
  }
  gun() {
    this.n({ dur: 0.5, f: 1600, f1: 180, q: 0.3, type: 'lowpass', g: 0.75, rev: 1 });
    this.n({ dur: 0.05, f: 4000, q: 0.4, g: 0.6 });
    this.o({ f: 190, f1: 40, dur: 0.18, g: 0.6, rev: 0.5 });
  }
  beep(hi = false) {
    this.o({ f: hi ? 1046 : 523, dur: hi ? 0.42 : 0.16, type: 'triangle', g: 0.26, rev: 0.25 });
  }
  draw() {
    this.n({ dur: 0.5, f: 420, f1: 900, q: 3, g: 0.07, a: 0.2 });
  }
  bow() {
    this.o({ f: 236, f1: 118, dur: 0.28, type: 'triangle', g: 0.4 });
    this.n({ dur: 0.09, f: 1800, f1: 600, q: 0.8, g: 0.45 });
    this.n({ dur: 0.4, f: 2600, f1: 1200, q: 1.5, g: 0.1, a: 0.03, delay: 0.05 });
  }
  arrowHit(ok = true) {
    this.n({ dur: 0.09, f: ok ? 620 : 300, q: 0.9, g: 0.7 });
    this.o({ f: ok ? 165 : 90, f1: 70, dur: 0.14, g: 0.5 });
    if (ok) this.o({ f: 58, dur: 0.3, type: 'sawtooth', g: 0.07, vib: 14, delay: 0.03 });
  }
  splash(k = 1) {
    this.n({ dur: 0.75 * (0.6 + k * 0.5), f: 1400, f1: 420, q: 0.35, g: 0.6 * k, a: 0.015, buf: 'pink' });
    this.n({ dur: 0.4, f: 3600, f1: 1600, q: 0.5, g: 0.24 * k, a: 0.04, delay: 0.05 });
    this.o({ f: 150, f1: 50, dur: 0.22, g: 0.4 * k });
  }
  paddle(side = 0, k = 1) {
    this.n({ dur: 0.36, f: 700, f1: 1700, q: 0.6, g: 0.24 * k, a: 0.07, pan: side * 0.4 });
    this.o({ f: 260, f1: 480, dur: 0.12, g: 0.05 * k, pan: side * 0.4, delay: 0.1 });
  }
  gate() {
    this.n({ dur: 0.12, f: 900, f1: 380, q: 0.8, g: 0.5 });
    this.o({ f: 320, f1: 190, dur: 0.16, type: 'triangle', g: 0.25 });
  }
  brake() {
    this.n({ dur: 0.22, f: 1500, f1: 900, q: 0.7, g: 0.18, a: 0.03 });
  }
  chain() {
    this.n({ dur: 0.03, f: 3400, q: 3, g: 0.1 });
  }
  cheer(k = 1) {
    const d = 1.4 + k * 1.3;
    for (const [f, q, g] of [[620, 0.8, 0.5], [1150, 1, 0.4], [1900, 1.2, 0.2]]) this.n({ dur: d, f: f * 0.85, f1: f * 1.12, q, g: g * k * 0.8, a: 0.22, buf: 'pink', rev: 0.4, rate: 0.9 + R() * 0.2 });
    for (let i = 0; i < 26 * k; i++) this.n({ dur: 0.035, f: 1100 + R() * 900, q: 1.3, g: 0.11 * k, delay: 0.1 + R() * d * 0.8, pan: R() * 1.6 - 0.8 });
    if (k > 0.7) for (let i = 0; i < 2; i++) this.o({ f: 1500 + R() * 400, f1: 2300, dur: 0.45, g: 0.035, a: 0.06, delay: 0.2 + R() * 0.8, pan: R() - 0.5, rev: 0.5 });
  }
  aww(k = 1) {
    for (const [f, q, g] of [[480, 1.5, 0.5], [820, 1.6, 0.35]]) this.n({ dur: 1.1, f, f1: f * 0.62, q, g: g * k, a: 0.16, buf: 'pink', rev: 0.4 });
  }

  // ---- ממשק ----
  ui(kind = 'tap') {
    if (kind === 'tap') this.o({ f: 620, f1: 720, dur: 0.06, type: 'triangle', g: 0.12 });
    else if (kind === 'hover') this.o({ f: 900, dur: 0.025, g: 0.03 });
    else if (kind === 'back') this.o({ f: 520, f1: 380, dur: 0.08, type: 'triangle', g: 0.12 });
    else if (kind === 'open') {
      this.o({ f: 392, dur: 0.12, type: 'triangle', g: 0.13 });
      this.o({ f: 587, dur: 0.18, type: 'triangle', g: 0.13, delay: 0.07 });
    }
  }
  good(n = 0) {
    const f = 523 * Math.pow(2, Math.min(n, 12) / 12);
    this.o({ f, dur: 0.13, type: 'triangle', g: 0.17, rev: 0.2 });
    this.o({ f: f * 1.5, dur: 0.2, type: 'triangle', g: 0.13, delay: 0.06, rev: 0.2 });
  }
  bad() {
    this.o({ f: 220, f1: 140, dur: 0.3, type: 'sawtooth', g: 0.13, lp: 900 });
  }
  // מנגינת סיום לפי מדליה
  fanfare(m = 0) {
    const base = [392, 392, 440, 523][m] ?? 392;
    const seq = m ? [[0, 1], [4, 1], [7, 1], [12, 2.4], [16, 2.4]] : [[0, 1], [3, 1], [0, 2]];
    let t = 0.05;
    for (const [n, l] of seq) {
      const f = base * Math.pow(2, n / 12);
      for (const [mul, g, ty] of [[1, 0.16, 'triangle'], [2, 0.06, 'sine'], [0.5, 0.1, 'triangle']]) this.o({ f: f * mul, dur: 0.16 * l + 0.24, type: ty, g, a: 0.008, delay: t, rev: 0.5, bus: 'music' });
      t += n >= 12 ? 0 : 0.13;
      if (n === 7) t = 0.44;
    }
    if (m) this.cheer(0.3 + m * 0.23);
  }
}
