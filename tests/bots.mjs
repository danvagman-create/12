// שחקני בדיקה: פונקציה לכל ענף שמפעילה את הקלט לפי מצב המשחק. רצות בתוך הדף.
// היגוי אל נקודה: מחזיר -1..1
const AIM = `const aim = (m, x, z) => { const a = Math.atan2(x - m.p.x, z - m.p.z); let d = a - Math.atan2(m.v.x || m.f.x, m.v.z || m.f.z); d = Math.atan2(Math.sin(d), Math.cos(d)); return Math.max(-1, Math.min(1, -d * 2.2)); };`;
export const BOTS = {
  // חותר בקצב טוב ובוחר צד לפי הכיוון לשער
  kayak: `(t, g) => { const s = g.sport, i = g.input; for (const k of ['jump','left','right','boost','down']) i.release(k); if (s.done || s.state !== 'race') return; const m = s.me;
    if (m.cap) { if (m.cap.t > .9) i.press('jump'); return; } const q = s.gates[s.gate], n = s.gates[s.gate + 1] ?? q; const d = Math.hypot(q.x - m.p.x, q.z - m.p.z); const k = Math.max(0, 1 - d / 12) * .45; const X = q.x + (n.x - q.x) * k * .3, Z = q.z + (n.z - q.z) * k * .3;
    let e = Math.atan2(X - m.p.x, Z - m.p.z) - m.yaw - m.w * .5; e = Math.atan2(Math.sin(e), Math.cos(e)); if (s.st > .5 || (s.bo && s.st > .1)) { s.bo = 1; i.press('boost'); } else s.bo = 0;
    s.bu ??= .95; if (m.u > s.bu) { i.press(Math.abs(e) > .16 ? (e > 0 ? 'right' : 'left') : (s.next > 0 ? 'left' : 'right')); s.bu = .86 + Math.random() * .24; } }`,
  // קצב עם שגיאה קטנה, נשימה כשהאוויר יורד, והיפוך במרחק הנכון
  swim: `(t, g) => { const s = g.sport, i = g.input; for (const k of ['jump','left','right','boost']) i.release(k); if (s.done || s.state !== 'race') return; const m = s.me;
    if (m.st === 'block') { if (s.clock > .19) i.press('jump'); return; } if (m.st !== 'swim') return; if (s.air < .5) i.press('boost');
    if (s.near) { if (m.lap === 0 && m.left < 1.4) i.press('jump'); return; } const r = s.r; s.be ??= 0; if (s.bn !== r.n) { s.bn = r.n; s.be = (Math.random() - .5) * .22; } if (!r.hit && r.ph > .5 + s.be && r.ph < .9) i.press(r.next === 'L' ? 'left' : 'right'); }`,
  // מכוון למרכז עם תיקון רוח, עוצר נשימה ומשחרר במתיחה מלאה
  archery: `(t, g) => { const s = g.sport, i = g.input; for (const k of ['jump','boost']) i.release(k); if (s.done || s.phase !== 'play' || s.state !== 'aim') return;
    const D = s.T.d, w = s.body.wind.z, T = D / 52, dz = .5 * s.body.kd * 54 * w * T * T; const ez = s.tz - (s.T.z - dz), ey = s.ty - s.T.y; const c = .5 / D;
    i.look.x += Math.max(-.05, Math.min(.05, ez * c)); i.look.y += Math.max(-.05, Math.min(.05, ey * c)); const near = Math.hypot(ez, ey) < .02 * D / 18;
    if (near && s.pw.v >= 1) i.press('boost'); const go = s.pw.on && s.pw.v >= 1 && near && s.calm > .85 && Math.hypot(s.az - (s.T.z - dz), s.ay - s.T.y) < .0022 * D; if ((near && s.at > .3 || s.pw.on) && !go) i.press('jump'); }`,
  // בעיטות אקראיות ברמת שחקן רגיל, למדידת אחוז העצירות
  soccer2: `(t, g) => { const s = g.sport, i = g.input; for (const k of ['left','right','up','down','jump','boost']) i.release(k); if (s.done || s.phase !== 'play' || s.state !== 'aim') return;
    if (s.Bn !== s.n) { s.Bn = s.n; const r = Math.random; s.B = { z: (r() * 2 - 1) * 3.2, y: .3 + r() * 1.7, p: .45 + r() * .4 }; }
    const B = s.B; i.look.x += Math.max(-.06, Math.min(.06, (s.tz - B.z) * .02)); i.look.y += Math.max(-.06, Math.min(.06, (s.ty - B.y) * .02));
    const on = Math.abs(s.tz - B.z) < .08 && Math.abs(s.ty - B.y) < .08; if ((s.pw.on && s.pw.v < B.p) || (on && !s.pw.on && s.at > .7)) i.press('jump'); }`,
  // מכוון לפינות, פעם גבוה ופעם נמוך, ומשנה עוצמה וסיבוב
  soccer: `(t, g) => { const s = g.sport, i = g.input; for (const k of ['left','right','up','down','jump','boost']) i.release(k); if (s.done || s.phase !== 'play' || s.state !== 'aim') { if (s.state === 'run' && s.B?.c) i.press(s.B.c); return; }
    if (s.Bn !== s.n) { s.Bn = s.n; const S = [[3.0, 1.9, .76], [-3.05, .5, .7], [2.6, 1.2, .9], [-1.0, 1.0, .5], [-2.9, 1.8, .74, 'right'], [3.0, .4, .62, 'left'], [0.3, 1.9, 1], [-3.1, 1.2, .8]][s.n]; s.B = { z: S[0], y: S[1], p: S[2], c: S[3] }; }
    const B = s.B; i.look.x += Math.max(-.06, Math.min(.06, (s.tz - B.z) * .02)); i.look.y += Math.max(-.06, Math.min(.06, (s.ty - B.y) * .02)); if (B.c) i.press(B.c);
    const on = Math.abs(s.tz - B.z) < .08 && Math.abs(s.ty - B.y) < .08; if ((s.pw.on && s.pw.v < B.p) || (on && !s.pw.on && s.at > .7)) i.press('jump'); }`,
  // סוטה בכוונה אל העצים כדי לבדוק נפילה וחזרה
  mtbfall: `(t, g) => { const s = g.sport, i = g.input; for (const k of ['left','right','up','down','jump','boost']) i.release(k); if (s.bail > 0 || s.phase !== 'play') return; i.press('up'); if (s.s > 14 && t % 9 > 2) i.press(t % 18 > 9 ? 'left' : 'right'); }`,
  // מכוון לנקודה קדימה על השביל, בולם לפי הפנייה הבאה
  mtb: `(t, g) => { const s = g.sport, i = g.input, m = s.m; for (const k of ['left','right','up','down','jump','boost']) i.release(k); if (s.bail > 0 || s.over || s.phase !== 'play') return; const v = m.speed;
    const at = (d) => { const a = s.at(s.s + d); const k = a.k, e = Math.min(1, Math.max(0, Math.abs(k) * 11 - 0.12)) * 1.15 * -Math.sign(k); return { x: a.x + Math.cos(a.yaw) * e, z: a.z - Math.sin(a.yaw) * e, k }; };
    let lim = 99; for (let d = 0; d < 26; d += 2) { const k = Math.abs(s.at(s.s + d).k); const vc = Math.sqrt(11 / Math.max(0.01, k)); lim = Math.min(lim, Math.sqrt(vc * vc + 2 * 5.2 * d)); }
    const L = 2.2 + v * 0.42, a = at(L); const y = Math.atan2(a.x - m.p.x, a.z - m.p.z); let e = y - m.yaw; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI;
    const need = 2 * v * Math.sin(e) / L; const cap = Math.max(0.6, Math.min(v / 2.8, 9.4 / Math.max(1, v))); const st = Math.max(-1, Math.min(1, need / cap)); i.stick.x = -st; i.stick.y = v > lim ? -1 : 1; if (v > lim) i.press('down'); else { i.press('up'); if (v < lim - 1.5 && s.st > 0.15) i.press('boost'); } }`,
  // דיווש מלא, שחרור בשפה, וכל קפיצה טריק אחר
  bmx: `(t, g) => { const s = g.sport, i = g.input, m = s.m; for (const k of ['left','right','up','down','jump','boost']) i.release(k); if (s.bail > 0 || s.over) return; const S = s.s;
    const J = [26.6, 55.6, 86.2, 119]; if (s.state === 'ride') { s.J = null; i.press('up'); const d = m.p.z + 53; if (d > 0.5) i.press('right'); if (d < -0.5) i.press('left'); if (J.some((l) => S > l - 7 && S < l - 0.35)) i.press('jump'); return; }
    s.J ??= { n: g.jn = (g.jn ?? 0) + 1, k: 0 }; const n = (s.J.n - 1) % 6, T = m.airT, left = s.pred.t; const spin = () => { if (Math.abs(m.spin) + Math.abs(s.spinV) * 0.17 < 6.15) i.press(n % 2 ? 'left' : 'right'); }; const flip = (k) => { if (T > 0.03 && Math.abs(s.flipA) < 5.2) i.press(k); };
    if (n === 0) { if (T > 0.12 && T < 0.3) i.press('boost'); } else if (n === 1) spin(); else if (n === 2) flip('down'); else if (n === 3) { if (T > 0.1 && T < 0.25) { i.press('right'); i.press('boost'); } if (T > 0.62 && T < 0.75) i.press('boost'); } else if (n === 4) { if (T > 0.12 && left > 0.5) { i.press('up'); i.press('boost'); } } else flip('up'); }`,
  // עוקב אחרי קו חלק בין השערים
  ski: `(t, g) => { const s = g.sport, i = g.input, m = s.m; for (const k of ['left','right','up','down','jump','boost']) i.release(k); if (s.bail > 0 || s.phase !== 'play') return;
    const G = g.zone.gatesInfo; const P = [{ z: 30, x: 34 }, ...G.map((q) => ({ z: 34 + q.d + (window.EARLY ?? -1), x: q.x + q.side * (window.IN ?? 0.9) })), { z: 625, x: 34 }];
    const at = (z) => { let k = 0; while (k < P.length - 2 && P[k + 1].z < z) k++; const L = P[k + 1].z - P[k].z, u = Math.max(0, Math.min(1, (z - P[k].z) / L)), D = P[k + 1].x - P[k].x; return [P[k].x + D * (0.5 - 0.5 * Math.cos(Math.PI * u)), D * 0.5 * Math.PI * Math.sin(Math.PI * u) / L]; };
    const T = window.LA ?? 0.3, h = Math.atan2(m.f.x, m.f.z); const yr = s._ph == null ? 0 : (h - s._ph) * 60; s._ph = h; const z = m.p.z + m.v.z * T; const [px, sl] = at(z); const want = Math.atan(sl) + Math.max(-0.5, Math.min(0.5, (px - m.p.x - m.v.x * T) * (window.KP ?? 0.22)));
    const d = want - (h + yr * T * 0.9); if (d > 0.06) i.press('left'); else if (d < -0.06) i.press('right');
    if (m.speed < (window.VMAX ?? 14)) i.press('up'); if (m.speed > (window.VMAX ?? 14) + 1) i.press('down'); }`,  // יורד במרכז הקפיצות, מסתובב, עושה סלטות ותופס
  // קו שעובר על המעקות והקופסאות
  boxes: `(t, g) => { const s = g.sport, i = g.input, m = s.m; for (const k of ['left','right','up','down','jump','boost']) i.release(k); if (s.bail > 0) return;
    if (!s.b) { s.b = 1; m.place(-36 + 6, 34 + 104, 0, 9); } const L = [[0,136,6],[136,215,0],[215,258,-6],[258,330,2],[330,364,3],[364,394,1.5],[394,440,4],[440,486,8],[486,600,0]];
    const q = L.find((a) => s.d >= a[0] && s.d < a[1]) ?? [0, 0, 0]; const tx = -36 + q[2];
    if (s.state === 'ride') { const e = tx - m.p.x; const d = Math.atan2(e, 9) - Math.atan2(m.f.x, m.f.z); if (d > 0.03) i.press('left'); else if (d < -0.03) i.press('right'); if (m.speed < 11) i.press('up'); }
    else if (s.state === 'air') { const a = m.align(s.pred.n); const b = Math.abs(a) > 1.57 ? a - Math.sign(a) * Math.PI : a; if (b > 0.12) i.press('left'); else if (b < -0.12) i.press('right'); }
    else if (s.state === 'rail') { if (s.bal.x + s.bal.v * 0.25 > 0.05) i.press('left'); else if (s.bal.x + s.bal.v * 0.25 < -0.05) i.press('right'); } }`,
  snowboard: `(t, g) => { const s = g.sport, i = g.input, m = s.m; for (const k of ['left','right','up','down','jump','boost']) i.release(k); if (s.bail > 0) return;
    const L = [[0,60,0],[60,76,0],[90,138,6],[150,168,2],[172,190,5.5],[210,258,-6],[262,280,-4],[284,308,-4.5],[330,342,3],[343,366,3],[366,394,1.5],[400,414,4],[415,436,4],[460,486,8],[488,500,2],[500,600,-2]];
    const q = L.find((a) => s.d >= a[0] && s.d < a[1]) ?? [0,0,0]; const tx = -36 + q[2];
    if (s.state === 'ride') { s.J = null; const e = tx - m.p.x; const want = Math.atan2(e, 11); const h = Math.atan2(m.f.x, m.f.z); const d = want - h; if (d > 0.05) i.press('left'); else if (d < -0.05) i.press('right'); if (m.speed < 15) i.press('up');
      const lip = [74,186,304,432,520].find((k) => s.d > k - 7 && s.d < k - 0.7); if (lip) i.press('jump'); }
    else if (s.state === 'air') { s.J ??= { n: (g.jn = (g.jn ?? 0) + 1), y: m.yaw }; const n = s.J.n % 5, T = m.airT, left = s.pred.t;
      if (left < 0.34 || (T + left) < 0.8) { const a = m.align(s.pred.n); const b = Math.abs(a) > 1.57 ? a - Math.sign(a) * Math.PI : a; if (b > 0.12) i.press('left'); else if (b < -0.12) i.press('right'); return; }
      if (n === 1) { i.press('right'); if (T > 0.3) i.press('boost'); } else if (n === 2) { if (Math.abs(s.flipA) < 4.6) i.press('down'); } else if (n === 3) i.press('left'); else if (n === 4) { if (T > 0.2) i.press('boost'); } else if (Math.abs(s.flipA) < 4.6) i.press('up'); }
    else if (s.state === 'rail') { if (s.bal.x + s.bal.v * 0.25 > 0.05) i.press('left'); else if (s.bal.x + s.bal.v * 0.25 < -0.05) i.press('right'); } }`,
  // לוחץ בקצב, עם סטייה אקראית כמו אדם
  sprint: `(t, g) => { const s = g.sport, i = g.input; i.release('jump'); i.release('left'); i.release('right'); if (s.state === 'run' && !s.run) { if (s.clock > 0.17) i.press('jump'); return; }
    if (s.state !== 'run' || !s.run) return; const r = s.r; if (s.x > 98.2 && !s.dipT) i.press('jump'); if (!s.b || s.b.n !== r.n) s.b = { n: r.n, at: 0.5 + (Math.random() + Math.random() - 1) * (window.JIT ?? 0.2) }; if (!r.hit && r.ph >= s.b.at) i.press(r.next === 'L' ? 'left' : 'right'); }`,
  // רץ אל הטבעת הצהובה וזורק. err מדמה שחקן לא מושלם
  basketball: `(t, g) => { const s = g.sport, i = g.input; const H = (a, v) => v ? i.press(a) : i.release(a); const w = g.walker; i.stick.x = i.stick.y = 0; if (s.done) return; if (!s.b) s.b = { n: 0, e: 0 };
    if (s.act === 'charge') { const c = s.win.c, k = s.win.w; if (!s.b.set) { s.b.set = 1; s.b.e = (Math.random() + Math.random() - 1) * k * 1.7; } H('jump', s.pw.v < c + s.b.e); return; }
    s.b.set = 0; const p = s.spot.position; const dx = p.x - w.pos.x, dz = p.z - w.pos.z, d = Math.hypot(dx, dz); const y = g.cam.yaw; const fx = Math.sin(y), fz = Math.cos(y);
    if (d > 0.7) { const u = dx / d, v = dz / d; i.stick.y = u * fx + v * fz; i.stick.x = u * -fz + v * fx; H('boost', d > 3); H('jump', false); } else { H('boost', false); H('jump', s.act === 'hold' && w.speed < 0.5 && Math.abs(s.offCenter(s.rimC)) < 0.08); } }`,
  // לייאפים בלבד
  layup: `(t, g) => { const s = g.sport, i = g.input; const H = (a, v) => v ? i.press(a) : i.release(a); const w = g.walker; i.stick.x = i.stick.y = 0; if (s.done) return; const y = g.cam.yaw, fx = Math.sin(y), fz = Math.cos(y); if (!s.b) s.b = { in: 0 };
    const h = s.hoop; const go = (x, z) => { const dx = x - w.pos.x, dz = z - w.pos.z, d = Math.hypot(dx, dz) || 1; i.stick.y = (dx * fx + dz * fz) / d; i.stick.x = (-dx * fz + dz * fx) / d; return d; };
    if (s.act === 'hold' && s.b.in) { const d = go(h.x, h.z); H('jump', d < 2.8); } else { H('jump', false); const d = go(h.x - 5, h.z + 2); s.b.in = d < 1; } }`,
  // נוסע הלוך ושוב בין הקשתות, עם אוויר, סיבובים וקיקפליפים
  skate: `(t, g) => { ${AIM} const s = g.sport, i = g.input, m = s.m; const H = (a, v) => v ? i.press(a) : i.release(a); if (!s.b) s.b = { k: 0, dir: 1 };
    const u = m.p.x + 32, w = m.p.z; const b = s.b; i.stick.x = 0; if (s.bail > 0) { for (const a of ['up','jump','boost']) H(a, false); return; }
    if (s.state === 'roll') { if (Math.abs(m.v.x) > 1) b.dir = Math.sign(m.v.x); if (Math.abs(u) > 22) b.dir = -Math.sign(u) * (m.n.y < 0.9 ? -1 : 1) || 1;
      H('up', m.speed < 7.4); i.stick.x = m.n.y > 0.9 ? aim(m, m.p.x + b.dir * 9, 3.8) : 0; H('boost', false);
      const near = Math.abs(u) > 20 && Math.sign(u) === Math.sign(m.v.x); b.k += 1/60; const flat = Math.abs(u) < 15 && (b.k % 2.6) < 0.36; H('jump', near || (flat && m.speed > 4)); }
    else if (s.state === 'air') { H('up', false); H('jump', false); const v = !!s.vert; i.stick.x = 0; const at = m.airT; if (v) { H('boost', at > 0.12 && at < s.vert.T - 0.28); } else H('boost', at > 0.1 && at < 0.2); }
    else { H('jump', false); H('boost', false); i.stick.x = s.bal ? Math.max(-1, Math.min(1, -(s.bal.x * 3 + s.bal.v * 1.6))) : 0; } }`,
  // קו ישר אל המעקה הנמוך
  rail: `(t, g) => { ${AIM} const s = g.sport, i = g.input, m = s.m; const H = (a, v) => v ? i.press(a) : i.release(a); const u = m.p.x + 32, w = m.p.z;
    if (!s.b) { s.b = 1; m.place(-32 - 18, -8.45, Math.PI / 2, 6); } i.stick.x = 0;
    if (s.state === 'roll' && !s.bail) { H('up', m.speed < 7); i.stick.x = aim(m, m.p.x + 6, -8.6); H('jump', u > -13 && u < -10.4); }
    else if (s.state === 'grind') { i.stick.x = Math.max(-1, Math.min(1, -(s.bal.x * 3 + s.bal.v * 1.6))); H('jump', s.grind.t > 9.5); } else { H('jump', false); } }`,
  surf: `(t, g) => { const s = g.sport, i = g.input; const hold = (a, v) => v ? i.press(a) : i.release(a);
    if (s.state === 'wait') { const w = s.wave; const ahead = w.z - s.pos.z; hold('up', ahead < 17); hold('down', false); hold('left', false); hold('right', false); hold('boost', false);
      const v = s.faceV(Math.max((s.pos.x - w.x) * -1, 4), s.pos.z); const k = Math.min(1, Math.max(0, (12.4 - v) / 5)); hold('jump', ahead < 9 && ahead > -4 && k > 0.5 && k < 0.7 && s.pv > 1.05); }
    else if (s.state === 'ride') { hold('jump', false); const st = s.wave.stage(s.a); const f = s.frame(s.a, s.v); const h = f.p.y / s.wave.H; s._dir = s._dir ?? 1; if (h > 0.72) s._dir = -1; if (h < 0.24) s._dir = 1; hold('up', s._dir > 0); hold('down', s._dir < 0); hold('right', s.a < 9); hold('left', s.a > 15); hold('boost', st > 1.7); }
    else { for (const a of ['up','down','left','right','jump','boost']) hold(a, false); s._dir = 1; } }`,
};
