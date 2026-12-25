// The top bar's box, made helpful: while you type it shows what it will add (with the date and
// time it understood), lets you add it as something else, and finds what you already have.
// Empty, it offers the usual things to do. Arrows move, Enter picks, Esc closes.
import { askLinks, isMacComputer, questionsFor } from '../modules/askclaude.js';
import { html, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { parseCapture, fmtDay, ymd } from '../modules/dates.js';
import { searchAll, highlightParts, fold } from '../modules/select.js';
import { go } from '../modules/router.js';

const NAMES = { reminder: ['Reminder', 'bell'], event: ['Event', 'calendar'], note: ['Note', 'pencil'], goal: ['Goal', 'target'], project: ['Project', 'folder-kanban'], place: ['Place to visit', 'map-pin'], income: ['Expected income', 'wallet'], learning: ['Something to learn', 'graduation-cap'] };
let runCapture = () => {};
let getType = () => 'reminder';
export function configureCapturePop(o) { runCapture = o.capture; getType = o.type; }

const st = { items: [], sel: -1, open: false };
const pop = () => document.getElementById('cap-pop');
const scrollToPin = (id) => { go('home'); requestAnimationFrame(() => document.querySelector(`[data-pin="${id}"]`)?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })); };

const QUICK = [
  { t: 'What is on today', i: 'sun', run: () => go('calendar', [ymd(new Date())]) },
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
// Pages you can jump to by name ("money", "calendar"…).
const PAGES = [['Money', 'wallet', 'money'], ['To buy · wishlist', 'shopping-bag', 'wishlist'], ['Expected income', 'wallet', 'income'], ['Reminders', 'bell', 'reminders'], ['Goals', 'target', 'goals'], ['Projects · To finish', 'folder-kanban', 'projects'],
  ['Places · Trips', 'map', 'places'], ['Calendar', 'calendar', 'calendar'], ['Notes', 'sticky-note', 'notes'], ['News', 'newspaper', 'news'], ['Journal', 'notebook-pen', 'journal'], ['Habits', 'repeat', 'habits'],
  ['Learning', 'graduation-cap', 'learning'], ['Countdowns', 'hourglass', 'countdowns'], ['Settings', 'settings', 'settings'], ['Exam mode', 'graduation-cap', 'exam']];
const KIND_ICON = { Reminder: 'bell', Goal: 'target', Milestone: 'flag', Project: 'folder-kanban', Card: 'square-check', Place: 'map-pin', Event: 'calendar', Note: 'sticky-note', Habit: 'repeat', Learning: 'graduation-cap', Countdown: 'hourglass', Journal: 'notebook-pen', Income: 'wallet' };
const open = (r) => () => { location.hash = `#/${r.route}${r.hl ? `?hl=${encodeURIComponent(r.hl)}` : ''}`; };
/** The rows for what you typed (shared by the top bar and ⌘K). Results first, grouped by kind,
 * then the ways to add it. The default row (Enter) has main: true; "+text" means add. */
export function searchItems(raw, type = getType()) {
  const q0 = String(raw || '').trim();
  if (!q0) return QUICK.map((x) => ({ ...x, k: 'Go', group: 'Quick' }));
  const addMode = q0.startsWith('+');
  const q = addMode ? q0.slice(1).trim() : q0;
  if (!q) return [];
  const order = [type, ...['reminder', 'event', 'note', 'goal', 'learning', 'place', 'project'].filter((t) => t !== type)].slice(0, 5);
  const adds = order.map((t, i) => ({ t: `Add ${NAMES[t][0].toLowerCase()}: ${preview(t, q)}`, i: NAMES[t][1], k: i === 0 ? '⌘↵' : '', run: () => runCapture(t, q), group: 'Add as…', add: i === 0 }));
  if (addMode) { adds[0].main = true; adds[0].k = '↵'; return adds; }
  const fq = fold(q);
  const pages = PAGES.filter(([t]) => fold(t).split(/[ ·]+/).some((w) => w.startsWith(fq))).map(([t, ic, r]) => ({ t, i: ic, k: 'Page', group: 'Pages', run: () => go(r), parts: highlightParts(t, q) }));
  const found = searchAll(store.getDoc(), q, { limit: 12 }).map((r) => ({ t: r.title, i: KIND_ICON[r.kind.split(' ·')[0]] || 'search', k: r.kind, group: r.kind.split(' ·')[0], sub: r.sub, parts: highlightParts(r.title, q), subParts: r.sub ? highlightParts(r.sub, q) : null, run: open(r) }));
  // Group results by kind, keeping the best kind first.
  const groups = []; for (const f of found) { let g = groups.find((x) => x.name === f.group); if (!g) groups.push(g = { name: f.group, rows: [] }); g.rows.push(f); }
  const rows = [...groups.flatMap((g) => g.rows), ...pages];
  if (rows.length) { rows[0].main = true; rows[0].k = '↵'; }
  else { adds[0].main = true; adds[0].k = '↵'; }
  // 2.0 Phase 6a: ask Claude about what you typed (a new chat with the question written).
  const ask = { t: `Ask Claude: “${q.slice(0, 80)}”`, i: 'sparkles', k: 'Claude', group: 'Ask', run: () => askOpen(questionsFor('search', { title: q })[0][1]) };
  return [...rows, ...adds, ask];
}
function askOpen(q) {
  const { app, web } = askLinks(q);
  if (isMacComputer()) location.href = app; else window.open(web, '_blank', 'noopener');
}
function build(q) { return searchItems(q); }
const partsHtml = (parts, fallback) => (parts ? parts.map((x) => (x.m ? html`<mark>${x.t}</mark>` : x.t)) : fallback);
function draw() {
  const el = pop();
  if (!el) return;
  if (!st.open || !st.items.length) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  // 2.0: the search sits under the greeting, so the list opens right under the box.
  const box = document.querySelector('form.capture');
  if (box) { const r = box.getBoundingClientRect(); el.style.top = `${Math.round(r.bottom + 6)}px`; el.style.width = `${Math.round(Math.min(r.width, innerWidth - 24))}px`; el.style.left = `${Math.round(r.left + r.width / 2)}px`; }
  let last = '';
  el.innerHTML = String(html`${st.items.map((it, i) => {
    const head = it.group && it.group !== last ? html`<div class="cap-group" role="presentation">${it.group}</div>` : '';
    last = it.group || last;
    return html`${head}<button type="button" role="option" id="cap-opt-${i}" aria-selected="${i === st.sel}" class="cap-opt ${i === st.sel ? 'on' : ''} ${it.main ? 'main' : ''}" data-cap-opt="${i}">
    <span class="cap-ico">${icon(it.i)}</span><span class="cap-t"><span class="cap-main">${partsHtml(it.parts, it.t)}</span>${it.sub ? html`<span class="cap-sub muted tiny">${partsHtml(it.subParts, it.sub)}</span>` : ''}</span>${it.k ? html`<kbd>${it.k}</kbd>` : ''}</button>`;
  })}
  <p class="cap-foot muted tiny">${(() => { const m = st.items.find((x) => x.main); return m ? (m.add ? '↵ adds it' : `↵ opens “${m.t.slice(0, 40)}”`) : ''; })()} · ⌘↵ adds as ${NAMES[getType()][0].toLowerCase()} · type + first to add</p>`);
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
    else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      // ⌘Enter: always add, as the type chosen in the bar.
      e.preventDefault(); e.stopPropagation();
      const i = st.items.findIndex((x) => x.add); if (i >= 0) pick(i);
    } else if (e.key === 'Enter' && st.sel >= 0) { e.preventDefault(); e.stopPropagation(); pick(st.sel); }
    else if (e.key === 'Enter' && !e.target.value.trim()) { e.preventDefault(); }
    else if (e.key === 'Enter') { const i = st.items.findIndex((x) => x.main); if (i >= 0) { e.preventDefault(); e.stopPropagation(); pick(i); } }
  }, true);
}
