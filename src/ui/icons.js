// פיקטוגרמות הענפים וסמלי הממשק. אותם נתונים משמשים את ה-HTML ואת השלטים בעולם.
// b: קווי גוף עבים, l: קווים דקים, c: עיגולים [x, y, r], f: צורות מלאות
export const ICONS = {
  surf: { c: [[37, 12, 4.6]], b: ['M35 20 L30 30 L22 35', 'M34 21 L44 25 L52 22', 'M30 30 L36 38 L32 46', 'M30 30 L23 39 L20 47'], f: ['M8 48 C22 53 42 52 56 43 C50 54 24 58 8 48 Z'], l: ['M4 58 C12 52 16 62 24 58 S36 54 42 58 S54 62 60 57'] },
  kayak: { c: [[33, 15, 4.6]], b: ['M32 23 L30 36 L41 38'], l: ['M12 14 L54 40', 'M4 56 C12 51 16 60 24 56 S36 52 42 56 S54 60 60 55'], f: ['M4 41 L60 41 C54 49 12 50 4 41 Z', 'M8 9 L16 11 L13 18 Z', 'M58 43 L50 42 L53 35 Z'] },
  snowboard: { c: [[40, 12, 4.6]], b: ['M38 20 L31 29 L36 37 L30 45', 'M31 29 L22 34 L20 43', 'M37 21 L48 26 L56 22', 'M36 21 L26 20 L18 24'], f: ['M8 42 L50 53 C53 54 52 58 48 57 L7 46 C4 45 5 41 8 42 Z'] },
  ski: { c: [[42, 12, 4.6]], b: ['M39 20 L29 28 L36 37 L28 46', 'M38 21 L45 30 L53 30'], l: ['M53 26 L30 58', 'M44 28 L18 48', 'M10 43 L46 56 L52 54', 'M14 38 L50 51 L56 49'] },
  skate: { c: [[37, 11, 4.6]], b: ['M35 19 L30 30 L38 37 L35 46', 'M30 30 L20 35 L18 45', 'M35 20 L46 25 L53 19', 'M34 20 L24 21 L17 16'], f: ['M10 44 L14 48 L46 48 L51 43 L53 45 L48 52 L13 52 L8 46 Z'], c2: [[20, 56, 3.2], [41, 56, 3.2]] },
  bmx: { c: [[34, 10, 4.6]], b: ['M32 18 L22 26 L30 34 L28 43', 'M32 19 L40 26 L46 24'], l: ['M28 43 L18 47 M28 43 L42 32 L48 46 M42 32 L45 24 M24 34 L18 47'], r: [[17, 49, 8], [49, 48, 8]] },
  mtb: { c: [[42, 13, 4.6]], b: ['M39 20 L26 24 L33 33 L29 42', 'M39 21 L44 30 L50 29'], l: ['M29 42 L17 42 M29 42 L46 33 L52 46 M46 33 L48 27 M25 30 L17 42', 'M4 50 L22 57 L40 55 L60 61'], r: [[16, 43, 8], [51, 47, 8]] },
  basketball: { c: [[28, 21, 4.6]], b: ['M27 29 L26 42 L20 50 L22 60', 'M26 42 L33 50 L31 60', 'M28 30 L36 24 L36 14', 'M27 30 L20 34 L25 40'], r: [[40, 8, 5]], l: ['M46 22 L60 22 M48 22 L51 32 L57 32 L59 22'] },
  soccer: { c: [[26, 11, 4.6]], b: ['M27 19 L30 34 L22 43 L14 50', 'M30 34 L41 40 L48 48', 'M27 20 L16 27 L9 24', 'M28 21 L38 24 L45 19'], c2: [[54, 52, 5.2]] },
  archery: { c: [[25, 13, 4.6]], b: ['M25 21 L25 39 L18 58', 'M25 39 L32 58', 'M25 24 L47 24', 'M25 24 L16 20 L25 23'], l: ['M46 6 C56 14 56 34 46 42', 'M46 6 L25 24 L46 42', 'M25 24 L60 24', 'M56 20 L61 24 L56 28'] },
  sprint: { c: [[42, 11, 4.6]], b: ['M39 19 L31 34 L41 42 L36 55', 'M31 34 L22 42 L10 40', 'M39 20 L47 29 L56 25', 'M38 20 L27 20 L21 29'] },
  swim: { c: [[44, 30, 4.8]], b: ['M37 33 L18 40', 'M37 32 L29 20 L42 14'], l: ['M4 47 C12 42 16 52 24 47 S36 43 42 47 S54 51 60 46', 'M4 57 C12 52 16 62 24 57 S36 53 42 57 S54 61 60 56'] },
  // ממשק
  map: { l: ['M8 16 L24 9 L40 16 L56 9 L56 48 L40 55 L24 48 L8 55 Z', 'M24 9 L24 48', 'M40 16 L40 55'] },
  medal: { l: ['M20 6 L30 27', 'M44 6 L34 27'], r: [[32, 42, 15]], c2: [[32, 42, 6]] },
  cup: { l: ['M20 8 L44 8 L42 28 C40 37 24 37 22 28 Z', 'M20 13 L11 13 C11 24 16 27 23 27', 'M44 13 L53 13 C53 24 48 27 41 27', 'M32 35 L32 48', 'M22 55 L42 55 L39 48 L25 48 Z'] },
  shirt: { l: ['M22 9 L8 18 L14 29 L20 26 L20 55 L44 55 L44 26 L50 29 L56 18 L42 9 C38 16 26 16 22 9 Z'] },
  gear: { r: [[32, 32, 8]], l: ['M32 8 L32 15 M32 49 L32 56 M8 32 L15 32 M49 32 L56 32 M15 15 L20 20 M44 44 L49 49 M15 49 L20 44 M44 20 L49 15'], r2: [[32, 32, 16]] },
  pause: { f: ['M18 12 h9 v40 h-9 Z', 'M37 12 h9 v40 h-9 Z'] },
  play: { f: ['M18 10 L52 32 L18 54 Z'] },
  lock: { l: ['M14 29 H50 V55 H14 Z', 'M22 29 V20 C22 7 42 7 42 20 V29'] },
  back: { l: ['M24 14 L44 32 L24 50'] },
  sound: { l: ['M10 24 H20 L34 12 V52 L20 40 H10 Z', 'M42 22 C48 28 48 36 42 42', 'M49 15 C59 25 59 39 49 49'] },
  mute: { l: ['M10 24 H20 L34 12 V52 L20 40 H10 Z', 'M44 24 L58 40 M58 24 L44 40'] },
  restart: { l: ['M50 32 A18 18 0 1 1 43 17.5', 'M44 6 L44 19 L31 19'] },
  bolt: { f: ['M36 4 L14 36 H29 L25 60 L50 26 H34 Z'] },
  jump: { l: ['M14 34 L32 14 L50 34', 'M14 52 L32 32 L50 52'] },
  hand: { l: ['M22 34 V13 C22 8 29 8 29 13 V29 M29 28 V9 C29 4 36 4 36 9 V28 M36 28 V12 C36 7 43 7 43 12 V32 M43 24 C43 19 50 19 50 24 V40 C50 52 43 58 34 58 C26 58 22 54 17 45 L11 35 C8 30 14 26 18 30 L22 35'] },
  walk: { c: [[35, 10, 4.6]], b: ['M33 18 L31 34 L38 44 L41 57', 'M31 34 L26 46 L18 56', 'M33 19 L42 28 L48 31', 'M32 19 L24 27 L23 36'] },
  check: { l: ['M10 34 L26 50 L55 16'] },
  camera: { l: ['M8 20 H20 L25 12 H39 L44 20 H56 V50 H8 Z'], r: [[32, 34, 9]] },
};

const W = { b: 6.2, l: 3.6, r: 3.6 };
export function icon(name, cls = '') {
  const i = ICONS[name];
  if (!i) return '';
  let s = '';
  for (const p of i.f ?? []) s += `<path d="${p}" fill="currentColor"/>`;
  for (const p of i.b ?? []) s += `<path d="${p}" stroke-width="${W.b}"/>`;
  for (const p of i.l ?? []) s += `<path d="${p}" stroke-width="${W.l}"/>`;
  for (const [x, y, r] of [...(i.r ?? []), ...(i.r2 ?? [])]) s += `<circle cx="${x}" cy="${y}" r="${r}" stroke-width="${W.r}"/>`;
  for (const [x, y, r] of [...(i.c ?? []), ...(i.c2 ?? [])]) s += `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;
  return `<svg class="ico ${cls}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${s}</svg>`;
}

// ציור על קנבס, לשלטים בעולם
export function drawIcon(x, name, cx, cy, size, color) {
  const i = ICONS[name];
  if (!i) return;
  x.save();
  x.translate(cx - size / 2, cy - size / 2);
  x.scale(size / 64, size / 64);
  x.strokeStyle = x.fillStyle = color;
  x.lineCap = x.lineJoin = 'round';
  for (const p of i.f ?? []) x.fill(new Path2D(p));
  x.lineWidth = W.b;
  for (const p of i.b ?? []) x.stroke(new Path2D(p));
  x.lineWidth = W.l;
  for (const p of i.l ?? []) x.stroke(new Path2D(p));
  for (const [a, b, r] of [...(i.r ?? []), ...(i.r2 ?? [])]) {
    x.beginPath();
    x.arc(a, b, r, 0, 7);
    x.stroke();
  }
  for (const [a, b, r] of [...(i.c ?? []), ...(i.c2 ?? [])]) {
    x.beginPath();
    x.arc(a, b, r, 0, 7);
    x.fill();
  }
  x.restore();
}
