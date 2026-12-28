// בניית רשת הגוף ברקע, כדי שהמשחק לא ייעצר כשמחליפים בגדים
import { buildBody } from './body.js';
self.onmessage = (e) => {
  const { id, outfit, lod } = e.data;
  try {
    const m = buildBody(outfit, lod);
    self.postMessage({ id, m });
  } catch (err) {
    self.postMessage({ id, err: String(err) });
  }
};
