// Every card you fill in yourself opens its own page (1.6, the user's ask): habits, focus,
// countdowns, learning, notes, water & sleep and the week in review. Each page edits everything:
// the text, an emoji and a colour (with the pipette).
import { importBtn } from './import.js';
import { html, raw, icon, escapeHtml } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { panelShell, field, textarea, act, toast, removeWithUndo, colourPick, chip } from '../modules/ui.js';
import { emojiBtn, styleTools, emo, rc } from '../modules/style.js';
import { habitStreak, habitRate, lastDays, weekDays, daysUntil } from '../modules/habits.js';
import { fmtDay, fmtDate, MONTH_SHORT, ymd, addDays, parseYmd, localDay } from '../modules/dates.js';
import { fmtMoney } from '../modules/money.js';
import { FOCUS_PIN, focusLog } from '../pins/more.js';
import { noteCard, noteParse } from '../pins/pins.js';
import { wellOf, WATER_GOAL, SLEEP_GOAL } from '../pins/extra.js';

const alive = (rows) => (rows || []).filter((r) => !r.deletedAt);
const DOW1 = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Best run of days in a row, ever. Pure. */
export function bestStreak(done = {}) {
  const days = Object.keys(done).filter((d) => done[d]).sort();
  let best = 0; let run = 0; let prev = null;
  for (const d of days) {
    run = prev && Math.round((Date.parse(d) - Date.parse(prev)) / 86400000) === 1 ? run + 1 : 1;
    best = Math.max(best, run); prev = d;
  }
  return best;
}

/* ---------------- Habits ---------------- */
act('habit-new', () => { const h = store.add('habits', { title: 'New habit', done: {} }); requestAnimationFrame(() => { const el = document.querySelector(`[data-edit="habits:${h.id}:title"]`); el?.focus(); el?.select(); }); });
export function habitsPanel(ctx) {
  const list = alive(ctx.doc.habits);
  const weeks = 53; // HABITS-2 (2.0, the user's pick): a year per habit
  const mon = weekDays(ctx.td)[0];
  const days = Array.from({ length: weeks * 7 }, (_, i) => ymd(addDays(parseYmd(mon), i - (weeks - 1) * 7)));
  const body = html`
    <div class="row-between"><p class="muted small">Tick a day on the board or here. Weeks start on Monday.</p><span class="row">${importBtn('habits')}<button type="button" class="btn btn-primary" data-act="habit-new">${icon('plus')} New habit</button></span></div>
    ${list.length ? html`<div class="hp-list">${list.map((h) => {
      const streak = habitStreak(h.done, ctx.td); const best = bestStreak(h.done); const rate = habitRate(h.done, ctx.td, 30);
      return html`<article class="hp-card" style="${rc(h)}">
        <div class="hp-head">${emojiBtn('habits', h)}${field('habits', h, 'title', { cls: 'title-input grow', label: 'Habit' })}
          ${colourPick(h.color || '#2F9E44', { act: 'rec-colour', label: `Colour of ${h.title}`, data: { coll: 'habits', id: h.id } })}
          <button type="button" class="icon-btn small" data-act="habit-delete" data-id="${h.id}" aria-label="Delete ${h.title}">${icon('trash-2')}</button></div>
        <div class="hp-stats"><span><b class="num">${streak}</b><span class="muted tiny">days in a row</span></span><span><b class="num">${best}</b><span class="muted tiny">best streak</span></span><span><b class="num">${Math.round(rate * 100)}%</b><span class="muted tiny">last 30 days</span></span><span><b class="num">${Object.values(h.done || {}).filter(Boolean).length}</b><span class="muted tiny">times in all</span></span></div>
        <div class="hp-heat" aria-label="The last year, Monday at the top"><div class="hp-week hp-dows">${DOW1.map((d) => html`<span class="tiny muted">${d}</span>`)}</div>
          ${raw(Array.from({ length: weeks }, (_, w) => `<div class="hp-week">${days.slice(w * 7, w * 7 + 7).map((d) => `<button type="button" class="hp-day ${h.done?.[d] ? 'on' : ''} ${d === ctx.td ? 'today' : ''}" ${d > ctx.td ? 'disabled' : ''} data-act="habit-day" data-id="${h.id}" data-value="${d}" aria-pressed="${!!h.done?.[d]}" title="${fmtDay(d)}" aria-label="${escapeHtml(h.title)}, ${fmtDay(d)}"></button>`).join('')}</div>`).join(''))}</div>
      </article>`;
    })}</div>` : html`<div class="pin-empty"><p class="muted">No habit yet.</p><button type="button" class="btn" data-act="habit-new">${icon('plus')} New habit</button></div>`}`;
  return panelShell({ title: 'Habits', sub: `${list.length} habit${list.length === 1 ? '' : 's'} · a year at a glance`, body, wide: true });
}

/* ---------------- Focus ---------------- */
export function focusPanel(ctx) {
  const log = focusLog();
  const week = weekDays(ctx.td);
  const per = week.map((d) => ({ d, min: log.filter((l) => l.mode === 'focus' && localDay(l.at) === d).reduce((a, l) => a + l.min, 0) }));
  const max = Math.max(25, ...per.map((x) => x.min));
  const byLabel = {};
  for (const l of log.filter((x) => x.mode === 'focus')) byLabel[l.label || 'Focus'] = (byLabel[l.label || 'Focus'] || 0) + l.min;
  const total = log.filter((l) => l.mode === 'focus').reduce((a, l) => a + l.min, 0);
  const body = html`<div class="two-col">
      <section class="block">${FOCUS_PIN.body(ctx)}</section>
      <section class="block"><h4>This week</h4>
        <div class="fp-bars">${per.map((x) => html`<div class="fp-col ${x.d === ctx.td ? 'now' : ''}" title="${fmtDay(x.d)}: ${x.min} min"><span class="fp-bar"><i style="height:${(x.min / max) * 100}%"></i></span><span class="tiny muted">${DOW1[(parseYmd(x.d).getDay() + 6) % 7]}</span><b class="tiny num">${x.min}</b></div>`)}</div>
        <p class="small">${per.reduce((a, x) => a + x.min, 0)} min this week · ${Math.round(total / 60)} h in all (this device)</p>
        ${Object.keys(byLabel).length ? html`<h5>By name</h5><ul class="fp-labels">${Object.entries(byLabel).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => html`<li><span>${k}</span><b class="num">${v} min</b></li>`)}</ul>` : ''}
        <p class="muted tiny">The bell plays a chime at the end of each timer. Test it with the bell on the card.</p>
      </section></div>`;
  return panelShell({ title: 'Focus', sub: 'Timers and the time you spent focused', body, wide: true });
}

/* ---------------- Countdowns ---------------- */
act('countdown-new', () => { const c = store.add('countdowns', { title: 'New countdown', date: ymd(addDays(new Date(), 30)) }); requestAnimationFrame(() => { const el = document.querySelector(`[data-edit="countdowns:${c.id}:title"]`); el?.focus(); el?.select(); }); });
export function countdownsPanel(ctx) {
  const list = alive(ctx.doc.countdowns).map((c) => ({ ...c, days: daysUntil(c.date, ctx.td) })).sort((a, b) => (a.days < 0) - (b.days < 0) || String(a.date || '9999').localeCompare(String(b.date || '9999')));
  const exams = alive(ctx.doc.blocked).filter((b) => (b.end || b.start) >= ctx.td);
  const body = html`
    <div class="row-between"><p class="muted small">Holidays, a trip, a deadline. Change the name, the date, the emoji and the colour.</p><span class="row">${importBtn('countdowns')}<button type="button" class="btn btn-primary" data-act="countdown-new">${icon('plus')} New countdown</button></span></div>
    <div class="cdp-grid">${list.map((c) => { const r = store.get('countdowns', c.id); return html`<article class="cdp-card ${c.days < 0 ? 'is-past' : ''}" style="${rc(c)}">
      <span class="cdp-n num">${c.days < 0 ? '✓' : c.days}</span><span class="muted tiny">${c.days === 0 ? 'today' : c.days === 1 ? 'day to go' : c.days < 0 ? `${-c.days} days ago` : 'days to go'}</span>
      <div class="row">${emojiBtn('countdowns', r)}${field('countdowns', r, 'title', { cls: 'grow cdp-title', label: 'Name' })}</div>
      <div class="row">${field('countdowns', r, 'date', { type: 'date', label: 'Date' })}${colourPick(c.color || '#9B51E0', { act: 'rec-colour', label: `Colour of ${c.title}`, data: { coll: 'countdowns', id: c.id } })}
        <button type="button" class="icon-btn small" data-act="countdown-delete" data-id="${c.id}" aria-label="Delete ${c.title}">${icon('trash-2')}</button></div>
    </article>`; })}</div>
    ${!list.length ? html`<p class="muted">No countdown yet.</p>` : ''}
    ${exams.length ? html`<section class="block"><h4>Blocked periods</h4><ul class="linked">${exams.map((b) => html`<li><a href="#/calendar/${b.start}">${icon('calendar')} ${b.label} · ${daysUntil(b.start, ctx.td)} days · ${fmtDate(b.start)}</a></li>`)}</ul><a class="btn small" href="#/settings/blocked">Edit in Settings</a></section>` : ''}`;
  return panelShell({ title: 'Countdowns', sub: `${list.filter((c) => c.days >= 0).length} to come`, body, wide: true });
}

/* ---------------- Learning ---------------- */
const KINDS = [['course', 'Course'], ['book', 'Book'], ['language', 'Language'], ['skill', 'Skill'], ['other', 'Other']];
act('learn-new', () => { const l = store.add('learning', { title: 'Something to learn', kind: 'skill', link: '', progress: 0, notes: '', lastAt: null }); requestAnimationFrame(() => { const el = document.querySelector(`[data-edit="learning:${l.id}:title"]`); el?.focus(); el?.select(); }); });
export function learningPanel(ctx) {
  const list = alive(ctx.doc.learning).slice().sort((a, b) => ((a.progress || 0) >= 100) - ((b.progress || 0) >= 100));
  const body = html`
    <div class="row-between"><p class="muted small">${list.filter((l) => (l.progress || 0) >= 100).length} learned · ${list.filter((l) => (l.progress || 0) < 100).length} in progress</p><span class="row">${importBtn('learning')}<button type="button" class="btn btn-primary" data-act="learn-new">${icon('plus')} Add</button></span></div>
    <div class="lp-list">${list.map((l) => html`<article class="lp-card" style="${rc(l)}">
      <div class="row">${emojiBtn('learning', l)}${field('learning', l, 'title', { cls: 'title-input grow', label: 'Title' })}<button type="button" class="icon-btn small" data-act="learn-delete" data-id="${l.id}" aria-label="Remove ${l.title}">${icon('trash-2')}</button></div>
      <div class="form-grid">
        <label>Kind <select class="ghost sel" data-edit="learning:${l.id}:kind" data-type="select">${KINDS.map(([v, t]) => html`<option value="${v}" ${l.kind === v ? raw('selected') : ''}>${t}</option>`)}</select></label>
        <label>Link ${field('learning', l, 'link', { placeholder: 'https://' })}</label>
        <label>Progress <input type="range" class="range" min="0" max="100" step="5" data-edit="learning:${l.id}:progress" data-type="number" value="${l.progress || 0}" aria-label="Progress"> <b class="num">${l.progress || 0}%</b></label>
        <label>Colour ${colourPick(l.color || '#7B61FF', { act: 'rec-colour', label: `Colour of ${l.title}`, data: { coll: 'learning', id: l.id } })}</label>
      </div>
      ${textarea('learning', l, 'notes', { rows: 2, placeholder: 'Notes, what you learned, where you are' })}
    </article>`)}</div>
    ${!list.length ? html`<p class="muted">Nothing yet: a language, a course, a book.</p>` : ''}`;
  return panelShell({ title: 'Learning', sub: 'Everything you are learning', body, wide: true });
}

/* ---------------- Notes ---------------- */
const nui = { q: '', tag: '' };
act('notes-q', (el) => { nui.q = el.value; });
act('notes-tag', (el) => { nui.tag = nui.tag === el.dataset.value ? '' : el.dataset.value; });
export function notesPanel(ctx) {
  const q = nui.q.trim().toLowerCase();
  const all = alive(ctx.doc.notes);
  const tags = [...new Set(all.flatMap((n) => noteParse(n.text).tags))].sort();
  if (nui.tag && !tags.includes(nui.tag)) nui.tag = '';
  const notes = all.filter((n) => (!q || String(n.text || '').toLowerCase().includes(q)) && (!nui.tag || noteParse(n.text).tags.includes(nui.tag)))
    .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const open = all.reduce((s, n) => { const p = noteParse(n.text); return s + p.todo - p.done; }, 0);
  const body = html`<div class="row-between"><input type="text" class="input" data-act="notes-q" value="${nui.q}" placeholder="Search your notes" aria-label="Search your notes"><button type="button" class="btn btn-primary" data-act="new-note">${icon('plus')} New note</button></div>
    ${tags.length ? html`<div class="chips">${tags.map((t) => chip(`#${t}`, { on: nui.tag === t, act: 'notes-tag', value: t }))}</div>` : ''}
    <p class="muted tiny">First line = the title · <b>[ ]</b> a box you tick on the card · <b>-</b> a point · <b>#word</b> a tag · links open · the bell sends the boxes to Reminders (“buy paper demain” gets its date).</p>
    ${notes.some((n) => n.pinned) ? html`<div class="note-pinned">${notes.filter((n) => n.pinned).map((n) => noteCard(n, ctx, { page: true }))}</div>` : ''}
    <div class="note-wall big">${notes.filter((n) => !n.pinned).map((n) => noteCard(n, ctx, { page: true }))}</div>
    ${!notes.length ? html`<p class="muted">${q || nui.tag ? 'No note has that.' : 'No note yet.'}</p>` : ''}`;
  return panelShell({ title: 'Notes', sub: `${all.length} notes${open ? ` · ${open} box${open === 1 ? '' : 'es'} to tick` : ''}`, body, wide: true });
}

/* ---------------- Water & sleep ---------------- */
export function wellnessPanel(ctx) {
  const days = lastDays(ctx.td, 30);
  const rows = days.map((d) => ({ d, ...(wellOf(ctx.doc, d) || {}) }));
  const wGoal = ctx.settings.waterGoal || WATER_GOAL; const sGoal = ctx.settings.sleepGoal || SLEEP_GOAL;
  const water = rows.filter((r) => r.water != null).map((r) => r.water);
  const sleep = rows.filter((r) => r.sleep != null).map((r) => r.sleep);
  const chart = (key, goal, unit, cls) => {
    const max = Math.max(goal * 1.25, ...rows.map((r) => r[key] || 0));
    return html`<div class="wp-chart ${cls}">${rows.map((r) => html`<span class="wp-col ${r.d === ctx.td ? 'now' : ''}" title="${fmtDay(r.d)}: ${r[key] ?? '—'} ${unit}"><i style="height:${((r[key] || 0) / max) * 100}%" class="${(r[key] || 0) >= goal ? 'ok' : ''}"></i></span>`)}
      <span class="wp-goal" style="bottom:${(goal / max) * 100}%"></span></div>`;
  };
  const body = html`<div class="gd-kpis">
      <div class="kpi"><span class="lbl">${icon('droplet')} Water, 30-day average</span><b class="num big-num">${water.length ? avg(water).toFixed(1) : '—'}</b><span class="small muted">glasses · goal ${wGoal}</span></div>
      <div class="kpi"><span class="lbl">Days at the water goal</span><b class="num big-num">${water.filter((w) => w >= wGoal).length}</b><span class="small muted">of 30</span></div>
      <div class="kpi"><span class="lbl">${icon('bed')} Sleep, 30-day average</span><b class="num big-num">${sleep.length ? `${avg(sleep).toFixed(1)} h` : '—'}</b><span class="small muted">goal ${sGoal} h</span></div>
      <div class="kpi"><span class="lbl">Nights at the sleep goal</span><b class="num big-num">${sleep.filter((x) => x >= sGoal).length}</b><span class="small muted">of 30</span></div>
    </div>
    <section class="block"><h4>Water</h4>${chart('water', wGoal, 'glasses', 'water')}</section>
    <section class="block"><h4>Sleep</h4>${chart('sleep', sGoal, 'h', 'sleep')}</section>
    <section class="block"><h4>Goals</h4><div class="form-grid">
      <label>Glasses of water a day <input class="ghost" type="number" min="1" max="20" data-edit="settings:x:waterGoal" data-type="number" value="${wGoal}"></label>
      <label>Hours of sleep <input class="ghost" type="number" min="4" max="12" step="0.5" data-edit="settings:x:sleepGoal" data-type="number" value="${sGoal}"></label></div>
      <p class="muted tiny">One tap a day on the card: a glass each time you drink one, the hours you slept in the morning.</p></section>`;
  return panelShell({ title: 'Water & sleep', sub: 'The last 30 days', body, wide: true });
}

/* ---------------- The week in review ---------------- */
const rvui = { week: null };
act('review-week', (el) => { rvui.week = el.dataset.value; });
/** The Monday of a day's week. */
const mondayOf = (d) => weekDays(d)[0];
export function weekSummary(doc, mon, { log = [], trackrMonth = null } = {}) {
  const days = Array.from({ length: 7 }, (_, i) => ymd(addDays(parseYmd(mon), i)));
  const inWeek = (d) => d && d >= days[0] && d <= days[6];
  const done = alive(doc.reminders).filter((r) => r.status === 'done' && inWeek(localDay(r.completedAt)));
  const events = alive(doc.events).filter((e) => inWeek(e.start) || (e.start < days[0] && (e.end || e.start) >= days[0]));
  const habits = alive(doc.habits).map((h) => ({ h, n: days.filter((d) => h.done?.[d]).length }));
  const journal = alive(doc.journal).filter((j) => inWeek(j.date)).sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')));
  const moods = journal.filter((j) => j.mood).map((j) => j.mood);
  const well = alive(doc.wellness).filter((w) => inWeek(w.date));
  const focus = log.filter((l) => l.mode === 'focus' && inWeek(localDay(l.at))).reduce((a, l) => a + l.min, 0);
  const goalsDone = alive(doc.goals).filter((g) => g.status === 'done' && inWeek(localDay(g.doneAt)));
  const msDone = alive(doc.milestones).filter((m) => m.done && inWeek(localDay(m.doneAt)));
  return { days, done, events, habits, journal, mood: avg(moods), water: avg(well.filter((w) => w.water != null).map((w) => w.water)), sleep: avg(well.filter((w) => w.sleep != null).map((w) => w.sleep)), focus, goalsDone, msDone, spent: trackrMonth ? trackrMonth.out : null };
}
const MOOD_NAMES = ['', 'Bad', 'Meh', 'Okay', 'Good', 'Great'];
export function reviewPanel(ctx) {
  const mon = rvui.week || mondayOf(ctx.td);
  const s = weekSummary(ctx.doc, mon, { log: focusLog(), trackrMonth: ctx.src('trackr').payload?.month || null });
  const rec = alive(ctx.doc.reviews).find((r) => r.week === mon);
  const prev = ymd(addDays(parseYmd(mon), -7)); const next = ymd(addDays(parseYmd(mon), 7));
  const thisWeek = mondayOf(ctx.td);
  const own = rec || { id: '', week: mon };
  const body = html`
    <div class="month-nav"><button type="button" class="icon-btn" data-act="review-week" data-value="${prev}" aria-label="Previous week">${icon('chevron-left')}</button>
      <h3>${fmtDay(s.days[0])} – ${fmtDay(s.days[6])}</h3>
      <button type="button" class="icon-btn" data-act="review-week" data-value="${next}" ${next > thisWeek ? raw('disabled') : ''} aria-label="Next week">${icon('chevron-right')}</button></div>
    <div class="gd-kpis">
      <div class="kpi"><span class="lbl">${icon('circle-check')} Done</span><b class="num big-num">${s.done.length}</b><span class="small muted">reminders ticked</span></div>
      <div class="kpi"><span class="lbl">${icon('calendar')} Events</span><b class="num big-num">${s.events.length}</b></div>
      <div class="kpi"><span class="lbl">${icon('smile')} Mood</span><b class="num big-num">${s.mood ? s.mood.toFixed(1) : '—'}</b><span class="small muted">${s.mood ? MOOD_NAMES[Math.round(s.mood)] : 'no mood logged'}</span></div>
      <div class="kpi"><span class="lbl">${icon('timer')} Focus</span><b class="num big-num">${s.focus}</b><span class="small muted">minutes</span></div>
      <div class="kpi"><span class="lbl">${icon('droplet')} Water · ${icon('bed')} sleep</span><b class="num big-num">${s.water != null ? s.water.toFixed(1) : '—'} · ${s.sleep != null ? `${s.sleep.toFixed(1)} h` : '—'}</b></div>
      <div class="kpi"><span class="lbl">${icon('wallet')} Spent this month</span><b class="num big-num">${s.spent != null ? fmtMoney(s.spent, { whole: true }) : '—'}</b><span class="small muted">from Trackr</span></div>
    </div>
    <div class="two-col">
      <section class="block"><h4>What you did</h4>
        ${s.done.length ? html`<ul class="linked">${s.done.slice(0, 20).map((r) => html`<li>${icon('check')} ${emo(r)}${r.title}</li>`)}</ul>` : html`<p class="muted small">No reminder ticked this week.</p>`}
        ${s.msDone.length || s.goalsDone.length ? html`<h5>Goals</h5><ul class="linked">${s.goalsDone.map((g) => html`<li>${icon('trophy')} Reached: ${g.title}</li>`)}${s.msDone.map((m) => html`<li>${icon('flag')} ${m.title}</li>`)}</ul>` : ''}
        ${s.events.length ? html`<h5>Events</h5><ul class="linked">${s.events.map((e) => html`<li><a href="#/calendar/${e.start}">${icon('calendar')} ${emo(e)}${e.title} · ${fmtDay(e.start)}</a></li>`)}</ul>` : ''}</section>
      <section class="block"><h4>Habits</h4>${s.habits.length ? html`<ul class="rv-habits">${s.habits.map(({ h, n }) => html`<li style="${rc(h)}"><span>${emo(h)}${h.title}</span><span class="rv-dots">${s.days.map((d) => html`<i class="${h.done?.[d] ? 'on' : ''}"></i>`)}</span><b class="num">${n}/7</b></li>`)}</ul>` : html`<p class="muted small">No habit yet.</p>`}
        <h5>Your days</h5>${s.journal.length ? html`<ul class="rv-days">${s.journal.map((j) => html`<li><span class="muted tiny">${fmtDay(j.date)}${j.mood ? ` · ${MOOD_NAMES[j.mood]}` : ''}</span><span>${String(j.text || '').slice(0, 200) || '—'}</span></li>`)}</ul>` : html`<p class="muted small">Nothing in the journal this week.</p>`}</section>
    </div>
    <section class="block"><h4>Your review</h4>
      ${rec ? html`<div class="form-grid one">
        <label>Best moment ${field('reviews', own, 'best', { placeholder: 'What went well' })}</label>
        <label>What to change ${field('reviews', own, 'change', { placeholder: 'What you would do differently' })}</label>
        <label>Next week, the one thing ${field('reviews', own, 'next', { placeholder: 'Your focus for next week' })}</label>
        <label>Notes ${textarea('reviews', own, 'text', { rows: 4, placeholder: 'Anything else' })}</label></div>`
      : html`<button type="button" class="btn btn-primary" data-act="review-start" data-value="${mon}">${icon('pencil')} Write this week's review</button>`}
    </section>`;
  return panelShell({ title: 'Week in review', sub: 'What you did, spent, ticked and felt', body, wide: true });
}
act('review-start', (el) => { store.addFixed('reviews', `review-${el.dataset.value}`, { week: el.dataset.value, best: '', change: '', next: '', text: '' }); });
export { styleTools, toast, removeWithUndo, MONTH_SHORT };
