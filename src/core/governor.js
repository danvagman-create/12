// שומר הקצב: מודד את הפריימים ומתאים רזולוציה ואיכות כדי להחזיק 60 פריימים בשנייה.
// לוגיקה טהורה, בלי גישה לכרטיס המסך, ולכן אפשר לבדוק אותה בסימולציה: tests/governor.mjs
const ORDER = ['low', 'medium', 'high'];
const MIN = 0.6; // הרזולוציה הנמוכה ביותר לפני שיורדים ברמת האיכות
const WINDOW = 800; // אורך מדידה במילישניות

export class Governor {
  // set(level, scale) מחיל את הבחירה על המנוע
  constructor(set) {
    this.set = set;
    this.auto = false;
    this.ms = 16.7; // ממוצע לתצוגה
    this.gpu = 0; // זמן כרטיס המסך, כשהדפדפן מאפשר למדוד
    this.start('high', 'high', false);
  }

  // level: רמה ראשונה. top: הרמה הגבוהה ביותר שמותר לעלות אליה
  start(level, top = level, auto = true) {
    this.level = level;
    this.top = top;
    this.auto = auto;
    this.scale = 1;
    this.cap = 0; // קצב שאי אפשר לשפר: מסך של 50 הרץ, חיסכון בסוללה
    this.fails = { medium: 0, high: 0 };
    this._probe = null;
    this._roomy = 0;
    this._slow = 0;
    this._ceil = 2;
    this._ceilWait = 20000;
    this._clock = 0;
    this._rest(1500);
  }
  _rest(ms) {
    this._hold = ms;
    this._t = 0;
    this._w = [];
  }
  _apply(level, scale, rest) {
    this.level = level;
    this.scale = scale;
    this._roomy = 0;
    this._rest(rest);
    this.set(level, scale);
  }

  // אזור או ענף חדש נטען, מתחת לכיסוי: זה הזמן לעלות רמה אם היה עודף כוח
  settle() {
    this._probe = null;
    this._rest(2200);
    const up = ORDER[ORDER.indexOf(this.level) + 1];
    if (!this.auto || !up || ORDER.indexOf(up) > ORDER.indexOf(this.top)) return;
    if (this.scale === 1 && this._roomy >= 8 && this.fails[up] < 2) this._apply(up, 1, 2200);
  }

  // נקרא בכל פריים
  tick(ms) {
    this.ms += (ms - this.ms) * 0.06;
    if (!this.auto) return;
    this._clock += ms;
    this._hold -= ms;
    if (this._hold > 0) return;
    this._w.push(ms);
    this._t += ms;
    if (this._t < WINDOW || this._w.length < 8) return;
    // ממוצע מלא. מוותרים רק על קפיצה בודדת (טעינה, ניקוי זיכרון). פריים כפול שחוזר שוב ושוב כן נספר
    const w = this._w.sort((x, y) => x - y);
    let n = w.length;
    if (w[n - 1] > 2 * w[n >> 1] + 5) n--;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += w[i];
    this._rest(0);
    this._judge(sum / n);
  }

  _judge(avg) {
    if (this.cap && avg < this.cap * 0.82) this.cap = 0;
    const slow = avg > Math.max(18, this.cap * 1.1);
    if (!slow) {
      this._slow = 0;
      this._probe = null;
      this._up(avg);
    } else if (++this._slow >= 2 || this._probe || avg > 45) this._down(avg); // האטה רגעית אחת אינה סיבה לשינוי
  }

  _down(avg) {
    this._roomy = 0;
    const p = (this._probe ??= { first: avg, last: 0, flat: 0, level: this.level, scale: this.scale });
    // האם הצעד הקודם עזר בכלל?
    if (p.last) p.flat = avg > p.last * 0.94 ? p.flat + 1 : 0;
    p.last = avg;
    if (avg > 70 && this.level !== 'low') {
      // מחשב חלש מאוד: ישר לרמה הנמוכה, בלי לעבור דרך כל השלבים
      p.from ??= this.level;
      this.fails[this.level]++;
      return this._apply('low', 0.8, 1200);
    }
    if (p.flat < 2 && this.scale > MIN + 0.01) {
      if (!p.flat) {
        this._ceil = this.scale;
        this._ceilAt = this._clock;
      }
      const cut = avg > 40 ? 0.24 : avg > 27 ? 0.16 : 0.08;
      return this._apply(this.level, Math.max(MIN, this.scale - cut), 250);
    }
    const i = ORDER.indexOf(this.level);
    if (i > 0) {
      p.flat = Math.min(p.flat, 1);
      p.from ??= this.level;
      this.fails[this.level]++;
      this._ceil = 2;
      return this._apply(ORDER[i - 1], 1, 1200);
    }
    // הגענו לתחתית. אם כלום לא עזר, המגבלה אינה כרטיס המסך, ואין טעם לוותר על איכות
    this.cap = avg;
    this._probe = null;
    this._ceil = 2;
    if (avg > p.first * 0.9) {
      if (p.from) this.fails[p.from] = Math.max(0, this.fails[p.from] - 1);
      return this._apply(p.level, p.scale, 4000);
    }
    return this._apply('low', p.flat ? 1 : MIN, 4000);
  }

  _up(avg) {
    const room = avg < 17.4 && (!this.gpu || this.gpu < 9.5);
    this._roomy = room ? this._roomy + 1 : 0;
    if (this.scale >= 1 || this._roomy < 5) return;
    const next = Math.min(1, this.scale + 0.06);
    // לא חוזרים מיד לרזולוציה שכבר התגלתה ככבדה מדי. כל ניסיון נוסף מחכה יותר
    if (next >= this._ceil - 0.02) {
      if (this._clock - this._ceilAt < this._ceilWait) return;
      this._ceilWait = Math.min(240000, this._ceilWait * 2);
      this._ceil = 2;
    }
    this._apply(this.level, next, 250);
  }
}
