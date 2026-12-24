// 2.0 Phase 3: the board cards as the user chose them in the design studio (round 2, 24 Dec 2026).
// Each one replaces the body of its 1.x card; the data and the actions stay the same.
//   networth-2  wide area chart with dates and time lines      week-2     only the busy days
//   goals-3     one goal at a time, large, with its next step   trips-2    postcards
//   map-2       small map + the next places                     people-1   one to call today + birthdays
//   notes-3     every open box from every note                  learning-2 covers
//   journal-2   the photo of the day                            review-2   a score
//   weather-0   as it was, and it opens the Weather app
import { html, raw, icon } from '../modules/dom.js';
import { fmtMoney } from '../modules/money.js';
import { fmtDay, fmtRelDay, fmtDate, startOfWeek, ymd, addDays, parseYmd, daysBetween, localDay } from '../modules/dates.js';
import { datedItems, byDay, upcomingTrips, realGoals, goalProgress } from '../modules/select.js';
import { carousel, act } from '../modules/ui.js';
import { APPS } from '../modules/config.js';
import { wikiImage, nameHue } from '../modules/wikiimg.js';
import { worldStats } from '../modules/world.js';
import { countryRows } from '../views/world.js';
import { weekDays } from '../modules/habits.js';

const alive = (rows) => (rows || []).filter((r) => !r.deletedAt);
const SHORT_MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* ---------- Net worth: a wide area chart with dates and time lines (pure parts tested) ---------- */
/** Dates to label on the axis for a series of 'YYYY-MM-DD': about `n` evenly spread, first and last included. */
export function axisTicks(dates, n = 6) {
  if (!dates.length) return [];
  if (dates.length <= n) return dates.map((d, i) => ({ i, d }));
  const out = [];
  for (let k = 0; k < n; k++) { const i = Math.round((k * (dates.length - 1)) / (n - 1)); if (!out.some((o) => o.i === i)) out.push({ i, d: dates[i] }); }
  return out;
}
export function tickLabel(d, spanDays) {
  const dt = parseYmd(d);
  if (spanDays <= 45) return `${dt.getDate()} ${SHORT_MONTH[dt.getMonth()]}`;
  if (spanDays <= 400) return SHORT_MONTH[dt.getMonth()];
  return String(dt.getFullYear());
}
/** SVG of an area chart: points [{ date, value }]. Width follows the card (viewBox, no stretch of text). */
export function areaChart(points, { w = 600, h = 150 } = {}) {
  const v = points.filter((p) => p && isFinite(p.value));
  if (v.length < 2) return raw('');
  const min = Math.min(...v.map((p) => p.value)); const max = Math.max(...v.map((p) => p.value));
  const span = max - min || 1;
  const top = 8; const bottom = h - 20; const left = 0; const right = w - 46;
  const x = (i) => left + (i / (v.length - 1)) * (right - left);
  const y = (val) => bottom - ((val - min) / span) * (bottom - top);
  const line = v.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ');
  const days = daysBetween(parseYmd(v[0].date), parseYmd(v.at(-1).date));
  const ticks = axisTicks(v.map((p) => p.date), w > 400 ? 6 : 4);
  const yTicks = [max, (max + min) / 2, min];
  const kfmt = (n) => (Math.abs(n) >= 10000 ? `€${Math.round(n / 1000)}k` : fmtMoney(n, { whole: true }));
  return raw(`<svg class="nw-area" viewBox="0 0 ${w} ${h}" role="img" aria-label="Net worth from ${fmtDate(v[0].date)} to ${fmtDate(v.at(-1).date)}">
    ${yTicks.map((t) => `<line class="grid" x1="0" x2="${right}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/><text class="ylab" x="${w}" y="${(y(t) + 3).toFixed(1)}" text-anchor="end">${String(kfmt(t)).replace(/</g, '')}</text>`).join('')}
    ${ticks.map((t) => `<line class="vgrid" x1="${x(t.i).toFixed(1)}" x2="${x(t.i).toFixed(1)}" y1="${top}" y2="${bottom}"/><text class="xlab" x="${x(t.i).toFixed(1)}" y="${h - 4}" text-anchor="${t.i === 0 ? 'start' : t.i === v.length - 1 ? 'end' : 'middle'}">${tickLabel(t.d, days)}</text>`).join('')}
    <path class="fill" d="${line} L${right} ${bottom} L${left} ${bottom} Z"/><path class="line" d="${line}"/>
    <circle class="end" cx="${x(v.length - 1).toFixed(1)}" cy="${y(v.at(-1).value).toFixed(1)}" r="3.5"/>
    ${v.map((p, i) => `<rect class="hit" x="${(x(i) - (right / v.length) / 2).toFixed(1)}" y="0" width="${Math.max(1, right / v.length).toFixed(1)}" height="${bottom}" data-act="nw-read" data-value="${p.date}|${p.value}"><title>${fmtDate(p.date)}</title></rect>`).join('')}
  </svg>`);
}
const nwRead = { text: '' };
act('nw-read', (el) => { const [d, val] = el.dataset.value.split('|'); nwRead.text = `${fmtDate(d)}: ${fmtMoney(+val, { whole: true })}`; });

/* ---------- Week: only the days with something ---------- */
function weekBody(ctx) {
  const mon = startOfWeek(parseYmd(ctx.td));
  const days = byDay(datedItems(ctx.doc, ctx.ext), ymd(mon), 7);
  const tm = ymd(addDays(parseYmd(ctx.td), 1));
  const rows = Object.entries(days).filter(([d, items]) => d >= ctx.td && items.some((i) => i.kind !== 'reminder'));
  if (!rows.length) return html`<p class="muted">Nothing else this week. Free days ahead.</p>`;
  return html`<ul class="busy-days">${rows.map(([d, items]) => {
    const dt = parseYmd(d);
    const shown = items.filter((i) => i.kind !== 'reminder');
    const name = d === ctx.td ? 'Today' : d === tm ? 'Tomorrow' : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dt.getDay()];
    return html`<li><a href="#/calendar/${d}"><b>${name}</b> <span class="muted">· ${shown.slice(0, 4).map((i) => `${i.startTime ? `${i.startTime} ` : ''}${i.title}`).join(', ')}${shown.length > 4 ? ` +${shown.length - 4}` : ''}</span></a></li>`;
  })}</ul>`;
}

/* ---------- Goals: one at a time ---------- */
function goalSlide(g, ctx, pockets) {
  const p = goalProgress(ctx.doc, g, pockets);
  const t = ctx.thumb(g.coverId);
  const left = g.targetDate ? daysBetween(parseYmd(ctx.td), parseYmd(g.targetDate)) : null;
  const next = alive(ctx.doc.milestones).filter((m) => m.goalId === g.id && !m.done).sort((a, b) => String(a.due || '9').localeCompare(String(b.due || '9')) || (a.order ?? 0) - (b.order ?? 0))[0]
    || (g.needs || []).find((n) => n && !n.done && n.t);
  return html`<a class="goal-one" href="#/goal/${g.id}">
    <span class="go-pic ${t ? '' : 'empty'}" style="--gh:${nameHue(g.title)};${t ? `background-image:url('${t}');background-position:${(g.focus || [50, 50]).join('% ')}%` : ''}">${t ? '' : icon('target')}</span>
    <span class="go-txt"><b class="go-title">${g.emoji ? `${g.emoji} ` : ''}${g.title}</b>
      <span class="muted small">${left != null ? (left >= 0 ? `${left} days left` : 'overdue') : 'no date'} · ${Math.round(p * 100)}%</span>
      <span class="gt-bar"><i style="width:${Math.round(p * 100)}%"></i></span>
      ${next ? html`<span class="go-next small">${icon('arrow-right')} ${next.title || next.t}</span>` : ''}</span>
  </a>`;
}

/* ---------- Trips: postcards ---------- */
function postcard(t, ctx) {
  const own = ctx.thumb(t.place?.coverId);
  const img = own || (t.place ? wikiImage(t.place.city || t.place.name) : '');
  const href = t.place ? `#/place/${t.place.id}` : `#/calendar/${t.start}`;
  const when = t.start ? `${fmtDay(t.start)}${t.end && t.end !== t.start ? ` – ${fmtDay(t.end)}` : ''}` : t.status === 'wishlist' ? 'Someday' : t.status === 'booked' ? 'Booked' : 'Planned';
  return html`<a class="postcard" href="${href}"><span class="pc-pic ${img ? '' : 'empty'}" style="--gh:${nameHue(t.title)};${img ? `background-image:url('${img}')` : ''}">${t.start && t.days > 0 ? html`<span class="pc-days num">${t.days} d</span>` : ''}</span>
    <b class="pc-title">${t.title}</b><span class="muted small">${when}</span></a>`;
}

/* ---------- People: one to call today, then birthdays ---------- */
function peopleBody(ctx, notConfigured) {
  const missing = notConfigured(ctx, 'racine', 'Racine', 'people to follow up');
  if (missing) return missing;
  const r = ctx.src('racine').payload || {};
  const fu = r.followUps || [];
  const one = fu[0];
  const bd = (r.birthdays || []).slice(0, 4);
  return html`${one ? html`<div class="call-one"><b class="call-name">${one.name}</b><span class="muted small">${one.daysSince} days since you talked · every ${one.every} d</span>
      ${APPS.racine ? html`<a class="btn small" href="${APPS.racine}" target="_blank" rel="noopener">${icon('external-link')} Open in Racine</a>` : ''}
      ${fu.length > 1 ? html`<span class="muted tiny">then ${fu.slice(1, 3).map((p) => p.name).join(', ')}${fu.length > 3 ? ` and ${fu.length - 3} more` : ''}</span>` : ''}</div>`
    : html`<p class="muted small">Everyone is up to date.</p>`}
    ${bd.length ? html`<p class="lbl" style="margin-top:0.625rem">${icon('cake')} Birthdays</p><ul class="bdays">${bd.map((b) => html`<li><a href="#/calendar/${b.date}"><span>${b.name}</span><span class="muted small">${b.inDays === 0 ? 'today' : b.inDays === 1 ? 'tomorrow' : `in ${b.inDays} days`} · ${fmtDay(b.date)}</span></a></li>`)}</ul>` : ''}`;
}

/* ---------- Notes: every open box from every note ---------- */
export function openBoxes(notes, noteParse) {
  const out = [];
  for (const n of alive(notes)) {
    const p = noteParse(n.text);
    for (const l of p.lines) if (l.kind === 'todo' && !l.done) out.push({ note: n, title: p.title || 'Note', text: l.text, i: l.i });
  }
  return out;
}

/* ---------- Learning: covers ---------- */
function learnCover(l, ctx) {
  const t = ctx.thumb(l.coverId);
  const p = l.progress || 0;
  return html`<a class="cover" href="#/learning" title="${l.title} · ${p}%"><span class="cv-pic ${t ? '' : 'empty'}" style="--gh:${nameHue(l.title)};${t ? `background-image:url('${t}')` : ''}">${t ? '' : html`<span class="cv-name">${l.title}</span>`}<span class="cv-bar"><i style="width:${p}%"></i></span></span>
    <span class="cv-title small">${l.title}</span><span class="muted tiny">${p >= 100 ? 'Learned' : `${p}%`}</span></a>`;
}

/* ---------- Weekly review: a score (pure) ---------- */
/** 0–100: habit ticks against what was possible (50), reminders done against done + still late (30), mood (20). */
export function weekScore({ ticks = 0, possible = 0, done = 0, late = 0, moods = [] }) {
  const parts = [];
  if (possible) parts.push([50, Math.min(1, ticks / possible)]);
  if (done + late) parts.push([30, done / (done + late)]);
  if (moods.length) parts.push([20, (moods.reduce((a, b) => a + b, 0) / moods.length - 1) / 4]);
  const weight = parts.reduce((a, [w]) => a + w, 0);
  if (!weight) return null;
  return Math.round((parts.reduce((a, [w, v]) => a + w * v, 0) / weight) * 100);
}

/** Applies the chosen designs to the cards. `byId` = { id: pin }. */
export function applyLook20(byId, { noteParse, notConfigured, sourceLine }) {
  const nw = byId.networth;
  if (nw) {
    const old = nw.body;
    nw.body = (ctx) => {
      const markup = String(old(ctx));
      const t = ctx.src('trackr').payload || {};
      const daily = Array.isArray(t.netWorthDaily) && t.netWorthDaily.length ? t.netWorthDaily.map(([date, value]) => ({ date, value })) : (t.netWorthTrend || []);
      if (!/class="nw"/.test(markup) || daily.length < 2) return raw(markup);
      // The 1.x body with the wide chart in place of its little line (the pie of types stays below).
      const per = (typeof localStorage !== 'undefined' && localStorage.getItem('atlas-nw-period')) || '1Y';
      const back = { '1W': 7, '1M': 30, '3M': 91, '1Y': 365, '5Y': 1826, All: 0 }[per] ?? 365;
      const from = back ? ymd(addDays(parseYmd(ctx.td), -back)) : '';
      const slice = daily.filter((p) => !from || p.date >= from);
      const chart = String(areaChart(slice));
      return raw(markup.replace(/<span class="nw-spark[\s\S]*?<\/span>\s*<\/a>/, `</a><div class="nw-chart">${chart}</div><p class="muted tiny nw-readout">${nwRead.text || 'Tap the chart to read a day.'}</p>`)
      );
    };
  }
  if (byId.week) byId.week.body = weekBody;
  const goals = byId.goals;
  if (goals) {
    const old = goals.body;
    goals.body = (ctx) => {
      const active = realGoals(ctx.doc).filter((g) => g.status === 'active' || !g.status);
      if (!active.length) return old(ctx);
      const list = active.slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || String(a.targetDate || '9').localeCompare(String(b.targetDate || '9')));
      const pockets = ctx.src('trackr').payload?.pockets || [];
      return carousel(list.map((g) => goalSlide(g, ctx, pockets)), { label: 'Goals', id: 'goals' });
    };
  }
  const trips = byId.trips;
  if (trips) {
    const old = trips.body;
    trips.body = (ctx) => {
      const list = upcomingTrips(ctx.doc, ctx.td);
      if (!list.length) return old(ctx);
      return html`<div class="postcards">${list.slice(0, 6).map((t) => postcard(t, ctx))}</div>`;
    };
  }
  const map = byId.map;
  if (map) {
    const old = map.body;
    map.body = (ctx) => {
      const next = upcomingTrips(ctx.doc, ctx.td).slice(0, 4);
      const st = worldStats(countryRows(ctx.doc), { livedCounts: ctx.settings.livedCounts !== false });
      return html`<div class="map-list"><div class="ml-map">${old(ctx)}</div>
        <div class="ml-side"><p class="small"><b class="num big-num">${st.worldBeen}</b> countries</p>
        ${next.length ? html`<ul class="ml-places">${next.map((t) => html`<li><a href="${t.place ? `#/place/${t.place.id}` : `#/calendar/${t.start}`}">${t.title}<span class="muted tiny">${t.start ? fmtRelDay(t.start) : t.status || ''}</span></a></li>`)}</ul>` : html`<p class="muted small">No place planned yet.</p>`}</div></div>`;
    };
  }
  if (byId.people) {
    byId.people.title = 'Reach out';
    byId.people.body = (ctx) => html`${peopleBody(ctx, notConfigured)}${sourceLine(ctx, 'racine', 'Racine')}`;
  }
  const notes = byId.notes;
  if (notes) {
    const old = notes.body;
    notes.body = (ctx) => {
      const boxes = openBoxes(ctx.doc.notes, noteParse);
      if (!boxes.length) return old(ctx);
      return html`<p class="lbl">From your notes</p><ul class="open-boxes">${boxes.slice(0, 12).map((b) => html`<li><span class="check"><input type="checkbox" data-act="note-check" data-id="${b.note.id}" data-value="${b.i}" aria-label="${b.text}"><span class="box"></span></span>
          <span class="ob-text">${b.text}</span><a class="tag ob-note" href="#/note/${b.note.id}" title="Open the note">${b.title}</a></li>`)}</ul>
        ${boxes.length > 12 ? html`<p class="muted tiny">+${boxes.length - 12} more in your notes</p>` : ''}
        <a class="small muted rv-all" href="#/notes">All notes ${icon('chevron-right')}</a>`;
    };
  }
  const learning = byId.learning;
  if (learning) {
    const old = learning.body;
    learning.body = (ctx) => {
      const list = alive(ctx.doc.learning).filter((l) => (l.progress || 0) < 100).sort((a, b) => String(b.lastAt || b.createdAt || '').localeCompare(String(a.lastAt || a.createdAt || '')));
      if (!list.length) return old(ctx);
      return html`<div class="covers">${list.slice(0, 8).map((l) => learnCover(l, ctx))}</div>`;
    };
  }
  const journal = byId.journal;
  if (journal) {
    const old = journal.body;
    journal.body = (ctx) => {
      // The newest photo of the last 7 days, large, with that day's line.
      const days = new Set(Array.from({ length: 7 }, (_, i) => ymd(addDays(parseYmd(ctx.td), -i))));
      const entries = alive(ctx.doc.journal).filter((j) => days.has(j.date)).sort((a, b) => b.date.localeCompare(a.date));
      let pic = null; let entry = null;
      for (const e of entries) { const m = alive(ctx.doc.images).find((i) => i.entity === 'journal' && i.entityId === e.id && i.kind !== 'video'); if (m) { pic = m; entry = e; break; } }
      const t = pic ? ctx.thumb(pic.id) : '';
      if (!t) return old(ctx);
      return html`<a class="jr-photo" href="#/journal" style="background-image:url('${t}')"><span class="jr-cap"><b>${entry.date === ctx.td ? 'Today' : fmtRelDay(entry.date)}</b>${entry.text ? html` · ${entry.text.slice(0, 90)}` : ''}</span></a>${old(ctx)}`;
    };
  }
  const review = byId.review;
  if (review) {
    review.body = (ctx) => {
      const days = weekDays(ctx.td);
      const past = days.filter((d) => d <= ctx.td);
      const inWeek = (d) => d && d >= days[0] && d <= days[6];
      const done = alive(ctx.doc.reminders).filter((r) => r.status === 'done' && inWeek(localDay(r.completedAt))).length;
      const late = alive(ctx.doc.reminders).filter((r) => r.status !== 'done' && r.due && r.due < ctx.td).length;
      const habits = alive(ctx.doc.habits);
      const ticks = habits.reduce((a, h) => a + days.filter((d) => h.done?.[d]).length, 0);
      const moods = alive(ctx.doc.journal).filter((j) => inWeek(j.date) && j.mood).map((j) => j.mood);
      const score = weekScore({ ticks, possible: habits.length * past.length, done, late, moods });
      const rec = alive(ctx.doc.reviews).find((r) => r.week === days[0]);
      const r = 26; const c = 2 * Math.PI * r;
      return html`<a class="score-card" href="#/review">
        <span class="sc-ring">${raw(`<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true"><circle cx="32" cy="32" r="${r}" fill="none" stroke="var(--card-2)" stroke-width="6"/><circle cx="32" cy="32" r="${r}" fill="none" stroke="var(--area)" stroke-width="6" stroke-linecap="round" stroke-dasharray="${((score || 0) / 100) * c} ${c}" transform="rotate(-90 32 32)"/></svg>`)}<b class="num">${score ?? '—'}</b></span>
        <span class="sc-txt"><b>${score == null ? 'Nothing to score yet' : score >= 75 ? 'A strong week' : score >= 50 ? 'A good week' : 'A quiet week'}</b>
          <span class="muted small">${done} done · ${ticks} habit ticks${moods.length ? ` · mood ${(moods.reduce((a, b) => a + b, 0) / moods.length).toFixed(1)}` : ''}</span>
          <span class="small">${rec ? 'See your review' : 'Write your review'} ${icon('chevron-right')}</span></span></a>`;
    };
  }
  const weather = byId.weather;
  if (weather) {
    // On a Mac, iPhone or iPad the title opens Apple's Weather app (weather://, not documented by
    // Apple; Settings → Look can point it to a Shortcut instead).
    weather.href = (ctx) => (ctx.settings.weatherLink || (isApple() ? 'weather://' : ''));
  }
}
const isApple = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
