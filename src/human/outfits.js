// מלתחה: ערכות ביגוד, מראה הדמות, וציוד שנפתח במדליות.
export const SKINS = ['#f1c9a8', '#dfa980', '#c58a63', '#a56c47', '#7c4e32', '#553420'];
export const HAIRC = ['#17110e', '#3b2415', '#6d4524', '#b88848', '#dcbf86', '#9c3b1d', '#8e8e93'];
export const HAIRS = [['short', 'קצר'], ['medium', 'בינוני'], ['long', 'ארוך'], ['pony', 'קוקו'], ['curly', 'מתולתל'], ['buzz', 'גילוח קצר']];

// need: { total: נקודות מדליה } או { sport, m } או { gold: מספר זהב }. ארד = 1, כסף = 2, זהב = 3
export const KITS = [
  { id: 'island', name: 'אי', top: '#eee9dd', topB: '#e5482d', bottom: '#0d4a58', shoe: '#f0ece2', pat: 1 },
  { id: 'lagoon', name: 'לגונה', top: '#17899a', topB: '#f4b73f', bottom: '#15313b', shoe: '#f4b73f', pat: 3, need: { total: 2 } },
  { id: 'lava', name: 'לבה', top: '#d8391f', topB: '#1b1b1e', bottom: '#1b1b1e', shoe: '#d8391f', pat: 6, need: { total: 5 } },
  { id: 'forest', name: 'יער', top: '#35553a', topB: '#d8c48e', bottom: '#4a3b2a', shoe: '#c9a46a', pat: 4, need: { total: 9 } },
  { id: 'storm', name: 'סערה', top: '#5b6b78', topB: '#dfe8ec', bottom: '#20282e', shoe: '#dfe8ec', pat: 2, need: { total: 14 } },
  { id: 'stripe', name: 'מלחים', top: '#f3efe4', topB: '#22506b', bottom: '#f3efe4', shoe: '#22506b', pat: 5, need: { total: 20 } },
  { id: 'camo', name: 'הסוואת שלג', top: '#cfd8dc', topB: '#6f8590', bottom: '#3b474e', shoe: '#cfd8dc', pat: 7, need: { gold: 3 } },
  { id: 'champ', name: 'אלוף האי', top: '#14181b', topB: '#e0ab3a', bottom: '#14181b', shoe: '#e0ab3a', pat: 3, need: { gold: 8 } },
];
export const HEADS = [
  { id: 'none', name: 'בלי' },
  { id: 'cap', name: 'כובע מצחייה', need: { total: 1 } },
  { id: 'shades', name: 'משקפי שמש', need: { sport: 'surf', m: 1 } },
  { id: 'beanie', name: 'כובע גרב', need: { sport: 'snowboard', m: 1 } },
  { id: 'capshades', name: 'מצחייה ומשקפיים', need: { total: 12 } },
];
// ציוד: כל פריט משנה מעט את התחושה
export const EQUIP = [
  { id: 'surf0', slot: 'surf', name: 'גלשן קלאסי', c: ['#f3efe4', '#e5482d'], d: 'יציב וסלחני' },
  { id: 'surf1', slot: 'surf', name: 'גלשן קצר', c: ['#f4b73f', '#0d4a58'], d: 'פניות חדות יותר', turn: 1.12, need: { sport: 'surf', m: 1 } },
  { id: 'surf2', slot: 'surf', name: 'גלשן קרבון', c: ['#1a1d20', '#e5482d'], d: 'מהיר וזריז', turn: 1.1, speed: 1.08, need: { sport: 'surf', m: 3 } },
  { id: 'snow0', slot: 'snow', name: 'לוח ומגלשיים בסיסיים', c: ['#17899a', '#f3efe4'], d: 'מאוזן' },
  { id: 'snow1', slot: 'snow', name: 'סדרת פארק', c: ['#e5482d', '#f4b73f'], d: 'קפיצה גבוהה יותר', pop: 1.12, need: { sport: 'snowboard', m: 2 } },
  { id: 'snow2', slot: 'snow', name: 'סדרת מרוץ', c: ['#1a1d20', '#e0ab3a'], d: 'החלקה מהירה', speed: 1.05, pop: 1.05, need: { sport: 'ski', m: 3 } },
  { id: 'skate0', slot: 'skate', name: 'לוח מייפל', c: ['#c2925a', '#e5482d'], d: 'לוח רגיל' },
  { id: 'skate1', slot: 'skate', name: 'לוח רחוב', c: ['#17899a', '#f4b73f'], d: 'אולי גבוה יותר', pop: 1.1, need: { sport: 'skate', m: 1 } },
  { id: 'skate2', slot: 'skate', name: 'לוח מקצועי', c: ['#1a1d20', '#e0ab3a'], d: 'איזון טוב במעקות', pop: 1.08, balance: 1.35, need: { sport: 'skate', m: 3 } },
  { id: 'bike0', slot: 'bike', name: 'שלדת פלדה', c: ['#d8391f', '#1b1b1e'], d: 'חזקה וכבדה' },
  { id: 'bike1', slot: 'bike', name: 'שלדת אלומיניום', c: ['#17899a', '#f3efe4'], d: 'תאוצה טובה יותר', accel: 1.12, need: { sport: 'bmx', m: 1 } },
  { id: 'bike2', slot: 'bike', name: 'שלדת קרבון', c: ['#17191b', '#e0ab3a'], d: 'קלה ומהירה', accel: 1.12, speed: 1.05, need: { sport: 'mtb', m: 3 } },
  { id: 'ball0', slot: 'ball', name: 'כדור רגיל', c: ['#c9652b', '#f3efe4'], d: 'כדורסל וכדורגל' },
  { id: 'ball1', slot: 'ball', name: 'כדור ליגה', c: ['#b4481f', '#f4b73f'], d: 'אזור עוצמה רחב יותר', aim: 1.18, need: { sport: 'basketball', m: 2 } },
  { id: 'bow0', slot: 'bow', name: 'קשת עץ', c: ['#8a5a32', '#e5482d'], d: 'רועדת מעט' },
  { id: 'bow1', slot: 'bow', name: 'קשת אולימפית', c: ['#17899a', '#1b1b1e'], d: 'יציבה יותר', aim: 1.3, need: { sport: 'archery', m: 2 } },
  { id: 'race0', slot: 'race', name: 'נעלי אימון', c: ['#f0ece2', '#e5482d'], d: 'לריצה, לשחייה ולקיאק' },
  { id: 'race1', slot: 'race', name: 'נעלי מסמרים', c: ['#e5482d', '#f4b73f'], d: 'יותר כוח לאורך המרוץ', stamina: 1.12, need: { sport: 'sprint', m: 2 } },
];
export const SLOTS = { surf: 'גלשן', snow: 'שלג', skate: 'סקייטבורד', bike: 'אופניים', ball: 'כדור', bow: 'קשת', race: 'מרוצים' };

export const DEFAULT_LOOK = { body: 'A', skin: 1, hair: 'short', hairC: 1, kit: 'island', head: 'none' };

export function unlocked(save, it) {
  const n = it.need;
  if (!n) return true;
  if (n.total) return save.medalCount >= n.total;
  if (n.gold) return save.countOf(3) >= n.gold;
  return (save.d.medals[n.sport] ?? 0) >= n.m;
}
export const allItems = () => [...KITS.map((k) => ({ ...k, key: 'kit:' + k.id })), ...HEADS.map((k) => ({ ...k, key: 'head:' + k.id })), ...EQUIP.map((k) => ({ ...k, key: 'eq:' + k.id }))];

export const lookOf = (save) => ({ ...DEFAULT_LOOK, ...(save.d.gear.look || {}) });
export function equipOf(save, slot) {
  const id = save.d.gear[slot];
  const it = EQUIP.find((e) => e.id === id && e.slot === slot);
  if (it && unlocked(save, it)) return it;
  return EQUIP.find((e) => e.slot === slot);
}

// בגדים לפי מצב. מחזיר { outfit, colors }
export function outfitFor(kind, look) {
  const kit = KITS.find((k) => k.id === look.kit) ?? KITS[0];
  const B = look.body;
  const base = { skin: SKINS[look.skin] ?? SKINS[1], hair: HAIRC[look.hairC] ?? HAIRC[1], lips: B === 'B' ? 1 : 0.6, beard: B === 'A' && look.skin % 2 ? 0.35 : 0, brow: B === 'B' ? 0.85 : 1 };
  const col = { ...base, top: kit.top, topB: kit.topB, bottom: kit.bottom, bottomB: kit.topB, shoe: kit.shoe, topPattern: kit.pat, gear: kit.top, gearB: kit.topB, glove: '#1c1f22' };
  const hair = look.hair;
  const head = {};
  if (look.head === 'cap' || look.head === 'capshades') head.headgear = 'cap';
  if (look.head === 'beanie') head.headgear = 'beanie';
  if (look.head === 'shades' || look.head === 'capshades') head.eyewear = 'shades';
  const tee = B === 'B' ? { sleeve: 0.14, hem: 0.9, loose: 0.009 } : { hem: 0.87 };
  const dark = '#14191d';
  switch (kind) {
    case 'surf': return { outfit: { body: B, hair, top: { sleeve: 0.5, loose: 0.0035, hem: 0.95, fold: 0.0008 }, bottom: { hem: 0.1, loose: 0.0035, fold: 0.0008, stack: 0, flare: 0 } }, colors: { ...col, top: [dark, 0.62, 0, 0.25], topB: kit.topB === dark ? '#e0ab3a' : kit.topB, bottom: [dark, 0.62, 0, 0.25], topPattern: 2 } };
    case 'swim': return { outfit: { body: B, hair: 'none', bottom: B === 'A' ? { hem: 0.62, loose: 0.003, fold: 0.0006 } : { hem: 0.86, loose: 0.003, fold: 0.0005 }, ...(B === 'B' ? { top: { sleeve: 0, hem: 0.95, loose: 0.003, fold: 0.0005 } } : {}), headgear: 'swimcap', eyewear: 'swimgoggles' }, colors: { ...col, top: [kit.bottom, 0.5, 0, 0.2], bottom: [kit.bottom, 0.5, 0, 0.2], topPattern: 0, gear: [kit.topB, 0.35] } };
    case 'kayak': return { outfit: { body: B, top: { sleeve: 0.3, loose: 0.006 }, bottom: { hem: 0.6 }, shoes: {}, vest: 1, headgear: 'helmet', hair: hair === 'long' || hair === 'pony' ? hair : 'none' }, colors: { ...col, gear: kit.topB, gearB: kit.topB === '#f4b73f' ? '#e5482d' : '#f4b73f', topPattern: 0 } };
    case 'snow': return { outfit: { body: B, top: { sleeve: 0.53, loose: 0.03, hem: 0.86, collar: 0.05, puffy: 42 }, bottom: { hem: 0.07, loose: 0.03, flare: 0.03 }, shoes: { boot: 1, high: 0.24, wide: 0.012, cuff: 0.006 }, gloves: 1, headgear: 'snowhelmet', eyewear: 'goggles', hair: hair === 'long' || hair === 'pony' ? hair : 'none' }, colors: { ...col, topPattern: kit.pat === 2 ? 4 : kit.pat, shoe: '#2a2f33' } };
    case 'ski': return { outfit: { body: B, top: { sleeve: 0.53, loose: 0.006, hem: 0.9, collar: 0.045, fold: 0.001 }, bottom: { hem: 0.1, loose: 0.006, fold: 0.001, flare: 0.02 }, shoes: { boot: 1, high: 0.26, wide: 0.014, cuff: 0.008 }, gloves: 1, headgear: 'snowhelmet', eyewear: 'goggles', hair: 'none' }, colors: { ...col, topPattern: 3, bottom: kit.top, bottomPattern: 1, bottomB: kit.topB, shoe: '#dfe3e5' } };
    case 'mtb': return { outfit: { body: B, top: { sleeve: 0.33, loose: 0.016 }, bottom: { hem: 0.47, loose: 0.018 }, shoes: {}, sock: 0.2, gloves: 1, headgear: 'fullface', eyewear: 'goggles', kneepads: 1, hair: 'none' }, colors: { ...col } };
    case 'bmx': return { outfit: { body: B, top: { sleeve: 0.2, loose: 0.02, hem: 0.84 }, bottom: { hem: 0.09, loose: 0.02, flare: 0.012, stack: 0.006 }, shoes: {}, gloves: 1, headgear: 'helmet', hair: hair === 'long' || hair === 'pony' ? hair : 'none' }, colors: { ...col, bottom: kit.bottom, bottomPattern: 0 } };
    case 'skate': return { outfit: { body: B, hair, top: { sleeve: 0.19, loose: 0.022, hem: 0.83 }, bottom: { hem: 0.085, loose: 0.018, flare: 0.01, stack: 0.006 }, shoes: {}, ...(head.headgear ? head : { headgear: 'cap' }) }, colors: { ...col } };
    case 'basketball': return { outfit: { body: B, hair, top: { sleeve: 0, hem: 0.86, loose: 0.02 }, bottom: { hem: 0.5, loose: 0.028, flare: 0.02 }, shoes: { high: 0.15 }, sock: 0.24 }, colors: { ...col, bottom: kit.top, bottomPattern: 1, bottomB: kit.topB, number: 23, topPattern: 0, numberDark: isLight(kit.top) } };
    case 'soccer': return { outfit: { body: B, hair, top: tee, bottom: { hem: 0.6, loose: 0.02 }, shoes: { cuff: 0 }, sock: 0.42 }, colors: { ...col, number: 10, sock: kit.topB, numberDark: isLight(kit.top) } };
    case 'archery': return { outfit: { body: B, hair, ...head, top: tee, bottom: { hem: 0.09, loose: 0.012 }, shoes: {}, quiver: 1 }, colors: { ...col } };
    case 'sprint': return { outfit: { body: B, hair, top: { sleeve: 0, hem: 0.97, loose: 0.005 }, bottom: B === 'A' ? { hem: 0.68, loose: 0.005 } : { hem: 0.74, loose: 0.004 }, shoes: { cuff: 0 }, sock: 0.13 }, colors: { ...col, topPattern: 3, number: 7, numberDark: isLight(kit.top) } };
    case 'walkSnow': return { outfit: { body: B, hair, headgear: 'beanie', ...head, top: { sleeve: 0.53, loose: 0.028, hem: 0.86, collar: 0.05, puffy: 42 }, bottom: { hem: 0.08, loose: 0.018, flare: 0.012 }, shoes: { boot: 1, high: 0.19, wide: 0.008 }, gloves: 1 }, colors: { ...col, topPattern: kit.pat === 2 ? 4 : kit.pat, gear: kit.topB, gearB: kit.top, shoe: '#6b4a2f' } };
    default: return { outfit: { body: B, hair, ...head, top: tee, bottom: { hem: 0.52, loose: 0.016 }, shoes: {}, sock: 0.16 }, colors: { ...col } };
  }
}
export const isLight = (h) => {
  const n = parseInt(h.slice(1), 16);
  return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255 > 0.55;
};
