// Calendar: month, week and agenda views drawn by Atlas itself (no library), in the board's
// black-and-white style: your events (never reminders), milestones, project deadlines, trips,
// Apple Calendar (grey, read-only) and exam weeks shaded. Click a day to see it and add to it,
// click an event to edit it beside the calendar, drag an event onto another day to move it.
import { html, raw, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { datedItems, byDay } from '../modules/select.js';
import { ymd, parseYmd, addDays, addMonths, startOfWeek, fmtDay, fmtDate, DOW_SHORT, MONTH_LONG } from '../modules/dates.js';
import { panelShell, field, textarea, select, act, toast, removeWithUndo } from '../modules/ui.js';
import { buildIcs, docToIcsItems } from '../modules/ics.js';

const safeColour = (c) => (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c : 'var(--muted)');

export const KINDS = [['personal', 'Personal'], ['trip', 'Trip'], ['deadline', 'Deadline'], ['exam', 'Exam'], ['work', 'Work'], ['custom', 'Other']];
const ui = { editing: null, view: '', date: null, sel: null };

act('cal-new', () => { const e = newEvent(ymd(new Date())); ui.editing = e.id; });
act('cal-close-edit', () => { ui.editing = null; });
act('cal-delete', (el) => { removeWithUndo('events', el.dataset.id, 'Event deleted'); ui.editing = null; });
act('cal-allday', (el) => {
  const e = store.get('events', el.dataset.id);
  store.update('events', e.id, { allDay: !e.allDay, startTime: e.allDay ? '09:00' : null, endTime: e.allDay ? '10:00' : null });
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

export function newEvent(start, fields = {}) {
  return store.add('events', { title: 'New event', start, end: start, allDay: true, startTime: null, endTime: null, kind: 'personal', notes: '', placeId: null, goalId: '', projectId: '', ...fields });
}

const VIEWS = [['month', 'Month'], ['week', 'Week'], ['agenda', 'Agenda']];
const narrow = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 699px)').matches;
const view = () => ui.view || (narrow() ? 'agenda' : 'month');
const anchor = () => parseYmd(ui.date || ymd(new Date()));
const hm = (i) => (i.startTime ? `${i.startTime}${i.endTime && i.endTime !== i.startTime ? `–${i.endTime}` : ''}` : '');
const movable = (i) => ['events', 'reminders', 'milestones', 'projects'].includes(i.ref.coll);

act('cal-view', (el) => { ui.view = el.dataset.value; });
act('cal-prev', () => { ui.date = ymd(view() === 'month' ? addMonths(anchor(), -1) : addDays(anchor(), view() === 'week' ? -7 : -30)); });
act('cal-next', () => { ui.date = ymd(view() === 'month' ? addMonths(anchor(), 1) : addDays(anchor(), view() === 'week' ? 7 : 30)); });
act('cal-today', () => { ui.date = ymd(new Date()); ui.sel = ui.date; });
act('cal-day', (el, ev) => {
  if (ev && ev.target.closest('[data-cal-item]')) return;
  ui.sel = el.dataset.day; ui.editing = null;
});
act('cal-item', (el) => openItem(el.dataset.coll, el.dataset.id, el));
act('cal-day-close', () => { ui.sel = null; });
act('form-cal-quick', (f, v, input) => {
  if (!v) return;
  const day = f.dataset.day;
  const m = /^(\d{1,2})[:h.](\d{2})?\s+(.+)$/.exec(v);
  const fields = m ? { allDay: false, startTime: `${m[1].padStart(2, '0')}:${m[2] || '00'}`, endTime: `${String(Math.min(23, +m[1] + 1)).padStart(2, '0')}:${m[2] || '00'}` } : {};
  const e = newEvent(day, { title: m ? m[3] : v, ...fields });
  input.value = '';
  toast(`Added: ${e.title} · ${fmtDay(day)}`, { undo: () => store.purge('events', e.id) });
});

function openItem(coll, id, el) {
  if (coll === 'events') { ui.editing = id; return; }
  if (coll === 'reminders') location.hash = `#/reminders/${id}`;
  else if (coll === 'milestones') { const m = store.get('milestones', id); if (m) location.hash = `#/goal/${m.goalId}`; }
  else if (coll === 'projects') location.hash = `#/project/${id}`;
  else if (coll === 'blocked') location.hash = '#/settings/blocked';
  else if (coll === 'linked') toast(`${el?.dataset.title || 'Event'} · from ${el?.dataset.cal || 'Apple Calendar'}. Change it in that calendar.`, { ms: 5000 });
}

function itemChip(i, day, { full = false } = {}) {
  const multi = i.start !== i.end;
  const cls = ['cal-item', multi ? 'is-span' : '', i.allDay && !multi ? 'is-allday' : '', i.done ? 'is-done' : '', i.kind === 'linked' ? 'is-linked' : '', multi && day === i.start ? 'span-start' : '', multi && day === i.end ? 'span-end' : ''].filter(Boolean).join(' ');
  const showTitle = true;
  return html`<button type="button" class="${cls}" data-act="cal-item" data-cal-item data-coll="${i.ref.coll}" data-id="${i.ref.id}" data-title="${i.title}" data-cal="${i.calName || ''}"
    ${movable(i) && !narrow() ? raw(`draggable="true" data-cal-drag="${i.ref.coll}:${i.ref.id}:${i.start}"`) : ''} title="${i.title}${i.calName ? ` · ${i.calName}` : ''}"${i.color ? raw(` style="--kc:${safeColour(i.color)}"`) : ''}>
    ${multi ? '' : html`<i class="kdot k-${i.kind}"></i>`}${!multi && i.startTime ? html`<span class="num">${i.startTime}</span>` : ''}<span class="t">${showTitle ? i.title : raw('&nbsp;')}</span></button>`;
}

function toolbar() {
  const a = anchor(); const v = view();
  let title;
  if (v === 'month') title = `${MONTH_LONG[a.getMonth()]} ${a.getFullYear()}`;
  else if (v === 'week') { const m = startOfWeek(a); const s = addDays(m, 6); title = `${m.getDate()} ${m.getMonth() !== s.getMonth() ? MONTH_LONG[m.getMonth()].slice(0, 3) + ' ' : ''}– ${s.getDate()} ${MONTH_LONG[s.getMonth()].slice(0, 3)} ${s.getFullYear()}`; }
  else title = `From ${fmtDay(ymd(a))}`;
  return html`<div class="cal-bar">
    <div class="cal-nav">
      <button type="button" class="icon-btn" data-act="cal-prev" aria-label="Previous">${icon('chevron-left')}</button>
      <button type="button" class="icon-btn" data-act="cal-next" aria-label="Next">${icon('chevron-right')}</button>
      <button type="button" class="btn small" data-act="cal-today">Today</button>
    </div>
    <h3 class="cal-title">${title}</h3>
    <div class="tabs" role="tablist" aria-label="View">${VIEWS.map(([k, t]) => html`<button type="button" role="tab" aria-selected="${v === k}" class="tab-btn ${v === k ? 'on' : ''}" data-act="cal-view" data-value="${k}">${t}</button>`)}</div>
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
        <span class="cal-num num">${date.getDate()}</span>
        ${blocked ? html`<span class="cal-blocked">${blocked.title}</span>` : ''}
        <div class="cal-items">${shown.slice(0, 3).map((i) => itemChip(i, d))}${shown.length > 3 ? html`<span class="cal-more">+${shown.length - 3} more</span>` : ''}</div>
      </div>`;
    })}</div>`)}
  </div>`;
}

function weekView(items, td) {
  const mon = startOfWeek(anchor());
  const days = byDay(items, ymd(mon), 7);
  return html`<div class="cal-weekcols">${Object.entries(days).map(([d, list]) => {
    const date = parseYmd(d);
    const blocked = list.find((i) => i.kind === 'blocked');
    const shown = list.filter((i) => i.kind !== 'blocked');
    return html`<section class="cal-col ${d === td ? 'is-today' : ''} ${d < td ? 'is-past' : ''} ${ui.sel === d ? 'is-sel' : ''}" data-act="cal-day" data-day="${d}" data-cal-drop="${d}">
      <header><span class="dow">${DOW_SHORT[(date.getDay() + 6) % 7]}</span><span class="cal-num num">${date.getDate()}</span></header>
      ${blocked ? html`<span class="cal-blocked">${blocked.title}</span>` : ''}
      <div class="cal-items">${shown.map((i) => itemChip(i, d, { full: true }))}</div>
      ${shown.length ? '' : html`<p class="muted tiny">Free</p>`}
    </section>`;
  })}</div>`;
}

function agendaView(items, td) {
  const from = ymd(anchor());
  const days = byDay(items, from, 45);
  for (const [d, l] of Object.entries(days)) days[d] = l.filter((i) => i.kind !== 'blocked' && (i.start === d || d === from));
  const rows = Object.entries(days).filter(([, l]) => l.length);
  if (!rows.length) return html`<div class="pin-empty"><p class="muted">Nothing in the next 45 days.</p><button type="button" class="btn small" data-act="cal-new">${icon('plus')} Event</button></div>`;
  return html`<ol class="cal-agenda">${rows.map(([d, list]) => {
    const date = parseYmd(d);
    return html`<li class="${d === td ? 'is-today' : ''}">
      <button type="button" class="ag-day" data-act="cal-day" data-day="${d}"><span class="dow">${DOW_SHORT[(date.getDay() + 6) % 7]}</span><span class="cal-num num">${date.getDate()}</span><span class="mon">${MONTH_LONG[date.getMonth()].slice(0, 3)}</span></button>
      <div class="ag-items">${list.filter((i) => i.kind !== 'blocked').map((i) => html`<button type="button" class="ag-item ${i.done ? 'is-done' : ''}" data-act="cal-item" data-cal-item data-coll="${i.ref.coll}" data-id="${i.ref.id}" data-title="${i.title}" data-cal="${i.calName || ''}"${i.color ? raw(` style="--kc:${safeColour(i.color)}"`) : ''}>
        <i class="kdot k-${i.kind}"></i><span class="num ag-time">${hm(i) || (i.start !== i.end ? `${fmtDay(i.start)} – ${fmtDay(i.end)}` : 'All day')}</span><span class="ag-title">${i.title}</span>${i.calName ? html`<span class="muted tiny">${i.calName}</span>` : ''}</button>`)}</div>
    </li>`;
  })}</ol>`;
}

function dayPanel(items, d) {
  const list = (byDay(items, d, 1)[d] || []);
  return html`<aside class="cal-side" aria-label="${fmtDay(d)}">
    <div class="row-between"><h4>${fmtDay(d)}</h4><button type="button" class="icon-btn small" data-act="cal-day-close" aria-label="Close">${icon('x')}</button></div>
    <form class="quick-add" data-form="cal-quick" data-day="${d}"><input name="q" class="ghost" placeholder="Add: 18:00 Dinner" aria-label="New event on ${fmtDay(d)}" autocomplete="off"></form>
    ${list.length ? html`<div class="day-list">${list.map((i) => html`<button type="button" class="ag-item ${i.done ? 'is-done' : ''}" data-act="cal-item" data-coll="${i.ref.coll}" data-id="${i.ref.id}" data-title="${i.title}" data-cal="${i.calName || ''}"${i.color ? raw(` style="--kc:${safeColour(i.color)}"`) : ''}>
      <i class="kdot k-${i.kind}"></i><span class="num ag-time">${hm(i) || 'All day'}</span><span class="ag-title">${i.title}</span></button>`)}</div>` : html`<p class="muted small">Nothing yet. Type above and press Enter.</p>`}
  </aside>`;
}

export function calendarPanel(ctx, params) {
  if (params[0] && /^\d{4}-\d{2}-\d{2}$/.test(params[0])) { ui.date = params[0]; ui.sel = params[0]; params.length = 0; }
  const items = datedItems(ctx.doc, ctx.ext);
  const e = ui.editing ? store.get('events', ui.editing) : null;
  const goals = store.list('goals'); const projects = store.list('projects'); const places = store.list('places');
  const side = e && !e.deletedAt ? html`<aside class="cal-side" aria-label="Edit event">
      <div class="row-between"><h4>Event</h4><button type="button" class="icon-btn small" data-act="cal-close-edit" aria-label="Close">${icon('x')}</button></div>
      ${field('events', e, 'title', { cls: 'title-input', label: 'Title' })}
      <label>Kind ${select('events', e, 'kind', KINDS)}</label>
      <div class="row"><label>From ${field('events', e, 'start', { type: 'date' })}</label>
      <label>To ${field('events', e, 'end', { type: 'date' })}</label></div>
      <label class="check-label"><input type="checkbox" data-act="cal-allday" data-id="${e.id}" ${e.allDay ? raw('checked') : ''}> All day</label>
      ${e.allDay ? '' : html`<div class="row"><label>Start ${field('events', e, 'startTime', { type: 'time' })}</label><label>End ${field('events', e, 'endTime', { type: 'time' })}</label></div>`}
      <label>Place ${select('events', e, 'placeId', [['', '—'], ...places.map((p) => [p.id, p.name])])}</label>
      <label>Goal ${select('events', e, 'goalId', [['', '—'], ...goals.map((g) => [g.id, g.title])])}</label>
      <label>Project ${select('events', e, 'projectId', [['', '—'], ...projects.map((p) => [p.id, p.title])])}</label>
      <label>Notes ${textarea('events', e, 'notes', { rows: 3 })}</label>
      <div class="row"><button type="button" class="btn small" data-act="cal-ics" data-id="${e.id}">${icon('download')} .ics</button>
      <button type="button" class="btn small btn-danger" data-act="cal-delete" data-id="${e.id}">${icon('trash-2')} Delete</button></div>
    </aside>` : ui.sel ? dayPanel(items, ui.sel) : '';
  const td = ymd(new Date());
  const v = view();
  const main = v === 'week' ? weekView(items, td) : v === 'agenda' ? agendaView(items, td) : monthView(items, td);
  const body = html`${toolbar()}<div class="cal-wrap ${side ? 'with-side' : ''}"><div class="cal" data-calendar>${main}</div>${side}</div>`;
  const actionsHtml = html`<button type="button" class="btn small" data-act="cal-new">${icon('plus')} Event</button>`;
  return panelShell({ title: 'Calendar', sub: 'Click a day to add · drag an event to move it', body, actionsHtml, wide: true });
}

/* Drag an event onto another day (mouse; on a phone, open it and change the date). */
let drag = null;
if (typeof document !== 'undefined') {
  document.addEventListener('dragstart', (e) => {
    const el = e.target.closest?.('[data-cal-drag]');
    if (!el) return;
    const [coll, id, start] = el.dataset.calDrag.split(':');
    drag = { coll, id, start };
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
    if (cell) { e.preventDefault(); moveItem(drag, cell.dataset.calDrop); }
  });
  document.addEventListener('dragend', () => { drag = null; document.querySelectorAll('.drop-on').forEach((x) => x.classList.remove('drop-on')); });
}

export function moveItem({ coll, id, start }, to) {
  if (!to || to === start) return;
  const delta = Math.round((parseYmd(to) - parseYmd(start)) / 86400000);
  if (coll === 'events') {
    const ev = store.get('events', id); if (!ev) return;
    const before = { start: ev.start, end: ev.end };
    store.update('events', id, { start: ymd(addDays(parseYmd(ev.start), delta)), end: ymd(addDays(parseYmd(ev.end || ev.start), delta)) });
    toast(`Moved to ${fmtDay(to)}`, { undo: () => store.update('events', id, before) });
  } else {
    const key = coll === 'projects' ? 'deadline' : 'due';
    const rec = store.get(coll, id); if (!rec) return;
    const was = rec[key];
    store.update(coll, id, { [key]: to });
    toast(`Moved to ${fmtDay(to)}`, { undo: () => store.update(coll, id, { [key]: was }) });
  }
  document.dispatchEvent(new CustomEvent('atlas:redraw'));
}

/** Kept for main.js: the calendar draws itself with the panel now. */
export function mountCalendar() {}
export { fmtDate };
