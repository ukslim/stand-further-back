import { MOON_RATIO, clamp, smooth } from './optics';
import { BOX_GAP, BOX_H } from './scenes/rule';
import { TREE_H } from './scenes/moon';
import { MOUNTAIN_AWAY, MOUNTAIN_H, VILLAGE_H } from './scenes/village';
import { BEACH, spots } from './scenes/beach';
import { HUTS, HUT_STEP, HUT_X, HUT_Z0 } from './scenes/jaws';

export interface Theme { bg: string; ink: string; accent: string; second: string }
export interface DiagramState { d: number; f: number; /** 0..1 draw-on progress */ b: number }
type G = CanvasRenderingContext2D;

export interface Diagram {
  draw(g: G, w: number, h: number, s: DiagramState, t: Theme): void;
  /** px → camera distance, so the camera can be dragged in the diagram itself */
  toDistance(x: number, w: number): number;
}

const FONT = '500 13px "Barlow Semi Condensed"';

function line(g: G, x0: number, y0: number, x1: number, y1: number, b = 1) {
  if (b <= 0) return;
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x0 + (x1 - x0) * b, y0 + (y1 - y0) * b);
  g.stroke();
}
function label(g: G, s: string, x: number, y: number, align: CanvasTextAlign = 'center', alpha = 1) {
  g.save();
  g.globalAlpha *= alpha;
  g.font = FONT;
  g.textAlign = align;
  g.fillText(s, x, y);
  g.restore();
}
/** Side-on camera; the lens points right. */
function camera(g: G, x: number, y: number, t: Theme, f: number) {
  const len = 5 + clamp(Math.log(f / 16) * 3.2, 0, 15);
  g.save();
  g.translate(x - len, y);
  g.fillStyle = t.ink;
  g.beginPath();
  g.roundRect(-15, -7, 16, 14, 2.5);
  g.roundRect(-10, -10.5, 7, 5, 1.5);
  g.fill();
  g.fillRect(0, -4.5, len, 9);
  g.fillStyle = t.accent;
  g.fillRect(len - 2.5, -4.5, 2.5, 9);
  g.restore();
}
function wedge(g: G, x: number, y: number, half: number, len: number, t: Theme, a: number) {
  g.save();
  g.globalAlpha = a;
  g.fillStyle = t.accent;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + len, y - half * len);
  g.lineTo(x + len, y + half * len);
  g.fill();
  g.restore();
}
/** Dimension line with the distance written on it. */
function span(g: G, x0: number, x1: number, y: number, text: string, b: number, t: Theme) {
  if (b <= 0) return;
  g.save();
  g.globalAlpha = b;
  g.strokeStyle = g.fillStyle = t.ink;
  g.lineWidth = 1;
  g.font = FONT;
  const tw = g.measureText(text).width, mid = (x0 + x1) / 2;
  if (x1 - x0 > tw + 26) {
    line(g, x0, y, mid - tw / 2 - 6, y);
    line(g, mid + tw / 2 + 6, y, x1, y);
    label(g, text, mid, y + 4);
  } else line(g, x0, y, x1, y);
  line(g, x0, y - 4, x0, y + 4);
  line(g, x1, y - 4, x1, y + 4);
  g.restore();
}
const km = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);

/* ---------- phone boxes, side on ---------- */
const rule: Diagram = {
  toDistance: (x, w) => { const s = (w - 60) / 168; return 38 + 118 * s - x === 0 ? 1 : (38 + 118 * s - x) / s; },
  draw(g, w, h, { d, f, b }, t) {
    const s = (w - 60) / 168, X = (z: number) => 38 + (118 + z) * s;
    const gy = h - 34, sy = Math.min(17, (gy - 24) / BOX_H), cx = X(-d), ey = gy - 1.6 * sy;
    const n = X(0), r = X(BOX_GAP);
    g.save();
    g.beginPath(); g.rect(0, 0, w, gy + 1); g.clip();
    wedge(g, cx, ey, ((12 / f) * sy) / s, w, t, 0.13 * smooth(0.3, 0.8, b));
    g.restore();
    g.strokeStyle = t.ink; g.lineWidth = 1.5;
    line(g, 0, gy, w, gy, smooth(0, 0.35, b));
    for (const [x, col, k] of [[r, t.second, 0.35], [n, t.accent, 0.2]] as [number, string, number][]) {
      const bh = BOX_H * sy * smooth(k, k + 0.35, b);
      g.strokeStyle = col; g.globalAlpha = 0.9; g.lineWidth = 1.5;
      const q = smooth(0.5, 1, b);
      line(g, cx, ey, x, gy - BOX_H * sy, q);
      line(g, cx, ey, x, gy, q);
      g.globalAlpha = 1; g.fillStyle = col;
      g.beginPath(); g.roundRect(x, gy - bh, 10, bh, [3, 3, 0, 0]); g.fill();
      g.fillStyle = t.bg;
      if (bh > 20) g.fillRect(x + 2.5, gy - bh + 7, 5, bh - 15);
    }
    camera(g, cx, ey, t, f);
    const u = smooth(0.7, 1, b);
    span(g, cx, n, h - 14, km(d), u, t);
    span(g, n + 2, r, h - 14, `${BOX_GAP} m`, u, t);
  },
};

/* ---------- moon's cone, side on ---------- */
const MOON_D = 3000;
const moon: Diagram = {
  toDistance: (x, w) => ((w * 0.76 - x) / (w * 0.76 - 40)) * MOON_D,
  draw(g, w, h, { d, f, b }, t) {
    const tx = w * 0.76, s = (tx - 40) / MOON_D, gy = h - 34;
    const edge = w - 50, far = (edge - tx) / s;
    const sy = Math.min(3.2, (gy - 20) / ((MOON_D + far) / MOON_RATIO)) * 1.0;
    const cx = tx - d * s, top = ((d + far) / MOON_RATIO) * sy, q = smooth(0.35, 0.95, b);
    // everything inside this sliver is hidden behind the moon's half degree
    g.save();
    g.globalAlpha = 0.2 * q; g.fillStyle = t.accent;
    g.beginPath(); g.moveTo(cx, gy); g.lineTo(edge, gy - top); g.lineTo(edge, gy); g.fill();
    g.restore();
    g.strokeStyle = t.accent; g.lineWidth = 1.5;
    line(g, cx, gy, edge, gy - top, q);
    g.fillStyle = t.accent; g.globalAlpha = smooth(0.6, 1, b);
    g.beginPath(); g.arc(edge, gy - top / 2, Math.max(2, top / 2), 0, 7); g.fill();
    g.globalAlpha = 1;
    g.strokeStyle = t.ink; g.lineWidth = 1.5;
    line(g, 0, gy, w, gy, smooth(0, 0.35, b));
    // tree
    const th = TREE_H * sy * smooth(0.2, 0.5, b);
    g.lineWidth = 2; g.strokeStyle = t.second; g.lineCap = 'round';
    const twig = (x: number, y: number, a: number, l: number, n: number) => {
      const x1 = x + Math.sin(a) * l, y1 = y - Math.cos(a) * l;
      g.lineWidth = Math.max(0.8, n * 0.55);
      line(g, x, y, x1, y1);
      if (n > 1) for (const k of [-0.62, 0, 0.55]) twig(x1, y1, a + k, l * 0.68, n - 1);
    };
    twig(tx, gy, 0, th * 0.4, 4);
    g.lineCap = 'butt';
    // height of the moon's cone where it passes the tree
    const ch = (d / MOON_RATIO) * sy, u = smooth(0.7, 1, b);
    g.save();
    g.globalAlpha = u; g.strokeStyle = t.accent; g.lineWidth = 2;
    const bx = tx + th * 0.5 + 10;
    if (d > 150) { line(g, bx, gy - 1, bx, gy - ch); line(g, bx - 4, gy - ch, bx + 4, gy - ch);
    g.fillStyle = t.ink;
    label(g, `${(d / MOON_RATIO).toFixed(1)} m`, bx, gy - ch - 8); }
    g.restore();
    g.fillStyle = t.ink;
    label(g, 'half a degree', cx + (tx - cx) * 0.45, gy - ch * 0.45 - 12, 'center', d > 900 && w > 420 ? u : 0);
    label(g, w < 480 ? 'moon →' : 'moon, 384,400 km →', w - 4, h - 10, 'right', u * 0.85);
    camera(g, cx, gy - 8, t, f);
    span(g, cx, tx, h - 14, km(d), u, t);
  },
};

/* ---------- village and mountain, side on ---------- */
const MD = 5200; // m, furthest camera position drawn
const mountain: Diagram = {
  toDistance: (x, w) => { const s = (w - 44) / (MD + MOUNTAIN_AWAY + 1700); return MD - (x - 40) / s; },
  draw(g, w, h, { d, f, b }, t) {
    const s = (w - 44) / (MD + MOUNTAIN_AWAY + 1700), X = (z: number) => 40 + (MD + z) * s;
    const gy = h - 34, sy = (gy - 14) / MOUNTAIN_H, cx = X(-d), vx = X(0), mx = X(MOUNTAIN_AWAY);
    const q = smooth(0.45, 1, b), m = smooth(0.1, 0.5, b);
    const prof: [number, number][] = [[-5200, 0], [-4300, 0.12], [-3300, 0.17], [-2500, 0.4], [-1900, 0.5], [-1300, 0.68], [-800, 0.72], [-350, 0.93], [0, 1], [300, 0.9], [800, 0.72], [1700, 0.6]];
    const path = () => {
      g.beginPath(); g.moveTo(X(MOUNTAIN_AWAY - 5200), gy);
      for (const [x, y] of prof) g.lineTo(X(MOUNTAIN_AWAY + x), gy - y * MOUNTAIN_H * sy * m);
      g.lineTo(w, gy); g.fill();
    };
    g.fillStyle = t.second; g.globalAlpha = 0.45; path(); g.globalAlpha = 1;
    // the slice of mountain no taller than the village appears
    const cover = (VILLAGE_H / d) * (d + MOUNTAIN_AWAY) * sy;
    g.save();
    path(); g.beginPath(); g.moveTo(cx, gy); g.lineTo(mx, gy - cover); g.lineTo(w, gy - cover); g.lineTo(w, gy); g.closePath(); g.clip();
    g.fillStyle = t.accent; g.globalAlpha = 0.55 * q; path();
    g.restore();
    g.save();
    g.beginPath(); g.rect(0, 0, w, h); g.clip();
    g.lineWidth = 1.5;
    g.strokeStyle = t.second; line(g, cx, gy, mx, gy - MOUNTAIN_H * sy, q);
    g.strokeStyle = t.accent; line(g, cx, gy, mx, gy - cover, q);
    g.restore();
    g.strokeStyle = t.ink; line(g, 0, gy, w, gy, smooth(0, 0.35, b));
    g.fillStyle = t.accent;
    const vh = Math.max(4, VILLAGE_H * sy) * m;
    g.fillRect(vx - 1, gy - vh - 3, 3, vh + 3); g.fillRect(vx + 2, gy - vh, 6, vh);
    g.fillStyle = t.ink;
    const u = smooth(0.7, 1, b);
    if (cover < MOUNTAIN_H * sy * 0.62) label(g, 'as tall as the village looks', X(MOUNTAIN_AWAY - 5600), gy - cover * 0.72 - 9, 'right', u);
    camera(g, cx, gy - 8, t, f);
    span(g, cx, vx, h - 14, km(d), u, t);
    span(g, vx + 3, mx, h - 14, '17.3 km to the summit', u, t);
  },
};

/* ---------- beach from above ---------- */
const BD = 170, BL = 200;
const beach: Diagram = {
  toDistance: (x, w) => BD - (x - 34) / ((w - 34) / (BD + BL)),
  draw(g, w, h, { d, f, b }, t) {
    const s = (w - 34) / (BD + BL), X = (z: number) => 34 + (BD - z) * s;
    const top = 6, bot = h - 26, ys = (bot - top) / 76, Y = (x: number) => top + (x + 38) * ys;
    const cx = X(d), cy = Y(0), half = 18 / f;
    g.save();
    g.beginPath(); g.roundRect(0, top, w, bot - top, 6); g.clip();
    g.fillStyle = t.ink; g.globalAlpha = 0.06 * smooth(0, 0.3, b); g.fillRect(0, top, w, bot - top);
    g.fillStyle = t.second; g.globalAlpha = 0.45 * smooth(0, 0.3, b); g.fillRect(0, top, w, Y(-24) - top);
    g.globalAlpha = 1;
    wedge(g, cx, cy, (half * ys) / s, w, t, 0.2 * smooth(0.4, 0.9, b));
    for (let i = 0; i < spots.length; i++) {
      const p = spots[i];
      if (p.z < -BL - 5) continue;
      const k = smooth(0, 0.12, b * 1.12 - ((BEACH.z1 - p.z) / (BL + 10)));
      if (!k) continue;
      const seen = Math.abs(p.x) < (d - p.z) * half + 0.8 && p.z < d;
      g.globalAlpha = seen ? 1 : 0.4;
      g.fillStyle = seen ? t.accent : t.ink;
      g.beginPath(); g.arc(X(p.z), Y(p.x), (i ? (seen ? 2.6 : 2) : 5) * k, 0, 7); g.fill();
      if (!i) { g.globalAlpha = 1; g.strokeStyle = t.bg; g.lineWidth = 1.5; g.stroke(); }
    }
    g.restore();
    camera(g, cx, cy, t, f);
    g.fillStyle = t.ink;
    const u = smooth(0.7, 1, b);
    label(g, 'sea', 8, Y(-24) - 3, 'left', u);
    span(g, cx, X(0), h - 10, km(d), u, t);
    label(g, 'in the picture', w, h - 6, 'right', u);
    g.fillStyle = t.accent; g.globalAlpha = u; g.beginPath(); g.arc(w - 82, h - 10, 3.5, 0, 7); g.fill(); g.globalAlpha = 1;
  },
};

/* ---------- the chief from above ---------- */
const SD = 14.5, SL = 60;
const shark: Diagram = {
  toDistance: (x, w) => SD - (x - 34) / ((w - 34) / (SD + SL)),
  draw(g, w, h, { d, f, b }, t) {
    const s = (w - 34) / (SD + SL), X = (z: number) => 34 + (SD - z) * s;
    const top = 4, bot = h - 26, cy = (top + bot) / 2, ys = Math.min(s, (bot - top) / 13), cx = X(d), half = 18 / f;
    g.save();
    g.beginPath(); g.rect(0, top, w, bot - top); g.clip();
    g.fillStyle = t.ink; g.globalAlpha = 0.12 * smooth(0, 0.4, b);
    g.fillRect(X(-2.5), cy - 1.15 * ys, (w - X(-2.5)) * smooth(0, 0.5, b), 2.3 * ys);
    for (let i = 0; i < HUTS; i++) for (const k of [-1, 1]) {
      const z = HUT_Z0 - i * HUT_STEP, seen = HUT_X - 1.05 < (d - z) * half, p = smooth(0, 0.15, b * 1.15 - i / HUTS);
      g.globalAlpha = (seen ? 0.95 : 0.35) * p; g.fillStyle = seen ? t.second : t.ink;
      g.beginPath(); g.roundRect(X(z) - 1.1 * s, cy + k * HUT_X * ys - 1.05 * ys, 2.2 * s, 2.1 * ys, 2); g.fill();
    }
    g.globalAlpha = 1;
    wedge(g, cx, cy, (half * ys) / s, w, t, 0.28 * smooth(0.4, 0.9, b));
    // the slice of the world at his distance never changes width
    const hw = d * half * ys;
    g.strokeStyle = t.accent; g.lineWidth = 2; g.globalAlpha = smooth(0.6, 1, b);
    line(g, X(0), cy - hw, X(0), cy + hw); line(g, X(0) - 4, cy - hw, X(0) + 4, cy - hw); line(g, X(0) - 4, cy + hw, X(0) + 4, cy + hw);
    g.restore();
    g.fillStyle = t.accent; g.beginPath(); g.arc(X(0) + 1, cy, 4.5, 0, 7); g.fill();
    camera(g, cx, cy, t, f);
    g.fillStyle = t.ink;
    const u = smooth(0.7, 1, b);
    span(g, cx, X(0), h - 10, `${d.toFixed(1)} m`, u, t);
    label(g, 'everything the lens takes in', w, h - 6, 'right', u);
  },
};

export const diagrams = { rule, moon, mountain, beach, shark };
