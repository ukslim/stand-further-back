import '@fontsource-variable/bodoni-moda/opsz.css';
import '@fontsource-variable/bodoni-moda/opsz-italic.css';
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-400-italic.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-semi-condensed/latin-500.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';
import './style.css';
import * as THREE from 'three';
import { chapters, type WorldKey } from './chapters';
import { countOnce } from './analytics';
import { Dial } from './dial';
import { Iris } from './iris';
import { MOON_ANGLE, MOON_RATIO, clamp, fmtDist, fmtLens, fmtTimes, fovV, lerp, logLerp, smooth } from './optics';
import type { Shot, World } from './scenes/common';
import { TREE_H, makeMoonWorld, moonGap } from './scenes/moon';
import { makeRuleWorld } from './scenes/rule';
import { makeVillageWorld } from './scenes/village';
import { makeBeachWorld } from './scenes/beach';
import { makeJawsWorld } from './scenes/jaws';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- renderer ---------- */
const glCanvas = $<HTMLCanvasElement>('#gl');
let renderer: THREE.WebGLRenderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch (err) {
  root.classList.remove('js');
  $('#nogl').hidden = false;
  throw err;
}
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.setScissorTest(true);

const makers: Record<WorldKey, () => World> = {
  moon: () => makeMoonWorld(renderer), rule: makeRuleWorld, village: makeVillageWorld, beach: makeBeachWorld, jaws: makeJawsWorld,
};
const worlds: Partial<Record<WorldKey, World>> = {};
function world(k: WorldKey): World {
  if (!worlds[k]) {
    worlds[k] = makers[k]();
    renderer.compile(worlds[k]!.scene, worlds[k]!.camera);
  }
  return worlds[k]!;
}

/* ---------- story structure ---------- */
const sections = [...document.querySelectorAll<HTMLElement>('.chapter')];
const steps = sections.map((s) => [...s.querySelectorAll<HTMLElement>('.step')]);
const starts: number[] = [];
let total = 0;
steps.forEach((s, i) => {
  if (s.length !== chapters[i].keys.length) throw new Error(`Chapter ${chapters[i].id}: steps and keys differ`);
  starts.push(total);
  total += s.length;
  s.forEach((el) => {
    // Headlines rise word by word out of a mask.
    const h = el.querySelector('h1,h2');
    if (h) splitWords(h);
    [...el.children].forEach((c, j) => (c as HTMLElement).style.setProperty('--i', String(j)));
  });
});
function splitWords(h: Element) {
  let n = 0;
  const walk = (node: Node) => {
    if (node.nodeType !== 3) { [...node.childNodes].forEach(walk); return; }
    const frag = document.createDocumentFragment();
    node.textContent!.split(/([ \n]+)/).forEach((w) => {
      if (!w.trim()) return frag.append(w);
      const o = document.createElement('span'), i = document.createElement('span');
      o.className = 'w';
      i.textContent = w;
      i.style.setProperty('--w', String(n++));
      o.append(i);
      frag.append(o);
    });
    node.parentNode!.replaceChild(frag, node);
  };
  walk(h);
}

/* ---------- state ---------- */
let vw = 0, vh = 0, stepH = 1, slot = { x: 0, y: 0, w: 1, h: 1 };
let chapter = -1, step = -1, build = 0;
const cur = { d: 1400, f: 1560, full: 1 };
/** set while the visitor is holding the camera; cleared when the story moves on */
let manual: { d: number; f: number } | null = null;
let locked = true;
const moonAt = { x: 0, y: 0 }, moonTarget = { x: 0.0062, y: 0.004 };
let playing = 0, playFrom = 1.35, playTo = 12;

const lab = $('#lab'), scrim = $('#scrim'), readout = $('#readout'), lockEl = $('#lock'), slotEl = $('#slot');
const lockBox = lockEl.querySelector('input')!, lockText = lockEl.querySelector('span')!;
const marks = $<HTMLCanvasElement>('#marks'), mg = marks.getContext('2d')!;
const diagram = $<HTMLCanvasElement>('#diagram'), dg = diagram.getContext('2d')!;
const iris = new Iris($<HTMLCanvasElement>('#iris'));
const bar = $('#progress i');
const links = [...document.querySelectorAll<HTMLAnchorElement>('nav a')];

function layout(force = false) {
  const w = root.clientWidth, h = innerHeight;
  // Ignore the small height changes phones make as their toolbars slide away.
  const heightOnly = w === vw && Math.abs(h - vh) < 130 && matchMedia('(pointer: coarse)').matches;
  if (!force && heightOnly && vh) return;
  const at = scrollY / stepH;
  vw = w;
  vh = h;
  root.style.setProperty('--vh', `${h}px`);
  stepH = Math.max(520, h * 0.95);
  $('#track').style.height = `${stepH * (total - 1) + h}px`;
  if (Math.abs(scrollY / stepH - at) > 0.01) scrollTo(0, at * stepH);
  const dpr = Math.min(2, devicePixelRatio);
  renderer.setPixelRatio(quality * dpr);
  renderer.setSize(vw, vh, false);
  iris.resize(vw, vh);
  marks.width = vw * dpr;
  marks.height = vh * dpr;
  mg.setTransform(dpr, 0, 0, dpr, 0, 0);
  measureSlot();
}
let quality = 1;
function measureSlot() {
  // offset* ignores the slide-in transform, so the photo doesn't chase its own frame
  slot = { x: lab.offsetLeft + slotEl.offsetLeft, y: lab.offsetTop + slotEl.offsetTop, w: slotEl.offsetWidth, h: slotEl.offsetHeight };
  const dpr = Math.min(2, devicePixelRatio);
  diagram.width = diagram.clientWidth * dpr;
  diagram.height = diagram.clientHeight * dpr;
  dg.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/** Where the script wants the camera at story position p (in steps, local to the chapter). */
function scripted(c: number, p: number) {
  const { keys, lock } = chapters[c];
  const i = clamp(Math.floor(p), 0, keys.length - 1), j = Math.min(i + 1, keys.length - 1);
  const t = smooth(0.18, 0.82, p - i), a = keys[i], b = keys[j];
  const d = logLerp(a.d, b.d, t);
  return { d, f: lock ? d * lock : logLerp(a.f!, b.f!, t), full: lerp(a.full ? 1 : 0, b.full ? 1 : 0, t) };
}

function enter(c: number) {
  chapter = c;
  step = -1;
  build = 0;
  manual = null;
  playing = 0;
  const ch = chapters[c];
  world(ch.world);
  renderer.shadowMap.needsUpdate = true;
  Object.assign(cur, scripted(c, clamp(scrollY / stepH - starts[c], 0, ch.keys.length - 1)));
  sections.forEach((s, i) => { s.classList.toggle('on', i === c); s.inert = i !== c; });
  root.style.setProperty('--bg', ch.theme.bg);
  root.style.setProperty('--ink', ch.theme.ink);
  root.style.setProperty('--accent', ch.theme.accent);
  root.style.setProperty('--on-accent', ch.dark ? '#17121a' : '#fff');
  root.style.colorScheme = ch.dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')!.setAttribute('content', ch.theme.bg);
  lab.dataset.id = ch.id;
  lockEl.hidden = !ch.lock;
  locked = lockBox.checked = true;
  lockText.textContent = ch.lockLabel ?? '';
  diagram.setAttribute('aria-label', ch.diagramAlt ?? '');
  links.forEach((a) => (a.hash === `#${ch.id}` ? a.setAttribute('aria-current', 'step') : a.removeAttribute('aria-current')));
  measureSlot();
}

function setStep(s: number) {
  if (s === step) return;
  // Leave a hand-held camera alone until the reader scrolls on.
  if (step >= 0) manual = null;
  step = s;
  playing = 0;
  steps[chapter].forEach((el, i) => {
    el.dataset.at = i < s ? 'past' : i > s ? 'next' : 'now';
    el.inert = i !== s;
  });
  // Title cards don't count: reaching the second step means they stayed to read the chapter.
  const id = chapters[chapter].id;
  if (s > 0 && id !== 'hero') countOnce(`chapter-${id}`, `reached "${id}"`);
  if (chapter === chapters.length - 1 && s === steps[chapter].length - 1) countOnce('finished', 'reached the end');
  const full = !!chapters[chapter].keys[s].full;
  lab.classList.toggle('on', !full);
  // the last framed step of a chapter invites the visitor to take the controls
  const next = chapters[chapter].keys[s + 1];
  const handsOn = !full && (!next || !!next.full);
  lab.classList.toggle('hands-on', handsOn);
  steps[chapter][s].classList.toggle('hands-on', handsOn);
  lab.inert = full;
  $('#fork').classList.toggle('on', chapter === chapters.length - 1 && s === steps[chapter].length - 1);
  const studio = chapters[chapter].id === 'shot' && s === 1;
  lab.classList.toggle('studio', studio);
  slotEl.tabIndex = studio ? 0 : -1;
  if (studio) {
    slotEl.setAttribute('role', 'application');
    slotEl.setAttribute('aria-label', 'Viewfinder. Arrow keys move the moon.');
    manual = { d: cur.d, f: cur.f };
    Object.assign(manual, chapters[chapter].keys[1]);
  } else {
    slotEl.removeAttribute('role');
    slotEl.removeAttribute('aria-label');
  }
}

/* ---------- controls ---------- */
const grab = () => (manual ??= { d: cur.d, f: cur.f });
function setD(d: number) {
  const ch = chapters[chapter], m = grab();
  playing = 0;
  m.d = clamp(d, ...ch.d);
  if (ch.lock && locked) m.f = m.d * ch.lock;
}
function setF(f: number) {
  const ch = chapters[chapter], m = grab();
  playing = 0;
  m.f = clamp(f, ...ch.f);
  if (ch.lock && locked) {
    m.d = clamp(m.f / ch.lock, ...ch.d);
    m.f = m.d * ch.lock;
  }
}
const dialD = new Dial($('#dial-d'), 'Distance', fmtDist, [1, 1.5, 2, 3, 4, 6, 8, 12, 20, 30, 50, 80, 120, 200, 300, 500, 800, 1200, 2000, 3000, 5000], setD);
const dialF = new Dial($('#dial-f'), 'Lens', fmtLens, [16, 20, 24, 35, 50, 85, 135, 200, 300, 400, 600, 800, 1200, 2000], setF);
lockBox.addEventListener('change', () => { locked = lockBox.checked; if (locked) setD(cur.d); });

let dragD = false;
diagram.addEventListener('pointerdown', (e) => { dragD = true; diagram.setPointerCapture(e.pointerId); pull(e); });
diagram.addEventListener('pointermove', (e) => dragD && pull(e));
for (const t of ['pointerup', 'pointercancel']) diagram.addEventListener(t, () => (dragD = false));
function pull(e: PointerEvent) {
  const r = diagram.getBoundingClientRect(), dia = chapters[chapter].diagram;
  if (dia) setD(Math.max(chapters[chapter].d[0], dia.toDistance(e.clientX - r.left, r.width)));
}

$('#play').addEventListener('click', () => {
  playFrom = cur.d;
  playTo = cur.d > 4 ? 1.35 : 12;
  grab();
  playing = performance.now();
});

/* ---------- finale: moving the moon ---------- */
const radPerPx = () => (2 * Math.tan(fovV(cur.f, 1.5) / 2)) / slot.h;
function moveMoon(dx: number, dy: number) {
  const lim = Math.max(3 * MOON_ANGLE, 0.45 * fovV(cur.f, 1.5));
  moonTarget.x = clamp(moonTarget.x + dx, -lim * 1.4, lim * 1.4);
  moonTarget.y = clamp(moonTarget.y + dy, -Math.min(lim, 9 / cur.d + MOON_ANGLE * 0.6), lim);
}
let dragM: { x: number; y: number } | null = null;
slotEl.addEventListener('pointerdown', (e) => {
  if (!lab.classList.contains('studio')) return;
  dragM = { x: e.clientX, y: e.clientY };
  slotEl.setPointerCapture(e.pointerId);
});
slotEl.addEventListener('pointermove', (e) => {
  if (!dragM) return;
  moveMoon((e.clientX - dragM.x) * radPerPx(), -(e.clientY - dragM.y) * radPerPx());
  dragM = { x: e.clientX, y: e.clientY };
});
for (const t of ['pointerup', 'pointercancel']) slotEl.addEventListener(t, () => (dragM = null));
slotEl.addEventListener('keydown', (e) => {
  if (!lab.classList.contains('studio')) return;
  const k = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, number[]>)[e.key];
  if (!k) return;
  e.preventDefault();
  e.stopPropagation();
  moveMoon(k[0] * radPerPx() * 8, k[1] * radPerPx() * 8);
});

const verdict = $('#verdict');
let verdictAt = 0;
function judge(now: number) {
  if (now - verdictAt < 250) return;
  verdictAt = now;
  const r = cur.d / MOON_RATIO / TREE_H;
  const inFrame = (TREE_H * cur.f) / cur.d / 24;
  // Step left and the nearby tree slides right against the sky, leaving the moon on its left.
  const off = moonGap(cur.d) + moonAt.x * cur.d, side = Math.abs(off), dir = off > 0 ? 'right' : 'left';
  let s: string;
  if (inFrame > 1.02) s = 'The tree has burst out of the frame. Zoom out, or walk back.';
  else if (r < 0.3) s = 'A perfectly ordinary moon. Nobody will accuse you of anything. Walk back.';
  else if (r < 0.85) s = 'It’s getting interesting. Keep walking.';
  else if (inFrame < 0.2) s = r < 1.2 ? 'Good spot: moon and tree match. Now zoom in.' : 'You’re in the right place. Now reach for a longer lens.';
  else if (r < 1.25) s = 'Moon and tree match. A lovely shot, and just about believable.';
  else if (r < 1.9) s = 'That’s a big moon. Expect comments.';
  else s = 'Enormous, and entirely real. They’ll never believe you.';
  const steps = side < 0.3 ? '' : ` You’ve sidestepped ${side < 10 ? side.toFixed(1) : Math.round(side)} m to the ${dir}.`;
  if (verdict.textContent !== s + steps) verdict.textContent = s + steps;
}

/* ---------- finale: the print ---------- */
const dlg = $<HTMLDialogElement>('#print'), photo = $<HTMLCanvasElement>('#photo'), reply = $('#reply');
let wantPhoto = false;
$('#shutter').addEventListener('click', () => { wantPhoto = true; countOnce('photo', 'took a photo'); });
$('#again').addEventListener('click', () => dlg.close());
dlg.addEventListener('click', (e) => e.target === dlg && dlg.close());
function develop() {
  const k = renderer.getPixelRatio();
  photo.width = Math.round(slot.w * k);
  photo.height = Math.round(slot.h * k);
  photo.getContext('2d')!.drawImage(glCanvas, slot.x * k, slot.y * k, slot.w * k, slot.h * k, 0, 0, photo.width, photo.height);
  const r = cur.d / MOON_RATIO / TREE_H, dist = fmtDist(cur.d).replace(/\.?0+(?= )/, (z) => (z[0] === '.' || fmtDist(cur.d).includes('.') ? '' : z)), lens = fmtLens(cur.f);
  dlg.querySelector('figcaption')!.textContent = `${dist}, ${lens}`;
  reply.textContent = r < 0.3
    ? `On a moon that small? I was ${dist} from the tree with a ${lens} lens. If I’d wanted a giant one I’d have stood further back.`
    : `No, I just stood ${dist} away with a ${lens} lens. From there the moon looks ${r > 1.04 ? `${fmtTimes(r)} as tall as` : r > 0.96 ? 'exactly as tall as' : 'nearly as tall as'} a 10 m tree. The moon is always half a degree wide. It’s the tree that shrinks when you walk away.`;
  $('#copy').textContent = 'Copy your reply';
  dlg.showModal();
}
$('#save').addEventListener('click', () => {
  // White border and caption, like a print.
  const b = Math.round(photo.width * 0.035), c = document.createElement('canvas');
  c.width = photo.width + b * 2;
  c.height = photo.height + b * 4;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fbf8f1';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(photo, b, b);
  g.fillStyle = '#22202a';
  g.font = `italic 500 ${Math.round(b * 1.05)}px "Bodoni Moda Variable"`;
  g.fillText('Stand further back', b, c.height - b * 1.15);
  g.font = `500 ${Math.round(b * 0.8)}px "Barlow Semi Condensed"`;
  g.textAlign = 'right';
  g.fillText(dlg.querySelector('figcaption')!.textContent!, c.width - b, c.height - b * 1.15);
  c.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'stand-further-back.jpg';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }, 'image/jpeg', 0.93);
});
$('#copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(reply.textContent!);
    $('#copy').textContent = 'Copied';
  } catch {
    getSelection()?.selectAllChildren(reply);
    $('#copy').textContent = 'Selected, now copy';
  }
});

/* ---------- navigation ---------- */
const menu = $<HTMLButtonElement>('#menu');
const setMenu = (open: boolean) => { menu.setAttribute('aria-expanded', String(open)); $('nav').classList.toggle('open', open); };
menu.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') !== 'true'));
document.addEventListener('pointerdown', (e) => { if (!(e.target as Element).closest('header')) setMenu(false); });
addEventListener('scroll', () => setMenu(false), { passive: true });
const reader = () => Math.round(scrollY / stepH);
function go(i: number, smoothly = false) {
  scrollTo({ top: clamp(i, 0, total - 1) * stepH, behavior: smoothly && !calm.matches ? 'smooth' : 'instant' });
}
function goHash(hash: string) {
  const c = chapters.findIndex((x) => `#${x.id}` === hash);
  if (c >= 0) go(starts[c]);
}
document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
  if (!a) return;
  e.preventDefault();
  history.replaceState(null, '', a.hash);
  goHash(a.hash);
});
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') setMenu(false);
  if (dlg.open || e.metaKey || e.ctrlKey || e.altKey) return;
  const n = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[e.key];
  if (!n) return;
  e.preventDefault();
  go(reader() + n, true);
});

/* ---------- scroll hint ---------- */
const cue = $<HTMLButtonElement>('#cue'), cueText = cue.querySelector('span')!;
const HINT_AFTER = 10_000, INSIST_AFTER = 20_000;
let busyAt = performance.now();
const busy = () => { busyAt = performance.now(); };
addEventListener('scroll', busy, { passive: true });
addEventListener('keydown', busy);
document.addEventListener('visibilitychange', busy);
// Using a control counts as being busy. Wandering or clicking elsewhere is what lost people do, so it doesn't.
let usingControl = false;
addEventListener('pointerdown', (e) => {
  usingControl = !!(e.target as Element).closest('.dial, #diagram, #lock, .studio #slot, .btn, header, dialog');
  if (usingControl) busy();
});
addEventListener('pointermove', () => usingControl && busy());
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => (usingControl = false));
cue.addEventListener('click', () => { busy(); go(reader() + 1, true); });

function hint(now: number, pos: number) {
  if (playing || dlg.open || iris.open < 1) busy();
  const idle = now - busyAt, more = Math.round(pos) < total - 1;
  const loud = more && idle > INSIST_AFTER, idling = more && idle > HINT_AFTER;
  cue.classList.toggle('on', idling || (pos < 0.3 && iris.open >= 1));
  cue.classList.toggle('idle', idling);
  cue.classList.toggle('loud', loud);
  cue.classList.toggle('framed', lab.classList.contains('on'));
  cue.classList.toggle('above', lab.classList.contains('hands-on'));
  // keep the wording steady while it fades out
  if (loud || cue.classList.contains('on')) {
    const text = loud ? 'Scroll down to continue' : 'Scroll';
    if (cueText.textContent !== text) cueText.textContent = text;
  }
}

/* ---------- measuring marks laid over the photograph ---------- */
const v3 = new THREE.Vector3();
function drawMarks(w: World, r: typeof slot, p: number) {
  mg.clearRect(0, 0, vw, vh);
  const ch = chapters[chapter], show = 1 - smooth(0, 0.35, cur.full);
  if (show <= 0) return;
  mg.save();
  mg.beginPath();
  mg.rect(r.x, r.y, r.w, r.h);
  mg.clip();
  mg.globalAlpha = show;
  // viewfinder corners
  mg.strokeStyle = 'rgba(255,255,255,.75)';
  mg.lineWidth = 1.5;
  const c = 16, q = 12;
  for (const sx of [0, 1]) for (const sy of [0, 1]) {
    const x = r.x + (sx ? r.w - q : q), y = r.y + (sy ? r.h - q : q);
    mg.beginPath();
    mg.moveTo(x + (sx ? -c : c), y);
    mg.lineTo(x, y);
    mg.lineTo(x, y + (sy ? -c : c));
    mg.stroke();
  }
  const px = (v: THREE.Vector3) => { v3.copy(v).project(w.camera); return [r.x + (v3.x * 0.5 + 0.5) * r.w, r.y + (0.5 - v3.y * 0.5) * r.h]; };
  mg.font = '600 14px "Barlow Semi Condensed"';
  const u = smooth(0.55, 1, build) * show;
  for (const k of ch.marks ?? []) {
    const m = w.measures[k.m], [x0, y0] = px(m.bottom), [, y1] = px(m.top), len = y0 - y1;
    if (len < 3) continue;
    // sit clear of the object: half its width, roughly, plus a gap
    const off = { near: 0.24, far: 0.24, tree: 0.62, moon: 0.55, village: 1.15, mountain: 0.35, man: 0.62 }[k.m] ?? 0.5;
    const x = clamp(x0 + k.side * (len * off + (k.m === 'mountain' ? 74 : 14)), r.x + 26, r.x + r.w - 26), mid = (y0 + y1) / 2, half = (len / 2) * u;
    mg.globalAlpha = u;
    const col = k.second ? ch.theme.second : ch.theme.accent;
    for (const [style, lw] of [['rgba(10,10,20,.35)', 5], ['#fff', 2]] as const) {
      mg.strokeStyle = style;
      mg.lineWidth = lw;
      mg.beginPath();
      mg.moveTo(x, mid - half); mg.lineTo(x, mid + half);
      mg.moveTo(x - 5, mid - half); mg.lineTo(x + 5, mid - half);
      mg.moveTo(x - 5, mid + half); mg.lineTo(x + 5, mid + half);
      mg.stroke();
    }
    const tw = mg.measureText(k.text).width + 14, right = k.side > 0;
    const tx = clamp(right ? x + 9 : x - 9 - tw, r.x + 6, r.x + r.w - tw - 6), ty = clamp(mid, r.y + 20, r.y + r.h - 20);
    mg.fillStyle = col;
    mg.beginPath();
    mg.roundRect(tx, ty - 11, tw, 22, 11);
    mg.fill();
    mg.fillStyle = ch.dark ? '#14131c' : '#fff';
    mg.textBaseline = 'middle';
    mg.fillText(k.text, tx + 7, ty + 0.5);
  }
  // dashed crop: what the longer lens is about to take
  const key = ch.keys[clamp(Math.round(p), 0, ch.keys.length - 1)];
  const cropKey = key.crop ? key : ch.keys[Math.max(0, Math.floor(p))];
  if (cropKey.crop && cur.f < cropKey.crop * 0.98 && !manual && cur.f > 20) {
    const k = cur.f / cropKey.crop;
    // the subject is pinned in the frame, so the crop shrinks around it
    const s = subjectNdc(ch.world);
    const cx = r.x + ((s[0] - s[0] * k) * 0.5 + 0.5) * r.w, cy = r.y + (0.5 - (s[1] - s[1] * k) * 0.5) * r.h;
    mg.globalAlpha = show * smooth(0.6, 1, build) * (1 - smooth(0.03, 0.3, Math.abs(cur.d / cropKey.d - 1)));
    mg.strokeStyle = '#fff';
    mg.lineWidth = 2;
    mg.setLineDash([7, 5]);
    mg.strokeRect(cx - (r.w * k) / 2 - 2, cy - (r.h * k) / 2 - 2, r.w * k + 4, r.h * k + 4);
    mg.setLineDash([]);
  }
  mg.restore();
}
const subjectNdc = (k: WorldKey): [number, number] => (k === 'rule' ? [0, -0.08] : [0, -0.22]);

/* ---------- frame loop ---------- */
let last = performance.now(), closing = false, slow = 0;
const shot: Shot = { d: 1, f: 1, full: 1, aspect: 1, t: 0, moonX: 0, moonY: 0 };
let lastRead = '';

function frame(now: number) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000, dt = Math.min(0.05, raw);
  last = now;

  const pos = clamp(scrollY / stepH, 0, total - 1), idx = Math.round(pos);
  let want = starts.length - 1;
  while (starts[want] > idx) want--;
  bar.style.transform = `scaleX(${pos / (total - 1)})`;
  hint(now, pos);

  // The iris shuts, the scene is changed in the dark, and it opens again.
  if (want !== chapter) closing = true;
  if (closing) {
    iris.open = Math.max(0, iris.open - dt / (calm.matches ? 0.01 : 0.36));
    if (iris.open === 0) {
      enter(want);
      closing = false;
    }
  } else if (iris.open < 1) iris.open = Math.min(1, iris.open + dt / (calm.matches ? 0.01 : 0.8));
  const eased = iris.open;
  iris.open = eased < 1 ? eased * eased * (3 - 2 * eased) : 1;
  iris.draw();
  iris.open = eased;
  if (chapter < 0) return;

  const ch = chapters[chapter], p = clamp(pos - starts[chapter], 0, ch.keys.length - 1);
  if (!closing) setStep(clamp(Math.round(p), 0, ch.keys.length - 1));

  if (playing) {
    const u = clamp((now - playing) / 3200, 0, 1), e = u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2;
    manual = { d: logLerp(playFrom, playTo, e), f: 0 };
    manual.f = manual.d * ch.lock!;
    if (u === 1) playing = 0;
  }
  const to = scripted(chapter, p), studio = ch.id === 'shot' && step === 1;
  if (manual) { to.d = manual.d; to.f = manual.f; }
  // hold the pose while the blades shut, even if the reader has jumped far away
  if (closing) Object.assign(to, cur);
  const k = calm.matches ? 1 : 1 - Math.exp(-dt * (manual ? 16 : 7));
  cur.d = logLerp(cur.d, to.d, k);
  cur.f = ch.lock && locked ? cur.d * ch.lock : logLerp(cur.f, to.f, k);
  cur.full = Math.abs(to.full - cur.full) < 0.0005 ? to.full : lerp(cur.full, to.full, calm.matches ? 1 : 1 - Math.exp(-dt * 7));
  const mx = closing ? moonAt.x : studio ? moonTarget.x : 0, my = closing ? moonAt.y : studio ? moonTarget.y : 0;
  moonAt.x = lerp(moonAt.x, mx, k);
  moonAt.y = lerp(moonAt.y, my, k);
  if (cur.full < 0.4 && !closing) build = calm.matches ? 1 : Math.min(1, build + dt / 1.5);

  const F = cur.full, r = { x: lerp(slot.x, 0, F), y: lerp(slot.y, 0, F), w: lerp(slot.w, vw, F), h: lerp(slot.h, vh, F) };
  const w = world(ch.world);
  Object.assign(shot, { d: cur.d, f: cur.f, full: F, aspect: r.w / r.h, t: calm.matches ? 0 : now / 1000, moonX: moonAt.x, moonY: moonAt.y });
  w.update(shot);
  renderer.setScissor(0, 0, vw, vh);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  const y = vh - r.y - r.h;
  renderer.setViewport(r.x, y, r.w, r.h);
  renderer.setScissor(r.x, y, r.w, r.h);
  renderer.render(w.scene, w.camera);
  if (wantPhoto) { wantPhoto = false; develop(); }

  scrim.style.opacity = String(F);
  drawMarks(w, r, p);
  if (lab.classList.contains('on')) {
    const dw = diagram.clientWidth, dh = diagram.clientHeight;
    // the readout can wrap or fill in late, which resizes the diagram beneath it
    const dpr = Math.min(2, devicePixelRatio);
    if (diagram.width !== Math.floor(dw * dpr) || diagram.height !== Math.floor(dh * dpr)) measureSlot();
    dg.clearRect(0, 0, dw, dh);
    ch.diagram?.draw(dg, dw, dh, { d: cur.d, f: cur.f, b: build }, ch.theme);
    dialD.set(cur.d, ...ch.d, ch.theme.ink, ch.theme.accent);
    dialF.set(cur.f, ...ch.f, ch.theme.ink, ch.theme.accent);
    const text = ch.readout?.(cur.d, cur.f) ?? '';
    if (text !== lastRead) readout.innerHTML = lastRead = text;
    if (studio) judge(now);
  }

  // Drop resolution once if the machine is struggling.
  slow = raw > 0.03 && raw < 0.2 ? slow + 1 : Math.max(0, slow - 0.5);
  if (slow > 50 && quality > 0.6) { quality -= 0.2; slow = 0; layout(true); }
}

/* ---------- start ---------- */
addEventListener('resize', () => layout());
history.scrollRestoration = 'auto';
layout();
goHash(location.hash);
addEventListener('hashchange', () => goHash(location.hash));
document.fonts.ready.then(() => layout(true));
requestAnimationFrame(frame);
// Build the other worlds while the opening is being read, nearest first.
const queue: WorldKey[] = ['moon', 'rule', 'village', 'beach', 'jaws'];
const idle = (fn: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 200));
setTimeout(function next() {
  const k = queue.shift();
  if (!k) return;
  world(k);
  idle(next);
}, 1400);
