// Calendar: month, week, list and year views (FullCalendar 7, loaded on first open) with your
// events, dated reminders, milestones, project deadlines, trips, and exam weeks shaded behind.
// Drag to move, stretch to change the length, click an empty day to add, click to edit beside it.
import { html, raw, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { datedItems } from '../modules/select.js';
import { ymd, parseYmd, addDays, fmtDay, fmtDate } from '../modules/dates.js';
import { panelShell, field, textarea, select, act, toast, removeWithUndo } from '../modules/ui.js';
import { LIBS } from '../modules/config.js';
import { loadScript } from '../modules/map.js';
import { buildIcs, docToIcsItems } from '../modules/ics.js';

export const KINDS = [['personal', 'Personal'], ['trip', 'Trip'], ['deadline', 'Deadline'], ['exam', 'Exam'], ['work', 'Work'], ['custom', 'Other']];
const ui = { editing: null, view: 'dayGridMonth', date: null };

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

export function calendarPanel(ctx, params) {
  if (params[0] && /^\d{4}-\d{2}-\d{2}$/.test(params[0])) { ui.date = params[0]; params.length = 0; }
  const e = ui.editing ? store.get('events', ui.editing) : null;
  const goals = store.list('goals'); const projects = store.list('projects'); const places = store.list('places');
  const side = e && !e.deletedAt ? html`<aside class="cal-side" aria-label="Edit event">
      <div class="row-between"><h4>Event</h4><button type="button" class="icon-btn small" data-act="cal-close-edit" aria-label="Close">${icon('x')}</button></div>
      ${field('events', e, 'title', { cls: 'title-input', label: 'Title' })}
      <label>Kind ${select('events', e, 'kind', KINDS)}</label>
      <label>From ${field('events', e, 'start', { type: 'date' })}</label>
      <label>To ${field('events', e, 'end', { type: 'date' })}</label>
      <label class="check-label"><input type="checkbox" data-act="cal-allday" data-id="${e.id}" ${e.allDay ? raw('checked') : ''}> All day</label>
      ${e.allDay ? '' : html`<div class="row"><label>Start ${field('events', e, 'startTime', { type: 'time' })}</label><label>End ${field('events', e, 'endTime', { type: 'time' })}</label></div>`}
      <label>Place ${select('events', e, 'placeId', [['', '—'], ...places.map((p) => [p.id, p.name])])}</label>
      <label>Goal ${select('events', e, 'goalId', [['', '—'], ...goals.map((g) => [g.id, g.title])])}</label>
      <label>Project ${select('events', e, 'projectId', [['', '—'], ...projects.map((p) => [p.id, p.title])])}</label>
      <label>Notes ${textarea('events', e, 'notes', { rows: 3 })}</label>
      <div class="row"><button type="button" class="btn small" data-act="cal-ics" data-id="${e.id}">${icon('download')} Download .ics</button>
      <button type="button" class="btn small btn-danger" data-act="cal-delete" data-id="${e.id}">${icon('trash-2')} Delete</button></div>
    </aside>` : '';
  const body = html`<div class="cal-wrap ${side ? 'with-side' : ''}"><div class="cal" data-keep="calendar" data-calendar><p class="muted">Loading the calendar…</p></div>${side}</div>`;
  const actionsHtml = html`<button type="button" class="btn small" data-act="cal-new">${icon('plus')} Event</button>`;
  return panelShell({ title: 'Calendar', sub: 'Drag to move · stretch to change length · click a day to add', body, actionsHtml, wide: true });
}

let cal = null;
let calEl = null;
let fcReady = null;
function loadFullCalendar() {
  if (fcReady) return fcReady;
  for (const href of LIBS.fullcalendarCss) {
    if (!document.querySelector(`link[href="${href}"]`)) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.append(l); }
  }
  fcReady = loadScript(LIBS.temporal).then(() => loadScript(LIBS.fullcalendar)).then(() => loadScript(LIBS.fullcalendarTheme));
  fcReady.catch(() => { fcReady = null; });
  return fcReady;
}

function toFc(items, colors) {
  return items.map((i) => {
    const c = i.color || colors[i.kind] || '#868E96';
    if (i.kind === 'blocked') return { id: i.id, title: i.title, start: i.start, end: ymd(addDays(parseYmd(i.end || i.start), 1)), allDay: true, display: 'background', color: '#9AA0A6', extendedProps: { ref: i.ref } };
    const allDay = i.allDay || !i.startTime;
    return {
      id: i.id, title: i.title, allDay,
      start: allDay ? i.start : `${i.start}T${i.startTime}`,
      end: allDay ? ymd(addDays(parseYmd(i.end || i.start), 1)) : `${i.end || i.start}T${i.endTime || i.startTime}`,
      color: c, backgroundColor: c, borderColor: c, textColor: '#fff',
      editable: i.ref.coll === 'events' || i.ref.coll === 'reminders' || i.ref.coll === 'milestones' || i.ref.coll === 'projects',
      durationEditable: i.ref.coll === 'events',
      classNames: i.done ? ['is-done'] : [],
      extendedProps: { ref: i.ref, where: i.where, calName: i.calName },
    };
  });
}

function dropped(info) {
  const { ref } = info.event.extendedProps;
  const s = info.event.start; const e = info.event.end;
  const startYmd = ymd(s);
  if (ref.coll === 'events') {
    const allDay = info.event.allDay;
    const endYmd = e ? ymd(allDay ? addDays(e, -1) : e) : startYmd;
    const hm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    store.update('events', ref.id, { start: startYmd, end: endYmd, allDay, startTime: allDay ? null : hm(s), endTime: allDay ? null : (e ? hm(e) : null) });
  } else if (ref.coll === 'reminders') store.update('reminders', ref.id, { due: startYmd });
  else if (ref.coll === 'milestones') store.update('milestones', ref.id, { due: startYmd });
  else if (ref.coll === 'projects') store.update('projects', ref.id, { deadline: startYmd });
  toast(`Moved to ${fmtDay(startYmd)}`);
}

/** After the panel is drawn: build or refresh the calendar. */
export async function mountCalendar(root, ctx) {
  const el = root.querySelector('[data-calendar]');
  if (!el) { if (cal) { cal.destroy(); cal = null; calEl = null; } return; }
  const events = toFc(datedItems(ctx.doc, ctx.ext), ctx.settings.eventColors || {});
  if (cal && calEl === el) { cal.removeAllEvents(); cal.addEventSource(events); if (ui.date) { cal.gotoDate(ui.date); ui.date = null; } return; }
  try {
    await loadFullCalendar();
  } catch (e) {
    el.innerHTML = `<p class="warn">The calendar couldn't load (${e.message}). Check your connection; your events are safe.</p>`;
    return;
  }
  if (!el.isConnected) return;
  if (cal) cal.destroy();
  el.innerHTML = '';
  const narrow = window.matchMedia('(max-width: 699px)').matches;
  cal = new window.FullCalendar.Calendar(el, {
    initialView: narrow ? 'listMonth' : ui.view,
    initialDate: ui.date || undefined,
    firstDay: 1,
    locale: 'en-gb',
    height: 'auto',
    weekNumbers: true,
    nowIndicator: true,
    eventTimeFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
    slotLabelFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
    headerToolbar: { start: 'prev,next today', center: 'title', end: 'dayGridMonth,timeGridWeek,listMonth,multiMonthYear' },
    buttonText: { today: 'Today', dayGridMonth: 'Month', timeGridWeek: 'Week', listMonth: 'List', multiMonthYear: 'Year' },
    editable: true,
    selectable: true,
    events,
    datesSet: (info) => { ui.view = info.view.type; },
    select: (info) => {
      const allDay = info.allDay;
      const startYmd = ymd(info.start);
      const endYmd = ymd(allDay ? addDays(info.end, -1) : info.end);
      const hm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      const ev = newEvent(startYmd, { end: endYmd, allDay, startTime: allDay ? null : hm(info.start), endTime: allDay ? null : hm(info.end) });
      ui.editing = ev.id;
      cal.unselect();
      requestAnimationFrame(() => { const t = document.querySelector('.cal-side .title-input'); t?.focus(); t?.select(); });
    },
    eventClick: (info) => {
      info.jsEvent.preventDefault();
      const { ref } = info.event.extendedProps;
      if (ref.coll === 'events') { ui.editing = ref.id; document.dispatchEvent(new CustomEvent('atlas:redraw')); }
      else if (ref.coll === 'reminders') location.hash = `#/reminders/${ref.id}`;
      else if (ref.coll === 'milestones') { const m = store.get('milestones', ref.id); if (m) location.hash = `#/goal/${m.goalId}`; }
      else if (ref.coll === 'projects') location.hash = `#/project/${ref.id}`;
      else if (ref.coll === 'blocked') location.hash = '#/settings/blocked';
      else if (ref.coll === 'linked') { const e = info.event; toast(`${e.title}${e.allDay ? '' : ` · ${String(e.start.getHours()).padStart(2, '0')}:${String(e.start.getMinutes()).padStart(2, '0')}`}${e.extendedProps.where ? ` · ${e.extendedProps.where}` : ''} (from ${e.extendedProps.calName}; change it in that calendar)`, { ms: 6000 }); }
    },
    eventDrop: dropped,
    eventResize: dropped,
  });
  cal.render();
  calEl = el;
  ui.date = null;
}
export { fmtDate };
