// מנוע: רינדור, איכות אוטומטית, מצלמה ולולאת המשחק.
import * as THREE from '../../vendor/three.min.js';
import { Post } from './post.js';
import { Sky } from './sky.js';
import { TextureLab } from './textures.js';
import { SunLight } from '../../vendor/SunLight.js';
import { installAtmosphere, setAtmosphere, tickAtmosphere } from './atmos.js';
import { Governor } from './governor.js';
import { clamp } from './math.js';

installAtmosphere();

// רמות איכות. dpr: תקרת צפיפות פיקסלים, pix: תקציב במיליוני פיקסלים שמחדד מסכים קטנים (טלפון), grass: צפיפות דשא
export const QUALITY = {
  low: { name: 'נמוכה', dpr: 1, pix: 0.75, samples: 0, ao: false, bloom: true, fxaa: true, shadow: 1024, shadowFar: 55, grass: 0.25, crowd: 0.5, detail: 0.5, aniso: 2, skyRes: 768 },
  medium: { name: 'בינונית', dpr: 1.25, pix: 1.3, samples: 2, ao: false, bloom: true, fxaa: true, shadow: 1024, shadowFar: 75, grass: 0.55, crowd: 0.8, detail: 0.8, aniso: 4, skyRes: 1024 },
  high: { name: 'גבוהה', dpr: 1.75, pix: 2.6, samples: 4, ao: true, bloom: true, fxaa: true, shadow: 2048, shadowFar: 95, grass: 1, crowd: 1, detail: 1, aniso: 8, skyRes: 1024 },
};

export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: false, powerPreference: 'high-performance' });
    this.renderer = renderer;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.info.autoReset = false;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xffffff, 1, 1000);
    this.camera = new THREE.PerspectiveCamera(60, 1.6, 0.12, 60000);
    this.post = new Post(renderer);
    this.sky = new Sky(renderer);
    this.tex = new TextureLab(renderer);
    this.sun = new SunLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.radius = 1.6;
    this.sun.shadow.nearSplit = 15;
    this.scene.add(this.sun, this.sky.dome);
    this.time = 0;
    this.scale = 1; // סקאלת רזולוציה דינמית
    this.gov = new Governor((level, scale) => {
      if (level !== this.level) this._level(level, scale);
      else {
        this.scale = scale;
        this.resize();
      }
    });
    this.gl = renderer.getContext();
    this.timer = this.gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this._queries = [];
    this.setAuto();
    this.lost = false;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
      this.onLost?.();
    });
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  get fps() {
    return 1000 / this.gov.ms;
  }

  // אוטומטי: מתחילים גבוה במחשב ונמוך בטלפון, והשומר מתאים לפי הקצב בפועל
  setAuto() {
    const phone = matchMedia?.('(pointer: coarse)').matches;
    this.gov.start(phone ? 'low' : 'high', phone ? 'medium' : 'high', true);
    this._level(this.gov.level, 1);
  }
  setQuality(level) {
    this.gov.start(level, level, false);
    this._level(level, 1);
  }
  _level(level, scale) {
    this.level = level;
    this.q = QUALITY[level];
    this.scale = scale;
    const s = this.sun.shadow;
    s.mapSize.set(this.q.shadow, this.q.shadow);
    s.camera.far = this.q.shadowFar;
    s.map?.dispose();
    s.map = null;
    this.tex.aniso = Math.min(this.q.aniso, this.renderer.capabilities.getMaxAnisotropy());
    this.sky.res = this.q.skyRes;
    this.post.configure({ samples: this.q.samples, ao: this.q.ao, bloom: this.q.bloom, fxaa: this.q.fxaa });
    this.resize();
    this.onQuality?.(this.q);
  }

  resize() {
    const w = Math.max(1, this.canvas.clientWidth || innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || innerHeight);
    const fit = Math.sqrt((this.q.pix * 1e6) / (w * h));
    const dpr = Math.min(devicePixelRatio || 1, Math.max(this.q.dpr, fit)) * (this.forceScale ?? 1);
    this.width = w;
    this.height = h;
    const ow = Math.round(w * dpr);
    const oh = Math.round(h * dpr);
    if (this.canvas.width !== ow || this.canvas.height !== oh) this.renderer.setSize(ow, oh, false);
    this.post.setSize(ow * this.scale, oh * this.scale, ow, oh);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // הגדרת אווירה מלאה לאזור
  setMood(m) {
    setAtmosphere(m);
    this.scene.environment = this.sky.bake(m);
    this.scene.environmentIntensity = m.envIntensity ?? 1;
    this.sun.position.set(...m.sunDir).normalize();
    this.sun.color.set(m.sunColor);
    this.sun.intensity = m.sunIntensity;
    Object.assign(this.post.grade, {
      exposure: m.exposure ?? 1, bloom: m.bloom ?? 0.05, bloomKnee: m.bloomKnee ?? 1.1, saturation: m.saturation ?? 1.05, contrast: m.contrast ?? 1.04, vignette: m.vignette ?? 0.28, ao: m.ao ?? 1,
    });
    this.post.grade.shadowTint.set(m.shadowTint ?? '#ffffff');
    this.post.grade.highTint.set(m.highTint ?? '#ffffff');
    this.mood = m;
  }

  render(dt) {
    if (this.lost) return;
    this.time += dt;
    tickAtmosphere(this.time);
    this.post.fx.time = this.time;
    this.renderer.info.reset();
    let q = null;
    const gl = this.gl;
    if (this.timer && this._queries.length < 4) {
      q = gl.createQuery();
      gl.beginQuery(this.timer.TIME_ELAPSED_EXT, q);
    }
    this.sky.dome.position.copy(this.camera.position);
    this.post.render(this.scene, this.camera);
    if (q) {
      gl.endQuery(this.timer.TIME_ELAPSED_EXT);
      this._queries.push(q);
    }
    if (this._queries.length) {
      const p = this._queries[0];
      if (gl.getQueryParameter(p, gl.QUERY_RESULT_AVAILABLE)) {
        if (!gl.getParameter(this.timer.GPU_DISJOINT_EXT)) {
          const ms = gl.getQueryParameter(p, gl.QUERY_RESULT) / 1e6;
          this.gov.gpu = this.gov.gpu ? this.gov.gpu + (ms - this.gov.gpu) * 0.1 : ms;
        }
        gl.deleteQuery(p);
        this._queries.shift();
      }
    }
  }

  // הידור כל ההצללות במקביל, מול יעד הציור האמיתי, לפני שהמסך נחשף
  async prepare(max = 9000) {
    const r = this.renderer;
    const keep = r.getRenderTarget();
    r.setRenderTarget(this.post.scene);
    let p = null;
    try {
      if (this.gl.getExtension('KHR_parallel_shader_compile')) p = r.compileAsync(this.scene, this.camera);
      else r.compile(this.scene, this.camera);
    } catch {
      // בלי הכנה מוקדמת הפריים הראשון פשוט איטי יותר
    }
    r.setRenderTarget(keep);
    if (p) await Promise.race([p, new Promise((ok) => setTimeout(ok, max))]);
  }
  start(update) {
    let last = performance.now();
    const loop = (now) => {
      this._raf = requestAnimationFrame(loop);
      const ms = now - last;
      last = now;
      if (this.manual || this.hold) return;
      const dt = clamp(ms / 1000, 0.0005, 0.05);
      if (!document.hidden) this.gov.tick(Math.min(ms, 400));
      update(dt);
      this.render(dt);
    };
    this._raf = requestAnimationFrame(loop);
  }
}
