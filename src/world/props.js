// אביזרים משותפים: שלטים, ספסלים, עמודי תאורה, גדרות, דגלים וחומרים צבועים.
import * as THREE from '../../vendor/three.min.js';
import { Builder } from '../core/geo.js';
import { drawIcon } from '../ui/icons.js';

export const INK = { sea: '#0d4a58', deep: '#0a333e', foam: '#f3efe4', signal: '#e5482d', sun: '#f4b73f', ice: '#8fcbe0' };

// חומרים לפי שם. paint = צבע מבריק עם צבעי קודקוד, matte, metal, rubber, glass
export function propMats(engine) {
  if (engine._props) return engine._props;
  const t = engine.tex;
  const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  const M = {
    paint: std({ roughness: 0.42 }),
    matte: std({ roughness: 0.88 }),
    metal: std({ roughness: 0.34, metalness: 0.9 }),
    galv: std({ roughness: 0.52, metalness: 0.75 }),
    rubber: std({ roughness: 0.92 }),
    glass: new THREE.MeshStandardMaterial({ color: '#20343c', roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.55 }),
    window: new THREE.MeshStandardMaterial({ color: '#16242b', roughness: 0.06, metalness: 0.55 }),
    wood: t.material('wood', { vertexColors: true, roughness: 0.85 }),
    plank: t.material('wood', { vertexColors: true, roughness: 0.92 }),
    concrete: t.material('concrete', { vertexColors: true }),
    asphalt: t.material('asphalt', { vertexColors: true }),
    fabric: t.material('fabric', { vertexColors: true, side: THREE.DoubleSide }),
    bark: t.material('bark', { vertexColors: true }),
    lamp: new THREE.MeshStandardMaterial({ color: '#fff4d8', emissive: '#ffdc9a', emissiveIntensity: 1.6 }),
    net: netMaterial(),
  };
  M.glass.userData.noCast = true;
  engine._props = M;
  return M;
}

function netMaterial() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#000';
  x.fillRect(0, 0, 64, 64);
  x.strokeStyle = '#fff';
  x.lineWidth = 5;
  x.strokeRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(9, 9);
  t.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ color: '#f4f2ec', alphaMap: t, transparent: true, opacity: 0.85, side: THREE.DoubleSide, roughness: 0.9, depthWrite: false });
  m.userData.noCast = true;
  return m;
}

// לוח מצויר: draw(ctx, w, h)
export function board(w, h, draw, { px = 180, rough = 0.6, emissive = 0, double = false, alpha = false } = {}) {
  const c = document.createElement('canvas');
  c.width = Math.round(w * px);
  c.height = Math.round(h * px);
  const x = c.getContext('2d');
  x.scale(px, px);
  draw(x, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: rough, side: double ? THREE.DoubleSide : THREE.FrontSide, transparent: alpha });
  if (emissive) {
    m.emissive.set('#ffffff');
    m.emissiveMap = t;
    m.emissiveIntensity = emissive;
  }
  const me = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  me.receiveShadow = !emissive;
  return me;
}

export const text = (x, s, cx, cy, size, color, { font = 'Karantina', weight = 700, align = 'center', dir = 'rtl', max } = {}) => {
  x.save();
  x.direction = dir;
  x.textAlign = align;
  x.textBaseline = 'middle';
  x.fillStyle = color;
  x.translate(cx, cy);
  const k = size / 100;
  x.scale(k, k);
  x.font = `${weight} 100px ${font}, "Arial Narrow", sans-serif`;
  if (max) {
    const w = x.measureText(s).width * k;
    if (w > max) x.scale(max / w, max / w);
  }
  x.fillText(s, 0, 4);
  x.restore();
};

// שלט תחנה: עמוד, לוח דו-צדדי עם פיקטוגרמה ושם הענף
export function stationSign(engine, { icon, name, color = INK.sea, y = 0 }) {
  const g = new THREE.Group();
  const b = new Builder();
  b.cyl('metal', 0.045, 0.045, 1.4, [0, 0.66, 0], 0, '#4a4f52', 12);
  b.cyl('concrete', 0.22, 0.2, 0.12, [0, 0.05, 0], 0, '#cfcac0', 18);
  b.box('paint', 1.04, 1.5, 0.06, [0, 2.05, 0], 0, color, 0.018);
  g.add(b.build(propMats(engine)));
  const draw = (x, w, h) => {
    x.fillStyle = color;
    x.fillRect(0, 0, w, h);
    x.fillStyle = INK.sun;
    x.fillRect(0, h - 0.07, w, 0.07);
    drawIcon(x, icon, w / 2, 0.53, 0.86, INK.foam);
    text(x, name, w / 2, 1.18, 0.3, INK.foam, { max: w - 0.1 });
  };
  const f = board(1.0, 1.46, draw);
  f.position.set(0, 2.05, 0.032);
  const k = board(1.0, 1.46, draw);
  k.position.set(0, 2.05, -0.032);
  k.rotation.y = Math.PI;
  g.add(f, k);
  g.position.y = y;
  return g;
}

// שלט יציאה למפה
export function mapPost(engine) {
  return stationSign(engine, { icon: 'map', name: 'מפת האי', color: INK.signal });
}

// טבעת זוהרת על הקרקע ליד תחנה פעילה
export function groundRing(r = 1.25, color = '#ffc64d') {
  const g = new THREE.RingGeometry(r * 0.86, r, 48, 1);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.2), transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
  const me = new THREE.Mesh(g, m);
  me.renderOrder = 6;
  return me;
}

export function bench(b, p, ry = 0, color = '#8a5f3c') {
  b.at(p, ry);
  for (let i = 0; i < 4; i++) b.box('wood', 1.7, 0.035, 0.09, [0, 0.45, -0.16 + i * 0.11], 0, color, 0.008);
  for (let i = 0; i < 3; i++) b.box('wood', 1.7, 0.09, 0.03, [0, 0.6 + i * 0.125, -0.23 - i * 0.025], [-0.18, 0, 0], color, 0.008);
  for (const s of [-0.68, 0.68]) {
    b.tube('metal', [[s, 0, 0.17], [s, 0.42, 0.18], [s, 0.42, -0.2], [s, 0.95, -0.33]], 0.02, '#23282b', 8);
    b.tube('metal', [[s, 0.42, -0.2], [s, 0, -0.27]], 0.02, '#23282b', 8);
  }
  b.at([0, 0, 0]);
}

export function lampPost(b, p, ry = 0, h = 4.6) {
  b.at(p, ry);
  b.cyl('metal', 0.075, 0.05, h, [0, h / 2, 0], 0, '#2b3134', 12);
  b.cyl('metal', 0.14, 0.12, 0.3, [0, 0.15, 0], 0, '#2b3134', 14);
  b.tube('metal', [[0, h - 0.05, 0], [0, h + 0.18, 0.16], [0, h + 0.22, 0.62]], 0.03, '#2b3134', 8);
  b.box('metal', 0.22, 0.07, 0.5, [0, h + 0.22, 0.82], 0, '#2b3134', 0.02);
  b.box('lamp', 0.17, 0.012, 0.42, [0, h + 0.182, 0.82], 0, null, 0.002);
  b.at([0, 0, 0]);
}

export function rope(b, a, c, sag = 0.18, r = 0.014, color = '#c9b78e') {
  const pts = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    pts.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (c[2] - a[2]) * t]);
  }
  b.tube('matte', pts, r, color, 6);
}

// דגל עם תנועת בד ברוח
export function flag(w, h, draw) {
  const me = board(w, h, draw, { px: 128, rough: 0.85, double: true });
  me.geometry = new THREE.PlaneGeometry(w, h, 14, 4);
  me.geometry.translate(w / 2, 0, 0);
  me.material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uAtmT;')
      .replace('#include <beginnormal_vertex>', `float fk = position.x / ${w.toFixed(2)}; float fp = position.x * ${(5.2 / w).toFixed(2)} - uAtmT.x * 6.2 + modelMatrix[3].x; vec3 objectNormal = normalize( vec3( - cos( fp ) * 0.55 * fk, 0.0, 1.0 ) );`)
      .replace('#include <begin_vertex>', `vec3 transformed = position; transformed.z += sin( fp ) * ${(w * 0.085).toFixed(3)} * fk; transformed.y -= fk * fk * ${(h * 0.12).toFixed(3)};`);
  };
  me.material.customProgramCacheKey = () => `flag${w}${h}`;
  me.castShadow = false;
  return me;
}
