import { createRequire } from 'node:module';
import { serve } from './serve.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
export async function open(pathname = '/index.html', { width = 1280, height = 720, dpr = 1, touch = false, quiet = false } = {}) {
  const { srv, port } = await serve();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch, locale: 'he-IL' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|swiftshader|software WebGL/i.test(t))) {
      errors.push(t.slice(0, 1800));
      if (!quiet) console.log(`[${m.type()}]`, t.slice(0, 1800));
    }
  });
  page.on('pageerror', (e) => {
    errors.push(String(e.stack || e));
    console.log('[pageerror]', String(e.stack || e).slice(0, 1500));
  });
  page.setDefaultTimeout(180000);
  await page.goto(`http://127.0.0.1:${port}${pathname}`);
  const close = async () => {
    await browser.close();
    srv.close();
  };
  return { page, browser, errors, close };
}
