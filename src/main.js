// נקודת הכניסה.
import { UI } from './ui/ui.js';

const ui = new UI();
const bar = (k, t) => ui.coverProgress(k, t);
bar(0.04);

const boot = async (kept) => {
  try {
    const { Game } = await import('./game.js');
    const canvas = document.getElementById('view');
    const probe = document.createElement('canvas').getContext('webgl2');
    if (!probe) throw new Error('webgl2');
    probe.getExtension('WEBGL_lose_context')?.loseContext();
    await Promise.race([Promise.all(['700 40px Karantina', '400 16px Rubik'].map((f) => document.fonts.load(f, 'אבג 123'))), new Promise((r) => setTimeout(r, 2500))]);
    const game = new Game(canvas, ui, kept);
    if (/[?&]manual/.test(location.search)) game.engine.manual = true;
    ui.attach(game);
    window.__island = game;
    await game.boot(async (k, t) => {
      bar(k, t);
      await new Promise((r) => (document.hidden ? setTimeout(r, 0) : requestAnimationFrame(() => r())));
    });
    window.claude?.hot?.snapshot?.(() => ({ save: game.save.d, zone: game.zone?.key }));
    ui.menu();
    ui.cover(false);
    window.__ready = true;
  } catch (e) {
    console.error(e);
    ui.fatal(e.message === 'webgl2' ? 'הדפדפן הזה לא תומך ב־WebGL 2, שהמשחק צריך כדי לצייר. נסו לעדכן אותו או לפתוח בדפדפן אחר.' : 'המשחק לא נטען. רעננו את הדף ונסו שוב.');
  }
};
// כשיוצאת גרסה חדשה הדף נטען מחדש. מה שנשמר מהגרסה הקודמת מגיע לכאן
let started = false;
const start = (kept) => {
  if (started) return;
  started = true;
  boot(kept ?? {});
};
const hot = window.claude?.hot;
if (hot?.ready) {
  hot.ready(start);
  setTimeout(start, 4000);
} else start(hot?.data);
