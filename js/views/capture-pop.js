// The top bar's box, made helpful: while you type it shows what it will add (with the date and
// time it understood), lets you add it as something else, and finds what you already have.
// Empty, it offers the usual things to do. Arrows move, Enter picks, Esc closes.
import { html, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { parseCapture, fmtDay } from '../modules/dates.js';
import { searchAll } from '../modules/select.js';
import { go } from '../modules/router.js';

const NAMES = { reminder: ['Reminder', 'bell'], event: ['Event', 'calendar'], note: ['Note', 'pencil'], goal: ['Goal', 'target'], project: ['Project', 'folder-kanban'], place: ['Place to visit', 'map-pin'], income: ['Expected income', 'wallet'], learning: ['Something to learn', 'graduation-cap'] };
let runCapture = () => {};
let getType = () => 'reminder';
export function configureCapturePop(o) { runCapture = o.capture; getType = o.type; }

const st = { items: [], sel: -1, open: false };
const pop = () => document.getElementById('cap-pop');
const scrollToPin = (id) => { go('home'); requestAnimationFrame(() => document.querySelector(`[data-pin="${id}"]`)?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })); };

const QUICK = [
  { t: 'What is on today', i: 'sun', run: () => go('calendar', [new Date().toISOString().slice(0, 10)]) },
  { t: 'Open the calendar', i: 'calendar', run: () => go('calendar') },
  { t: 'New note on the wall', i: 'sticky-note', run: () => document.dispatchEvent(new CustomEvent('atlas:act', { detail: 'new-note' })) },
  { t: 'New goal', i: 'target', run: () => document.dispatchEvent(new CustomEvent('atlas:act', { detail: 'new-goal' })) },
  { t: 'Plan a trip', i: 'plane', run: () => document.dispatchEvent(new CustomEvent('atlas:act', { detail: 'new-place' })) },
  { t: 'How was today? (journal)', i: 'notebook-pen', run: () => go('journal') },
  { t: 'Learning', i: 'graduation-cap', run: () => scrollToPin('learning') },
  { t: 'Most important news', i: 'newspaper', run: () => go('news') },
  { t: 'Money this month', i: 'wallet', run: () => go('money') },
  { t: 'Connect your Claude chat', i: 'plug', run: () => go('settings', ['claude']) },
];

function preview(type, q) {
  if (type === 'reminder' || type === 'event') {
    const p = parseCapture(q);
    const when = [p.date ? fmtDay(p.date) : '', p.time || ''].filter(Boolean).join(' ');
    return `"${p.title || q}"${when ? ` · ${when}` : type === 'event' ? ' · today' : ''}`;
  }
  return `"${q}"`;
}
function build(q) {
  const type = getType();
  if (!q) return QUICK.map((x) => ({ ...x, k: 'Go' }));
  const order = [type, ...['reminder', 'event', 'note', 'goal', 'learning', 'place', 'project'].filter((t) => t !== type)].slice(0, 5);
  const adds = order.map((t, i) => ({ t: `Add ${NAMES[t][0].toLowerCase()}: ${preview(t, q)}`, i: NAMES[t][1], k: i === 0 ? '↵' : '', run: () => runCapture(t, q), main: i === 0 }));
  const found = searchAll(store.getDoc(), q).slice(0, 5).map((r) => ({ t: r.title, i: 'search', k: r.kind, run: () => { location.hash = `#/${r.route}`; } }));
  return [...adds, ...found];
}
function draw() {
  const el = pop();
  if (!el) return;
  if (!st.open || !st.items.length) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  el.innerHTML = String(html`${st.items.map((it, i) => html`<button type="button" role="option" id="cap-opt-${i}" aria-selected="${i === st.sel}" class="cap-opt ${i === st.sel ? 'on' : ''} ${it.main ? 'main' : ''}" data-cap-opt="${i}">
    <span class="cap-ico">${icon(it.i)}</span><span class="cap-t">${it.t}</span>${it.k ? html`<kbd>${it.k}</kbd>` : ''}</button>`)}`);
  const input = document.querySelector('[data-capture]');
  input?.setAttribute('aria-activedescendant', st.sel >= 0 ? `cap-opt-${st.sel}` : '');
}
export function refreshCapturePop() {
  const input = document.querySelector('[data-capture]');
  if (!input || document.activeElement !== input) { close(); return; }
  st.items = build(input.value.trim()); st.open = true;
  if (st.sel >= st.items.length) st.sel = -1;
  draw();
}
function close() { st.open = false; st.sel = -1; draw(); }
function pick(i) {
  const it = st.items[i];
  if (!it) return;
  const input = document.querySelector('[data-capture]');
  close();
  if (input) { input.value = ''; input.blur(); }
  it.run();
  document.dispatchEvent(new CustomEvent('atlas:redraw'));
}

if (typeof document !== 'undefined') {
  document.addEventListener('focusin', (e) => { if (e.target.matches?.('[data-capture]')) { st.sel = -1; refreshCapturePop(); } });
  document.addEventListener('input', (e) => { if (e.target.matches?.('[data-capture]')) { st.sel = -1; refreshCapturePop(); } });
  document.addEventListener('focusout', (e) => { if (e.target.matches?.('[data-capture]')) setTimeout(() => { const a = document.activeElement; if (!pop()?.contains(a) && !a?.matches?.('[data-capture]')) close(); }, 150); });
  document.addEventListener('pointerdown', (e) => { const b = e.target.closest?.('[data-cap-opt]'); if (b) { e.preventDefault(); pick(+b.dataset.capOpt); } });
  document.addEventListener('keydown', (e) => {
    if (!e.target.matches?.('[data-capture]') || !st.open) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); st.sel = (st.sel + 1) % st.items.length; draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); st.sel = st.sel <= 0 ? st.items.length - 1 : st.sel - 1; draw(); }
    else if (e.key === 'Escape') { close(); }
    else if (e.key === 'Enter' && st.sel >= 0) { e.preventDefault(); e.stopPropagation(); pick(st.sel); }
    else if (e.key === 'Enter' && !e.target.value.trim()) { e.preventDefault(); }
  }, true);
}
