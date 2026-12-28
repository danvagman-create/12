// סימולציה של שומר הקצב על כמה סוגי מחשבים. הרצה: node tests/governor.mjs
import { Governor } from '../src/core/governor.js';

let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// fixed: זמן קבוע לכל רמה, pixel: זמן שתלוי ברזולוציה. hz: קצב המסך. cap: תקרת קצב חיצונית
function run(name, { fixed, pixel, hz = 60, cap = 0, gpuTimer = false, start = 'high', top = 'high', strict = false, wave = 0, sec = 60 }, want) {
  const g = new Governor(() => changes++);
  let changes = 0;
  g.start(start, top, true);
  let t = 0;
  let debt = 0;
  let late = 0;
  let frames = 0;
  let settledAt = 0;
  let lastChanges = 0;
  let next = 20;
  const v = 1000 / (cap || hz);
  while (t < sec * 1000) {
    const load = 1 + wave * Math.sin(t / 3100);
    const cost = (fixed[g.level] + pixel[g.level] * g.scale * g.scale) * load * (0.97 + 0.06 * rnd());
    let ms;
    if (strict) ms = Math.ceil(cost / v) * v;
    else {
      // תור של הדפדפן: הממוצע שווה לזמן העבודה, בכפולות של רענון המסך
      debt += cost;
      const k = Math.max(1, Math.round(debt / v));
      ms = k * v;
      debt = Math.max(0, debt - ms);
    }
    ms += (rnd() - 0.5) * 0.8 + (rnd() < 0.004 ? 40 : 0);
    if (gpuTimer) g.gpu = g.gpu ? g.gpu + (cost - g.gpu) * 0.1 : cost;
    g.tick(ms);
    t += ms;
    if (t > next * 1000) {
      g.settle(); // כניסה לענף
      next += 20;
    }
    if (changes !== lastChanges) {
      lastChanges = changes;
      settledAt = t;
    }
    if (t > (sec - 15) * 1000) {
      frames++;
      late += ms;
    }
  }
  const fps = (1000 * frames) / late;
  const res = { fps: Math.round(fps), level: g.level, scale: +g.scale.toFixed(2), changes, settled: `${(settledAt / 1000).toFixed(1)}s` };
  const ok = want(res, g);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(34)} ${JSON.stringify(res)}`);
  if (!ok) process.exitCode = 1;
}
const L = (high, medium, low) => ({ high, medium, low });

run('strong gpu', { fixed: L(2, 1.5, 1), pixel: L(4, 3, 2) }, (r) => r.fps >= 59 && r.level === 'high' && r.scale === 1);
run('strong gpu, 144 Hz', { fixed: L(2, 1.5, 1), pixel: L(4, 3, 2), hz: 144 }, (r) => r.level === 'high' && r.scale === 1);
run('laptop gpu, pixel bound', { fixed: L(5, 4, 3), pixel: L(19, 9, 5) }, (r) => r.fps >= 57);
run('laptop gpu, strict vsync', { fixed: L(5, 4, 3), pixel: L(19, 9, 5), strict: true }, (r) => r.fps >= 57);
run('laptop gpu with timer', { fixed: L(5, 4, 3), pixel: L(19, 9, 5), gpuTimer: true }, (r) => r.fps >= 57);
run('laptop gpu, load goes up and down', { fixed: L(5, 4, 3), pixel: L(15, 9, 5), wave: 0.15, sec: 120 }, (r) => r.fps >= 55 && r.changes < 24);
run('weak gpu', { fixed: L(18, 10, 6), pixel: L(42, 24, 12) }, (r) => r.fps >= 56 && r.level === 'low');
run('geometry bound', { fixed: L(26, 18, 11), pixel: L(4, 3, 2) }, (r) => r.fps >= 57);
run('very weak', { fixed: L(60, 35, 20), pixel: L(90, 50, 25) }, (r) => r.level === 'low');
run('battery saver, 30 fps cap', { fixed: L(2, 1.5, 1), pixel: L(4, 3, 2), cap: 30 }, (r) => r.level === 'high' && r.scale === 1);
run('50 Hz screen', { fixed: L(2, 1.5, 1), pixel: L(4, 3, 2), hz: 50 }, (r) => r.level === 'high' && r.scale === 1);
run('good phone', { fixed: L(5, 3.5, 2.5), pixel: L(9, 5, 3), start: 'low', top: 'medium' }, (r) => r.fps >= 58 && r.level === 'medium');
run('old phone', { fixed: L(40, 26, 14), pixel: L(30, 18, 11), start: 'low', top: 'medium' }, (r) => r.fps >= 50 && r.level === 'low');
run('no gpu at all (software)', { fixed: L(120, 70, 40), pixel: L(300, 170, 80) }, (r) => r.level === 'low' && r.scale === 0.6 && parseFloat(r.settled) < 12);
