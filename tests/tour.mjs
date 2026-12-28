// טורניר שלם עם בוטים: node tests/tour.mjs [out dir] [רשימת ענפים]
import { open } from './lib.mjs';
import { BOTS } from './bots.mjs';
const [dir = '', ids = ''] = process.argv.slice(2);
const { page, close, errors } = await open('/index.html?manual', { width: 640, height: 360 });
await page.waitForFunction('window.__ready', null, { timeout: 60000 });
await page.evaluate((b) => { __island.engine.setQuality('low'); window.bots = Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v])); }, BOTS);
const shot = async (n) => dir && page.screenshot({ path: `${dir}/tour-${n}.png` });
await page.click('[data-a=tour]');
await page.waitForSelector('.tlist');
const list = await page.evaluate((ids) => { const g = __island; if (ids) { g.tour.list = ids.split(','); g.ui.tourIntro(g.tour, () => g.play(g.tour.list[0], { tour: true })); } return g.tour.list; }, ids);
console.log('list', list.join(' '));
await shot('0-list');
await page.click('[data-a=go]');
for (let i = 0; i < 5; i++) {
  await page.waitForFunction((id) => __island.sport?.id === id && !__island.busy && document.querySelector('.tut'), list[i], { timeout: 90000 });
  if (i === 1) await shot('1-tut');
  await page.click('.tut [data-a=go]');
  const r = await page.evaluate((src) => {
    const g = __island;
    const bot = (0, eval)(src);
    let t = 0;
    while (!g.sport.done && t < 200) { bot(t, g); g.update(1 / 60); t += 1 / 60; }
    for (let k = 0; k < 30; k++) g.update(1 / 60);
    const l = g.tour.results.at(-1);
    return { t: +t.toFixed(1), id: l?.id, value: l?.value, medal: l?.medal, points: l?.points, fresh: l?.fresh.map((f) => f.name) };
  }, BOTS[list[i]]);
  console.log(i + 1, JSON.stringify(r));
  await page.waitForSelector('.res [data-a=next]', { timeout: 20000 });
  if (i === 2) { await page.evaluate(() => { const g = __island; for (let k = 0; k < 30; k++) g.update(1 / 60); g.engine.render(1 / 60); }); await shot('2-res'); }
  await page.click('[data-a=next]');
}
await page.waitForFunction(() => document.querySelector('.tlist .bar'), null, { timeout: 20000 });
await page.evaluate(() => { const g = __island; for (let k = 0; k < 10; k++) g.update(1 / 60); g.engine.render(1 / 60); });
await page.waitForTimeout(400);
await shot('3-end');
console.log('end', await page.evaluate(() => JSON.stringify({ score: document.querySelector('.score').textContent, tour: __island.save.d.tour, medals: __island.save.d.medals, isNew: __island.save.d.isNew })));
await page.click('[data-a=x]');
await page.waitForFunction(() => document.querySelector('.menu') && !__island.busy && __island.state === 'menu', null, { timeout: 30000 });
await page.evaluate(() => { const g = __island; for (let k = 0; k < 60; k++) g.update(1 / 60); g.engine.render(1 / 60); });
await page.waitForTimeout(400);
await shot('4-menu');
await page.reload();
await page.waitForFunction('window.__ready', null, { timeout: 60000 });
console.log('after reload', await page.evaluate(() => JSON.stringify({ tour: __island.save.d.tour, medals: __island.save.d.medals, zone: __island.save.d.zone, btn: document.querySelector('.menu .go').textContent })));
console.log('errors', errors.length, errors.slice(0, 3));
await close();
