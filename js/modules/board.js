// The pinboard: one page where every part of Atlas is a pin (post-it, card, polaroid…) you can
// move and resize. Positions are kept in a 24-column grid with 20 px rows, so the board keeps
// its shape on any Mac window; on a phone the pins stack in one column, in board order.
import { html, raw, icon } from './dom.js';
import * as store from './store.js';

export const COLS = 24;
export const ROW = 20;
const MIN_W = 3;
const MIN_H = 5;

/** Where each built-in pin starts (x, y in columns / rows, w, h). */
export const DEFAULT_LAYOUT = {
  today: { x: 0, y: 0, w: 5, h: 11 },
  money: { x: 5, y: 0, w: 7, h: 16 },
  reminders: { x: 12, y: 0, w: 6, h: 17 },
  week: { x: 18, y: 0, w: 6, h: 21 },
  networth: { x: 0, y: 11, w: 5, h: 10 },
  tofinish: { x: 5, y: 16, w: 7, h: 13 },
  goals: { x: 12, y: 17, w: 6, h: 14 },
  trips: { x: 18, y: 21, w: 6, h: 14 },
  people: { x: 0, y: 21, w: 5, h: 12 },
  map: { x: 5, y: 29, w: 13, h: 15 },
  training: { x: 18, y: 35, w: 6, h: 9 },
};

/** Gives every visible pin a place: saved, else default, else the first free spot below. */
export function placePins(ids, saved = {}) {
  const out = {};
  let bottom = 0;
  for (const id of ids) {
    const p = saved[id] || DEFAULT_LAYOUT[id];
    if (p) { out[id] = clampPin({ ...p }); bottom = Math.max(bottom, out[id].y + out[id].h); }
  }
  // New pins (a new note) go in the first free column gap at the top, else below everything.
  for (const id of ids) {
    if (out[id]) continue;
    const size = { w: 4, h: 9 };
    out[id] = findSpot(out, size) || { x: 0, y: bottom, ...size };
    bottom = Math.max(bottom, out[id].y + out[id].h);
  }
  return out;
}
export function clampPin(p) {
  p.w = Math.max(MIN_W, Math.min(COLS, Math.round(p.w)));
  p.h = Math.max(MIN_H, Math.round(p.h));
  p.x = Math.max(0, Math.min(COLS - p.w, Math.round(p.x)));
  p.y = Math.max(0, Math.round(p.y));
  return p;
}
function overlaps(a, b) { return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h; }
export function findSpot(placed, size, maxY = 200) {
  for (let y = 0; y < maxY; y++) {
    for (let x = 0; x + size.w <= COLS; x++) {
      const c = { x, y, ...size };
      if (!Object.values(placed).some((p) => overlaps(p, c))) return c;
    }
  }
  return null;
}

/** A pin's frame. kind = postit | paper | polaroid | receipt; tint = yellow | pink | blue | green | orange | lilac. */
export function pinFrame({ id, title, kind = 'paper', tint = '', body, tools = '', pos, z = 1, label }) {
  const rot = ((hash(id) % 21) - 10) / 10; // -1.0° … 1.0°, the same on every device
  return html`<article class="pin pin-${kind} ${tint ? `tint-${tint}` : ''}" data-pin="${id}" aria-label="${label || title}"
    style="--x:${pos.x};--y:${pos.y};--w:${pos.w};--h:${pos.h};--rot:${rot}deg;z-index:${z}">
    <span class="pin-fix" aria-hidden="true"></span>
    <header class="pin-head">
      <button type="button" class="pin-grip" data-grip="${id}" aria-label="Move or resize ${title}: arrow keys move, Shift + arrows resize" title="Drag to move">${icon('grip-vertical')}</button>
      <h3 class="pin-title">${title}</h3>
      <div class="pin-tools">${tools}</div>
    </header>
    <div class="pin-body">${body}</div>
    <span class="pin-size" data-size="${id}" aria-hidden="true" title="Drag to resize"></span>
  </article>`;
}
function hash(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }

/* ---- Dragging and resizing ---- */
let drag = null;
export const isDragging = () => !!drag;

function colWidth(board) { return (board.clientWidth - 44) / COLS; }

function savePos(id, pos) {
  const pins = { ...store.getDoc().layout.pins, [id]: clampPin({ ...pos }) };
  store.setLayout({ pins });
}
function topZ() {
  return Math.max(1, ...Object.values(store.getDoc().layout.pins).map((p) => p.z || 1));
}

export function wireBoard(board, getPos) {
  board.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || window.matchMedia('(max-width: 699px)').matches) return;
    const grip = e.target.closest('[data-grip]');
    const size = e.target.closest('[data-size]');
    const head = e.target.closest('.pin-head');
    const onControl = e.target.closest('button:not([data-grip]), input, select, textarea, a, [contenteditable="true"]');
    let mode = null; let id = null;
    if (size) { mode = 'size'; id = size.dataset.size; }
    else if (grip || (head && !onControl)) { mode = 'move'; id = (grip || head.closest('[data-pin]')).dataset.grip || head.closest('[data-pin]').dataset.pin; }
    if (!mode) return;
    const el = board.querySelector(`[data-pin="${CSS.escape(id)}"]`);
    if (!el) return;
    e.preventDefault();
    const start = { ...getPos(id) };
    drag = { id, mode, el, start, sx: e.clientX, sy: e.clientY, cw: colWidth(board), moved: false };
    el.classList.add(mode === 'move' ? 'is-moving' : 'is-sizing');
    el.style.zIndex = 9999;
    el.setPointerCapture(e.pointerId);
  });
  board.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.sx; const dy = e.clientY - drag.sy;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    if (drag.mode === 'move') {
      drag.el.style.transform = `translate(${dx}px, ${dy}px) rotate(0deg) scale(1.02)`;
    } else {
      const w = Math.max(MIN_W, drag.start.w + Math.round(dx / drag.cw));
      const h = Math.max(MIN_H, drag.start.h + Math.round(dy / ROW));
      drag.el.style.setProperty('--w', Math.min(COLS - drag.start.x, w));
      drag.el.style.setProperty('--h', h);
    }
  });
  const end = (e) => {
    if (!drag) return;
    const d = drag; drag = null;
    d.el.classList.remove('is-moving', 'is-sizing');
    d.el.style.transform = '';
    if (!d.moved) { d.el.style.zIndex = d.start.z || 1; return; }
    const dx = e.clientX - d.sx; const dy = e.clientY - d.sy;
    const pos = { ...d.start, z: topZ() + 1 };
    if (d.mode === 'move') { pos.x = d.start.x + Math.round(dx / d.cw); pos.y = d.start.y + Math.round(dy / ROW); }
    else { pos.w = d.start.w + Math.round(dx / d.cw); pos.h = d.start.h + Math.round(dy / ROW); }
    savePos(d.id, pos);
  };
  board.addEventListener('pointerup', end);
  board.addEventListener('pointercancel', end);

  // Keyboard: on the grip, arrows move one step, Shift + arrows resize.
  board.addEventListener('keydown', (e) => {
    const grip = e.target.closest('[data-grip]');
    if (!grip) return;
    const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!k) return;
    e.preventDefault();
    const id = grip.dataset.grip;
    const pos = { ...getPos(id) };
    if (e.shiftKey) { pos.w += k[0]; pos.h += k[1]; } else { pos.x += k[0]; pos.y += k[1]; }
    savePos(id, pos);
    requestAnimationFrame(() => document.querySelector(`[data-grip="${CSS.escape(id)}"]`)?.focus());
  });
}

export const boardHeight = (layout) => Math.max(...Object.values(layout).map((p) => (p.y + p.h) * ROW), 400) + 80;
export { raw };
