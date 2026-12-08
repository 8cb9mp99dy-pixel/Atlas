// Exam mode (1.7): one calm page with the timer and what you still have to do, nothing else.
// What you type goes straight into Reminders, read like the top bar ("revise ch. 3 demain 18h"),
// tagged "exam" so the list here shows it; ticking it here ticks the reminder.
import { html, raw, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { panelShell, act, toast } from '../modules/ui.js';
import { fmtRelDay, ymd } from '../modules/dates.js';
import { fRead, timerHtml } from '../pins/more.js';
import { addReminderFromText } from './reminders.js';

const ui = { showDone: false };
act('form-exam-todo', (f, v, input) => {
  if (!v) return;
  const r = addReminderFromText(v, { tags: ['exam'] });
  if (!r) return;
  input.value = '';
  toast(`Added to Reminders${r.due ? ` · ${fmtRelDay(r.due)}${r.time ? ` ${r.time}` : ''}` : ''}`, { undo: () => store.purge('reminders', r.id) });
  requestAnimationFrame(() => document.querySelector('[data-form="exam-todo"] input')?.focus());
});
act('exam-done', () => { ui.showDone = !ui.showDone; });

const byDue = (a, b) => String(a.due || '9999').localeCompare(String(b.due || '9999')) || String(a.time || '99').localeCompare(String(b.time || '99')) || (a.order ?? 0) - (b.order ?? 0);
function row(r, td) {
  const late = r.status !== 'done' && r.due && r.due < td;
  return html`<li class="exam-todo ${r.status === 'done' ? 'is-done' : ''}">
    <label class="check"><input type="checkbox" data-act="toggle-reminder" data-id="${r.id}" ${r.status === 'done' ? raw('checked') : ''} aria-label="Done: ${r.title}"><span class="box"></span></label>
    <span class="grow">${r.title}</span>
    ${r.due ? html`<span class="tiny ${late ? 'loss' : 'muted'}">${fmtRelDay(r.due)}${r.time ? ` · ${r.time}` : ''}</span>` : ''}
  </li>`;
}

export function examPanel(ctx) {
  const s = fRead();
  const td = ctx.td || ymd(new Date());
  const all = store.list('reminders');
  const exam = all.filter((r) => (r.tags || []).includes('exam'));
  const open = exam.filter((r) => r.status !== 'done').sort(byDue);
  const doneToday = exam.filter((r) => r.status === 'done' && r.completedAt && ymd(new Date(r.completedAt)) === td);
  const others = all.filter((r) => r.status !== 'done' && !(r.tags || []).includes('exam') && r.due && r.due <= td).sort(byDue);
  const body = html`<div class="exam">
    <section class="exam-timer block">
      ${s.timers.length ? html`<ul class="ftimers big">${s.timers.map(timerHtml)}</ul>` : html`<p class="exam-hint">Start a block and put the phone away.</p>`}
      <div class="row exam-starts">
        <button type="button" class="btn ${s.timers.length ? '' : 'btn-primary'}" data-act="focus-start" data-value="25" data-label="Study">${icon('play')} 25 min</button>
        <button type="button" class="btn" data-act="focus-start" data-value="50" data-label="Study">50 min</button>
        <button type="button" class="btn" data-act="focus-start" data-value="90" data-label="Deep work">90 min</button>
        <button type="button" class="btn" data-act="focus-start" data-value="10" data-label="Break">Break 10</button>
        <button type="button" class="icon-btn" data-act="focus-test-sound" aria-label="Play the end sound" title="Play the end sound">${icon('bell')}</button>
      </div>
    </section>
    <section class="exam-list block">
      <h4>To do</h4>
      <form data-form="exam-todo" class="exam-add"><input name="q" class="input" placeholder="What to do: revise chapter 3 demain 18h" aria-label="Add something to do" autocomplete="off" enterkeyhint="done"><button class="btn btn-primary">${icon('plus')} Add</button></form>
      <p class="muted tiny">Goes to Reminders with its date and time.</p>
      ${open.length ? html`<ul class="exam-todos">${open.map((r) => row(r, td))}</ul>` : html`<p class="muted small">Nothing left. Type what you have to do above.</p>`}
      ${doneToday.length ? html`<button type="button" class="btn small ghost-btn" data-act="exam-done" aria-expanded="${ui.showDone}">${doneToday.length} done today</button>
        ${ui.showDone ? html`<ul class="exam-todos">${doneToday.map((r) => row(r, td))}</ul>` : ''}` : ''}
      ${others.length ? html`<h5>Also due (today and late)</h5><ul class="exam-todos">${others.map((r) => row(r, td))}</ul>` : ''}
    </section>
  </div>`;
  return panelShell({ title: 'Exam mode', sub: 'The timer and your to-do, nothing else', body, wide: true });
}
