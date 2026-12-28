// הרצת ענף אחד עם שחקן בדיקה. node tests/sport.mjs surf --shots 3,8 --max 90 --out DIR
import { open } from './lib.mjs';
import { BOTS } from './bots.mjs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const id = process.argv[2];
const shots = arg('shots', '').split(',').filter(Boolean).map(Number);
const max = +arg('max', 120);
const out = arg('out', '/tmp');
const [w, h] = arg('size', '960x540').split('x').map(Number);
const log = +arg('log', 0);
const snap = arg('snap', ''); // תנאי לצילום, למשל "s.state==='air' && s.m.airT>0.5"
const snaps = +arg('snaps', 6);
const gap = +arg('gap', 1.5);
const { page, close, errors } = await open(`/index.html?manual`, { width: w, height: h, touch: process.argv.includes('--touch') });
await page.waitForFunction('window.__ready', null, { timeout: 90000 });
await page.evaluate(([id, bot, q]) => {
  const g = window.__island;
  if (q) g.engine.setQuality(q);
  window.bot = (0, eval)(bot);
  window.simT = 0;
  window.snapAt = -9; window.sim = (sec, fn) => { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) { fn?.(window.simT, g); g.update(1 / 60); window.simT += 1 / 60; if (fn && window.snapFn && simT - snapAt > window.snapGap && window.snapFn(g.sport, g)) { snapAt = simT; return i + 1; } if (g.sport?.done && g.phase === 'done' && fn) return false; } return true; };
  window.draw = () => { g.engine.render(1 / 60); const px = new Uint8Array(4); g.engine.gl.readPixels(0, 0, 1, 1, g.engine.gl.RGBA, g.engine.gl.UNSIGNED_BYTE, px); };
  window.pl = g.play(id);
}, [id, BOTS[arg('bot', id)] ?? '() => {}', arg('q', 'medium')]);
await page.waitForFunction('window.__island.sport && !window.__island.busy', null, { timeout: 90000 });
await page.evaluate(() => { sim(0.5); draw(); });
await page.waitForTimeout(450);
if (process.argv.includes('--intro')) await page.screenshot({ path: `${out}/${id}-intro.png` });
await page.evaluate(() => { document.querySelector('[data-a=go]').click(); });
const t0 = Date.now();
let t = 0;
const stat = () => page.evaluate(() => { const s = __island.sport; const o = { t: +simT.toFixed(1), state: s?.state, phase: s?.phase, done: s?.done }; for (const k of s?.debugKeys ?? ['a', 'v', 'V', 'phi']) { const v = s?.[k]; o[k] = typeof v === 'number' ? +v.toFixed(2) : v?.isVector3 ? v.toArray().map((q) => +q.toFixed(1)).join(' ') : Array.isArray(v) ? JSON.stringify(v) : v; } return o; });
let sn = 0;
await page.evaluate(([c, g]) => { window.snapGap = g; window.snapFn = c ? (0, eval)(`(s, g) => ${c}`) : null; }, [snap, gap]);
const step = async (to) => { while (t < to) { const d = Math.min(log || 5, to - t); const go = await page.evaluate((d) => sim(d, bot), d);
  if (typeof go === 'number') { t += go / 60; sn++; await page.evaluate(() => draw()); await page.screenshot({ path: `${out}/${id}-s${sn}.png` }); console.log('snap', sn, JSON.stringify(await stat())); if (sn >= snaps) await page.evaluate(() => { window.snapFn = null; }); continue; }
  t += d; if (log) console.log(JSON.stringify(await stat())); if (!go) return false; } return true; };
let alive = true;
for (const s of shots) {
  if (alive) alive = await step(s);
  await page.evaluate(() => draw());
  await page.screenshot({ path: `${out}/${id}-${s}.png` });
}
if (alive) alive = await step(max);
console.log('sim', t.toFixed(1), 's in', ((Date.now() - t0) / 1000).toFixed(1), 's');
const r = await page.evaluate(() => { const g = __island; return { done: g.sport?.done, value: g.sport?.value, best: g.save.d.best, medals: g.save.d.medals }; });
console.log(JSON.stringify(r));
await page.waitForTimeout(1300);
if (r.done && process.argv.includes('--end')) { await page.evaluate(() => { sim(1.4); draw(); }); await page.screenshot({ path: `${out}/${id}-end.png` }); }
console.log('errors', errors.length);
await close();
