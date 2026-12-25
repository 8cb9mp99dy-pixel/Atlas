// Every pin on the board. Each one: { id, title, kind, tint, body(ctx), tools(ctx) }.
// ctx = { doc, now, td (today 'YYYY-MM-DD'), settings, src(id), thumb(id) }.
import { html, raw, icon } from '../modules/dom.js';
import { fmtMoney, fmtPct, monthSummary, sectionTotals, expectedGroups, expectedByPayer } from '../modules/money.js';
import { payerLogo, investedCell } from '../views/money.js';
import { fmtDay, fmtRelDay, fmtDate, DOW_SHORT, MONTH_LONG, startOfWeek, ymd, addDays, parseYmd, daysBetween } from '../modules/dates.js';
import { nextReminders, reminderBuckets, toFinish, goalProgress, datedItems, byDay, upcomingTrips, realGoals } from '../modules/select.js';
import { ring, sparkline, carousel, act, toast } from '../modules/ui.js';
import * as store from '../modules/store.js';
import { ago, loading } from '../modules/sources.js';
import { APPS } from '../modules/config.js';
import { newsCard } from '../views/news.js';
import { MORE_PINS } from './more.js';
import { nextCard } from '../views/projects.js';
import { LIFE_PINS } from './life.js';
import { EXTRA_PINS } from './extra.js';
import { RIVER_PIN } from './river.js';
import { WISHES_PIN } from '../views/wishlist.js';
import { TRACKR_PINS } from './trackr.js';
import { applyLook20 } from './look20.js';
import { emojiBtn } from '../modules/style.js';
import { colourPick, field } from '../modules/ui.js';
import { remCheck, remRowCls, remWhen, addReminderFromText } from '../views/reminders.js';
import { wikiImage, nameHue } from '../modules/wikiimg.js';
import { weather, weatherKind } from '../modules/weather.js';
import { worldStats, COUNTRY_STATUSES } from '../modules/world.js';
import { countryRows, countryColours } from '../views/world.js';
import { appleReminders, notSentFromAtlas } from '../modules/applerem.js';

/** Under the Reminders card: what the Apple Reminders Shortcut sent (read-only here). */
function appleLine(ctx) {
  const a = ctx.src('apple');
  if (a.status !== 'ok') return '';
  const rows = notSentFromAtlas(appleReminders(a.payload), ctx.doc.reminders, a.payload?.sent);
  if (!rows.length) return '';
  const due = rows.filter((r) => r.due && r.due <= ctx.td);
  return html`<a class="apple-line" href="#/reminders">${icon('list-checks')}<span>${rows.length} in Apple Reminders${due.length ? html` · <b>${due.length} due</b>` : ''}</span>${rows[0] ? html`<span class="muted tiny grow-cut">${rows[0].title}</span>` : ''}</a>`;
}

const DAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const alive = (rows) => (rows || []).filter((r) => !r.deletedAt);

function greeting(now) {
  const h = now.getHours();
  if (h < 5) return 'Good night';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - y0) / 86400000 + 1) / 7);
}

/** The line under a pin that comes from another app: when, refresh, or what went wrong. */
function sourceLine(ctx, id, name) {
  const s = ctx.src(id);
  const when = s.fetchedAt ? `updated ${ago(s.fetchedAt)}` : 'not loaded yet';
  const err = s.status === 'error' || s.status === 'stale' ? s.error : '';
  return html`<p class="src-line ${err ? 'warn' : ''}">
    <span>${name} · ${err || when}</span>
    <button type="button" class="link-btn" data-act="refresh-sources" ${loading.now ? raw('disabled') : ''}>${icon('refresh-cw')}<span class="visually-hidden">Refresh ${name}</span></button>
  </p>`;
}
function notConfigured(ctx, id, name, what) {
  const s = ctx.src(id);
  if (s.status === 'not-configured' || (s.status === 'never' && !s.payload) || (s.status === 'error' && !s.payload)) {
    return html`<div class="pin-empty">
      <p>${s.status === 'not-configured' ? `${name} isn't connected yet.` : s.status === 'error' ? s.error : `Loading ${name}…`}</p>
      <p class="muted small">Atlas shows your ${what} from ${name}.</p>
      <a class="btn small" href="#/settings/connections">${icon('link')} Connections</a>
    </div>`;
  }
  return null;
}

function todayWeather(ctx) {
  const w = weather(ctx.settings.weatherPlace).data;
  if (!w) return '';
  return html` <span class="wx-inline">${icon(weatherKind(w.now.code).icon)} ${w.now.temp}° · ${w.days[0] ? `${w.days[0].max}° / ${w.days[0].min}°` : ''}</span>`;
}

const NW_PERIODS = [['1W', 7, 'this week'], ['1M', 30, 'this month'], ['3M', 91, '3 months'], ['1Y', 365, '12 months'], ['5Y', 1826, '5 years'], ['All', 0, 'since the start']];
const nwUi = { period: (typeof localStorage !== 'undefined' && localStorage.getItem('atlas-nw-period')) || '1Y' };
act('nw-period', (el) => { nwUi.period = el.dataset.value; try { localStorage.setItem('atlas-nw-period', nwUi.period); } catch { /* full */ } });

export const PINS = [
  {
    id: 'today', title: 'Today', icon: 'sun', href: (ctx) => `#/calendar/${ctx.td}`,
    body(ctx) {
      const b = reminderBuckets(ctx.doc, ctx.td);
      const items = datedItems(ctx.doc, ctx.ext).filter((i) => i.kind !== 'reminder' && i.kind !== 'blocked' && (i.end || i.start) >= ctx.td)
        .sort((a, c) => a.start.localeCompare(c.start) || (a.startTime || '').localeCompare(c.startTime || ''));
      const next = items[0];
      const blockedNow = alive(ctx.doc.blocked).find((x) => x.start <= ctx.td && (x.end || x.start) >= ctx.td);
      const n = ctx.now;
      return html`<div class="today">
        <a class="today-head" href="#/calendar/${ctx.td}"><p class="hand big">${DAYS_LONG[n.getDay()]}</p>
        <p class="today-date">${n.getDate()} ${MONTH_LONG[n.getMonth()]} · week ${isoWeek(n)}</p></a>
        <p class="muted small">${greeting(n)}.${todayWeather(ctx)}</p>
        ${blockedNow ? html`<p class="tag-line">${icon('circle-alert')} ${blockedNow.label}</p>` : ''}
        <a class="today-counts" href="#/reminders">
          <span><b class="num">${b.today.length}</b> due today</span>
          <span class="${b.overdue.length ? 'late' : ''}"><b class="num">${b.overdue.length}</b> overdue</span>
        </a>
        ${next ? html`<a class="today-next" href="#/calendar/${next.start}">${icon('calendar')} <span>${next.title} · ${fmtRelDay(next.start)}${next.startTime ? ` ${next.startTime}` : ''}</span></a>` : html`<p class="muted small">Nothing in the calendar ahead.</p>`}
      </div>`;
    },
  },
  {
    id: 'money', title: 'This month', icon: 'wallet', href: '#/money',
    tools: () => html`<a class="icon-btn small" href="#/money" aria-label="Open Money">${icon('chevron-right')}</a>`,
    body(ctx) {
      const s = ctx.src('trackr');
      const t = s.payload;
      const sum = monthSummary(t && t.month, ctx.doc.income);
      const missing = notConfigured(ctx, 'trackr', 'Trackr', 'spending and income');
      return html`
        ${missing || html`
        <a class="money-grid" href="#/money" aria-label="Open Money">
          <div><span class="lbl">Earned</span><b class="num big-num gain">${fmtMoney(sum.earned, { whole: true })}</b></div>
          <div><span class="lbl">Spent</span><b class="num big-num">${fmtMoney(sum.spent, { whole: true })}</b></div>
          <div><span class="lbl">Net</span><b class="num ${sum.net < 0 ? 'loss' : 'gain'}">${fmtMoney(sum.net, { whole: true, sign: true })}</b></div>
          ${investedCell(t && t.month)}
        </a>
`}
        ${expectedHtml(ctx)}
        ${sourceLine(ctx, 'trackr', 'Trackr')}`;
    },
  },
  {
    id: 'networth', title: 'Net worth', icon: 'trending-up', href: '#/money',
    body(ctx) {
      const s = ctx.src('trackr');
      const missing = notConfigured(ctx, 'trackr', 'Trackr', 'net worth');
      if (missing) return missing;
      const t = s.payload || {};
      const daily = Array.isArray(t.netWorthDaily) && t.netWorthDaily.length ? t.netWorthDaily.map(([date, value]) => ({ date, value })) : (t.netWorthTrend || []);
      const per = NW_PERIODS.find((p) => p[0] === nwUi.period) || NW_PERIODS[3];
      const from = per[1] ? ymd(addDays(parseYmd(ctx.td), -per[1])) : '';
      const slice = daily.filter((p) => !from || p.date >= from);
      const base = slice.length ? slice[0].value : null;
      const now = t.netWorth != null ? t.netWorth : slice.length ? slice[slice.length - 1].value : null;
      const change = base != null && now != null ? now - base : null;
      const pct = change != null && base ? change / Math.abs(base) : null;
      const peak = t.netWorthPeak || daily.reduce((m, p) => (!m || p.value > m.value ? p : m), null);
      const fromPeak = peak && now != null ? now - peak.value : null;
      return html`<a class="nw" href="#/money" aria-label="Open Money">
        <b class="num big-num">${fmtMoney(now, { whole: true })}</b>
        ${change != null ? html`<span class="num small ${change < 0 ? 'loss' : 'gain'}">${fmtMoney(change, { whole: true, sign: true })}${pct != null ? ` (${pct >= 0 ? '+' : ''}${(pct * 100).toFixed(1)}%)` : ''} · ${per[2]}</span>` : ''}
        <span class="nw-spark ${change < 0 ? 'loss' : 'gain'}">${sparkline(slice.map((p) => p.value), { w: 200, h: 46 })}</span>
      </a>
      <div class="nw-periods" role="tablist" aria-label="Period">${NW_PERIODS.map(([k]) => html`<button type="button" role="tab" aria-selected="${nwUi.period === k}" class="${nwUi.period === k ? 'on' : ''}" data-act="nw-period" data-value="${k}">${k}</button>`)}</div>
      ${portfolioHtml(t.portfolio)}
      ${peak && fromPeak != null ? html`<p class="small nw-peak">${icon('trophy')} ${fromPeak >= -0.5 ? html`At its highest ever` : html`<span class="num loss">${fmtMoney(fromPeak, { whole: true, sign: true })}</span> from the highest`} <span class="muted">(${fmtMoney(peak.value, { whole: true })}, ${fmtDate(peak.date)})</span></p>` : ''}
      ${sourceLine(ctx, 'trackr', 'Trackr')}`;
    },
  },
  {
    id: 'reminders', title: 'Reminders', icon: 'bell', href: '#/reminders',
    tools: (ctx) => html`<a class="icon-btn small" href="#/reminders" aria-label="All reminders">${icon('chevron-right')}</a>`,
    body(ctx) {
      const list = nextReminders(ctx.doc, ctx.td, 6);
      const b = reminderBuckets(ctx.doc, ctx.td);
      return html`
        ${b.overdue.length ? html`<a class="late-banner" href="#/reminders?view=overdue">${b.overdue.length} overdue</a>` : ''}
        <form class="quick-add" data-form="quick-reminder">
          <input name="q" class="ghost" placeholder="Add: Call Tom demain 18h" aria-label="New reminder" autocomplete="off">
        </form>
        ${appleLine(ctx)}
        <ul class="check-list">${list.map((r) => html`<li class="${r.due && r.due < ctx.td ? 'late' : ''} ${remRowCls(r)}">
          ${remCheck(r)}
          ${r.emoji ? html`<span aria-hidden="true">${r.emoji}</span>` : ''}${field('reminders', r, 'title', { cls: 'rem-inline', label: 'Reminder', attrs: r.color ? `style="color:${r.color}"` : '' })}
          ${r.due ? remWhen(r, ctx.td) : ''}
          ${r.priority === 'high' ? html`<span class="prio" title="High priority">!</span>` : ''}
        </li>`)}</ul>
        ${!list.length ? html`<p class="muted small">Nothing to do. Add one above.</p>` : ''}`;
    },
  },
  {
    id: 'week', title: 'This week', icon: 'calendar', href: '#/calendar',
    tools: () => html`<a class="icon-btn small" href="#/calendar" aria-label="Open the calendar">${icon('chevron-right')}</a>`,
    body(ctx) {
      const mon = startOfWeek(parseYmd(ctx.td));
      const days = byDay(datedItems(ctx.doc, ctx.ext), ymd(mon), 7);
      const colors = ctx.settings.eventColors || {};
      return html`<ol class="week">${Object.entries(days).map(([d, items]) => {
        const date = parseYmd(d);
        const blocked = items.find((i) => i.kind === 'blocked');
        const shown = items.filter((i) => i.kind !== 'blocked');
        return html`<li class="${d === ctx.td ? 'is-today' : ''} ${blocked ? 'is-blocked' : ''} ${d < ctx.td ? 'is-past' : ''} ${!items.length ? 'is-empty' : ''}">
          <a class="wk-day" href="#/calendar/${d}"><b>${DOW_SHORT[(date.getDay() + 6) % 7]}</b><span class="num">${date.getDate()}</span></a>
          <div class="wk-items">
            ${blocked ? html`<span class="wk-blocked">${blocked.title}</span>` : ''}
            ${shown.slice(0, 3).map((i) => html`<a class="wk-item ${i.done ? 'done' : ''}" href="${i.ref.coll === 'reminders' ? `#/reminders/${i.ref.id}` : `#/calendar/${d}`}">
              <i class="dot" style="background:${i.color || colors[i.kind] || 'var(--muted)'}"></i>${i.startTime ? html`<span class="num">${i.startTime}</span> ` : ''}${i.title}</a>`)}
            ${shown.length > 3 ? html`<a class="wk-more" href="#/calendar/${d}">+${shown.length - 3} more</a>` : ''}
          </div>
        </li>`;
      })}</ol>`;
    },
  },
  {
    id: 'tofinish', title: 'To finish', icon: 'list-checks', href: '#/projects',
    tools: () => html`<button type="button" class="icon-btn small" data-act="new-project" aria-label="New project">${icon('plus')}</button>
      <a class="icon-btn small" href="#/projects" aria-label="All projects">${icon('chevron-right')}</a>`,
    body(ctx) {
      const rows = toFinish(ctx.doc, ctx.now, ctx.settings.staleDays || 14).slice(0, 6);
      const quick = html`<form class="add-row tf-add" data-form="project-quick"><input class="ghost" name="q" placeholder="+ New project" aria-label="New project"></form>`;
      if (!rows.length) return html`<div class="pin-empty"><p class="muted small">Concrete things to finish, step by step. Link one to a goal to move it forward.</p></div>${quick}`;
      return html`<ul class="proj-list tf-list">${rows.map(({ p, prog, stale }) => {
        const nx = nextCard(ctx.doc, p.id);
        const g = p.goalId ? alive(ctx.doc.goals).find((x) => x.id === p.goalId) : null;
        const days = p.deadline ? daysBetween(parseYmd(ctx.td), parseYmd(p.deadline)) : null;
        return html`<li class="tf-row" data-key="tf-${p.id}">
          <a href="#/project/${p.id}" class="proj-row">
            ${ring(prog.p, 34, `${prog.done} of ${prog.total} done`)}
            <span class="proj-txt"><b>${p.emoji ? `${p.emoji} ` : ''}${p.title}</b>
              <span class="tf-meta">${g ? html`<span class="tf-goal" title="Goal: ${g.title}">${icon('target')}${g.title}</span>` : ''}
                <span class="muted tiny">${prog.done}/${prog.total}</span>
                ${days != null ? html`<span class="tiny ${days < 0 ? 'late' : days <= 7 ? 'soon' : 'muted'}">${days < 0 ? `${-days} d late` : days === 0 ? 'due today' : `${days} d left`}</span>` : ''}
                ${stale ? html`<span class="badge warn">stale</span>` : ''}</span></span>
          </a>
          ${nx ? html`<div class="tf-next"><button type="button" class="tf-tick" data-act="card-done" data-id="${nx.id}" aria-label="Done: ${nx.title}" title="Mark done">${icon('check')}</button><span class="muted tiny">Next</span><span class="tf-next-t">${nx.title}</span></div>`
            : html`<form class="tf-next tf-card" data-form="card-quick" data-id="${p.id}"><span class="muted tiny">${icon('plus')}</span><input class="ghost" name="q" placeholder="Add the next step" aria-label="Next step for ${p.title}"></form>`}
        </li>`;
      })}</ul>${quick}`;
    },
  },
  {
    id: 'goals', title: 'Goals', icon: 'target', href: '#/goals',
    tools: () => html`<button type="button" class="icon-btn small" data-act="new-goal" aria-label="New goal">${icon('plus')}</button>
      <a class="icon-btn small" href="#/goals" aria-label="All goals">${icon('chevron-right')}</a>`,
    body(ctx) {
      const active = realGoals(ctx.doc).filter((g) => g.status === 'active' || !g.status);
      const list = active.slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || String(a.targetDate || '9').localeCompare(String(b.targetDate || '9'))).slice(0, 12);
      const pockets = ctx.src('trackr').payload?.pockets || [];
      if (!list.length) return html`<div class="pin-empty"><p class="muted">What are you working towards?</p><button type="button" class="btn small" data-act="new-goal">${icon('plus')} New goal</button></div>`;
      return html`<div class="goal-tiles">${list.map((g) => goalTile(g, ctx, pockets))}
        <button type="button" class="goal-tile add" data-act="new-goal">${icon('plus')}<span>New goal</span></button></div>`;
    },
  },
  {
    id: 'trips', title: 'Next trips', icon: 'plane', href: '#/places',
    tools: () => html`<button type="button" class="icon-btn small" data-act="new-place" aria-label="Add a place">${icon('plus')}</button>
      <a class="icon-btn small" href="#/places" aria-label="All places">${icon('chevron-right')}</a>`,
    body(ctx) {
      const trips = upcomingTrips(ctx.doc, ctx.td);
      if (!trips.length) return html`<div class="pin-empty"><span class="slide-photo empty">${icon('map')}</span><p><b>Where to next?</b></p><button type="button" class="btn small" data-act="new-place">${icon('plus')} Add a place</button></div>`;
      return carousel(trips.map((t) => tripPin(t, ctx)), { label: 'Next trips', id: 'trips' });
    },
  },
  {
    id: 'map', title: 'Places', icon: 'globe', href: '#/places',
    tools: (ctx) => html`<button type="button" class="icon-btn small" data-act="new-place" aria-label="Add a place">${icon('plus')}</button>
      <a class="icon-btn small" href="#/places" aria-label="All places">${icon('chevron-right')}</a>`,
    body(ctx) {
      const rows = countryRows(ctx.doc);
      const st = worldStats(rows, { livedCounts: ctx.settings.livedCounts !== false });
      const col = countryColours(ctx.settings);
      return html`<a class="world-card-link" href="#/places" aria-label="Open the world map: ${st.worldBeen} countries">
        <canvas class="world-card" data-keep="world-card" data-world-card aria-hidden="true"></canvas></a>
        <p class="map-legend small"><b class="num">${st.worldBeen}</b>&nbsp;countries · ${Math.round(st.pct * 100)}% of the world
          ${COUNTRY_STATUSES.filter(([k]) => st[k]).map(([k, name]) => html`<span><i class="dot" style="background:${col[k]}"></i>${st[k]} ${name.toLowerCase()}</span>`)}</p>`;
    },
  },
  {
    id: 'people', title: 'People to follow up', icon: 'users', href: APPS.racine,
    tools: () => APPS.racine ? html`<a class="icon-btn small" href="${APPS.racine}" target="_blank" rel="noopener" aria-label="Open Racine">${icon('users')}</a>` : '',
    body(ctx) {
      const missing = notConfigured(ctx, 'racine', 'Racine', 'people to follow up');
      if (missing) return missing;
      const r = ctx.src('racine').payload || {};
      const fu = (r.followUps || []).slice(0, 5);
      const bd = (r.birthdays || []).slice(0, 3);
      return html`
        ${fu.length ? html`<ul class="people">${fu.map((p) => html`<li><a class="ppl-row" href="${APPS.racine || '#'}" target="_blank" rel="noopener" title="Open Racine">
          <span class="avatar" style="${p.photoUrl ? `background-image:url('${p.photoUrl}')` : ''}">${p.photoUrl ? '' : initials(p.name)}</span>
          <span class="ppl-txt"><b>${p.name}</b><span class="muted small">${p.daysSince} days · every ${p.every} d</span></span>
        </a></li>`)}</ul>` : html`<p class="muted small">Everyone is up to date.</p>`}
        ${bd.length ? html`<p class="lbl" style="margin-top:10px">${icon('cake')} Birthdays</p><ul class="bdays">${bd.map((b) => html`<li><a href="#/calendar/${b.date}"><span>${b.name}</span><span class="muted small">${b.inDays === 0 ? 'today' : b.inDays === 1 ? 'tomorrow' : `in ${b.inDays} d`} · ${fmtDay(b.date)}</span></a></li>`)}</ul>` : ''}
        ${sourceLine(ctx, 'racine', 'Racine')}`;
    },
  },
  {
    id: 'training', title: 'Training this week', icon: 'dumbbell',
    body(ctx) {
      const s = ctx.src('hybrid');
      const h = s.payload;
      if (!h || h.connected === false || !h.week) {
        return html`<div class="pin-empty"><p>Hybrid isn't connected yet.</p>
          <p class="muted small">Make a key in Settings → Hybrid and give it to Hybrid: this card then shows your week.</p>
          <a class="btn small" href="#/settings/hybrid">${icon('plug')} Connect Hybrid</a></div>`;
      }
      const w = h.week;
      const sessions = (w.sessions || []).slice(0, 7);
      return html`<div class="train"><div><span class="lbl">Sessions</span><b class="num big-num">${w.done ?? 0}/${w.planned ?? 0}</b></div>
        <div><span class="lbl">Distance</span><b class="num">${w.km ?? 0} km</b></div><div><span class="lbl">Time</span><b class="num">${w.hours ?? 0} h</b></div></div>
        ${sessions.length ? html`<ul class="train-list">${sessions.map((x) => html`<li class="${x.done ? 'done' : ''}"><span class="tick">${x.done ? icon('check') : ''}</span><span>${x.title || x.type || 'Session'}</span><span class="muted tiny">${fmtDay(x.date)}${x.km ? ` · ${x.km} km` : ''}${x.minutes ? ` · ${x.minutes} min` : ''}</span></li>`)}</ul>` : ''}
        ${h.nextSession ? html`<p class="small">${icon('arrow-right')} Next: <b>${h.nextSession.title}</b> · ${fmtRelDay(h.nextSession.date)}${h.nextSession.time ? ` ${h.nextSession.time}` : ''}</p>` : ''}
        ${h.last30 ? html`<p class="muted tiny">Last 30 days: ${h.last30.sessions ?? 0} sessions · ${h.last30.km ?? 0} km · ${h.last30.hours ?? 0} h${h.streakDays ? ` · ${h.streakDays}-day streak` : ''}</p>` : ''}
        ${sourceLine(ctx, 'hybrid', 'Hybrid')}`;
    },
  },
];

PINS.push({
  id: 'news', title: 'News', icon: 'newspaper', href: '#/news',
  tools: () => html`<a class="icon-btn small" href="#/news" aria-label="All news">${icon('chevron-right')}</a>`,
  body: () => newsCard(),
});

PINS.push(...MORE_PINS, ...LIFE_PINS, ...EXTRA_PINS);
PINS.unshift(RIVER_PIN);
PINS.push(WISHES_PIN, ...TRACKR_PINS);
// 2.0: each card in the design the user chose (look20.js); runs once every card is listed.
queueMicrotask(() => applyLook20(Object.fromEntries(PINS.map((p) => [p.id, p])), { noteParse, notConfigured, sourceLine }));

export function initials(name) {
  return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
}

function goalTile(g, ctx, pockets) {
  const p = goalProgress(ctx.doc, g, pockets);
  const t = ctx.thumb(g.coverId);
  const left = g.targetDate ? daysBetween(parseYmd(ctx.td), parseYmd(g.targetDate)) : null;
  let big; let sub;
  if (g.mode === 'numeric' && +g.target) {
    const unit = g.unit || '';
    const money = /€|eur/i.test(unit);
    const f = (v) => (money ? fmtMoney(+v || 0, { whole: true }) : `${(+v || 0).toLocaleString('en-GB')}${unit ? ` ${unit}` : ''}`);
    big = f(g.current); sub = `of ${f(g.target)} · ${money ? `${fmtMoney(Math.max(0, +g.target - (+g.current || 0)), { whole: true })} to go` : `${Math.max(0, +g.target - (+g.current || 0)).toLocaleString('en-GB')} ${unit} to go`}`;
  } else if (g.mode === 'linked') {
    const pk = pockets.find((x) => x.id === g.pocketId);
    const target = +g.target || +(pk && pk.target) || 0;
    big = fmtMoney(pk ? pk.saved : 0, { whole: true }); sub = target ? `of ${fmtMoney(target, { whole: true })} · ${fmtMoney(Math.max(0, target - (pk ? pk.saved : 0)), { whole: true })} to go` : 'saved in Trackr';
  } else if (g.mode === 'milestones') {
    const ms = alive(ctx.doc.milestones).filter((m) => m.goalId === g.id);
    big = `${ms.filter((m) => m.done).length}/${ms.length}`; sub = ms.length ? 'steps done' : 'add the steps';
  } else { big = `${Math.round(p * 100)}%`; sub = 'done'; }
  const hue = nameHue(g.title);
  return html`<a href="#/goal/${g.id}" class="goal-tile ${t ? 'has-photo' : ''}" style="--gh:${hue};${g.color ? `--gc:${g.color};` : ''}${t ? `background-image:url('${t}');background-position:${(g.focus || [50, 50]).join('% ')}%` : ''}">
    <span class="gt-top">${left != null ? html`<span class="gt-chip">${left >= 0 ? `${left} d left` : 'overdue'}</span>` : html`<span></span>`}${t ? '' : icon(g.mode === 'linked' ? 'coins' : /km|mi/.test(g.unit || '') ? 'footprints' : 'target')}</span>
    <span class="gt-bottom"><b class="gt-title">${g.emoji ? `${g.emoji} ` : ''}${g.title}</b>
      <span class="gt-big num">${big}</span><span class="gt-sub">${sub}</span>
      <span class="gt-bar"><i style="width:${Math.round(p * 100)}%"></i></span></span>
  </a>`;
}

function tripPin(t, ctx) {
  const own = ctx.thumb(t.place?.coverId);
  const img = own || (t.place ? wikiImage(t.place.city || t.place.name) : '');
  const href = t.place ? `#/place/${t.place.id}` : `#/calendar/${t.start}`;
  const where = t.place ? [t.place.city && t.place.city !== t.place.name ? t.place.city : '', t.place.country].filter(Boolean).join(', ') : '';
  const chips = [];
  if (t.start) chips.push(t.days <= 0 ? 'Now' : t.days === 1 ? 'Tomorrow' : `In ${t.days} days`, `${fmtDay(t.start)}${t.end && t.end !== t.start ? ` – ${fmtDay(t.end)}` : ''}`);
  else chips.push(t.status === 'wishlist' ? 'Someday' : t.status === 'booked' ? 'Booked' : 'Planned');
  if (t.place && t.place.budget) chips.push(fmtMoney(t.place.budget, { whole: true }));
  if (t.place && t.place.idealDays && !t.start) chips.push(`${t.place.idealDays} days`);
  return html`<div class="trip-pin ${img ? 'has-photo' : ''}" style="--gh:${nameHue(t.title)};${img ? `background-image:url('${img}')` : ''}">
    <a class="trip-hit" href="${href}" aria-label="${t.title}"></a>
    <span class="trip-marker">${icon('map-pinned')}<span>${where || t.title}</span></span>
    ${t.start && t.days > 0 ? html`<span class="trip-count"><b class="num">${t.days}</b><span>days</span></span>` : ''}
    <div class="trip-info">
      <b class="trip-title">${t.title}</b>
      <span class="trip-chips">${chips.map((c) => html`<span>${c}</span>`)}</span>
      <span class="trip-acts">
        ${!t.start && t.place ? html`<a class="trip-btn" href="#/place/${t.place.id}?go=1">${icon('calendar')} ${t.status === 'wishlist' ? 'When could I go?' : 'Pick the dates'}</a>` : ''}
        ${!own && t.place ? html`<button type="button" class="trip-btn" data-act="place-cover" data-id="${t.place.id}">${icon('image')} My photo</button>` : ''}
      </span>
    </div>
  </div>`;
}

/* Expected income on the money card: total, one line per section, then one line per client
 * (several invoices from the same client are added up, with how many). */
function expectedHtml(ctx) {
  const g = expectedGroups(ctx.doc.income, ctx.td);
  const secs = sectionTotals(ctx.doc.income);
  const byPayer = expectedByPayer(ctx.doc.income, ctx.td);
  const next = byPayer.slice(0, 3);
  const more = byPayer.length - next.length;
  if (!next.length) return html`<a class="expected-line" href="#/income">${icon('clock')} <span>Nothing expected · <span class="muted">add an invoice or payslip</span></span></a>`;
  const when = (x) => (x.late ? (x.late === x.n ? 'late' : `${x.late} late`) : x.next ? fmtRelDay(x.next) : '');
  return html`<div class="exp-box">
    <a class="exp-head" href="#/income"><span class="lbl">${icon('clock')} Expected</span><b class="num">${fmtMoney(g.total, { whole: true })}</b></a>
    ${secs.length > 1 ? html`<div class="exp-secs">${secs.map((x) => html`<span title="${x.name}">${icon(x.icon)}<b class="num">${fmtMoney(x.total, { whole: true })}</b></span>`)}</div>` : ''}
    <ul class="exp-list">${next.map((x) => html`<li class="${x.late && x.late === x.n ? 'late' : ''}"><a href="#/income" title="${x.name}: ${x.n} payment${x.n > 1 ? 's' : ''}">${payerLogo(ctx.doc, x.name, { size: 'small' })}
      <span class="exp-who">${x.name}${x.n > 1 ? html` <span class="exp-n">×${x.n}</span>` : ''}</span><span class="muted tiny ${x.late ? 'loss' : ''}">${when(x)}</span><b class="num">${fmtMoney(x.total, { whole: true })}</b></a></li>`)}</ul>
    ${more > 0 ? html`<a class="exp-more muted tiny" href="#/income">+ ${more} more client${more > 1 ? 's' : ''}</a>` : ''}
  </div>`;
}

/* What the investments are made of (a small pie) and the holding that did best on the last day. */
const TYPE_COLOURS = { Stocks: '#6C63FF', ETFs: '#4FA6D9', Crypto: '#E8963C', 'Private Equity': '#C79A5B', Gold: '#E8A93C', 'Real Estate': '#34C77B', Bonds: '#7E8CE0', Other: '#8A8DA0' };
const typeColour = (t, i) => TYPE_COLOURS[t] || ['#6C63FF', '#4FA6D9', '#E8963C', '#34C77B', '#C79A5B', '#8A8DA0'][i % 6];
function pieSvg(parts) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const r = 15.915; let at = 0;
  const arcs = parts.map((p, i) => { const len = (p.value / total) * 100; const a = `<circle r="${r}" cx="21" cy="21" fill="none" stroke="${typeColour(p.type, i)}" stroke-width="7" stroke-dasharray="${len.toFixed(3)} ${(100 - len).toFixed(3)}" stroke-dashoffset="${(25 - at).toFixed(3)}"><title>${p.type}</title></circle>`; at += len; return a; });
  return raw(`<svg class="pf-pie" viewBox="0 0 42 42" aria-hidden="true">${arcs.join('')}</svg>`);
}
function portfolioHtml(pf) {
  if (!pf || !pf.byType || !pf.byType.length) return '';
  const total = pf.total || pf.byType.reduce((s, x) => s + x.value, 0) || 1;
  const pct = (v) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}%`;
  const mover = (m, label, ico) => m ? html`<p class="pf-move" title="${m.name}: ${pct(m.pct)} between ${fmtDate(pf.from)} and ${fmtDate(pf.date)}">${icon(ico)}<span class="muted tiny">${label}</span>
    <b class="pf-name">${m.name}</b><span class="num small ${m.pct < 0 ? 'loss' : 'gain'}">${pct(m.pct)} <span class="muted">${fmtMoney(m.change, { sign: true, whole: Math.abs(m.change) >= 100 })}</span></span></p>` : '';
  return html`<div class="pf">
    <div class="pf-split">${pieSvg(pf.byType)}
      <ul class="pf-legend">${pf.byType.slice(0, 6).map((x, i) => html`<li><i style="background:${typeColour(x.type, i)}"></i><span>${x.type}</span><b class="num">${Math.round((x.value / total) * 100)}%</b></li>`)}</ul></div>
    ${pf.best && pf.best.pct > 0 ? mover(pf.best, 'Best today', 'award') : ''}${pf.worst && pf.worst.pct < 0 ? mover(pf.worst, 'Weakest', 'activity') : ''}
  </div>`;
}

export const NOTE_TINTS = ['light', 'dark'];

/* ---------------- Notes (1.8: smart notes) ----------------
 * A note reads like a small page: its first line is the title, "[ ]" lines are boxes you tick
 * right on the card (the text changes with them), "- " lines are bullets, #words are tags and
 * links open. Click the note to write; leave it and it reads again. Pin one to keep it first;
 * the boxes still to tick go to Reminders in one tap, dates read like the top bar. */
export const noteUi = { editing: null };
const TODO = /^\s*(?:[-*•–—]\s*)?\[( |x|X)\]\s?(.*)$/;
const BULLET = /^\s*(?:[-*•]\s+|[–—]\s*)(.+)$/;
/** Pure: a note's text → { title, lines: [{ kind: 'todo'|'bullet'|'text'|'gap', text, done, i }], todo, done, tags }. */
export function noteParse(text) {
  const all = String(text || '').split('\n');
  let first = all.findIndex((l) => l.trim());
  const title = first >= 0 && !TODO.test(all[first]) ? all[first].trim().replace(/^#+\s+/, '') : '';
  if (!title) first = -1;
  const lines = []; let todo = 0; let done = 0;
  all.forEach((l, i) => {
    if (i <= first) return;
    let m;
    if ((m = TODO.exec(l))) { const d = m[1] !== ' '; todo++; if (d) done++; lines.push({ kind: 'todo', text: m[2], done: d, i }); } else if ((m = BULLET.exec(l))) lines.push({ kind: 'bullet', text: m[1], i });
    else if (!l.trim()) { if (lines.length && lines[lines.length - 1].kind !== 'gap') lines.push({ kind: 'gap', i }); } else lines.push({ kind: 'text', text: l, i });
  });
  while (lines.length && lines[lines.length - 1].kind === 'gap') lines.pop();
  const tags = [...new Set((String(text || '').match(/(^|\s)#[\p{L}\d_-]{2,}/gu) || []).map((t) => t.trim().slice(1).toLowerCase()))];
  return { title, lines, todo, done, tags };
}
/** Pure: ticks or unticks the box on line i. */
export function noteToggleLine(text, i) {
  const all = String(text || '').split('\n');
  const m = TODO.exec(all[i] || '');
  if (m) all[i] = all[i].replace(/\[( |x|X)\]/, m[1] === ' ' ? '[x]' : '[ ]');
  return all.join('\n');
}
/** Words with their links and #tags. */
export function rich(t) {
  return String(t).split(/(https?:\/\/[^\s]+|(?:^|(?<=\s))#[\p{L}\d_-]{2,})/u).filter(Boolean).map((p) => {
    if (/^https?:\/\//.test(p)) { let label = p; try { const u = new URL(p); label = (u.hostname.replace(/^www\./, '') + u.pathname).replace(/\/$/, ''); } catch { /* as typed */ } return html`<a href="${p}" target="_blank" rel="noopener noreferrer" class="note-link">${label.length > 34 ? `${label.slice(0, 33)}…` : label}</a>`; }
    if (/^#/.test(p)) return html`<span class="note-tag">${p}</span>`;
    return p;
  });
}
export const byPinned = (a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
// 2.0: a note opens on its own page (#/note/<id>); ticking a box or a link on the card stays on the card.
act('note-edit', (el, e) => {
  if (e && e.target.closest && e.target.closest('a, input')) return;
  location.hash = `#/note/${el.dataset.id}`;
});
act('note-check', (el) => {
  const n = alive(store.getDoc().notes).find((x) => x.id === el.dataset.id);
  if (n) store.update('notes', n.id, { text: noteToggleLine(n.text, +el.dataset.value) });
});
act('note-pin', (el) => {
  const n = alive(store.getDoc().notes).find((x) => x.id === el.dataset.id);
  if (n) store.update('notes', n.id, { pinned: !n.pinned });
});
act('note-to-reminders', (el) => {
  const n = alive(store.getDoc().notes).find((x) => x.id === el.dataset.id);
  if (!n) return;
  const open = noteParse(n.text).lines.filter((l) => l.kind === 'todo' && !l.done && l.text.trim());
  const made = open.map((l) => addReminderFromText(l.text.replace(/(^|\s)#[\p{L}\d_-]+/gu, ' ').trim(), { tags: ['note'] })).filter(Boolean);
  toast(`${made.length} reminder${made.length === 1 ? '' : 's'} added from this note`, { undo: () => made.forEach((r) => store.purge('reminders', r.id)) });
});
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches && e.target.matches('.note-read')) { e.preventDefault(); e.target.click(); } });
  // Leaving a note: it reads again (after its text is saved by the change event).
  document.addEventListener('focusout', (e) => {
    const t = e.target;
    if (!(t instanceof HTMLTextAreaElement) || !t.matches('textarea.note-text')) return;
    setTimeout(() => {
      if (document.activeElement && document.activeElement.closest && document.activeElement.closest(`[data-note="${t.dataset.edit.split(':')[1]}"]`)) return;
      if (noteUi.editing === t.dataset.edit.split(':')[1]) { noteUi.editing = null; document.dispatchEvent(new CustomEvent('atlas:redraw')); }
    }, 0);
  });
}

PINS.push({
  id: 'notes', title: 'Notes', icon: 'sticky-note', href: '#/notes',
  tools: () => html`<button type="button" class="icon-btn small" data-act="new-note" aria-label="New note">${icon('plus')}</button>`,
  body(ctx) {
    const notes = alive(ctx.doc.notes).slice().sort(byPinned);
    if (!notes.length) return html`<div class="pin-empty"><p class="muted">Your wall is empty.</p><p class="muted tiny">First line = title · [ ] a box to tick · #tag · links open</p><button type="button" class="btn small" data-act="new-note">${icon('plus')} New note</button></div>`;
    return html`<div class="note-wall">${notes.map((n) => noteCard(n, ctx))}
      <button type="button" class="note-new" data-act="new-note">${icon('plus')}<span>New note</span></button></div>`;
  },
});

export function noteCard(n, ctx, { page = false } = {}) {
  const pics = alive(ctx.doc.images).filter((i) => i.entity === 'note' && i.entityId === n.id);
  const p = noteParse(n.text);
  const writing = false; // 2.0: notes are written on their own page
  const openTodos = p.todo - p.done;
  return html`<article class="note ${n.tint === 'dark' ? 'is-dark' : ''} ${n.color ? 'has-colour' : ''} ${n.pinned ? 'is-pinned' : ''} ${writing ? 'is-writing' : ''}" data-note="${n.id}" style="${/^#[0-9a-f]{6}$/i.test(n.color || '') ? `--nc:${n.color}` : ''}">
    ${n.pinned ? html`<span class="note-pinmark" title="Pinned">${icon('star')}</span>` : ''}
    ${n.emoji ? html`<span class="note-emoji" aria-hidden="true">${n.emoji}</span>` : ''}
    ${pics.length ? html`<div class="note-pics n${Math.min(pics.length, 3)}">${pics.slice(0, 4).map((i) => {
      const t = ctx.thumb(i.id);
      return html`<span class="note-pic" style="${t ? `background-image:url('${t}')` : ''}"><button type="button" class="note-pic-x" data-act="note-pic-remove" data-id="${i.id}" aria-label="Remove picture">${icon('x')}</button></span>`;
    })}</div>` : ''}
    ${writing ? html`<textarea class="note-text" data-edit="notes:${n.id}:text" aria-label="Note" placeholder="Title on the first line&#10;[ ] a box to tick&#10;- a point · #tag · a link" rows="${Math.min(page ? 18 : 10, Math.max(3, String(n.text || '').split('\n').length + 1))}">${n.text || ''}</textarea>`
      : html`<div class="note-read" data-act="note-edit" data-id="${n.id}" role="button" tabindex="0" aria-label="Edit this note">
        ${p.title ? html`<h5 class="note-title">${rich(p.title)}</h5>` : html`<span class="muted small">Empty note · open it to write</span>`}
        ${p.todo ? html`<div class="note-progress" title="${p.done} of ${p.todo} done"><i style="width:${Math.round((p.done / p.todo) * 100)}%"></i></div>` : ''}
        ${p.lines.map((l) => l.kind === 'gap' ? html`<span class="note-gap"></span>`
          : l.kind === 'todo' ? html`<span class="note-todo ${l.done ? 'done' : ''}"><span class="check"><input type="checkbox" data-act="note-check" data-id="${n.id}" data-value="${l.i}" ${l.done ? raw('checked') : ''} aria-label="${l.text}"><span class="box"></span></span><span>${rich(l.text)}</span></span>`
          : l.kind === 'bullet' ? html`<span class="note-bullet">${rich(l.text)}</span>`
          : html`<span class="note-line">${rich(l.text)}</span>`)}
      </div>`}
    <div class="note-tools">
      ${p.todo ? html`<span class="note-count muted tiny">${p.done}/${p.todo}</span>` : ''}
      ${openTodos ? html`<button type="button" class="link-btn" data-act="note-to-reminders" data-id="${n.id}" aria-label="Send the boxes to tick to Reminders" title="Send the ${openTodos} box${openTodos === 1 ? '' : 'es'} to tick to Reminders">${icon('bell')}</button>` : ''}
      <button type="button" class="link-btn" data-act="note-pin" data-id="${n.id}" aria-pressed="${!!n.pinned}" aria-label="${n.pinned ? 'Unpin' : 'Pin first'}" title="${n.pinned ? 'Unpin' : 'Keep it first'}">${icon('star')}</button>
      ${emojiBtn('notes', n, { size: 'small' })}
      ${page ? colourPick(n.color || '#FFD43B', { act: 'rec-colour', label: 'Note colour', data: { coll: 'notes', id: n.id } }) : ''}
      <button type="button" class="link-btn" data-act="note-pic" data-id="${n.id}" aria-label="Add a picture" title="Add a picture">${icon('image')}</button>
      <button type="button" class="link-btn" data-act="note-tint" data-id="${n.id}" aria-label="Light or dark note" title="Light or dark">${raw('<span class="tint-dot"></span>')}</button>
      <button type="button" class="link-btn" data-act="note-delete" data-id="${n.id}" aria-label="Delete note" title="Delete">${icon('trash-2')}</button>
    </div>
  </article>`;
}

export { daysBetween, addDays };
