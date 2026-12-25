// The four boards (2.0, the user's NAV-2 + round 3): Today, Money, Plans, Life. Each tab is its own
// board of cards on the same 24-column grid. Pure: no DOM, no store.
//
// doc.layout keeps the old one-board layout as it was (`pins`, `hidden`), never reset, so an older
// device still shows its board. The tabs live beside it in `layout.boards`:
//   { today: { pins: { id: {x,y,w,h} }, hidden: [id] }, money: {...}, plans: {...}, life: {...} }
// made once from `pins` by migrateLayout: each card goes to the tab of its area, keeps its width,
// height and its place among the others; it only moves up to close the gaps.
import { COLS, DEFAULT_LAYOUT } from './board.js';

export const TABS = [
  { id: 'today', name: 'Today' },
  { id: 'money', name: 'Money' },
  { id: 'plans', name: 'Plans' },
  { id: 'life', name: 'Life' },
];
export const TAB_IDS = TABS.map((t) => t.id);

/** Where each card lives at first. A card that isn't listed (a new one) goes to Life. */
export const PIN_TAB = {
  river: 'today', today: 'today', reminders: 'today', week: 'today', weather: 'today', focus: 'today',
  money: 'money', networth: 'money', wishes: 'money', cash: 'money', pockets: 'money', tgoals: 'money',
  goals: 'plans', tofinish: 'plans', trips: 'plans', map: 'plans', learning: 'plans', countdowns: 'plans',
  people: 'life', notes: 'life', journal: 'life', habits: 'life', training: 'life', review: 'life', news: 'life', quote: 'life', wellness: 'life',
};
export const tabOf = (id) => PIN_TAB[id] || 'life';

/** Cards that the new design shows elsewhere: the River holds Today and Reminders, the quote
 * sits under the greeting, To buy waits until you add it. They can be added back in Edit layout. */
export const START_HIDDEN = ['today', 'reminders', 'quote', 'wishes'];

/** The River is one tall card on the left of Today; the other Today cards stack beside it. */
const RIVER = { x: 0, y: 0, w: 14, h: 34 };

const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const clampW = (w) => Math.max(3, Math.min(COLS, Math.round(w || 6)));

/** Puts cards in this order, each at its own x (kept inside the grid) and size, as high as it fits. */
export function reflow(pos, order) {
  const out = {};
  for (const id of order) {
    const p = pos[id];
    if (!p) continue;
    const w = clampW(p.w);
    const h = Math.max(5, Math.round(p.h || 9));
    const x = Math.max(0, Math.min(COLS - w, Math.round(p.x || 0)));
    let y = 0;
    const placed = Object.values(out);
    while (placed.some((q) => overlaps(q, { x, y, w, h }))) y++;
    out[id] = { x, y, w, h, ...(p.mh ? { mh: p.mh } : {}) };
  }
  return out;
}
/** Like reflow, but each card takes the first free spot (top to bottom, left to right): no holes. */
export function pack(pos, order) {
  const out = {};
  for (const id of order) {
    const p = pos[id];
    if (!p) continue;
    const w = clampW(p.w);
    const h = Math.max(5, Math.round(p.h || 9));
    const placed = Object.values(out);
    let spot = null;
    for (let y = 0; !spot && y < 2000; y++) {
      for (let x = 0; x + w <= COLS; x++) { const c = { x, y, w, h }; if (!placed.some((q) => overlaps(q, c))) { spot = c; break; } }
    }
    out[id] = p.mh ? { ...spot, mh: p.mh } : spot;
  }
  return out;
}
/** Cards in reading order: top to bottom, then left to right (also the order on a phone). */
export const readingOrder = (pos) => Object.keys(pos).sort((a, b) => pos[a].y - pos[b].y || pos[a].x - pos[b].x);

/** One tab's board, made from the old single board. */
function boardFromOld(tab, ids, oldPins, oldHidden) {
  const mine = ids.filter((id) => tabOf(id) === tab);
  const hidden = [...new Set(mine.filter((id) => oldHidden.includes(id) || START_HIDDEN.includes(id)))];
  const shown = mine.filter((id) => !hidden.includes(id));
  const src = {};
  for (const id of shown) src[id] = { ...(oldPins[id] || DEFAULT_LAYOUT[id] || { x: 0, y: 999, w: 6, h: 12 }) };
  // Money: Net worth wide beside This month (round 3).
  if (tab === 'money') { if (src.networth) src.networth.w = 14; if (src.money) src.money.w = 10; }
  if (tab !== 'today') return { pins: pack(src, readingOrder(src)), hidden };
  // Today: the River on the left, the others in a column beside it, in their old order and height.
  const pins = {};
  if (shown.includes('river')) pins.river = { ...RIVER };
  const rest = readingOrder(src).filter((id) => id !== 'river');
  let y = 0;
  for (const id of rest) {
    const h = Math.max(5, Math.round(src[id].h || 12));
    pins[id] = pins.river ? { x: RIVER.w, y, w: COLS - RIVER.w, h } : { ...src[id] };
    y += h;
  }
  return { pins: pins.river ? pins : reflow(pins, readingOrder(pins)), hidden };
}

/** layout → layout with `boards` (unchanged if it already has them). Never touches `pins` / `hidden`. */
export function migrateLayout(layout = {}, ids = []) {
  if (layout.boards && TAB_IDS.every((t) => layout.boards[t])) return withNewCards(layout, ids);
  const oldPins = layout.pins || {};
  const oldHidden = layout.hidden || [];
  const boards = {};
  for (const t of TAB_IDS) boards[t] = boardFromOld(t, ids, oldPins, oldHidden);
  return { ...layout, boards };
}
/** A card added to Atlas after the boards were made appears on its tab (or hidden, if it starts so). */
function withNewCards(layout, ids) {
  const known = new Set(TAB_IDS.flatMap((t) => [...Object.keys(layout.boards[t].pins || {}), ...(layout.boards[t].hidden || [])]));
  const fresh = ids.filter((id) => !known.has(id));
  if (!fresh.length) return layout;
  const boards = { ...layout.boards };
  for (const id of fresh) {
    const t = tabOf(id);
    const b = { pins: { ...boards[t].pins }, hidden: [...(boards[t].hidden || [])] };
    if (START_HIDDEN.includes(id)) b.hidden.push(id);
    else { const d = DEFAULT_LAYOUT[id] || { x: 0, w: 8, h: 12 }; b.pins[id] = { x: d.x, y: 9999, w: d.w, h: d.h }; b.pins = reflow(b.pins, readingOrder(b.pins)); }
    boards[t] = b;
  }
  return { ...layout, boards };
}
/** The boards as they would be for a fresh start: "Reset layout". */
export function defaultBoards(ids) {
  return migrateLayout({ pins: {}, hidden: [] }, ids).boards;
}

/* ---- Edits (each returns new boards) ---- */
const copy = (boards) => Object.fromEntries(TAB_IDS.map((t) => [t, { pins: { ...(boards[t]?.pins || {}) }, hidden: [...(boards[t]?.hidden || [])] }]));

/** Moves a card one place earlier (-1) or later (+1) in reading order; the board closes up. */
export function moveCard(boards, tab, id, dir) {
  const b = copy(boards);
  const order = readingOrder(b[tab].pins);
  const i = order.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return b;
  const other = order[j];
  // Swap their places (x, y), keep their own sizes, then close the gaps.
  const p = b[tab].pins;
  const a = { ...p[id] }; const o = { ...p[other] };
  p[id] = { ...a, x: o.x, y: o.y }; p[other] = { ...o, x: a.x, y: a.y };
  order[i] = other; order[j] = id;
  b[tab].pins = reflow(p, order);
  return b;
}
/** A card's new place and size (after a drag): others below it move down to make room. */
export function placeCard(boards, tab, id, pos) {
  const b = copy(boards);
  const w = clampW(pos.w);
  const p = { x: Math.max(0, Math.min(COLS - w, Math.round(pos.x))), y: Math.max(0, Math.round(pos.y)), w, h: Math.max(5, Math.round(pos.h)), ...(pos.mh ? { mh: Math.round(pos.mh) } : {}) };
  const pins = { ...b[tab].pins, [id]: p };
  const order = [id, ...readingOrder(pins).filter((k) => k !== id)];
  // The card keeps its place; the others flow around it, top to bottom.
  const out = { [id]: p };
  for (const k of order.slice(1)) {
    const q = pins[k];
    let y = q.y;
    while (Object.values(out).some((r) => overlaps(r, { ...q, y }))) y++;
    out[k] = { ...q, y };
  }
  b[tab].pins = out;
  return b;
}
/** Drag in the flowing board: `id` goes just before `before` (reading order); sizes stay. */
export function reorderCard(boards, tab, id, before) {
  const b = copy(boards);
  const order = readingOrder(b[tab].pins).filter((k) => k !== id);
  const i = order.indexOf(before);
  order.splice(i < 0 ? order.length : i, 0, id);
  const pins = {};
  order.forEach((k, n) => { pins[k] = { ...b[tab].pins[k], x: 0, y: n * 2 }; });
  b[tab].pins = pins;
  return b;
}
/** Phone and buttons: S / M / L heights, or full width on a computer. */
export const SIZES = { s: 9, m: 14, l: 22 };
/** Heights you choose in Edit layout (px); none = the card fits its content. */
export const HEIGHTS = { s: 220, m: 360, l: 520 };
export function resizeCard(boards, tab, id, { w, h, mh }) {
  const cur = boards[tab]?.pins?.[id];
  if (!cur) return copy(boards);
  const next = { ...cur, w: w ?? cur.w, h: h ?? cur.h };
  if (mh !== undefined) { if (mh) next.mh = mh; else delete next.mh; }
  return placeCard(boards, tab, id, next);
}
export function hideCard(boards, tab, id) {
  const b = copy(boards);
  delete b[tab].pins[id];
  if (!b[tab].hidden.includes(id)) b[tab].hidden.push(id);
  b[tab].pins = reflow(b[tab].pins, readingOrder(b[tab].pins));
  return b;
}
/** Shows a card on a tab (taking it off any other tab), at the bottom. */
export function addCard(boards, tab, id) {
  const b = copy(boards);
  let size = DEFAULT_LAYOUT[id] || { w: 8, h: 12 };
  for (const t of TAB_IDS) {
    if (b[t].pins[id]) { size = b[t].pins[id]; delete b[t].pins[id]; b[t].pins = reflow(b[t].pins, readingOrder(b[t].pins)); }
    b[t].hidden = b[t].hidden.filter((k) => k !== id);
  }
  for (const t of TAB_IDS) if (t !== tab && tabOf(id) === t && !b[t].hidden.includes(id)) b[t].hidden.push(id);
  const bottom = Math.max(0, ...Object.values(b[tab].pins).map((p) => p.y + p.h));
  b[tab].pins[id] = { x: 0, y: bottom, w: clampW(size.w), h: Math.max(5, size.h || 12) };
  return b;
}
/** Every card that isn't on this tab: hidden here, or living on another tab. */
export function cardsToAdd(boards, tab, ids) {
  const here = new Set(Object.keys(boards[tab]?.pins || {}));
  return ids.filter((id) => !here.has(id)).map((id) => ({ id, from: TAB_IDS.find((t) => boards[t]?.pins?.[id]) || null }));
}
