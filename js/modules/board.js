// The pinboard: one page where every part of Atlas is a pin (post-it, card, polaroid…) you can
// move and resize. Positions are kept in a 24-column grid with 20 px rows, so the board keeps
// its shape on any Mac window; on a phone the pins stack in one column, in board order.
import { html, raw, icon } from './dom.js';

export const COLS = 24;
export const ROW = 20;
const MIN_W = 3;
const MIN_H = 5;

/** Where each built-in pin starts (x, y in columns / rows, w, h). */
export const DEFAULT_LAYOUT = {
  today: { x: 0, y: 0, w: 5, h: 14 },
  money: { x: 5, y: 0, w: 7, h: 17 },
  reminders: { x: 12, y: 0, w: 6, h: 17 },
  week: { x: 18, y: 0, w: 6, h: 21 },
  networth: { x: 0, y: 14, w: 5, h: 15 },
  tofinish: { x: 5, y: 17, w: 7, h: 12 },
  goals: { x: 12, y: 17, w: 6, h: 12 },
  trips: { x: 18, y: 21, w: 6, h: 14 },
  people: { x: 0, y: 29, w: 5, h: 14 },
  map: { x: 5, y: 29, w: 13, h: 15 },
  training: { x: 18, y: 35, w: 6, h: 9 },
  news: { x: 0, y: 44, w: 24, h: 13 },
  weather: { x: 0, y: 57, w: 6, h: 17 },
  habits: { x: 6, y: 57, w: 6, h: 17 },
  focus: { x: 12, y: 57, w: 12, h: 17 },
  notes: { x: 0, y: 74, w: 24, h: 15 },
  learning: { x: 0, y: 89, w: 12, h: 13 },
  journal: { x: 12, y: 89, w: 12, h: 18 },
  quote: { x: 0, y: 107, w: 12, h: 9 },
  review: { x: 12, y: 107, w: 12, h: 11 },
  cash: { x: 0, y: 120, w: 8, h: 14 },
  pockets: { x: 8, y: 120, w: 8, h: 14 },
  tgoals: { x: 16, y: 120, w: 8, h: 14 },
};

/** Gives every visible pin a place: saved, else default, else the first free spot below. */
export function placePins(ids, saved = {}) {
  const out = {};
  let bottom = 0;
  const put = (id, p) => { out[id] = clampPin({ ...p }); bottom = Math.max(bottom, out[id].y + out[id].h); };
  // 1. Where you put them. 2. Their usual place, if it is free. 3. The first free spot.
  for (const id of ids) if (saved[id]) put(id, saved[id]);
  for (const id of ids) {
    const d = DEFAULT_LAYOUT[id];
    if (out[id] || !d) continue;
    if (!Object.values(out).some((p) => overlaps(p, d))) put(id, d);
  }
  for (const id of ids) {
    if (out[id]) continue;
    const d = DEFAULT_LAYOUT[id];
    const size = d ? { w: d.w, h: d.h } : { w: 4, h: 9 };
    put(id, findSpot(out, size) || { x: 0, y: bottom, ...size });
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

/** A card's frame. kind = card | postit (a note) | polaroid; tint = light | dark (notes). */
export function pinFrame({ id, title, kind = 'card', tint = '', icon: ico = '', body, tools = '', pos, z = 1, label, href = '', edit = '' }) {
  const ext = /^https?:/.test(href);
  return html`<article class="pin pin-${kind} ${tint ? `tint-${tint}` : ''}" data-pin="${id}" aria-label="${label || title}"
    style="--x:${pos.x};--y:${pos.y};--w:${pos.w};--h:${pos.h};--span:${Math.max(4, Math.min(12, Math.round(pos.w / 2)))};${pos.mh ? `--minh:${pos.mh}px;` : ''}z-index:${z}">
    <header class="pin-head">
      <button type="button" class="pin-grip" data-grip="${id}" aria-label="Move or resize ${title}: arrow keys move, Shift + arrows resize" title="Drag to move">${icon('grip-vertical')}</button>
      ${href ? html`<a class="pin-open" href="${href}" ${ext ? raw('target="_blank" rel="noopener"') : ''} title="${ext ? `Open ${title} in its app` : `Open ${title}`}">${ico ? html`<span class="pin-ico" aria-hidden="true">${icon(ico)}</span>` : ''}<h3 class="pin-title">${title}</h3><span class="pin-open-ico" aria-hidden="true">${icon(ext ? 'external-link' : 'chevron-right')}</span></a>`
        : html`${ico ? html`<span class="pin-ico" aria-hidden="true">${icon(ico)}</span>` : ''}<h3 class="pin-title">${title}</h3>`}
      <div class="pin-tools">${tools}</div>
    </header>
    ${edit ? raw(edit) : ''}
    <div class="pin-body">${body}</div>
    <span class="pin-size" data-size="${id}" aria-hidden="true" title="Drag to resize"></span>
  </article>`;
}

/* ---- Dragging and resizing ---- */
let drag = null;
export const isDragging = () => !!drag;

/** The interface grows on big screens (the root font size), so the grid's row and margins do too. */
const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
export const rowPx = () => ROW * remPx() / 16;
function colWidth(board) { return (board.clientWidth - 2.75 * remPx()) / COLS; }

// 2.0: cards move only in Edit layout (board.is-editing), with a mouse, a pen or a finger; the
// new place goes to onPlace (main.js → layout.js placeCard, which makes room below it).
let savePos = () => {};
const topZ = () => 1;

// 2.1 (the user's ask, 25 Dec 2026: "blocks not stuck together, can't resize"): the board flows
// as a 12-column grid with no holes (board.flow, CSS). Dragging a card drops it before the card
// under the pointer (onReorder); its corner changes its width (in twelfths) and height.
export function wireBoard(board, getPos, onPlace, onReorder = () => {}) {
  savePos = (id, pos) => onPlace(id, clampPin({ ...pos }));
  board.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !board.classList.contains('is-editing') || window.matchMedia('(max-width: 699px)').matches) return;
    const grip = e.target.closest('[data-grip]');
    const size = e.target.closest('[data-size]');
    const head = e.target.closest('.pin-head');
    const onControl = e.target.closest('button:not([data-grip]), input, select, textarea, a, [contenteditable="true"], .pin-edit');
    let mode = null; let id = null;
    if (size) { mode = 'size'; id = size.dataset.size; }
    else if (grip || (head && !onControl)) { mode = 'move'; id = (grip || head.closest('[data-pin]')).dataset.grip || head.closest('[data-pin]').dataset.pin; }
    if (!mode) return;
    const el = board.querySelector(`[data-pin="${CSS.escape(id)}"]`);
    if (!el) return;
    e.preventDefault();
    const start = { ...getPos(id) };
    drag = { id, mode, el, start, sx: e.clientX, sy: e.clientY, cw: colWidth(board), rh: rowPx(), moved: false, w0: el.offsetWidth, h0: el.offsetHeight };
    el.classList.add(mode === 'move' ? 'is-moving' : 'is-sizing');
    el.style.zIndex = 9999;
    el.setPointerCapture(e.pointerId);
  });
  board.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.sx; const dy = e.clientY - drag.sy;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    if (board.classList.contains('flow')) {
      if (drag.mode === 'move') {
        drag.el.style.transform = `translate(${dx}px, ${dy}px) scale(1.02)`;
        board.querySelectorAll('.drop-before').forEach((x) => x.classList.remove('drop-before'));
        drag.el.style.pointerEvents = 'none';
        const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-pin]');
        drag.el.style.pointerEvents = '';
        if (over && over !== drag.el) over.classList.add('drop-before');
      } else {
        const col = board.clientWidth / 12;
        const span = Math.max(3, Math.min(12, Math.round((drag.w0 + dx) / col)));
        drag.el.style.setProperty('--span', span);
        drag.el.style.minHeight = `${Math.max(140, drag.h0 + dy)}px`;
        drag.span = span; drag.hpx = Math.max(140, drag.h0 + dy);
      }
      return;
    }
    if (drag.mode === 'move') {
      drag.el.style.transform = `translate(${dx}px, ${dy}px) rotate(0deg) scale(1.02)`;
    } else {
      const w = Math.max(MIN_W, drag.start.w + Math.round(dx / drag.cw));
      const h = Math.max(MIN_H, drag.start.h + Math.round(dy / drag.rh));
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
    if (board.classList.contains('flow')) {
      d.el.style.zIndex = '';
      const target = board.querySelector('.drop-before');
      board.querySelectorAll('.drop-before').forEach((x) => x.classList.remove('drop-before'));
      if (d.mode === 'move') { if (target) onReorder(d.id, target.dataset.pin); return; }
      if (d.span) onPlace(d.id, clampPin({ ...d.start, w: d.span * 2, mh: Math.round(d.hpx) }));
      return;
    }
    const dx = e.clientX - d.sx; const dy = e.clientY - d.sy;
    const pos = { ...d.start, z: topZ() + 1 };
    if (d.mode === 'move') { pos.x = d.start.x + Math.round(dx / d.cw); pos.y = d.start.y + Math.round(dy / d.rh); }
    else { pos.w = d.start.w + Math.round(dx / d.cw); pos.h = d.start.h + Math.round(dy / d.rh); }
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

export const boardHeight = (layout) => Math.max(...Object.values(layout).map((p) => (p.y + p.h) * rowPx()), 400) + 80;
export { raw };
