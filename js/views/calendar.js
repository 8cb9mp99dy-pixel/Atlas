// The calendar (1.6: like Apple Calendar). Day, Week, Month and Year, a list, a search, and an
// inspector to change everything about an event: title, location, all-day, start and end, repeat
// (and its end), calendar, colour, emoji, URL, notes, links. Day and Week are time grids: click an
// empty hour to add an event there, drag an event to another hour or day. Apple Calendar's own
// events (read through their public links) show in their colour and stay read-only. Reminders
// never show. Atlas's events reach Apple Calendar through the Atlas subscription (Settings).
import { html, raw, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { datedItems, byDay, REPEATS, realGoals } from '../modules/select.js';
import { ymd, parseYmd, addDays, addMonths, startOfWeek, fmtDay, fmtDate, DOW_SHORT, MONTH_LONG, MONTH_SHORT } from '../modules/dates.js';
import { panelShell, field, textarea, select, act, toast, removeWithUndo } from '../modules/ui.js';
import { styleTools } from '../modules/style.js';
import { buildIcs, docToIcsItems } from '../modules/ics.js';

const safeColour = (c) => (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c : 'var(--muted)');
export const KINDS = [['personal', 'Personal'], ['work', 'Work'], ['trip', 'Trip'], ['deadline', 'Deadline'], ['exam', 'Exam'], ['custom', 'Other']];
const VKEY = 'atlas-cal-view';
const savedView = () => { try { return localStorage.getItem(VKEY) || ''; } catch { return ''; } };
const ui = { editing: null, occ: null, view: savedView(), date: null, sel: null, q: '', scrolled: '' };
const HOUR = 3; // rem per hour in the time grids
const pad = (n) => String(n).padStart(2, '0');
const toMin = (t) => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
const toHm = (m) => { const v = Math.max(0, Math.min(1439, m)); return `${pad(Math.floor(v / 60))}:${pad(v % 60)}`; };

export function newEvent(start, fields = {}) {
  return store.add('events', { title: 'New event', start, end: start, allDay: true, startTime: null, endTime: null, kind: 'personal', location: '', url: '', notes: '', placeId: null, goalId: '', projectId: '', repeat: null, ...fields });
}
function focusTitle() { requestAnimationFrame(() => requestAnimationFrame(() => { const t = document.querySelector('.cal-side .title-input'); t?.focus(); t?.select(); })); }

act('cal-new', () => { const d = ui.sel || ymd(new Date()); const e = newEvent(d, { allDay: false, startTime: '09:00', endTime: '10:00' }); ui.editing = e.id; ui.occ = null; focusTitle(); });
act('cal-close-edit', () => { ui.editing = null; });
act('cal-delete', (el) => { removeWithUndo('events', el.dataset.id, 'Event deleted'); ui.editing = null; });
act('cal-dup', (el) => {
  const e = store.get('events', el.dataset.id);
  const { id, createdAt, updatedAt, ...rest } = e;
  const c = store.add('events', { ...rest, title: `${e.title} (copy)` });
  ui.editing = c.id; toast('Duplicated');
});
act('cal-allday', (el) => {
  const e = store.get('events', el.dataset.id);
  store.update('events', e.id, { allDay: !e.allDay, startTime: e.allDay ? '09:00' : null, endTime: e.allDay ? '10:00' : null });
});
act('cal-repeat', (el) => {
  const e = store.get('events', el.dataset.id);
  store.update('events', e.id, { repeat: el.value === 'none' ? null : { ...(e.repeat || {}), freq: el.value } });
});
act('cal-repeat-until', (el) => {
  const e = store.get('events', el.dataset.id);
  if (!e.repeat) return;
  store.update('events', e.id, { repeat: { ...e.repeat, until: el.value || null } });
});
act('cal-skip', (el) => {
  const e = store.get('events', el.dataset.id);
  if (!e.repeat) return;
  const was = { ...e.repeat };
  store.update('events', e.id, { repeat: { ...e.repeat, skip: [...new Set([...(e.repeat.skip || []), el.dataset.day])] } });
  ui.editing = null;
  toast(`Removed on ${fmtDay(el.dataset.day)} only`, { undo: () => store.update('events', e.id, { repeat: was }) });
});
act('cal-ics', (el) => {
  const e = store.get('events', el.dataset.id);
  const ics = buildIcs(docToIcsItems({ events: [e] }), { name: e.title });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = `${(e.title || 'event').replace(/[^\w-]+/g, '-').slice(0, 40)}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
/** Start and end edits keep the event sensible: the end never before the start (like Apple). */
act('cal-when', (el) => {
  const e = store.get('events', el.dataset.id);
  const k = el.dataset.key; const v = el.value;
  if (!e || !v) return;
  const next = { start: e.start, end: e.end || e.start, startTime: e.startTime, endTime: e.endTime, [k]: v };
  if (k === 'start') next.end = ymd(addDays(parseYmd(v), Math.round((parseYmd(e.end || e.start) - parseYmd(e.start)) / 86400000)));
  if (k === 'startTime' && e.startTime && e.endTime) next.endTime = toHm(toMin(v) + (toMin(e.endTime) - toMin(e.startTime)));
  if (next.end < next.start) next.end = next.start;
  if (!e.allDay && next.end === next.start && next.endTime && next.startTime && next.endTime <= next.startTime) next.endTime = toHm(toMin(next.startTime) + 60);
  store.update('events', e.id, next);
});

const VIEWS = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year'], ['list', 'List']];
const narrow = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 699px)').matches;
// CAL-1 (2.0, the user's pick): the calendar opens on the agenda (List) until you choose another view.
const view = () => ui.view || 'list';
const anchor = () => parseYmd(ui.date || ymd(new Date()));
const hm = (i) => (i.startTime ? `${i.startTime}${i.endTime && i.endTime !== i.startTime ? `–${i.endTime}` : ''}` : '');
const movable = (i) => ['events', 'milestones', 'projects'].includes(i.ref.coll);

act('cal-view', (el) => { ui.view = el.dataset.value; ui.scrolled = ''; try { localStorage.setItem(VKEY, ui.view); } catch { /* full */ } });
const STEP = { day: [0, 1], week: [0, 7], month: [1, 0], year: [12, 0], list: [0, 30] };
act('cal-prev', () => { const [m, d] = STEP[view()]; ui.date = ymd(m ? addMonths(anchor(), -m) : addDays(anchor(), -d)); ui.scrolled = ''; });
act('cal-next', () => { const [m, d] = STEP[view()]; ui.date = ymd(m ? addMonths(anchor(), m) : addDays(anchor(), d)); ui.scrolled = ''; });
act('cal-today', () => { ui.date = ymd(new Date()); ui.sel = ui.date; ui.scrolled = ''; });
act('cal-day', (el, ev) => {
  if (ev && ev.target.closest('[data-cal-item], [data-act="cal-open-day"]')) return;
  ui.sel = el.dataset.day; ui.editing = null;
});
act('cal-open-day', (el) => { ui.date = el.dataset.day; ui.sel = el.dataset.day; ui.view = 'day'; ui.scrolled = ''; ui.editing = null; });
act('cal-slot', (el, ev) => {
  if (ev && ev.target.closest('[data-cal-item]')) return;
  const r = el.getBoundingClientRect();
  const y = ev ? ev.clientY - r.top : 9 * r.height / 24;
  const start = toHm(Math.floor(((y / r.height) * 24 * 60) / 30) * 30);
  const e = newEvent(el.dataset.day, { allDay: false, startTime: start, endTime: toHm(toMin(start) + 60) });
  ui.editing = e.id; ui.occ = null; ui.sel = el.dataset.day;
  focusTitle();
});
act('cal-item', (el) => openItem(el.dataset.coll, el.dataset.id, el));
act('cal-day-close', () => { ui.sel = null; });
act('cal-q', (el) => { ui.q = el.value; });
act('cal-q-clear', () => { ui.q = ''; });
act('cal-go', (el) => {
  ui.date = el.dataset.day; ui.sel = el.dataset.day; ui.q = ''; ui.scrolled = '';
  if (el.dataset.coll === 'events') { ui.editing = el.dataset.id; ui.occ = el.dataset.day; }
  if (view() === 'list' || view() === 'year') ui.view = el.dataset.coll ? 'week' : 'month';
});
act('form-cal-quick', (f, v, input) => {
  if (!v) return;
  const day = f.dataset.day;
  const m = /^(\d{1,2})[:h.](\d{2})?\s+(.+)$/.exec(v);
  const fields = m ? { allDay: false, startTime: `${m[1].padStart(2, '0')}:${m[2] || '00'}`, endTime: +m[1] >= 23 ? '23:59' : `${String(+m[1] + 1).padStart(2, '0')}:${m[2] || '00'}` } : {};
  const e = newEvent(day, { title: m ? m[3] : v, ...fields });
  input.value = '';
  toast(`Added: ${e.title} · ${fmtDay(day)}`, { undo: () => store.purge('events', e.id) });
});

function openItem(coll, id, el) {
  if (coll === 'events') { ui.editing = id; ui.occ = el?.dataset.day || null; return; }
  if (coll === 'milestones') { const m = store.get('milestones', id); if (m) location.hash = `#/goal/${m.goalId}`; }
  else if (coll === 'projects') location.hash = `#/project/${id}`;
  else if (coll === 'blocked') location.hash = '#/settings/blocked';
  else if (coll === 'linked') toast(`${el?.dataset.title || 'Event'}${el?.dataset.when ? ` · ${el.dataset.when}` : ''} · from ${el?.dataset.cal || 'a linked calendar'}. Change it in that calendar.`, { ms: 6000 });
}
const q = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const itemAttrs = (i, day, style = '') => raw(` data-act="cal-item" data-cal-item data-coll="${i.ref.coll}" data-id="${q(i.ref.id)}" data-day="${day}" data-title="${q(i.title)}" data-cal="${q(i.calName || '')}" data-when="${hm(i)}" style="${i.color ? `--kc:${safeColour(i.color)};` : ''}${style}"${movable(i) && !narrow() ? ` draggable="true" data-cal-drag="${i.ref.coll}|${q(i.ref.id)}|${i.start}"` : ''}`);

function itemChip(i, day) {
  const multi = i.start !== i.end;
  const cls = ['cal-item', multi ? 'is-span' : '', i.allDay && !multi ? 'is-allday' : '', i.done ? 'is-done' : '', i.kind === 'linked' ? 'is-linked' : '', multi && day === i.start ? 'span-start' : '', multi && day === i.end ? 'span-end' : ''].filter(Boolean).join(' ');
  return html`<button type="button" class="${cls}"${itemAttrs(i, day)} title="${i.title}${i.calName ? ` · ${i.calName}` : ''}">
    ${multi ? '' : html`<i class="kdot k-${i.kind}"></i>`}${!multi && i.startTime ? html`<span class="num">${i.startTime}</span>` : ''}<span class="t">${i.title}</span>${i.repeats ? html`<span class="rep">${icon('repeat')}</span>` : ''}</button>`;
}

function toolbar() {
  const a = anchor(); const v = view();
  let title;
  if (v === 'month') title = html`<b>${MONTH_LONG[a.getMonth()]}</b> ${a.getFullYear()}`;
  else if (v === 'year') title = html`<b>${a.getFullYear()}</b>`;
  else if (v === 'day') title = html`<b>${a.getDate()} ${MONTH_LONG[a.getMonth()]}</b> ${a.getFullYear()} <span class="muted">${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][a.getDay()]}</span>`;
  else if (v === 'week') { const m = startOfWeek(a); const s = addDays(m, 6); title = html`<b>${MONTH_LONG[m.getMonth()]}${m.getMonth() !== s.getMonth() ? ` – ${MONTH_LONG[s.getMonth()]}` : ''}</b> ${s.getFullYear()}`; }
  else title = html`<b>From ${fmtDay(ymd(a))}</b>`;
  return html`<div class="cal-bar">
    <h3 class="cal-title">${title}</h3>
    <div class="tabs cal-views" role="tablist" aria-label="View">${VIEWS.map(([k, t]) => html`<button type="button" role="tab" aria-selected="${v === k}" class="tab-btn ${v === k ? 'on' : ''}" data-act="cal-view" data-value="${k}">${t}</button>`)}</div>
    <div class="cal-nav">
      <button type="button" class="icon-btn" data-act="cal-prev" aria-label="Previous">${icon('chevron-left')}</button>
      <button type="button" class="btn small" data-act="cal-today">Today</button>
      <button type="button" class="icon-btn" data-act="cal-next" aria-label="Next">${icon('chevron-right')}</button>
    </div>
    <div class="cal-search">${icon('search')}<input type="text" class="ghost" data-act="cal-q" value="${ui.q}" placeholder="Search" aria-label="Search events">${ui.q ? html`<button type="button" class="link-btn" data-act="cal-q-clear" aria-label="Clear the search">${icon('x')}</button>` : ''}</div>
  </div>`;
}

/* ---- Time grid (Day and Week) ---- */
/** Puts overlapping timed events side by side: [{ i, top, height, col, cols }] in minutes. Pure. */
export function layoutDay(items) {
  const ev = items.filter((i) => i.startTime).map((i) => {
    const s = toMin(i.startTime); let e = i.endTime ? toMin(i.endTime) : s + 60;
    if (e <= s) e = Math.min(1440, s + 30);
    return { i, s, e };
  }).sort((a, b) => a.s - b.s || b.e - a.e);
  const out = []; let group = []; let groupEnd = -1;
  const flush = () => {
    const cols = [];
    for (const g of group) {
      let c = cols.findIndex((end) => end <= g.s);
      if (c < 0) { c = cols.length; cols.push(0); }
      cols[c] = g.e; g.col = c;
    }
    for (const g of group) out.push({ i: g.i, top: g.s, height: g.e - g.s, col: g.col, cols: cols.length });
    group = [];
  };
  for (const g of ev) {
    if (g.s >= groupEnd && group.length) flush();
    group.push(g); groupEnd = Math.max(groupEnd, g.e);
  }
  if (group.length) flush();
  return out;
}
function timeGrid(items, days, td) {
  const map = byDay(items, days[0], days.length);
  const now = new Date(); const nowMin = now.getHours() * 60 + now.getMinutes();
  return html`<div class="tg ${days.length === 1 ? 'is-day' : ''}" style="--cols:${days.length}">
    <div class="tg-head"><span class="tg-gutter"></span>${days.map((d) => { const dt = parseYmd(d); return html`<button type="button" class="tg-dayhead ${d === td ? 'is-today' : ''}" data-act="cal-open-day" data-day="${d}"><span class="dow">${DOW_SHORT[(dt.getDay() + 6) % 7]}</span><span class="cal-num num">${dt.getDate()}</span></button>`; })}</div>
    <div class="tg-allday"><span class="tg-gutter tiny muted">all-day</span>${days.map((d) => {
      const list = map[d].filter((i) => !i.startTime || i.kind === 'blocked');
      return html`<div class="tg-adcell" data-cal-drop="${d}">${list.map((i) => (i.kind === 'blocked' ? html`<span class="cal-blocked">${i.title}</span>` : itemChip(i, d)))}</div>`;
    })}</div>
    <div class="tg-scroll" data-tg-scroll><div class="tg-body">
      <div class="tg-hours" aria-hidden="true">${Array.from({ length: 24 }, (_, h) => html`<span class="tg-h tiny muted">${h ? `${pad(h)}:00` : ''}</span>`)}</div>
      ${days.map((d) => html`<div class="tg-col ${d === td ? 'is-today' : ''} ${parseYmd(d).getDay() % 6 === 0 ? 'is-weekend' : ''}" data-act="cal-slot" data-day="${d}" data-cal-drop="${d}" data-cal-grid title="Click to add an event">
        ${layoutDay(map[d].filter((i) => i.startTime && i.kind !== 'blocked')).map((b) => html`<button type="button" class="tg-ev ${b.i.kind === 'linked' ? 'is-linked' : ''} ${ui.editing === b.i.ref.id ? 'is-sel' : ''} k-${b.i.kind}"${itemAttrs(b.i, d, `top:${(b.top / 60) * HOUR}rem;height:${Math.max(1.15, (b.height / 60) * HOUR)}rem;left:calc(${(b.col / b.cols) * 100}% + 1px);width:calc(${100 / b.cols}% - 3px);`)}>
          <span class="tg-t">${b.i.title}</span><span class="tg-time num">${hm(b.i)}${b.i.where ? ` · ${b.i.where}` : ''}</span></button>`)}
        ${d === td ? html`<span class="tg-now" style="top:${(nowMin / 60) * HOUR}rem"></span>` : ''}
      </div>`)}
    </div></div>
  </div>`;
}

function monthView(items, td) {
  const a = anchor();
  const first = new Date(a.getFullYear(), a.getMonth(), 1);
  const start = startOfWeek(first);
  const days = byDay(items, ymd(start), 42);
  const keys = Object.keys(days);
  const weeks = [];
  for (let w = 0; w < 6; w++) weeks.push(keys.slice(w * 7, w * 7 + 7));
  if (weeks[5][0] && parseYmd(weeks[5][0]).getMonth() !== a.getMonth()) weeks.pop();
  return html`<div class="cal-month" role="grid" aria-label="${MONTH_LONG[a.getMonth()]} ${a.getFullYear()}">
    <div class="cal-dows" role="row">${DOW_SHORT.map((d) => html`<span role="columnheader">${d}</span>`)}</div>
    ${weeks.map((wk) => html`<div class="cal-week" role="row">${wk.map((d) => {
      const date = parseYmd(d);
      const list = days[d];
      const blocked = list.find((i) => i.kind === 'blocked');
      const shown = list.filter((i) => i.kind !== 'blocked');
      const cls = ['cal-cell', date.getMonth() !== a.getMonth() ? 'is-out' : '', d === td ? 'is-today' : '', d < td ? 'is-past' : '', blocked ? 'is-blocked' : '', ui.sel === d ? 'is-sel' : '', date.getDay() === 0 || date.getDay() === 6 ? 'is-weekend' : ''].filter(Boolean).join(' ');
      return html`<div class="${cls}" role="gridcell" data-act="cal-day" data-day="${d}" data-cal-drop="${d}" tabindex="0" aria-label="${fmtDay(d)}${shown.length ? `, ${shown.length} item${shown.length > 1 ? 's' : ''}` : ''}">
        <span class="cal-num num" data-act="cal-open-day" data-day="${d}" title="Open the day">${date.getDate()}</span>
        ${blocked ? html`<span class="cal-blocked">${blocked.title}</span>` : ''}
        <div class="cal-items">${shown.slice(0, 4).map((i) => itemChip(i, d))}${shown.length > 4 ? html`<span class="cal-more">+${shown.length - 4} more</span>` : ''}</div>
      </div>`;
    })}</div>`)}
  </div>`;
}

function yearView(items, td) {
  const y = anchor().getFullYear();
  const busy = new Set();
  for (const i of items) {
    if (i.kind === 'blocked' || i.start.slice(0, 4) > String(y) || (i.end || i.start).slice(0, 4) < String(y)) continue;
    let d = parseYmd(i.start); const e = parseYmd(i.end || i.start);
    for (let k = 0; d <= e && k < 400; k++, d = addDays(d, 1)) busy.add(ymd(d));
  }
  return html`<div class="cal-year">${Array.from({ length: 12 }, (_, m) => {
    const first = new Date(y, m, 1); const start = startOfWeek(first);
    const cells = Array.from({ length: 42 }, (_, k) => addDays(start, k));
    return html`<section class="cy-month"><button type="button" class="cy-name" data-act="cal-go" data-day="${ymd(first)}" data-coll="">${MONTH_LONG[m]}</button>
      <div class="cy-grid">${DOW_SHORT.map((d) => html`<span class="tiny muted">${d[0]}</span>`)}${cells.map((d) => { const k = ymd(d); return d.getMonth() !== m ? html`<span></span>` : html`<button type="button" class="cy-day ${k === td ? 'is-today' : ''} ${busy.has(k) ? 'has' : ''}" data-act="cal-open-day" data-day="${k}" aria-label="${fmtDay(k)}">${d.getDate()}</button>`; })}</div></section>`;
  })}</div>`;
}

function listView(items, td) {
  const from = ymd(anchor());
  const days = byDay(items, from, 60);
  for (const [d, l] of Object.entries(days)) days[d] = l.filter((i) => i.kind !== 'blocked' && (i.start === d || d === from));
  const rows = Object.entries(days).filter(([, l]) => l.length);
  if (!rows.length) return html`<div class="pin-empty"><p class="muted">Nothing in the next 60 days.</p><button type="button" class="btn small" data-act="cal-new">${icon('plus')} Event</button></div>`;
  return html`<ol class="cal-agenda">${rows.map(([d, list]) => {
    const date = parseYmd(d);
    return html`<li class="${d === td ? 'is-today' : ''}">
      <button type="button" class="ag-day" data-act="cal-open-day" data-day="${d}"><span class="dow">${DOW_SHORT[(date.getDay() + 6) % 7]}</span><span class="cal-num num">${date.getDate()}</span><span class="mon">${MONTH_SHORT[date.getMonth()]}</span></button>
      <div class="ag-items">${list.map((i) => html`<button type="button" class="ag-item ${i.done ? 'is-done' : ''}"${itemAttrs(i, d)}>
        <i class="kdot k-${i.kind}"></i><span class="num ag-time">${hm(i) || (i.start !== i.end ? `${fmtDay(i.start)} – ${fmtDay(i.end)}` : 'All day')}</span><span class="ag-title">${i.title}${i.where ? html` <span class="muted tiny">· ${i.where}</span>` : ''}</span>${i.calName ? html`<span class="muted tiny">${i.calName}</span>` : ''}</button>`)}</div>
    </li>`;
  })}</ol>`;
}
/** Search: every event (yours and Apple Calendar's) whose title, place or notes match. */
function searchView(items, td) {
  const s = ui.q.trim().toLowerCase();
  const evs = store.list('events');
  const hit = items.filter((i) => i.kind !== 'blocked' && (String(i.title).toLowerCase().includes(s) || String(i.where || '').toLowerCase().includes(s)
    || (i.ref.coll === 'events' && String((evs.find((e) => e.id === i.ref.id) || {}).notes || '').toLowerCase().includes(s))));
  const seen = new Set(); const uniq = [];
  for (const i of hit.sort((a, b) => a.start.localeCompare(b.start))) { const k = `${i.ref.coll}:${i.ref.id}:${i.start}`; if (!seen.has(k)) { seen.add(k); uniq.push(i); } }
  if (!uniq.length) return html`<p class="muted">Nothing matches “${ui.q}”.</p>`;
  const upcoming = uniq.filter((i) => (i.end || i.start) >= td).slice(0, 60);
  const past = uniq.filter((i) => (i.end || i.start) < td).slice(-30).reverse();
  const rowsOf = (list) => html`<ul class="cal-results">${list.map((i) => html`<li><button type="button" class="ag-item" data-act="cal-go" data-day="${i.start}" data-coll="${i.ref.coll}" data-id="${q(i.ref.id)}"${i.color ? raw(` style="--kc:${safeColour(i.color)}"`) : ''}><i class="kdot k-${i.kind}"></i><span class="num ag-time">${fmtDate(i.start)}</span><span class="ag-title">${i.title}${hm(i) ? html` <span class="muted tiny">${hm(i)}</span>` : ''}</span>${i.calName ? html`<span class="muted tiny">${i.calName}</span>` : ''}</button></li>`)}</ul>`;
  return html`<div class="cal-search-results">${upcoming.length ? html`<h5>Coming up · ${upcoming.length}</h5>${rowsOf(upcoming)}` : ''}${past.length ? html`<h5>Past</h5>${rowsOf(past)}` : ''}</div>`;
}

function dayPanel(items, d) {
  const list = (byDay(items, d, 1)[d] || []);
  return html`<aside class="cal-side" aria-label="${fmtDay(d)}">
    <div class="row-between"><h4>${fmtDay(d)}</h4><button type="button" class="icon-btn small" data-act="cal-day-close" aria-label="Close">${icon('x')}</button></div>
    <form class="quick-add" data-form="cal-quick" data-day="${d}"><input name="q" class="ghost" placeholder="Add: 18:00 Dinner" aria-label="New event on ${fmtDay(d)}" autocomplete="off"></form>
    ${list.length ? html`<div class="day-list">${list.map((i) => html`<button type="button" class="ag-item ${i.done ? 'is-done' : ''}"${itemAttrs(i, d)}>
      <i class="kdot k-${i.kind}"></i><span class="num ag-time">${hm(i) || 'All day'}</span><span class="ag-title">${i.title}</span></button>`)}</div>` : html`<p class="muted small">Nothing yet. Type above and press Enter.</p>`}
  </aside>`;
}

/** The inspector: everything about one event, like Apple Calendar's. */
function inspector(e) {
  const goals = realGoals(store.getDoc()); const projects = store.list('projects'); const places = store.list('places');
  const colors = store.getDoc().settings.eventColors || {};
  const freq = (e.repeat && e.repeat.freq) || 'none';
  const occ = ui.occ && ui.occ !== e.start && freq !== 'none' ? ui.occ : null;
  return html`<aside class="cal-side cal-insp" aria-label="Edit event">
    <div class="row-between"><span class="lbl">${icon('calendar')} Event</span><button type="button" class="icon-btn small" data-act="cal-close-edit" aria-label="Close">${icon('x')}</button></div>
    ${field('events', e, 'title', { cls: 'title-input', label: 'Title' })}
    ${field('events', e, 'location', { placeholder: 'Add location or video call', cls: 'ci-loc', label: 'Location' })}
    <div class="ci-group">
      <label class="ci-row"><span>All-day</span><input type="checkbox" class="switch" data-act="cal-allday" data-id="${e.id}" ${e.allDay ? raw('checked') : ''}></label>
      <div class="ci-row"><span>starts</span><span class="ci-when"><input type="date" class="ghost" data-act="cal-when" data-key="start" data-id="${e.id}" value="${e.start}" aria-label="Start date">${e.allDay ? '' : html`<input type="time" class="ghost" data-act="cal-when" data-key="startTime" data-id="${e.id}" value="${e.startTime || ''}" aria-label="Start time">`}</span></div>
      <div class="ci-row"><span>ends</span><span class="ci-when"><input type="date" class="ghost" data-act="cal-when" data-key="end" data-id="${e.id}" value="${e.end || e.start}" min="${e.start}" aria-label="End date">${e.allDay ? '' : html`<input type="time" class="ghost" data-act="cal-when" data-key="endTime" data-id="${e.id}" value="${e.endTime || ''}" aria-label="End time">`}</span></div>
      <label class="ci-row"><span>repeat</span><select class="ghost sel" data-act="cal-repeat" data-id="${e.id}" aria-label="Repeat">${REPEATS.map(([v, t]) => html`<option value="${v}" ${freq === v ? raw('selected') : ''}>${t}</option>`)}</select></label>
      ${freq !== 'none' ? html`<label class="ci-row"><span>end repeat</span><input type="date" class="ghost" data-act="cal-repeat-until" data-id="${e.id}" value="${e.repeat.until || ''}" min="${e.start}" aria-label="End repeat (empty: never)"></label>` : ''}
    </div>
    <div class="ci-group">
      <label class="ci-row"><span>calendar</span><span class="ci-cal"><i class="dot" style="background:${safeColour(e.color || colors[e.kind])}"></i>${select('events', e, 'kind', KINDS, { label: 'Calendar' })}</span></label>
      <div class="ci-row"><span>look</span>${styleTools('events', e, { label: 'Event colour' })}</div>
    </div>
    <div class="ci-group">
      ${field('events', e, 'url', { placeholder: 'Add URL', label: 'URL' })}
      ${e.url && /^https?:\/\//.test(e.url) ? html`<a class="small" href="${e.url}" target="_blank" rel="noopener noreferrer">${icon('external-link')} Open the link</a>` : ''}
      ${textarea('events', e, 'notes', { rows: 3, placeholder: 'Add notes' })}
    </div>
    <details class="ci-links"><summary class="small">Place, goal, project</summary>
      <label>Place ${select('events', e, 'placeId', [['', '—'], ...places.map((p) => [p.id, p.name])])}</label>
      <label>Goal ${select('events', e, 'goalId', [['', '—'], ...goals.map((g) => [g.id, g.title])])}</label>
      <label>Project ${select('events', e, 'projectId', [['', '—'], ...projects.map((p) => [p.id, p.title])])}</label></details>
    <div class="row">
      <button type="button" class="btn small" data-act="cal-dup" data-id="${e.id}">${icon('copy')} Duplicate</button>
      <button type="button" class="btn small" data-act="cal-ics" data-id="${e.id}">${icon('download')} .ics</button>
      ${occ ? html`<button type="button" class="btn small" data-act="cal-skip" data-id="${e.id}" data-day="${occ}">Delete ${fmtDay(occ)} only</button>` : ''}
      <button type="button" class="btn small btn-danger" data-act="cal-delete" data-id="${e.id}">${icon('trash-2')} Delete${freq !== 'none' ? ' all' : ''}</button>
    </div>
    <p class="muted tiny">Shows in Apple Calendar through your Atlas subscription (Settings → Calendar feed).</p>
  </aside>`;
}

export function calendarPanel(ctx, params) {
  if (params[0] && /^\d{4}-\d{2}-\d{2}$/.test(params[0])) { ui.date = params[0]; ui.sel = params[0]; params.length = 0; ui.scrolled = ''; }
  const items = datedItems(ctx.doc, ctx.ext);
  const e = ui.editing ? store.get('events', ui.editing) : null;
  const v = view();
  const side = e && !e.deletedAt ? inspector(e) : ui.sel && v !== 'day' && v !== 'week' ? dayPanel(items, ui.sel) : '';
  const td = ymd(new Date());
  let main;
  if (ui.q.trim()) main = searchView(items, td);
  else if (v === 'day') main = timeGrid(items, [ymd(anchor())], td);
  else if (v === 'week') { const mon = startOfWeek(anchor()); main = timeGrid(items, Array.from({ length: 7 }, (_, i) => ymd(addDays(mon, i))), td); }
  else if (v === 'year') main = yearView(items, td);
  else if (v === 'list') main = listView(items, td);
  else main = monthView(items, td);
  const body = html`${toolbar()}<div class="cal-wrap ${side ? 'with-side' : ''}"><div class="cal" data-calendar>${main}</div>${side}</div>`;
  const actionsHtml = html`<button type="button" class="btn small btn-primary" data-act="cal-new">${icon('plus')} New event</button>`;
  return panelShell({ title: 'Calendar', sub: 'Click an hour to add · drag to move · Apple Calendar in its colours', body, actionsHtml, wide: true });
}

/* Drag an event to another day (month) or hour (day / week). */
let drag = null;
if (typeof document !== 'undefined') {
  document.addEventListener('dragstart', (e) => {
    const el = e.target.closest?.('[data-cal-drag]');
    if (!el) return;
    const [coll, id, start] = el.dataset.calDrag.split('|');
    const r = el.getBoundingClientRect();
    drag = { coll, id, start, grabY: e.clientY - r.top, from: el.dataset.day };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  });
  document.addEventListener('dragover', (e) => {
    if (!drag) return;
    const cell = e.target.closest('[data-cal-drop]');
    if (!cell) return;
    e.preventDefault();
    document.querySelectorAll('.drop-on').forEach((x) => x !== cell && x.classList.remove('drop-on'));
    cell.classList.add('drop-on');
  });
  document.addEventListener('drop', (e) => {
    if (!drag) return;
    const cell = e.target.closest('[data-cal-drop]');
    if (!cell) return;
    e.preventDefault();
    let time = null;
    if (cell.hasAttribute('data-cal-grid')) {
      const r = cell.getBoundingClientRect();
      time = toHm(Math.round((((e.clientY - drag.grabY - r.top) / r.height) * 24 * 60) / 15) * 15);
    }
    moveItem(drag, cell.dataset.calDrop, time);
  });
  document.addEventListener('dragend', () => { drag = null; document.querySelectorAll('.drop-on').forEach((x) => x.classList.remove('drop-on')); });
}

/** Moves an item to another day (and, for an event dropped in a time grid, another hour). A
 * repeating event moves as a whole series, by the same number of days. */
export function moveItem({ coll, id, start, from }, to, time = null) {
  if (!to) return;
  const delta = Math.round((parseYmd(to) - parseYmd(from || start)) / 86400000);
  if (coll === 'events') {
    const ev = store.get('events', id); if (!ev) return;
    const before = { start: ev.start, end: ev.end, startTime: ev.startTime, endTime: ev.endTime, allDay: ev.allDay };
    const next = { start: ymd(addDays(parseYmd(ev.start), delta)), end: ymd(addDays(parseYmd(ev.end || ev.start), delta)) };
    if (time) {
      const len = ev.startTime && ev.endTime ? toMin(ev.endTime) - toMin(ev.startTime) : 60;
      Object.assign(next, { allDay: false, startTime: time, endTime: toHm(toMin(time) + Math.max(15, len)) });
    }
    if (!delta && (!time || time === ev.startTime)) return;
    store.update('events', id, next);
    toast(`Moved to ${fmtDay(to)}${time ? ` ${time}` : ''}${ev.repeat && ev.repeat.freq ? ' (the whole series)' : ''}`, { undo: () => store.update('events', id, before) });
  } else {
    if (!delta) return;
    const key = coll === 'projects' ? 'deadline' : 'due';
    const rec = store.get(coll, id); if (!rec) return;
    const was = rec[key];
    store.update(coll, id, { [key]: to });
    toast(`Moved to ${fmtDay(to)}`, { undo: () => store.update(coll, id, { [key]: was }) });
  }
  document.dispatchEvent(new CustomEvent('atlas:redraw'));
}

/** After the panel is drawn: a time grid opens around 7:00 (or the hour before now), once per visit. */
export function mountCalendar(root) {
  const sc = root && root.querySelector && root.querySelector('[data-tg-scroll]');
  if (!sc) return;
  const key = `${view()}|${ui.date || ''}`;
  if (ui.scrolled === key) return;
  ui.scrolled = key;
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const h = Math.max(0, Math.min(new Date().getHours() - 1, 7));
  sc.scrollTop = h * HOUR * rem;
}
export { fmtDate };
