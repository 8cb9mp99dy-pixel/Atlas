// Every pin on the board. Each one: { id, title, kind, tint, body(ctx), tools(ctx) }.
// ctx = { doc, now, td (today 'YYYY-MM-DD'), settings, src(id), thumb(id) }.
import { html, raw, icon } from '../modules/dom.js';
import { fmtMoney, fmtPct, monthSummary } from '../modules/money.js';
import { fmtDay, fmtRelDay, fmtDate, DOW_SHORT, MONTH_LONG, MONTH_SHORT, startOfWeek, ymd, addDays, parseYmd, daysBetween } from '../modules/dates.js';
import { nextReminders, reminderBuckets, toFinish, goalProgress, datedItems, byDay, nextTrip, placeOfTheDay } from '../modules/select.js';
import { ring, sparkline, bars } from '../modules/ui.js';
import { ago, loading } from '../modules/sources.js';
import { APPS } from '../modules/config.js';
import { news } from '../modules/news.js';
import { newsRow } from '../views/news.js';
import { MORE_PINS } from './more.js';
import { weather, weatherKind } from '../modules/weather.js';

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

export const PINS = [
  {
    id: 'today', title: 'Today', icon: 'sun',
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
    id: 'money', title: 'This month', icon: 'wallet',
    tools: () => html`<a class="icon-btn small" href="#/money" aria-label="Open Money">${icon('chevron-right')}</a>`,
    body(ctx) {
      const s = ctx.src('trackr');
      const t = s.payload;
      const sum = monthSummary(t && t.month, ctx.doc.income);
      const missing = notConfigured(ctx, 'trackr', 'Trackr', 'spending and income');
      const months = t && t.months ? t.months.slice(-6) : [];
      return html`
        ${missing || html`
        <a class="money-grid" href="#/money" aria-label="Open Money">
          <div><span class="lbl">Earned</span><b class="num big-num gain">${fmtMoney(sum.earned, { whole: true })}</b></div>
          <div><span class="lbl">Spent</span><b class="num big-num">${fmtMoney(sum.spent, { whole: true })}</b></div>
          <div><span class="lbl">Net</span><b class="num ${sum.net < 0 ? 'loss' : 'gain'}">${fmtMoney(sum.net, { whole: true, sign: true })}</b></div>
          <div><span class="lbl">Saved</span><b class="num">${fmtPct(sum.rate)}</b></div>
        </a>
        ${months.length ? html`<div class="mini-bars">${bars(months.map((m) => ({ label: MONTH_SHORT[+m.ym.slice(5) - 1][0], a: m.in, b: m.out, title: `${m.ym}: in ${fmtMoney(m.in)}, out ${fmtMoney(m.out)}` })), { h: 54 })}
          <p class="legend"><i class="dot a"></i>earned <i class="dot b"></i>spent</p></div>` : ''}`}
        <a class="expected-line" href="#/money">${icon('clock')} <span>Expected: <b class="num">${fmtMoney(sum.expected)}</b></span></a>
        ${sourceLine(ctx, 'trackr', 'Trackr')}`;
    },
  },
  {
    id: 'networth', title: 'Net worth', icon: 'trending-up',
    body(ctx) {
      const s = ctx.src('trackr');
      const missing = notConfigured(ctx, 'trackr', 'Trackr', 'net worth');
      if (missing) return missing;
      const t = s.payload || {};
      const trend = (t.netWorthTrend || []).map((p) => p.value);
      const first = trend.length ? trend[0] : null;
      const change = first != null && t.netWorth != null ? t.netWorth - first : null;
      return html`<a class="nw" href="#/money" aria-label="Open Money">
        <b class="num big-num">${fmtMoney(t.netWorth, { whole: true })}</b>
        ${change != null ? html`<span class="num small ${change < 0 ? 'loss' : 'gain'}">${fmtMoney(change, { whole: true, sign: true })} in 12 months</span>` : ''}
        <span class="nw-spark ${change < 0 ? 'loss' : 'gain'}">${sparkline(trend, { w: 200, h: 46 })}</span>
      </a>
      <p class="muted tiny">Without things you own; the loan is never counted.</p>
      ${sourceLine(ctx, 'trackr', 'Trackr')}`;
    },
  },
  {
    id: 'reminders', title: 'Reminders', icon: 'bell',
    tools: (ctx) => html`<a class="icon-btn small" href="#/reminders" aria-label="All reminders">${icon('chevron-right')}</a>`,
    body(ctx) {
      const list = nextReminders(ctx.doc, ctx.td, 6);
      const b = reminderBuckets(ctx.doc, ctx.td);
      return html`
        ${b.overdue.length ? html`<a class="late-banner" href="#/reminders?view=overdue">${b.overdue.length} overdue</a>` : ''}
        <form class="quick-add" data-form="quick-reminder">
          <input name="q" class="ghost" placeholder="Add: Call Tom demain 18h" aria-label="New reminder" autocomplete="off">
        </form>
        <ul class="check-list">${list.map((r) => html`<li class="${r.due && r.due < ctx.td ? 'late' : ''}">
          <label class="check"><input type="checkbox" data-act="toggle-reminder" data-id="${r.id}" aria-label="Done: ${r.title}"><span class="box"></span></label>
          <a href="#/reminders/${r.id}" class="hand-sm">${r.title}</a>
          ${r.due ? html`<span class="due">${fmtRelDay(r.due)}${r.time ? ` ${r.time}` : ''}</span>` : ''}
          ${r.priority === 'high' ? html`<span class="prio" title="High priority">!</span>` : ''}
        </li>`)}</ul>
        ${!list.length ? html`<p class="muted small">Nothing to do. Add one above.</p>` : ''}`;
    },
  },
  {
    id: 'week', title: 'This week', icon: 'calendar',
    tools: () => html`<a class="icon-btn small" href="#/calendar" aria-label="Open the calendar">${icon('chevron-right')}</a>`,
    body(ctx) {
      const mon = startOfWeek(parseYmd(ctx.td));
      const days = byDay(datedItems(ctx.doc, ctx.ext), ymd(mon), 7);
      const colors = ctx.settings.eventColors || {};
      return html`<ol class="week">${Object.entries(days).map(([d, items]) => {
        const date = parseYmd(d);
        const blocked = items.find((i) => i.kind === 'blocked');
        const shown = items.filter((i) => i.kind !== 'blocked');
        return html`<li class="${d === ctx.td ? 'is-today' : ''} ${blocked ? 'is-blocked' : ''} ${d < ctx.td ? 'is-past' : ''}">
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
    id: 'tofinish', title: 'To finish', icon: 'list-checks',
    tools: () => html`<button type="button" class="icon-btn small" data-act="new-project" aria-label="New project">${icon('plus')}</button>
      <a class="icon-btn small" href="#/projects" aria-label="All projects">${icon('chevron-right')}</a>`,
    body(ctx) {
      const rows = toFinish(ctx.doc, ctx.now, ctx.settings.staleDays || 14).slice(0, 6);
      if (!rows.length) return html`<div class="pin-empty"><p class="muted">No open project.</p><button type="button" class="btn small" data-act="new-project">${icon('plus')} New project</button></div>`;
      return html`<ul class="proj-list">${rows.map(({ p, prog, stale }) => html`<li>
        <a href="#/project/${p.id}" class="proj-row">
          ${ring(prog.p, 34, `${prog.done} of ${prog.total} done`)}
          <span class="proj-txt"><b>${p.title}</b>
            <span class="muted small">${p.deadline ? `due ${fmtRelDay(p.deadline)}` : `${prog.done}/${prog.total} cards`}${stale ? '' : ''}</span></span>
          ${stale ? html`<span class="badge warn">stale</span>` : ''}
        </a></li>`)}</ul>`;
    },
  },
  {
    id: 'goals', title: 'Goals', icon: 'target',
    tools: () => html`<button type="button" class="icon-btn small" data-act="new-goal" aria-label="New goal">${icon('plus')}</button>
      <a class="icon-btn small" href="#/goals" aria-label="All goals">${icon('chevron-right')}</a>`,
    body(ctx) {
      const active = alive(ctx.doc.goals).filter((g) => g.status === 'active' || !g.status);
      const pinned = active.filter((g) => g.pinned);
      const list = (pinned.length ? pinned : active).slice(0, 4);
      const pockets = ctx.src('trackr').payload?.pockets || [];
      if (!list.length) return html`<div class="pin-empty"><p class="muted">What are you working towards?</p><button type="button" class="btn small" data-act="new-goal">${icon('plus')} New goal</button></div>`;
      return html`<ul class="goal-list">${list.map((g) => {
        const p = goalProgress(ctx.doc, g, pockets);
        const t = ctx.thumb(g.coverId);
        return html`<li><a href="#/goal/${g.id}" class="goal-row">
          <span class="goal-cover" style="${t ? `background-image:url('${t}');background-position:${(g.focus || [50, 50]).join('% ')}%` : ''}">${t ? '' : icon('target')}</span>
          <span class="goal-txt"><b>${g.title}</b>
            <span class="progress"><i style="width:${Math.round(p * 100)}%"></i></span>
            <span class="muted small">${Math.round(p * 100)}%${g.targetDate ? ` · by ${fmtDate(g.targetDate)}` : ''}</span></span>
        </a></li>`;
      })}</ul>`;
    },
  },
  {
    id: 'trips', title: 'Next trip', kind: 'polaroid', icon: 'plane',
    tools: () => html`<a class="icon-btn small" href="#/places" aria-label="All places">${icon('chevron-right')}</a>`,
    body(ctx) {
      const next = nextTrip(ctx.doc, ctx.td);
      const place = next?.place || placeOfTheDay(ctx.doc, ctx.td);
      const imgId = place?.coverId;
      const t = ctx.thumb(imgId);
      const photo = html`<a class="polaroid-photo" href="${place ? `#/place/${place.id}` : '#/places'}" style="${t ? `background-image:url('${t}')` : ''}">${t ? '' : icon(place ? 'map-pin' : 'map')}</a>`;
      if (next) {
        const going = next.days <= 0;
        return html`${photo}<p class="hand caption">${next.event.title}</p>
          <p class="muted small">${going ? 'Happening now' : next.days === 1 ? 'Tomorrow' : `In ${next.days} days`} · ${fmtDay(next.event.start)}${next.event.end && next.event.end !== next.event.start ? ` – ${fmtDay(next.event.end)}` : ''}</p>`;
      }
      if (place) {
        return html`${photo}<p class="hand caption">Someday: ${place.name}</p>
          <a class="btn small" href="#/place/${place.id}?go=1">${icon('calendar')} When could I go?</a>`;
      }
      return html`${photo}<p class="hand caption">Where to next?</p><button type="button" class="btn small" data-act="new-place">${icon('plus')} Add a place</button>`;
    },
  },
  {
    id: 'map', title: 'Places', icon: 'map',
    tools: (ctx) => html`<button type="button" class="icon-btn small" data-act="new-place" aria-label="Add a place">${icon('plus')}</button>
      <a class="icon-btn small" href="#/places" aria-label="All places">${icon('chevron-right')}</a>`,
    body(ctx) {
      const pl = alive(ctx.doc.places);
      const count = (s) => pl.filter((p) => (p.status || 'wishlist') === s).length;
      return html`<div class="mini-map" data-keep="mini-map" data-mini-map aria-label="Map of your places"></div>
        <p class="map-legend small">
          <span><i class="dot st-wishlist"></i>${count('wishlist')} wishlist</span>
          <span><i class="dot st-planned"></i>${count('planned')} planned</span>
          <span><i class="dot st-booked"></i>${count('booked')} booked</span>
          <span><i class="dot st-visited"></i>${count('visited')} visited</span>
        </p>`;
    },
  },
  {
    id: 'people', title: 'People to follow up', icon: 'users',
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
      if (!h || h.connected === false) {
        return html`<div class="pin-empty"><p>Hybrid isn't connected yet.</p>
          <p class="muted small">Its data lives on your Mac for now. Once Hybrid syncs to the cloud, this pin shows your week.</p>
          ${APPS.hybrid ? html`<a class="btn small" href="${APPS.hybrid}" target="_blank" rel="noopener">Open Hybrid</a>` : ''}</div>`;
      }
      return html`<div class="train"><div><span class="lbl">Sessions</span><b class="num big-num">${h.week.done}/${h.week.planned}</b></div>
        <div><span class="lbl">Distance</span><b class="num">${h.week.km} km</b></div><div><span class="lbl">Time</span><b class="num">${h.week.hours} h</b></div></div>
        ${h.nextSession ? html`<p class="small">Next: ${h.nextSession.title} · ${fmtRelDay(h.nextSession.date)}</p>` : ''}
        ${sourceLine(ctx, 'hybrid', 'Hybrid')}`;
    },
  },
];

PINS.push({
  id: 'news', title: 'News', icon: 'newspaper',
  tools: () => html`<a class="icon-btn small" href="#/news" aria-label="All news">${icon('chevron-right')}</a>`,
  body() {
    const n = news();
    const items = (n.items || []).slice(0, 6);
    if (!items.length) return html`<p class="muted small">${n.error || 'Loading the news…'}</p>`;
    return html`<ul class="news-list news-grid">${items.map((it) => newsRow(it))}</ul>`;
  },
});

PINS.push(...MORE_PINS);

export function initials(name) {
  return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
}

export const NOTE_TINTS = ['light', 'dark'];

/** A sticky note: the text is edited right on the board. */
export function notePin(n) {
  return {
    id: `note:${n.id}`, title: 'Note', kind: 'postit', icon: 'sticky-note', tint: n.tint === 'dark' ? 'dark' : 'light', label: `Note: ${String(n.text || '').slice(0, 40)}`,
    tools: () => html`<button type="button" class="icon-btn small" data-act="note-tint" data-id="${n.id}" aria-label="Light or dark note">${raw('<span class="tint-dot"></span>')}</button>
      <button type="button" class="icon-btn small" data-act="note-delete" data-id="${n.id}" aria-label="Delete note">${icon('trash-2')}</button>`,
    body: () => html`<textarea class="note-text hand" data-edit="notes:${n.id}:text" aria-label="Note text" placeholder="Write anything…">${n.text || ''}</textarea>`,
  };
}

export { daysBetween, addDays };
