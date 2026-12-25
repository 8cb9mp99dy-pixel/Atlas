// Reminders panel: Today, Upcoming, Overdue, No date, Done; filters; edit everything in place;
// drag to reorder; repeating reminders make the next one when ticked.
import { importBtn } from './import.js';
import { html, raw, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { emojiBtn, rc } from '../modules/style.js';
import { reminderBuckets, realGoals } from '../modules/select.js';
import { linksBlock } from '../modules/blocks.js';
import { appleReminders, notSentFromAtlas } from '../modules/applerem.js';
import { addReminder as addAppleReminder, isAppleDevice, shortcutError } from '../modules/applewrite.js';
import { fmtRelDay, nextOccurrence, parseCapture, ymd, addDays, parseYmd } from '../modules/dates.js';
import { panelShell, field, textarea, select, chip, empty, act, toast, removeWithUndo, colourPick } from '../modules/ui.js';

const VIEWS = [['byday', 'By day'], ['today', 'Today'], ['upcoming', 'Upcoming'], ['overdue', 'Overdue'], ['nodate', 'No date'], ['done', 'Done']];
const ui = { view: 'byday', tag: '', open: null };

export function completeReminder(id) {
  const r = store.get('reminders', id);
  if (!r) return;
  if (r.status === 'done') {
    // Un-ticking a repeating one takes back the next copy it made, if you haven't touched it.
    const nx = r.nextId && store.get('reminders', r.nextId);
    if (nx && nx.status !== 'done' && nx.updatedAt === nx.createdAt) store.purge('reminders', nx.id);
    store.update('reminders', id, { status: 'open', completedAt: null, nextId: null });
    return;
  }
  let next = null;
  if (r.recurrence && r.recurrence.freq && r.recurrence.freq !== 'none' && r.due) {
    const { id: _i, createdAt, updatedAt, completedAt, status, nextId, ...rest } = r;
    const recurrence = { ...r.recurrence, day: r.recurrence.day || +r.due.slice(8, 10) };
    next = store.add('reminders', { ...rest, recurrence, status: 'open', completedAt: null, due: nextOccurrence(r.due, recurrence) });
  }
  store.update('reminders', id, { status: 'done', completedAt: new Date().toISOString(), nextId: next ? next.id : null });
  toast(`Done: ${r.title}${next ? ` · next on ${fmtRelDay(next.due)}` : ''}`, {
    undo: () => { store.update('reminders', id, { status: 'open', completedAt: null }); if (next) store.purge('reminders', next.id); },
  });
}

/* Ticking: the tick draws itself (a short stroke down, then a longer one up), the row slips
 * away, then the reminder is done. Rows read `completing` so a redraw meanwhile keeps the tick. */
export const completing = new Set();
const redraw = () => document.dispatchEvent(new CustomEvent('atlas:redraw'));
const calm = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export function tickReminder(el) {
  const id = el.dataset.id;
  const r = store.get('reminders', id);
  if (!r || completing.has(id)) { if (el) el.checked = true; return; }
  if (r.status === 'done' || calm()) { completeReminder(id); return; }
  completing.add(id);
  el.checked = true;
  el.closest('li')?.classList.add('is-completing');
  setTimeout(() => { completing.delete(id); completeReminder(id); redraw(); }, 900);
}
/** The round check box of a reminder row. */
export function remCheck(r) {
  const on = r.status === 'done' || completing.has(r.id);
  return html`<label class="check"><input type="checkbox" data-act="toggle-reminder" data-id="${r.id}" ${on ? raw('checked') : ''} aria-label="Done: ${r.title}"><span class="box"></span></label>`;
}
export const remRowCls = (r) => (completing.has(r.id) ? 'is-completing' : '');

/* Changing when: click the date, type it like in the top bar ("demain 18h", "vendredi",
 * "12/01 9:30", "no date"), Enter. */
export const whenUi = { id: null };
act('rem-when', (el) => { whenUi.id = whenUi.id === el.dataset.id ? null : el.dataset.id; setTimeout(() => { const i = document.querySelector(`[data-form="rem-when"][data-id="${el.dataset.id}"] input`); if (i) { i.focus(); i.select(); } }, 60); });
act('form-rem-when', (f, v) => {
  const id = f.dataset.id; whenUi.id = null;
  const r = store.get('reminders', id);
  if (!r) return;
  if (!v) return;
  if (/^(no date|sans date|none|aucune?|-)$/i.test(v)) { store.update('reminders', id, { due: null, time: null, allDay: true }); return; }
  const p = parseCapture(`x ${v}`);
  if (!p.date && !p.time) { toast('I could not read a date there. Try "demain 18h" or "12/01".'); return; }
  const due = p.date || r.due || ymd(new Date());
  store.update('reminders', id, { due, time: p.time || null, allDay: !p.time });
  toast(`Now ${fmtRelDay(due)}${p.time ? ` ${p.time}` : ''}`, { undo: () => store.update('reminders', id, { due: r.due, time: r.time, allDay: r.allDay }) });
});
act('rem-when-cancel', () => { whenUi.id = null; });
if (typeof document !== 'undefined') {
  // Leaving the box (or Escape) without Enter keeps the date as it was.
  const close = () => { if (whenUi.id) { whenUi.id = null; redraw(); } };
  document.addEventListener('focusout', (e) => { if (e.target.closest && e.target.closest('[data-form="rem-when"]')) setTimeout(() => { if (!document.activeElement?.closest?.('[data-form="rem-when"]')) close(); }, 0); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && e.target.closest && e.target.closest('[data-form="rem-when"]')) { e.stopPropagation(); close(); } }, true);
}
/** The date of a reminder row: a button that turns into a small box to retype it. */
export function remWhen(r, td, cls = 'due') {
  if (whenUi.id === r.id) {
    return html`<form class="when-edit" data-form="rem-when" data-id="${r.id}"><input name="q" class="input" placeholder="demain 18h" aria-label="When: ${r.title}" autocomplete="off" enterkeyhint="done" value="${r.due ? `${r.due.split('-').reverse().join('/')}${r.time ? ` ${r.time}` : ''}` : ''}"></form>`;
  }
  const late = r.status !== 'done' && r.due && r.due < td;
  return html`<button type="button" class="${cls} when-btn ${late ? 'is-late' : ''}" data-act="rem-when" data-id="${r.id}" title="Change when">${r.due ? `${fmtRelDay(r.due)}${r.time ? ` ${r.time}` : ''}` : icon('calendar')}</button>`;
}

export function addReminderFromText(text, extra = {}) {
  const p = parseCapture(text);
  if (!p.title) return null;
  return store.add('reminders', { title: p.title, due: p.date, time: p.time, allDay: !p.time, priority: 'normal', status: 'open', recurrence: { freq: 'none', interval: 1 }, tags: [], notes: '', ...extra });
}

/* Send to Apple Reminders (1.9.4): the Shortcuts app adds it there, iCloud carries it to every
 * Apple device, and Shortcuts comes back to this reminder with ?apple=added|cancelled|error. */
const atlasLink = (id) => `${location.origin}${location.pathname}#/reminders/${id}`;
act('rem-apple', async (el) => {
  const r = store.get('reminders', el.dataset.id);
  if (!r) return;
  const res = await addAppleReminder({
    title: r.title, notes: r.notes || '', due: r.due || '', time: r.time || '',
    list: store.getDoc().settings.appleList || '', priority: r.priority || '', url: '', // no link back in the Apple copy (the user's choice)
  }, { returnTo: atlasLink(r.id) });
  if (res.copied) toast('Copied. Apple Reminders can only be reached from an iPhone, iPad or Mac: paste it there.');
});
/** Shortcuts came back: note it on the reminder (so its Apple copy isn't listed twice) and say how it went. */
function appleCallback(query, id) {
  const v = query.apple; const msg = query.errorMessage;
  delete query.apple; delete query.errorMessage;
  if (!v) return;
  setTimeout(() => {
    if (v === 'added') {
      if (id && store.get('reminders', id)) store.update('reminders', id, { appleSentAt: new Date().toISOString() });
      toast('Added to Apple Reminders. iCloud shows it on your other devices within a minute.');
    } else if (v === 'cancelled') toast('Cancelled: nothing was added to Apple Reminders.');
    else toast(shortcutError(msg), { ms: 12000 });
  }, 0);
}

act('rem-view', (el) => { ui.view = el.dataset.value; ui.open = null; });
act('rem-tag', (el) => { ui.tag = ui.tag === el.dataset.value ? '' : el.dataset.value; });
act('rem-open', (el) => { ui.open = ui.open === el.dataset.id ? null : el.dataset.id; });
act('rem-delete', (el) => removeWithUndo('reminders', el.dataset.id, 'Reminder deleted'));
act('rem-snooze', (el) => {
  const r = store.get('reminders', el.dataset.id);
  const td = ymd(new Date());
  const due = ymd(addDays(parseYmd(r.due && r.due > td ? r.due : td), 1));
  const was = r.due;
  store.update('reminders', r.id, { due });
  toast(`Snoozed to ${fmtRelDay(due)}`, { undo: () => store.update('reminders', r.id, { due: was }) });
});
act('rem-repeat', (el) => {
  const r = store.get('reminders', el.dataset.id);
  store.update('reminders', r.id, { recurrence: { ...(r.recurrence || {}), freq: el.value || 'none', interval: r.recurrence?.interval || 1 } });
});

/** REM-1 (2.0): every open reminder grouped by day, like the River: Late, Today, Tomorrow, each day, No date. */
export function remDayGroups(b, td) {
  const tm = ymd(addDays(parseYmd(td), 1));
  const groups = [];
  if (b.overdue.length) groups.push({ key: 'late', name: 'Late', rows: b.overdue });
  groups.push({ key: td, name: 'Today', rows: b.today });
  const byDate = new Map();
  for (const r of b.upcoming) { if (!byDate.has(r.due)) byDate.set(r.due, []); byDate.get(r.due).push(r); }
  for (const [d, rows] of byDate) groups.push({ key: d, name: d === tm ? 'Tomorrow' : fmtRelDay(d), rows });
  if (b.nodate.length) groups.push({ key: 'nodate', name: 'No date', rows: b.nodate });
  return groups;
}
function byDayHtml(b, ctx, row) {
  const tagged = (rows) => (ui.tag ? rows.filter((r) => (r.tags || []).includes(ui.tag)) : rows);
  return html`<div class="rem-days">${remDayGroups(b, ctx.td).map((g) => html`<section class="rem-day ${g.key === 'late' ? 'is-late' : ''}"><h4 class="rem-day-h">${g.name} <span class="muted tiny">${tagged(g.rows).length}</span></h4>
    ${tagged(g.rows).length ? html`<ul class="rem-list">${tagged(g.rows).map(row)}</ul>` : html`<p class="muted small">Nothing due today.</p>`}</section>`)}</div>`;
}
export function remindersPanel(ctx, params, query) {
  if (query.view) { ui.view = query.view; delete query.view; }
  if (query.apple) appleCallback(query, params[0]);
  if (params[0] && ui.open !== params[0]) {
    const r = store.get('reminders', params[0]);
    if (r) { ui.open = r.id; if (r.status === 'done') ui.view = 'done'; else if (ui.view === 'done') ui.view = 'byday'; }
    params.length = 0;
  }
  const b = reminderBuckets(ctx.doc, ctx.td);
  const tags = [...new Set(store.list('reminders').flatMap((r) => r.tags || []))].sort();
  b.byday = [...b.overdue, ...b.today, ...b.upcoming, ...b.nodate];
  let rows = b[ui.view] || [];
  if (ui.tag) rows = rows.filter((r) => (r.tags || []).includes(ui.tag));
  const projects = store.list('projects'); const goals = realGoals(store.getDoc());
  const row = (r) => html`<li class="rem ${r.status === 'done' ? 'is-done' : ''} ${remRowCls(r)} ${ui.open === r.id ? 'is-open' : ''}" style="${rc(r)}" data-id="${r.id}" draggable="${ui.view !== 'done'}">
      <div class="rem-main">
        <span class="drag-handle" aria-hidden="true">${icon('grip-vertical')}</span>
        ${remCheck(r)}
        ${emojiBtn('reminders', r, { size: 'small' })}${field('reminders', r, 'title', { cls: 'grow', label: 'Title' })}
        ${field('reminders', r, 'due', { type: 'date', cls: 'date', label: 'Due date' })}
        ${select('reminders', r, 'priority', [['low', 'Low'], ['normal', 'Normal'], ['high', 'High']], { label: 'Priority' })}
        <button type="button" class="icon-btn small" data-act="rem-snooze" data-id="${r.id}" title="Snooze 1 day" aria-label="Snooze one day">${icon('clock')}</button>
        <button type="button" class="icon-btn small" data-act="rem-open" data-id="${r.id}" aria-expanded="${ui.open === r.id}" aria-label="More">${icon('ellipsis')}</button>
        <button type="button" class="icon-btn small" data-act="rem-delete" data-id="${r.id}" aria-label="Delete">${icon('trash-2')}</button>
      </div>
      ${ui.open === r.id ? html`<div class="rem-more">
        <label>Time ${field('reminders', r, 'time', { type: 'time', label: 'Time' })}</label>
        <label>Repeats <select class="ghost sel" data-act="rem-repeat" data-id="${r.id}" aria-label="Repeats">
          ${[['none', 'Never'], ['daily', 'Every day'], ['weekly', 'Every week'], ['monthly', 'Every month'], ['yearly', 'Every year']].map(([v, t]) => html`<option value="${v}" ${(r.recurrence?.freq || 'none') === v ? raw('selected') : ''}>${t}</option>`)}
        </select></label>
        <label>Tags ${field('reminders', r, 'tags', { type: 'tags', placeholder: 'uni, admin', label: 'Tags' })}</label>
        <label>Project ${select('reminders', r, 'projectId', [['', '—'], ...projects.map((p) => [p.id, p.title])], { label: 'Project' })}</label>
        <label>Goal ${select('reminders', r, 'goalId', [['', '—'], ...goals.map((g) => [g.id, g.title])], { label: 'Goal' })}</label>
        <label>Colour ${colourPick(r.color || '#E5533D', { act: 'rec-colour', label: 'Reminder colour', data: { coll: 'reminders', id: r.id } })}</label>
        <label class="full">Notes ${textarea('reminders', r, 'notes', { placeholder: 'Notes', rows: 2 })}</label>
        <div class="full">${linksBlock('reminders', r, { hint: 'Paste a link for this reminder' })}</div>
        <div class="full row apple-send">${isAppleDevice()
          ? html`<button type="button" class="btn small" data-act="rem-apple" data-id="${r.id}">${icon('list-checks')} ${r.appleSentAt ? 'Send to Apple Reminders again' : 'Send to Apple Reminders'}</button>`
          : html`<button type="button" class="btn small" data-act="rem-apple" data-id="${r.id}">${icon('copy')} Copy for Apple Reminders</button>`}
          <span class="muted tiny">${(ctx.src('apple').payload?.sent || []).includes(r.id) ? 'In Apple Reminders (sent automatically)' : r.appleSentAt ? `Sent ${fmtRelDay(r.appleSentAt.slice(0, 10))}` : isAppleDevice() ? 'Opens Shortcuts for a moment, then comes back.' : 'Shortcuts only exists on iPhone, iPad and Mac.'}</span></div>
      </div>` : ''}
    </li>`;
  let body = html`
    <div class="tabs" role="tablist">${VIEWS.map(([k, t]) => html`<button type="button" role="tab" class="tab-btn ${ui.view === k ? 'on' : ''}" aria-selected="${ui.view === k}" data-act="rem-view" data-value="${k}">
      ${t} <span class="count">${b[k].length}</span></button>`)}</div>
    ${tags.length ? html`<div class="chips">${tags.map((t) => chip(`#${t}`, { on: ui.tag === t, act: 'rem-tag', value: t }))}</div>` : ''}
    <form class="add-row" data-form="quick-reminder"><input name="q" class="input" placeholder="New reminder: Pay rent le 01/01 · Call Tom tomorrow 6pm" aria-label="New reminder" autocomplete="off">
      <button class="btn btn-primary" type="submit">${icon('plus')} Add</button>${importBtn('reminders')}</form>
    ${ui.view === 'byday' ? byDayHtml(b, ctx, row) : rows.length ? html`<ul class="rem-list" data-sortable="reminders">${rows.map(row)}</ul>` : empty(ui.view === 'done' ? 'Nothing finished yet.' : 'Nothing here.', null)}`;
  const apple = ctx.src('apple');
  // A reminder sent from here comes back in the Shortcut's list: show it once, as Atlas's.
  const ar = notSentFromAtlas(apple.status === 'ok' ? appleReminders(apple.payload) : [], store.list('reminders'), apple.payload?.sent);
  const appleBlock = ar.length ? html`<section class="block apple-rem"><div class="block-head"><h4>${icon('list-checks')} From Apple Reminders <span class="muted">${ar.length}</span></h4><span class="muted tiny">tick them in the Reminders app</span></div>
    <ul class="apple-list">${ar.map((r) => html`<li class="${r.due && r.due < ctx.td ? 'late' : ''}"><span class="apple-dot" aria-hidden="true"></span><span class="grow">${r.title}${r.list ? html` <span class="muted tiny">· ${r.list}</span>` : ''}</span>${r.due ? html`<span class="due tiny">${fmtRelDay(r.due)}${r.time ? ` ${r.time}` : ''}</span>` : ''}</li>`)}</ul></section>` : '';
  body = html`${body}${appleBlock}`;
  return panelShell({ title: 'Reminders', sub: `${b.today.length} today · ${b.overdue.length} overdue · ${b.upcoming.length} upcoming`, body });
}
