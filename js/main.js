// Atlas: one page. The board is always there; a detail (Money, a goal, the calendar…) slides over
// it from the address (#/goal/abc), so the back button and links work. Everything on screen is
// drawn from the document (store.js) and redrawn when it changes; a redraw keeps the field you are
// typing in, its text and cursor, and the scroll of the panel.
import { $, html, raw, icon, morph, morphChildren } from './modules/dom.js';
import * as store from './modules/store.js';
import { parseHash, go } from './modules/router.js';
import { applyTheme, watchSystemTheme, getThemePref, setThemePref } from './modules/theme.js';
import { startSync, onState, state as syncState, takePairingFromHash, syncNow } from './modules/sync.js';
import { onSources, source, refreshSources } from './modules/sources.js';
import { onImages, thumbUrl, retryUploads, pickImages, addImage } from './modules/images.js';
import { setHidden, parseAmount, fmtMoney, azertyDigits, incomeAmountPatch } from './modules/money.js';
import { ymd, parseCapture } from './modules/dates.js';
const today = () => ymd(new Date());
import { actions, act, applyEdit, toast, removeWithUndo } from './modules/ui.js';
import { PINS, NOTE_TINTS } from './pins/pins.js';
import { placePins, pinFrame, wireBoard, boardHeight, isDragging } from './modules/board.js';
import { drawMap } from './modules/map.js';
import { drawWorldCard } from './modules/world.js';
import { countryRows, countryColours } from './views/world.js';
import { seed } from './modules/seed.js';
import { tickReminder, addReminderFromText, remindersPanel } from './views/reminders.js';
import { moneyPanel, incomePanel } from './views/money.js';
import { examPanel } from './views/exam.js';
import { goalsPanel, goalPanel, newGoal } from './views/goals.js';
import { applyListEdit, focusSoon } from './modules/blocks.js';
import { projectsPanel, projectPanel, dropCard, newProject } from './views/projects.js';
import { mountRoutes } from './modules/routes.js';
import { bindListKeys } from './modules/listkeys.js';
import { notePanel } from './views/note-page.js';
import { wishlistPanel } from './views/wishlist.js';
import { placesPanel, placePanel, mountPlacesMap, onPlaceSearch, ui as placesUi } from './views/places.js';
import { calendarPanel, mountCalendar, newEvent } from './views/calendar.js';
import { configureCapturePop, refreshCapturePop } from './views/capture-pop.js';
import { guessKind } from './pins/life.js';
import { settingsPanel } from './views/settings.js';
import { newsPanel } from './views/news.js';
import { journalPanel } from './views/journal.js';
import { habitsPanel, focusPanel, countdownsPanel, learningPanel, notesPanel, wellnessPanel, reviewPanel } from './views/life-pages.js';
import { onMedia } from './modules/media.js';
import { onNews, refreshNews, DEFAULT_TOPICS } from './modules/news.js';
import { onWeather } from './modules/weather.js';
import { openPalette, closePalette, paletteOpen, configurePalette } from './views/palette.js';
import { VERSION } from './modules/version.js';
import { TABS, TAB_IDS, migrateLayout, defaultBoards, moveCard, placeCard, reorderCard, resizeCard, hideCard, addCard, cardsToAdd, readingOrder, SIZES, HEIGHTS } from './modules/layout.js';
import { quoteOfDay } from './pins/extra.js';

const board = $('#board');
const panelRoot = $('#panel-root');
let route = parseHash(location.hash);
let layout = {};

/* ---------- What every part draws from ---------- */
function ctx() {
  const doc = store.getDoc();
  const cals = source('calendars');
  const ext = (doc.settings.calendars || []).length && cals.payload ? cals.payload.events || [] : [];
  return { doc, now: new Date(), td: today(), settings: doc.settings, src: source, thumb: thumbUrl, ext };
}

/* ---------- Keeping the field you are in across a redraw ---------- */
// The chat inside Atlas was removed (1.4.1): forget its API key and chat on this device.
try { localStorage.removeItem('atlas-claude'); localStorage.removeItem('atlas-claude-chat'); } catch {}

const KEY_ATTRS = ['data-nl', 'data-edit', 'data-lst', 'data-filter', 'data-link', 'data-place-search', 'data-go-length', 'data-go-months', 'data-ms-input', 'data-capture'];
const SCROLLERS = '.panel-body, .pin-body, .kcards, .car-track, .tg-scroll, .world-side';
const safe = (fn) => { try { return fn(); } catch { return null; } };
function keyOf(el) {
  if (!el || el === document.body) return null;
  for (const a of KEY_ATTRS) if (el.hasAttribute(a)) return `[${a}="${CSS.escape(el.getAttribute(a))}"]`;
  const f = el.closest('form[data-form]');
  if (f && el.name) return `form[data-form="${f.dataset.form}"]${f.dataset.col ? `[data-col="${f.dataset.col}"]` : ''}${f.dataset.id ? `[data-id="${CSS.escape(f.dataset.id)}"]` : ''} [name="${el.name}"]`;
  if (el.id) return `#${CSS.escape(el.id)}`;
  if (el.dataset.act) return `[data-act="${el.dataset.act}"]${el.dataset.id ? `[data-id="${CSS.escape(el.dataset.id)}"]` : ''}${el.dataset.value ? `[data-value="${CSS.escape(el.dataset.value)}"]` : ''}`;
  return null;
}
function scrollKey(e) { const p = e.closest('[data-pin]'); return `${p ? p.dataset.pin : 'panel'}|${e.className}|${e.closest('[data-col]')?.dataset.col || ''}`; }
function remember(root) {
  const scrolls = [...root.querySelectorAll(SCROLLERS)].map((e) => [scrollKey(e), e.scrollTop, e.scrollLeft]);
  const a = document.activeElement;
  if (!a || !root.contains(a)) return { scrolls };
  const typing = a.matches('input:not([type=checkbox]):not([type=radio]):not([type=color]):not([type=range]), textarea');
  return {
    scrolls, key: keyOf(a), typing,
    value: typing ? a.value : null,
    start: typing ? safe(() => a.selectionStart) : null,
    end: typing ? safe(() => a.selectionEnd) : null,
    scrollTop: a.scrollTop,
  };
}
function restore(root, m) {
  const all = [...root.querySelectorAll(SCROLLERS)];
  for (const [k, top, left] of m.scrolls) { const e = all.find((x) => scrollKey(x) === k); if (e) { e.scrollTop = top; e.scrollLeft = left; } }
  if (!m.key) return;
  const el = safe(() => root.querySelector(m.key));
  if (!el || el === document.activeElement) return;
  el.focus({ preventScroll: true });
  if (m.typing) {
    if (el.value !== m.value) el.value = m.value;
    if (m.start != null) safe(() => el.setSelectionRange(m.start, m.end));
    el.scrollTop = m.scrollTop;
  }
}
/** Replaces root's content, carrying [data-keep] elements (maps, the calendar) across. */
function patch(root, markup) {
  const m = remember(root);
  const tmp = document.createElement('div');
  tmp.innerHTML = markup;
  // Only what changed is touched (morph, dom.js): pictures don't load again, the backdrop's
  // fade doesn't replay, numbers never blink.
  morphChildren(root, tmp);
  restore(root, m);
}

/* ---------- The board: four tabs (2.0) ---------- */
// The tab you are on is kept on this device. Edit layout: move, resize, hide and add cards (also by
// touch on iPhone, with buttons), Undo, Reset layout. layout.js does the maths; `pins` / `hidden`
// (the old single board) are never touched.
const TAB_KEY = 'atlas-tab';
const boardUi = { tab: (() => { try { const t = localStorage.getItem(TAB_KEY); return TAB_IDS.includes(t) ? t : 'today'; } catch { return 'today'; } })(), editing: false, undo: [] };
const PIN_BY_ID = Object.fromEntries(PINS.map((p) => [p.id, p]));
const PIN_IDS = PINS.map((p) => p.id);
function boardsOf(doc) {
  const next = migrateLayout(doc.layout, PIN_IDS);
  if (next !== doc.layout && JSON.stringify(next.boards) !== JSON.stringify(doc.layout.boards)) store.setLayout({ boards: next.boards });
  return next.boards;
}
function setBoards(boards, { remember = true } = {}) {
  if (remember) { boardUi.undo.push(store.getDoc().layout.boards); if (boardUi.undo.length > 40) boardUi.undo.shift(); }
  store.setLayout({ boards });
}
const isPhone = () => window.matchMedia('(max-width: 699px)').matches;
function editBar(id, pos, tab, order) {
  const p = PIN_BY_ID[id];
  const i = order.indexOf(id);
  const size = !pos.mh ? '' : pos.mh <= HEIGHTS.s ? 's' : pos.mh <= HEIGHTS.m ? 'm' : 'l';
  return html`<div class="pin-edit" role="group" aria-label="Arrange ${p.title}">
    <button type="button" class="pe-btn" data-act="layout-move" data-id="${id}" data-value="-1" ${i <= 0 ? raw('disabled') : ''} aria-label="Move ${p.title} earlier" title="Earlier">${icon('arrow-up')}</button>
    <button type="button" class="pe-btn" data-act="layout-move" data-id="${id}" data-value="1" ${i >= order.length - 1 ? raw('disabled') : ''} aria-label="Move ${p.title} later" title="Later">${icon('arrow-down')}</button>
    <span class="pe-seg" role="group" aria-label="Height (tap again: fit the content)">${['s', 'm', 'l'].map((k) => html`<button type="button" class="pe-btn ${size === k ? 'on' : ''}" data-act="layout-size" data-id="${id}" data-value="${k}" aria-pressed="${size === k}" title="${{ s: 'Small', m: 'Medium', l: 'Large' }[k]}">${k.toUpperCase()}</button>`)}</span>
    <span class="pe-seg pe-width" role="group" aria-label="Width">${[['1/3', 8], ['1/2', 12], ['2/3', 16], ['Full', 24]].map(([t, w]) => html`<button type="button" class="pe-btn ${pos.w === w ? 'on' : ''}" data-act="layout-width" data-id="${id}" data-value="${w}" aria-pressed="${pos.w === w}">${t}</button>`)}</span>
    <select class="pe-tab" data-act="layout-tab" data-id="${id}" aria-label="Show ${p.title} on">${TABS.map((t) => html`<option value="${t.id}" ${t.id === tab ? raw('selected') : ''}>${t.name}</option>`)}</select>
    <button type="button" class="pe-btn pe-hide" data-act="layout-hide" data-id="${id}" aria-label="Hide ${p.title}" title="Hide">${icon('eye-off')}</button>
  </div>`;
}
function renderBoard(c) {
  const boards = boardsOf(c.doc);
  const tab = boardUi.tab;
  const b = boards[tab] || { pins: {}, hidden: [] };
  layout = Object.fromEntries(Object.entries(b.pins).filter(([id]) => PIN_BY_ID[id]));
  const pins = Object.keys(layout).map((id) => PIN_BY_ID[id]);
  board.dataset.tab = tab;
  board.classList.add('flow');
  board.classList.toggle('is-editing', boardUi.editing);
  board.style.setProperty('--board-h', `${boardHeight(Object.keys(layout).length ? layout : { x: { x: 0, y: 0, w: 1, h: 10 } })}px`);
  const seen = new Set();
  const order = readingOrder(layout);
  if (!pins.length) {
    const empty = board.querySelector('.board-empty');
    if (!empty) board.insertAdjacentHTML('beforeend', String(html`<p class="board-empty muted">No cards on ${TABS.find((t) => t.id === tab).name}. <button type="button" class="link-btn" data-act="layout-edit">Edit layout</button> to add some.</p>`));
  } else board.querySelector('.board-empty')?.remove();
  for (const p of pins) {
    seen.add(p.id);
    let markup;
    const edit = boardUi.editing ? String(editBar(p.id, layout[p.id], tab, order)) : '';
    try {
      markup = String(pinFrame({ ...p, href: typeof p.href === 'function' ? p.href(c) : p.href || '', body: p.body(c), tools: p.tools ? p.tools(c) : '', pos: layout[p.id], z: 1, edit }));
    } catch (e) {
      console.error(e);
      markup = String(pinFrame({ ...p, body: html`<p class="warn small">This pin couldn't be drawn: ${e.message}</p>`, tools: '', pos: layout[p.id], edit }));
    }
    const el = board.querySelector(`[data-pin="${CSS.escape(p.id)}"]`);
    const ord = String(order.indexOf(p.id));
    if (el && el._html === markup) { el.style.order = ord; continue; }
    if (el && isDragging() && (el.classList.contains('is-moving') || el.classList.contains('is-sizing'))) continue;
    const tmp = document.createElement('div');
    tmp.innerHTML = markup;
    const next = tmp.firstElementChild;
    next._html = markup;
    next.style.order = ord;
    // A pin drawn again (after a click, a sync) doesn't replay its entrance: bars don't regrow.
    if (el) next.classList.add('settled');
    if (el) {
      const m = remember(el);
      morph(el, next);
      el._html = markup;
      restore(el, m);
    } else board.append(next);
  }
  for (const el of board.querySelectorAll('[data-pin]')) if (!seen.has(el.dataset.pin)) el.remove();
  const wc = board.querySelector('[data-world-card]');
  if (wc) {
    const rows = countryRows(c.doc);
    const key = JSON.stringify([rows.map((r) => [r.code, r.status]), countryColours(c.settings), document.documentElement.dataset.theme, wc.clientWidth, wc.clientHeight]);
    if (wc._key !== key) {
      wc._key = key;
      const status = Object.fromEntries(rows.map((r) => [r.code, r.status]));
      const dark = document.documentElement.dataset.theme === 'dark';
      drawWorldCard(wc, (code) => status[code] || null, countryColours(c.settings), { land: dark ? '#3A3A3F' : '#D4D4D8', line: dark ? '#17171A' : '#FFFFFF' })
        .catch(() => { wc._key = ''; });
    }
  }
  const mini = board.querySelector('[data-mini-map]');
  if (mini) {
    const key = JSON.stringify(store.list('places').map((p) => [p.id, p.lat, p.lng, p.status])) + document.documentElement.dataset.theme;
    if (mini._key !== key) {
      mini._key = key;
      drawMap(mini, store.list('places'), { small: true, onPick: (p) => go('place', [p.id]) })
        .catch(() => { mini._key = ''; mini.innerHTML = '<p class="muted small map-off">The map needs a connection.</p>'; });
    }
  }
}

/* ---------- The tabs and Edit layout ---------- */
const tabsEl = $('#tabs');
function renderTabs(c) {
  const boards = c.doc.layout.boards || {};
  const tab = boardUi.tab;
  const add = boardUi.editing ? cardsToAdd(boards, tab, PIN_IDS) : [];
  const markup = String(html`<div class="tabs-seg" role="tablist" aria-label="Boards">${TABS.map((t) => html`<button type="button" role="tab" class="btab tab-${t.id} ${t.id === tab ? 'on' : ''}" aria-selected="${t.id === tab}" data-act="tab" data-value="${t.id}"><span class="tabdot" aria-hidden="true"></span>${t.name}</button>`)}</div>
    <div class="tabs-tools">${boardUi.editing ? html`
      <select class="pe-add" data-act="layout-add" aria-label="Add a card to this tab"><option value="">+ Add a card…</option>${add.map((a) => html`<option value="${a.id}">${PIN_BY_ID[a.id].title}${a.from ? ` (on ${TABS.find((t) => t.id === a.from).name})` : ''}</option>`)}</select>
      <button type="button" class="btn small" data-act="layout-undo" ${boardUi.undo.length ? '' : raw('disabled')}>${icon('undo-2')} Undo</button>
      <button type="button" class="btn small" data-act="layout-reset">${icon('rotate-ccw')} Reset layout</button>
      <button type="button" class="btn small primary" data-act="layout-edit">${icon('check')} Done</button>`
    : html`<button type="button" class="btn small ghost-btn" data-act="layout-edit" title="Move, resize, hide and add cards">${icon('layout-dashboard')} Edit layout</button>`}</div>`);
  if (tabsEl._html !== markup) { tabsEl._html = markup; patch(tabsEl, markup); }
}
const redrawPins = () => board.querySelectorAll('[data-pin]').forEach((el) => { el._html = ''; });
act('tab', (el) => { boardUi.tab = el.dataset.value; try { localStorage.setItem(TAB_KEY, boardUi.tab); } catch { /* private */ } if (route.name !== 'home') go('home'); window.scrollTo(0, 0); });
act('layout-edit', () => { boardUi.editing = !boardUi.editing; redrawPins(); if (!boardUi.editing) toast('Layout saved.'); });
const boardsNow = () => store.getDoc().layout.boards;
act('layout-move', (el) => setBoards(moveCard(boardsNow(), boardUi.tab, el.dataset.id, +el.dataset.value)));
act('layout-size', (el) => { const cur = boardsNow()[boardUi.tab].pins[el.dataset.id] || {}; const mh = HEIGHTS[el.dataset.value]; setBoards(resizeCard(boardsNow(), boardUi.tab, el.dataset.id, { mh: cur.mh === mh ? null : mh })); });
act('layout-width', (el) => setBoards(resizeCard(boardsNow(), boardUi.tab, el.dataset.id, { w: +el.dataset.value })));
act('layout-hide', (el) => {
  const before = boardsNow();
  setBoards(hideCard(before, boardUi.tab, el.dataset.id));
  toast(`${PIN_BY_ID[el.dataset.id].title} hidden. Add it back with “+ Add a card”.`, { undo: () => store.setLayout({ boards: before }) });
});
act('layout-add', (el) => { if (!el.value) return; setBoards(addCard(boardsNow(), boardUi.tab, el.value)); });
act('layout-tab', (el) => { const to = el.value; setBoards(addCard(boardsNow(), to, el.dataset.id)); toast(`Moved to ${TABS.find((t) => t.id === to).name}.`); });
act('layout-undo', () => { const prev = boardUi.undo.pop(); if (prev) store.setLayout({ boards: prev }); });
act('layout-reset', () => {
  const before = boardsNow();
  setBoards(defaultBoards(PIN_IDS));
  toast('Layout reset: every tab is back to its first arrangement.', { undo: () => store.setLayout({ boards: before }) });
});

/* ---------- The panel over the board ---------- */
const PANELS = {
  money: (c) => moneyPanel(c),
  income: (c) => incomePanel(c),
  reminders: (c, r) => remindersPanel(c, r.params, r.query),
  goals: (c) => goalsPanel(c),
  goal: (c, r) => goalPanel(c, r.params[0]),
  projects: (c) => projectsPanel(c),
  project: (c, r) => projectPanel(c, r.params[0]),
  places: (c) => placesPanel(c),
  place: (c, r) => placePanel(c, r.params[0], r.query),
  calendar: (c, r) => calendarPanel(c, r.params),
  settings: (c, r) => settingsPanel(c, r.params),
  news: () => newsPanel(),
  journal: (c) => journalPanel(c),
  habits: (c) => habitsPanel(c),
  focus: (c) => focusPanel(c),
  countdowns: (c) => countdownsPanel(c),
  learning: (c) => learningPanel(c),
  notes: (c) => notesPanel(c),
  note: (c, r) => notePanel(c, r.params[0], r.query),
  wellness: (c) => wellnessPanel(c),
  review: (c) => reviewPanel(c),
  exam: (c) => examPanel(c),
  wishlist: (c, r) => wishlistPanel(c, r.params),
};
let panelKey = null;
function renderPanel(c) {
  const fn = PANELS[route.name];
  if (!fn) {
    if (panelKey) {
      panelRoot.innerHTML = ''; panelKey = null;
      document.body.classList.remove('has-panel');
      mountCalendar(panelRoot, c);
    }
    return;
  }
  const key = `${route.name}/${route.params[0] || ''}`;
  const opening = panelKey !== key;
  let markup;
  try { markup = String(fn(c, route)); } catch (e) {
    console.error(e);
    markup = `<div class="panel-backdrop" data-act="close-panel"></div><section class="panel" role="dialog" aria-label="Error"><p class="warn" style="padding:24px">Something went wrong here: ${String(e.message).replace(/</g, '&lt;')}</p></section>`;
  }
  if (opening) {
    const wasOpen = !!panelKey;
    panelRoot.innerHTML = markup;
    panelKey = key;
    document.body.classList.add('has-panel');
    const panel = panelRoot.querySelector('.panel');
    if (!wasOpen && panel) { panel.classList.add('is-entering'); requestAnimationFrame(() => requestAnimationFrame(() => panel.classList.remove('is-entering'))); }
    if (!panelRoot.contains(document.activeElement)) panelRoot.querySelector('.panel-head [data-act="close-panel"]')?.focus({ preventScroll: true });
  } else patch(panelRoot, markup);
  mountCalendar(panelRoot, c);
  if (route.name === 'places') mountPlacesMap(panelRoot, c);
  if (route.name === 'goal' || route.name === 'place') mountRoutes(panelRoot).catch(() => {});
}

/* ---------- The top bar ---------- */
const CAPTURE_TYPES = [['reminder', 'Reminder', 'bell'], ['event', 'Event', 'calendar'], ['note', 'Note', 'pencil'], ['goal', 'Goal', 'target'], ['project', 'Project', 'folder-kanban'], ['place', 'Place', 'map-pin'], ['income', 'Expected income', 'wallet']];
const PLACEHOLDER = { reminder: 'Search, or start with + to add: call Tom tomorrow 6pm', event: 'Search, or add an event: dinner with Sam friday 20:00', note: 'Search, or write a note', goal: 'Search, or name a goal', project: 'Search, or name a project', place: 'Search, or a place to visit', income: 'Search, or expected income: client 1200' };
const topUi = { type: 'reminder', menu: null };
const appUpdate = { worker: null }; // a new version waiting (see the service worker at the end)
function greeting(h) { return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; }
const ymdLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function isoWeek(d) { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7); }
const LONG_DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const LONG_MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SYNC_LABEL = { idle: 'Not synced yet', syncing: 'Syncing…', synced: 'Synced', offline: 'Offline: saved on this device', error: 'Sync problem' };
function renderTop(c) {
  const hidden = c.settings.hideAmounts;
  const h = c.now.getHours();
  const [qText, qWho] = quoteOfDay(c.td);
  const markup = String(html`<div class="top-row"><a class="brand" href="#/" aria-label="Atlas, home"><img src="assets/icons/icon-48.png" alt="" width="34" height="34"></a>
      <span class="brand-sub"><time datetime="${ymdLocal(c.now)}">${LONG_DAY[c.now.getDay()]} ${c.now.getDate()} ${LONG_MONTH[c.now.getMonth()]}</time><span class="wk" title="ISO week">W${isoWeek(c.now)}</span></span>
    <div class="top-actions">
      ${appUpdate.worker ? html`<button type="button" class="update-btn" data-act="app-update" title="A new version of Atlas is ready">${icon('refresh-cw')} Update</button>` : ''}
      <button type="button" class="icon-btn m-hide" data-act="new-note" title="New note (Shift N)" aria-label="New note">${icon('plus')}</button>
      <a class="exam-btn" href="#/exam" title="Exam mode: a timer and your to-do, nothing else (G E)" aria-label="Exam mode">${icon('graduation-cap')}<span>Exam</span></a>
      <a class="icon-btn" href="#/calendar" title="Calendar (G C)" aria-label="Calendar">${icon('calendar')}</a>
      <a class="icon-btn m-hide" href="#/news" title="News (G N)" aria-label="News">${icon('newspaper')}</a>
      <button type="button" class="icon-btn disp-btn m-hide" data-act="toggle-display" aria-pressed="${displaySize() === 'large'}" title="${displaySize() === 'large' ? 'Large display: bigger cards and text. Click for a small display' : 'Small display. Click for a large display: bigger cards and text'}" aria-label="${displaySize() === 'large' ? 'Large display (click for small)' : 'Small display (click for large)'}">${icon(displaySize() === 'large' ? 'monitor' : 'laptop')}<span class="disp-lbl">${displaySize() === 'large' ? 'Large' : 'Small'}</span></button>
      <button type="button" class="icon-btn" data-act="toggle-amounts" aria-pressed="${hidden}" title="${hidden ? 'Show amounts' : 'Hide amounts'}" aria-label="${hidden ? 'Show amounts' : 'Hide amounts'}">${icon(hidden ? 'eye-off' : 'eye')}</button>
      <button type="button" class="icon-btn sync-dot" data-act="sync-now">${icon('cloud')}</button>
      <a class="icon-btn" href="#/settings" title="Settings (G S)" aria-label="Settings">${icon('settings')}</a>
    </div></div>
    <div class="top-hello"><h1 class="hello">${greeting(h)}!</h1><p class="quote-line" title="Quote of the day">“${qText}” · ${qWho}</p></div>
    <form class="capture" data-form="capture" role="search" aria-label="Quick add">
      ${icon('search')}<input name="q" data-capture="top" placeholder="${PLACEHOLDER[topUi.type]}" aria-label="Add a ${topUi.type}" autocomplete="off" enterkeyhint="done" role="combobox" aria-expanded="false" aria-controls="cap-pop" aria-autocomplete="list">
      <div class="cap-types" role="radiogroup" aria-label="What to add">${CAPTURE_TYPES.map(([k, t, i]) => html`<button type="button" role="radio" aria-checked="${topUi.type === k}" class="cap-type ${topUi.type === k ? 'on' : ''}" data-act="cap-type" data-value="${k}" title="${t}">${icon(i)}<span class="visually-hidden">${t}</span></button>`)}</div>
      ${topUi.menu ? html`<div class="cap-menu" role="menu" aria-label="${CAPTURE_TYPES.find((x) => x[0] === topUi.menu)[1]}">${CAP_MENUS[topUi.menu].map(([v, t, i]) => html`<button type="button" role="menuitem" data-act="cap-menu" data-value="${v}">${icon(i)} ${t}</button>`)}</div>` : ''}
    </form>
`);
  const top = $('#topbar');
  if (top._html !== markup) { top._html = markup; patch(top, markup); }
  syncDot();
}
/** Only the dot changes with the sync state, so the bar never flickers every few seconds. */
function syncDot() {
  const b = document.querySelector('.sync-dot');
  if (!b) return;
  const st = syncState.status;
  b.className = `icon-btn sync-dot st-${st}`;
  b.title = `${SYNC_LABEL[st]}${syncState.error ? `: ${syncState.error}` : ''}`;
  b.setAttribute('aria-label', SYNC_LABEL[st]);
  const href = `assets/icons.svg#i-${st === 'offline' || st === 'error' ? 'cloud-off' : 'cloud'}`;
  const use = b.querySelector('use');
  if (use && use.getAttribute('href') !== href) use.setAttribute('href', href);
}

/* ---------- One redraw ---------- */
let pending = false;
let pointerDown = false;
let waitingForPointer = false;
/** Big screens: everything grows with the window, so a 4K display shows the same board, larger. */
function screenScale(s) {
  if (s.bigScreen === 'off') return 1;
  const w = window.innerWidth;
  return w <= 1680 ? 1 : Math.min(2.4, Math.round((w / 1680) * 100) / 100);
}
let lastW = window.innerWidth;
window.addEventListener('resize', () => { if (Math.abs(window.innerWidth - lastW) > 40) { lastW = window.innerWidth; board.querySelectorAll('[data-pin]').forEach((el) => { el._html = ''; }); scheduleRender(); } });
/** Small or large display (this device only, a button in the top bar): a large display makes
 * every card, its text and the board's rows a quarter bigger. */
const DISPLAY_KEY = 'atlas-display';
function displaySize() { try { return localStorage.getItem(DISPLAY_KEY) === 'large' ? 'large' : 'small'; } catch { return 'small'; } }
act('toggle-display', () => {
  const next = displaySize() === 'large' ? 'small' : 'large';
  try { localStorage.setItem(DISPLAY_KEY, next); } catch { /* private mode */ }
  board.querySelectorAll('[data-pin]').forEach((el) => { el._html = ''; });
  toast(next === 'large' ? 'Large display: bigger cards and text.' : 'Small display: everything back to normal size.');
});
function applyLook(s) {
  const root = document.documentElement;
  root.style.setProperty('--base', `${(s.fontSize || 16) * screenScale(s) * (displaySize() === 'large' ? 1.25 : 1)}px`);
  root.dataset.display = displaySize();
  if (s.theme && s.theme !== getThemePref()) setThemePref(s.theme);
  setHidden(!!s.hideAmounts);
}
function render() {
  pending = false;
  const c = ctx();
  applyLook(c.settings);
  renderTop(c);
  renderBoard(c);
  renderTabs(c);
  renderPanel(c);
}
function scheduleRender() {
  if (pending) return;
  // A redraw waits for the tap or click in progress, so the button you pressed is still there.
  if (pointerDown) { waitingForPointer = true; return; }
  pending = true;
  requestAnimationFrame(render);
}
document.addEventListener('pointerdown', () => { pointerDown = true; }, true);
const released = () => {
  pointerDown = false;
  if (waitingForPointer) { waitingForPointer = false; setTimeout(scheduleRender, 0); }
};
document.addEventListener('pointerup', released, true);
document.addEventListener('pointercancel', released, true);
document.addEventListener('atlas:redraw', scheduleRender);

/* ---------- One search (2.0) ---------- */
// ⌘K and / go to the top bar's box when it is on screen; on a small screen where it isn't, the
// same search opens as a sheet (palette.js uses the same rows, capture-pop.js → searchItems).
function openSearch() {
  const box = document.querySelector('[data-capture]');
  if (box && box.offsetParent !== null && box.getBoundingClientRect().width > 120) { box.focus(); box.select(); refreshCapturePop(); }
  else openPalette();
}
act('open-search', () => openSearch());
/** After a result opens its page: scroll to the exact item and light it for a moment. */
function flashTarget(hl, tries = 12) {
  if (!hl) return;
  let el = null;
  try { el = panelRoot.querySelector(hl) || board.querySelector(hl); } catch { return; }
  if (!el) { if (tries > 0) setTimeout(() => flashTarget(hl, tries - 1), 120); return; }
  const box = el.closest('li, article, .route, .gp-card, .np-card, tr, .card') || el;
  box.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  box.classList.add('is-flash');
  setTimeout(() => box.classList.remove('is-flash'), 2200);
  const h = location.hash.replace(/([?&])hl=[^&]*(&|$)/, (m, a, b) => (b ? a : '')).replace(/[?&]$/, '');
  history.replaceState(null, '', h);
}

/* ---------- Making things ---------- */
// 2.0: a new note opens on its own page, ready to write.
function newNote(text = '') {
  const n = store.add('notes', { text, tint: 'light' });
  go('note', [n.id]);
  focusSoon(`[data-nl="${n.id}:0"], textarea[data-edit="notes:${n.id}:text"]`);
  return n;
}
const dmy = (d) => d.split('-').reverse().join('/');
const addHour = (t) => { const [h, m] = t.split(':').map(Number); return h >= 23 ? '23:59' : `${String(h + 1).padStart(2, '0')}:${String(m).padStart(2, '0')}`; };
function capture(type, text) {
  const q = String(text || '').trim();
  if (!q && type !== 'note') return;
  if (type === 'reminder') {
    const r = addReminderFromText(q);
    if (r) toast(`Reminder added${r.due ? ` for ${dmy(r.due)}${r.time ? ` ${r.time}` : ''}` : ''}`, { undo: () => store.purge('reminders', r.id) });
  } else if (type === 'event') {
    const p = parseCapture(q);
    const e = newEvent(p.date || today(), { title: p.title || q, allDay: !p.time, startTime: p.time, endTime: p.time ? addHour(p.time) : null });
    toast(`Event added on ${dmy(e.start)}${e.startTime ? ` ${e.startTime}` : ''}`, { undo: () => store.purge('events', e.id) });
  } else if (type === 'note') newNote(q);
  else if (type === 'goal') newGoal(q);
  else if (type === 'project') newProject(q);
  else if (type === 'place') { placesUi.search = q; onPlaceSearch(q); go('places'); }
  else if (type === 'learning') {
    const l = store.add('learning', { title: q, kind: guessKind(q), link: '', progress: 0, notes: '', lastAt: null });
    toast(`Added to learning: ${l.title}`, { undo: () => store.purge('learning', l.id) });
  }
  else if (type === 'income') {
    // The amount: the number next to € if there is one, else the last number ("Invoice 2026-14 Acme 800" → 800).
    const nums = [...q.matchAll(/(€\s*)?(\d[\d.,]*)(\s*€)?/g)];
    const pick = nums.find((m) => m[1] || m[3]) || nums.at(-1);
    const value = pick ? parseAmount(pick[2]) : null;
    const src = (pick ? q.slice(0, pick.index) + q.slice(pick.index + pick[0].length) : q).replace(/\s+/g, ' ').replace(/[,:·-]\s*$/, '').trim();
    const r = store.add('income', { date: today(), source: src, description: '', ...incomeAmountPatch({ vat: true }, value), vat: true, kind: 'invoice', section: 'freelance', status: 'expected', invoiceNumber: '' });
    go('income');
    toast(value != null ? `Expected income added: ${fmtMoney(r.amount)} for you (${fmtMoney(value)} with VAT)` : 'Expected income added', { undo: () => store.purge('income', r.id) });
  }
}
configurePalette({ capture, newNote: () => newNote() });
configureCapturePop({ capture, type: () => topUi.type });

/* ---------- Actions used across the page ---------- */
act('close-panel', () => { if (route.name !== 'home') go('home'); });
act('nav', (el) => go(el.dataset.value));
act('toggle-reminder', (el) => tickReminder(el));
act('refresh-sources', () => refreshSources());
act('new-note', () => newNote());
act('note-tint', (el) => {
  const n = store.get('notes', el.dataset.id);
  store.update('notes', n.id, { tint: NOTE_TINTS[(NOTE_TINTS.indexOf(n.tint) + 1) % NOTE_TINTS.length] });
});
act('note-delete', (el) => removeWithUndo('notes', el.dataset.id, 'Note removed'));
act('note-pic', async (el) => {
  const files = await pickImages({ multiple: true });
  for (const f of files.slice(0, 4)) {
    try { await addImage(f, 'note', el.dataset.id); } catch (e) { toast(e.message); }
  }
  scheduleRender();
});
act('note-pic-remove', (el) => removeWithUndo('images', el.dataset.id, 'Picture removed'));
act('toggle-amounts', () => store.setSettings({ hideAmounts: !store.getDoc().settings.hideAmounts }));
// 2.4 (the user's ask): each coloured button opens only its own choices.
const CAP_MENUS = {
  reminder: [['add', 'Add a reminder…', 'plus'], ['#/reminders', 'All reminders, by day', 'bell'], ['#/reminders?view=overdue', 'Late', 'circle-alert'], ['#/reminders?view=nodate', 'Without a date', 'list-checks'], ['#/settings/apple-reminders', 'Apple Reminders', 'settings']],
  event: [['add', 'Add an event…', 'plus'], ['#/calendar', 'Calendar · agenda', 'calendar'], ['cal:today', 'Today', 'sun'], ['cal:week', 'This week', 'calendar'], ['cal:month', 'This month', 'calendar'], ['#/settings/calendars', 'Linked calendars', 'link'], ['#/settings/feed', 'Atlas in Apple Calendar', 'link']],
  note: [['add', 'New note', 'plus'], ['#/notes', 'All notes', 'sticky-note']],
  goal: [['add', 'New goal…', 'plus'], ['#/goals', 'All goals', 'target']],
  project: [['add', 'New project…', 'plus'], ['#/projects', 'To finish', 'folder-kanban']],
  place: [['add', 'Add a place…', 'plus'], ['#/places', 'Places and the world map', 'globe'], ['#/wishlist', 'To buy', 'shopping-bag']],
  income: [['add', 'Add expected income…', 'plus'], ['#/income', 'Expected income', 'wallet'], ['#/money', 'Money', 'wallet']],
};
act('cap-type', (el) => { const k = el.dataset.value; topUi.menu = topUi.menu === k ? null : k; topUi.type = k; $('#topbar')._html = ''; });
act('cap-menu', (el) => {
  const v = el.dataset.value; const k = topUi.menu; topUi.menu = null; $('#topbar')._html = '';
  if (v === 'add') { if (k === 'note') { newNote(); return; } topUi.type = k; requestAnimationFrame(() => { $('[data-capture]')?.focus(); refreshCapturePop(); }); return; }
  if (v.startsWith('cal:')) { actions['cal-view']?.({ dataset: { value: { today: 'day', week: 'week', month: 'month' }[v.slice(4)] } }); location.hash = `#/calendar/${today()}`; return; }
  location.hash = v;
});
document.addEventListener('click', (e) => { if (topUi.menu && !e.target.closest('.cap-types, .cap-menu')) { topUi.menu = null; $('#topbar')._html = ''; scheduleRender(); } });
document.addEventListener('atlas:act', (e) => { actions[e.detail]?.(document.body); scheduleRender(); });
document.addEventListener('atlas:capture', (e) => { topUi.type = e.detail; $('#topbar')._html = ''; render(); $('[data-capture]')?.focus(); });

/* ---------- Events: one listener each for the whole page ---------- */
const VALUE_ACT = (el) => el.matches('select, input[type=color], input[type=range], input[type=text], input[type=number], input[type=date], textarea');
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || VALUE_ACT(el)) return;
  const fn = actions[el.dataset.act];
  if (!fn) return;
  if (el.tagName === 'A' || el.tagName === 'BUTTON') e.preventDefault();
  Promise.resolve().then(() => fn(el, e)).catch((err) => toast(err.message || String(err))).finally(scheduleRender);
});
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.matches('[data-act]') && VALUE_ACT(el)) { actions[el.dataset.act]?.(el, e); scheduleRender(); return; }
  if (el.matches('[data-edit]')) { applyEdit(el); return; }
  if (el.matches('[data-lst]')) { applyListEdit(el); return; }
  if (el.matches('[data-link]')) {
    const [pid, i, key] = el.dataset.link.split(':');
    const p = store.get('projects', pid);
    const links = (p.links || []).map((l) => ({ ...l }));
    links[+i] = { ...links[+i], [key]: el.value.trim() };
    store.update('projects', pid, { links });
  }
});
// Notes save while you type (a moment after you stop); every other field on change.
const typingTimers = new Map();
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.matches('textarea[data-edit^="notes:"]')) {
    clearTimeout(typingTimers.get(el.dataset.edit));
    typingTimers.set(el.dataset.edit, setTimeout(() => { if (el.isConnected) applyEdit(el); }, 700));
  } else if (el.matches('input[type=range][data-edit]')) applyEdit(el);
  else if (el.matches('[data-place-search]')) { onPlaceSearch(el.value); scheduleRender(); }
  else if (el.matches('input[data-type="money"]')) {
    // French keyboards: & é " ' ( § è ! ç à typed without Shift become the digits.
    const fixed = azertyDigits(el.value);
    if (fixed !== el.value) { const at = el.selectionStart; el.value = fixed; safe(() => el.setSelectionRange(at, at)); }
  } else if (el.matches('input[data-filter]')) { placesUi[el.dataset.filter] = el.value; scheduleRender(); }
});
document.addEventListener('keydown', (e) => {
  // Enter in a one-line field saves it at once.
  if (e.key === 'Enter' && e.target.matches('input[data-edit]')) { e.preventDefault(); applyEdit(e.target); }
  if (e.key === 'Enter' && e.target.matches('input[data-lst]')) { e.preventDefault(); applyListEdit(e.target); e.target.blur(); }
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  const input = f.querySelector('[name="q"]');
  const v = input ? input.value.trim() : '';
  const kind = f.dataset.form;
  if (kind === 'capture') { capture(topUi.type, v); input.value = ''; }
  else if (kind === 'quick-reminder') {
    if (!v) return;
    const r = addReminderFromText(v);
    if (r) toast(`Added: ${r.title}${r.due ? ` · ${dmy(r.due)}` : ''}`, { undo: () => store.purge('reminders', r.id) });
    input.value = '';
  } else if (kind === 'milestone') actions['ms-add']?.(f);
  else if (kind === 'card') {
    if (!v) return;
    const max = Math.max(0, ...store.list('items').filter((i) => i.projectId === f.dataset.id).map((i) => i.order ?? 0));
    store.add('items', { projectId: f.dataset.id, column: f.dataset.col, title: v, due: null, order: max + 1 });
    input.value = '';
  } else if (actions[`form-${kind}`]) actions[`form-${kind}`](f, v, input);
  scheduleRender();
});

/* ---------- Drag to reorder (lists) and between columns (project board) ---------- */
let dragged = null;
document.addEventListener('dragstart', (e) => {
  const card = e.target.closest?.('[data-card]');
  const row = e.target.closest?.('[data-sortable] > [data-id]');
  if (card) dragged = { type: 'card', id: card.dataset.card, el: card };
  else if (row) dragged = { type: 'row', id: row.dataset.id, el: row, list: row.parentElement };
  else return;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', dragged.id);
  requestAnimationFrame(() => dragged?.el.classList.add('is-dragged'));
});
function beforeOf(container, y, sel) {
  return [...container.querySelectorAll(sel)].filter((x) => x !== dragged.el).find((x) => { const r = x.getBoundingClientRect(); return y < r.top + r.height / 2; }) || null;
}
document.addEventListener('dragover', (e) => {
  if (!dragged) return;
  if (dragged.type === 'card') {
    const col = e.target.closest('.kcol');
    if (!col) return;
    e.preventDefault();
    document.querySelectorAll('.kcol.drop').forEach((x) => x !== col && x.classList.remove('drop'));
    col.classList.add('drop');
  } else if (e.target.closest('[data-sortable]') === dragged.list) {
    e.preventDefault();
    const before = beforeOf(dragged.list, e.clientY, ':scope > [data-id]');
    if (before) dragged.list.insertBefore(dragged.el, before); else dragged.list.append(dragged.el);
  }
});
document.addEventListener('drop', (e) => {
  if (!dragged) return;
  e.preventDefault();
  if (dragged.type === 'card') {
    const col = e.target.closest('.kcol');
    if (col) { const before = beforeOf(col, e.clientY, '[data-card]'); dropCard(dragged.id, col.dataset.col, before ? before.dataset.card : null); }
  } else store.reorder(dragged.list.dataset.sortable, [...dragged.list.querySelectorAll(':scope > [data-id]')].map((x) => x.dataset.id));
});
document.addEventListener('dragend', () => {
  document.querySelectorAll('.kcol.drop').forEach((x) => x.classList.remove('drop'));
  dragged?.el.classList.remove('is-dragged');
  dragged = null;
  scheduleRender();
});

/* ---------- Keyboard ---------- */
let gPressed = 0;
const GO = { h: 'home', i: 'income', m: 'money', r: 'reminders', o: 'goals', p: 'projects', l: 'places', c: 'calendar', s: 'settings', n: 'news', j: 'journal', e: 'exam' };
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (paletteOpen()) closePalette(); else openSearch(); return; }
  if (e.key === 'Escape') {
    if (paletteOpen()) { closePalette(); return; }
    if ($('#modal-root').firstElementChild) return;
    if (e.target.matches('[data-capture], [data-place-search]') && e.target.value) { e.target.value = ''; return; }
    if (route.name !== 'home') { e.preventDefault(); go('home'); }
    return;
  }
  const typing = e.target.closest?.('input, textarea, select, [contenteditable="true"]');
  if (typing || e.metaKey || e.ctrlKey || e.altKey || paletteOpen()) return;
  if (gPressed && Date.now() - gPressed < 1200 && GO[e.key]) { e.preventDefault(); gPressed = 0; go(GO[e.key]); return; }
  gPressed = 0;
  if (e.key === 'g') gPressed = Date.now();
  else if (e.key === '/') { e.preventDefault(); openSearch(); }
  else if (e.key === 'n') { e.preventDefault(); topUi.type = 'reminder'; $('#topbar')._html = ''; render(); $('[data-capture]')?.focus(); }
  else if (e.key === 'N') { e.preventDefault(); newNote(); }
});

/* ---------- Routes ---------- */
function onRoute() {
  const prev = route;
  route = parseHash(location.hash);
  document.body.classList.toggle('is-solo', route.query.solo === '1');
  render();
  if (route.query.hl) setTimeout(() => flashTarget(route.query.hl), 80);
  if (prev.name !== 'home' && route.name === 'home') {
    const pin = { journal: 'journal', income: 'money', goal: 'goals', project: 'tofinish', projects: 'tofinish', place: 'map', places: 'map', calendar: 'week' }[prev.name] || prev.name;
    board.querySelector(`[data-pin="${pin}"] .pin-grip`)?.focus({ preventScroll: true });
  }
}

/* ---------- Start ---------- */
bindListKeys();
applyTheme();
watchSystemTheme();
const paired = takePairingFromHash();
seed();
route = parseHash(location.hash);
document.body.classList.toggle('is-solo', route.query.solo === '1');
wireBoard(board, (id) => layout[id], (id, pos) => setBoards(placeCard(boardsNow(), boardUi.tab, id, pos)), (id, before) => setBoards(reorderCard(boardsNow(), boardUi.tab, id, before)));
store.subscribe(scheduleRender);
onSources(scheduleRender);
onNews(scheduleRender);
onWeather(scheduleRender);
const newsTopics = () => store.getDoc().settings.newsTopics || DEFAULT_TOPICS;
refreshNews(false, newsTopics());
setInterval(() => { if (document.visibilityState === 'visible') refreshNews(false, newsTopics()); }, 10 * 60000);
onImages(scheduleRender);
onMedia(scheduleRender);
let firstSync = true;
onState((st) => {
  syncDot();
  // The cloud row is made at the first sync; the other apps' numbers can only be asked after it.
  if (firstSync && st.status === 'synced') { firstSync = false; if (source('trackr').status !== 'ok') refreshSources(); }
});
window.addEventListener('hashchange', onRoute);
render();
startSync();
if (paired) toast('This device is now connected to your Atlas. Bringing your things over…');
if (syncState.lastSyncAt || localStorage.getItem('atlas-cloud-seen')) refreshSources();
let srcTimer = null;
function scheduleSources() {
  clearTimeout(srcTimer);
  srcTimer = setTimeout(() => { if (document.visibilityState === 'visible') refreshSources(); scheduleSources(); }, (store.getDoc().settings.refreshMinutes || 15) * 60000);
}
scheduleSources();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const s = source('trackr');
  if (Date.now() - Date.parse(s.fetchedAt || s.triedAt || 0) > 5 * 60000) refreshSources();
  retryUploads();
  scheduleRender();
});
// Every minute: the day can change, and "3 min ago" moves on.
setInterval(() => { if (document.visibilityState === 'visible') scheduleRender(); }, 60000);

// Offline app: the service worker keeps the page. A new version shows an "Update" button in the
// top bar (2.4, the user's ask) until you press it; Atlas looks for one every 20 minutes and when
// you come back to it.
function offerUpdate(w) {
  appUpdate.worker = w;
  $('#topbar')._html = '';
  scheduleRender();
  toast('A new version of Atlas is ready.', { undo: () => w.postMessage('skip'), undoLabel: 'Update now', undoIcon: 'refresh-cw', ms: 15000 });
}
act('app-update', () => { if (appUpdate.worker) appUpdate.worker.postMessage('skip'); else location.reload(); });
if ('serviceWorker' in navigator && !/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) {
  navigator.serviceWorker.register('sw.js').then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(w);
      });
    });
    const check = () => reg.update().catch(() => {});
    setInterval(check, 20 * 60000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
}
window.__atlas = { version: VERSION, render, store, syncNow };

/* ---------- Splash: stays while the day loads (at least a moment, at most 3.5 s) ---------- */
const splashFrom = performance.now();
let splashGone = false;
function hideSplash() {
  if (splashGone) return;
  const el = document.getElementById('splash');
  if (!el) return;
  const wait = Math.max(0, 1100 - (performance.now() - splashFrom));
  splashGone = true;
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 500); }, wait);
}
onState((st) => { if (st.status === 'synced' || st.status === 'offline' || st.status === 'error') hideSplash(); });
if (navigator.webdriver) document.getElementById('splash')?.remove(); // automated tests
if (!navigator.onLine || !localStorage.getItem('atlas-cloud-seen')) hideSplash();
setTimeout(hideSplash, 3500);
logoColour().catch(() => {});

/** The logo's own colour (its most common strong colour), kept so the next splash starts in it. */
async function logoColour() {
  const img = new Image();
  img.src = 'assets/icons/icon-48.png';
  await img.decode();
  const c = document.createElement('canvas'); c.width = 48; c.height = 48;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, 48, 48);
  const px = g.getImageData(0, 0, 48, 48).data;
  const bins = new Map();
  for (let i = 0; i < px.length; i += 4) {
    const [r, gg, b, a] = [px[i], px[i + 1], px[i + 2], px[i + 3]];
    if (a < 200 || Math.max(r, gg, b) - Math.min(r, gg, b) < 60) continue; // skip white, grey, see-through
    const k = `${r >> 4},${gg >> 4},${b >> 4}`;
    const e = bins.get(k) || { n: 0, r: 0, g: 0, b: 0 };
    e.n++; e.r += r; e.g += gg; e.b += b; bins.set(k, e);
  }
  const best = [...bins.values()].sort((x, y) => y.n - x.n)[0];
  if (!best) return;
  const hex = '#' + [best.r, best.g, best.b].map((v) => Math.round(v / best.n).toString(16).padStart(2, '0')).join('');
  document.documentElement.style.setProperty('--logo', hex);
  try { localStorage.setItem('atlas-logo-color', hex); } catch { /* full */ }
}
