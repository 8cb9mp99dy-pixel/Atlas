// The River (2.0, LOOK-6 + the user's round 2 and 3 picks): today and tomorrow as one timeline,
// events and reminders together, with the next thing large at the top. Reminders live here (the
// old Reminders card starts hidden); events open the calendar, reminders tick and edit in place.
import { html, icon } from '../modules/dom.js';
import { datedItems, reminderBuckets } from '../modules/select.js';
import { addDays, parseYmd, ymd } from '../modules/dates.js';
import { field } from '../modules/ui.js';
import { remCheck, remRowCls, remWhen } from '../views/reminders.js';

const hm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
// All-day events first, then everything with a time, then reminders without one.
const rank = (r) => (r.kind === 'event' && r.allDay ? 0 : r.time ? 1 : 2);
const byTime = (a, b) => rank(a) - rank(b) || (a.time || '').localeCompare(b.time || '') || String(a.title).localeCompare(String(b.title));

/** Pure: { next, today: [row], tomorrow: [row] }. A row is { kind: 'event' | 'reminder', time, title, late, ref }. */
export function riverItems(doc, ext, td, nowHm = '00:00') {
  const tm = ymd(addDays(parseYmd(td), 1));
  const ev = datedItems(doc, ext).filter((i) => i.kind !== 'reminder' && i.kind !== 'blocked' && i.kind !== 'deadline');
  const evRows = (d) => ev.filter((i) => i.start <= d && (i.end || i.start) >= d)
    .map((i) => ({ kind: 'event', time: i.start === d ? i.startTime || '' : '', allDay: !i.startTime || i.start !== d, endTime: i.endTime || '', title: i.title, where: i.where || '', color: i.color, day: d, ref: i.ref }));
  const b = reminderBuckets(doc, td);
  const remRows = (list, late) => list.map((r) => ({ kind: 'reminder', time: r.time || '', late, title: r.title, rec: r, ref: { coll: 'reminders', id: r.id } }));
  const tomorrow = remRows(b.upcoming.filter((r) => r.due === tm), false);
  const today = [...evRows(td), ...remRows(b.today, false)].sort(byTime);
  const late = remRows(b.overdue, true);
  const next = today.find((r) => r.kind === 'event' && !r.allDay && r.time >= nowHm)
    || today.find((r) => r.kind === 'reminder' && r.time && r.time >= nowHm) || null;
  return { next, today: [...today, ...late], tomorrow: [...evRows(tm), ...tomorrow].sort(byTime) };
}

function row(r, ctx) {
  if (r.kind === 'event') {
    return html`<li class="rv-it rv-ev" style="${r.color ? `--kc:${r.color}` : ''}"><a class="rv-link" href="#/calendar/${r.day}">
      <span class="rv-t num">${r.allDay ? 'all day' : r.time}</span><span class="rv-title">${r.title}${r.where ? html` <span class="muted small">· ${r.where}</span>` : ''}</span>${icon('calendar')}</a></li>`;
  }
  const rec = r.rec;
  return html`<li class="rv-it rv-rem ${r.late ? 'late' : ''} ${remRowCls(rec)}">
    <span class="rv-t num ${r.late ? 'loss' : ''}">${r.late ? 'late' : r.time || 'today'}</span>${remCheck(rec)}
    ${field('reminders', rec, 'title', { cls: 'rem-inline rv-title', label: 'Reminder' })}
    ${r.late ? remWhen(rec, ctx.td) : ''}${icon('bell')}</li>`;
}

export const RIVER_PIN = {
  id: 'river', title: 'Today', icon: 'waves', href: (ctx) => `#/calendar/${ctx.td}`,
  body(ctx) {
    const { next, today, tomorrow } = riverItems(ctx.doc, ctx.ext, ctx.td, hm(ctx.now));
    const after = next ? today.filter((r) => r !== next && r.kind === 'event' && !r.allDay && r.time > next.time)[0] : null;
    return html`<div class="river">
      ${next ? html`<a class="rv-next" href="${next.kind === 'event' ? `#/calendar/${ctx.td}` : `#/reminders/${next.ref.id}`}">
        <span class="small muted">Next</span><b class="rv-next-t num">${next.time}</b><span class="rv-next-title">${next.title}</span>
        ${after ? html`<span class="small muted">then ${after.title} at ${after.time}</span>` : ''}</a>` : ''}
      <div class="rv-stream">
        <p class="rv-when now">Today</p>
        ${today.length ? html`<ul class="rv-list">${today.map((r) => row(r, ctx))}</ul>` : html`<p class="muted small rv-empty">Nothing planned. A free day.</p>`}
        <p class="rv-when">Tomorrow</p>
        ${tomorrow.length ? html`<ul class="rv-list">${tomorrow.map((r) => row(r, ctx))}</ul>` : html`<p class="muted small rv-empty">Nothing yet.</p>`}
        <form class="quick-add rv-add" data-form="quick-reminder"><input name="q" class="ghost" placeholder="+ Add a reminder: call Tom demain 18h" aria-label="New reminder" autocomplete="off" enterkeyhint="done"></form>
        <a class="small muted rv-all" href="#/reminders">All reminders ${icon('chevron-right')}</a>
      </div>
    </div>`;
  },
};
