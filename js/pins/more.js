// More cards for the board: weather, habits, a focus timer and countdowns. Each card is
// interactive on the board itself; nothing here needs another page.
import { html, raw, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { act, toast, removeWithUndo } from '../modules/ui.js';
import { fmtDay, MONTH_SHORT } from '../modules/dates.js';
import { weather, refreshWeather, weatherKind } from '../modules/weather.js';
import { habitStreak, lastDays, daysUntil } from '../modules/habits.js';
import { searchPlaces, reverse } from '../modules/map.js';

const alive = (rows) => (rows || []).filter((r) => !r.deletedAt);
const redraw = () => document.dispatchEvent(new CustomEvent('atlas:redraw'));
const DOW1 = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/* ---------------- Weather ---------------- */
const wUi = { results: null, busy: false };
act('form-weather-place', async (f, q) => {
  if (!q) return;
  wUi.busy = true; redraw();
  try { wUi.results = await searchPlaces(q); } catch (e) { toast(e.message); } finally { wUi.busy = false; redraw(); }
});
act('weather-pick', (el) => {
  const r = wUi.results[+el.dataset.value];
  wUi.results = null;
  store.setSettings({ weatherPlace: { name: r.name, lat: Math.round(r.lat * 100) / 100, lng: Math.round(r.lng * 100) / 100 } });
});
act('weather-here', () => new Promise((res) => {
  if (!navigator.geolocation) { toast('This browser can\'t give your location.'); return res(); }
  navigator.geolocation.getCurrentPosition(async (p) => {
    const lat = Math.round(p.coords.latitude * 100) / 100; const lng = Math.round(p.coords.longitude * 100) / 100;
    const r = await reverse(lat, lng);
    store.setSettings({ weatherPlace: { name: r.name, lat, lng } });
    res();
  }, () => { toast('Location not allowed. Type your city instead.'); res(); }, { timeout: 10000 });
}));
act('weather-change', () => store.setSettings({ weatherPlace: null }));
act('weather-refresh', () => refreshWeather(store.getDoc().settings.weatherPlace, true));

function weatherSetup() {
  return html`<div class="pin-empty">
    <p class="muted small">Which city? Only its position is sent to Open-Meteo.</p>
    <form data-form="weather-place" class="quick-add"><input name="q" placeholder="Type a city" aria-label="City for the weather" autocomplete="off"></form>
    ${wUi.busy ? html`<p class="muted small">Searching…</p>` : ''}
    ${wUi.results ? html`<ul class="pick-list">${wUi.results.map((r, i) => html`<li><button type="button" class="pick" data-act="weather-pick" data-value="${i}">${icon('map-pin')}<span>${r.name}<span class="muted tiny"> · ${[r.city, r.country].filter(Boolean).join(', ')}</span></span></button></li>`)}</ul>` : ''}
    <button type="button" class="btn small" data-act="weather-here">${icon('locate')} Use my location</button>
  </div>`;
}

export const WEATHER_PIN = {
  id: 'weather', title: 'Weather', icon: 'cloud-sun',
  tools: (ctx) => ctx.settings.weatherPlace ? html`<button type="button" class="icon-btn small" data-act="weather-refresh" aria-label="Refresh the weather">${icon('refresh-cw')}</button>` : '',
  body(ctx) {
    const place = ctx.settings.weatherPlace;
    if (!place) return weatherSetup();
    refreshWeather(place);
    const w = weather(place);
    if (!w.data) return html`<p class="muted small">${w.error || 'Loading the weather…'}</p>`;
    const { now, days, hours } = w.data;
    const k = weatherKind(now.code);
    return html`<div class="wx">
      <div class="wx-now"><span class="wx-ico">${icon(k.icon)}</span>
        <span><b class="num big-num">${now.temp}°</b><span class="muted small"> ${k.label} · feels ${now.feels}° · ${icon('wind')} ${now.wind} km/h</span></span></div>
      <button type="button" class="wx-place" data-act="weather-change" title="Change the city">${icon('map-pin')} ${place.name}</button>
      <ol class="wx-hours" aria-label="Next hours">${hours.slice(0, 8).map((h) => html`<li><span class="muted tiny">${h.time.slice(11, 13)}h</span>${icon(weatherKind(h.code).icon)}<b class="num small">${h.temp}°</b></li>`)}</ol>
      <ol class="wx-days" aria-label="This week">${days.map((d) => html`<li title="${weatherKind(d.code).label}${d.rain != null ? ` · rain ${d.rain}%` : ''}">
        <span class="small">${d.date === ctx.td ? 'Today' : fmtDay(d.date).split(' ')[0]}</span>${icon(weatherKind(d.code).icon)}
        <span class="muted tiny num">${d.rain != null && d.rain >= 30 ? html`${icon('droplets')}${d.rain}%` : ''}</span>
        <span class="num small"><b>${d.max}°</b> <span class="muted">${d.min}°</span></span></li>`)}</ol>
    </div>`;
  },
};

/* ---------------- Habits ---------------- */
act('form-habit-add', (f, v, input) => { if (!v) return; store.add('habits', { title: v, done: {} }); input.value = ''; });
act('habit-day', (el) => {
  const h = store.get('habits', el.dataset.id);
  const done = { ...(h.done || {}) };
  if (done[el.dataset.value]) delete done[el.dataset.value]; else done[el.dataset.value] = true;
  store.update('habits', h.id, { done });
});
act('habit-delete', (el) => removeWithUndo('habits', el.dataset.id, 'Habit removed'));

export const HABITS_PIN = {
  id: 'habits', title: 'Habits', icon: 'flame',
  body(ctx) {
    const days = lastDays(ctx.td, 7);
    const list = alive(ctx.doc.habits);
    return html`<form data-form="habit-add" class="quick-add"><input name="q" placeholder="New habit: read 20 min" aria-label="New habit" autocomplete="off"></form>
      ${list.length ? html`<div class="habit-days muted tiny" aria-hidden="true">${days.map((d) => html`<span>${DOW1[new Date(`${d}T12:00:00`).getDay()]}</span>`)}<span></span></div>` : html`<p class="muted small" style="margin-top:8px">Tick a day each time you do it. Your streak shows on the right.</p>`}
      <ul class="habits">${list.map((h) => {
        const streak = habitStreak(h.done, ctx.td);
        return html`<li><span class="habit-name">${h.title}</span>
          ${days.map((d) => html`<button type="button" class="hday ${h.done?.[d] ? 'on' : ''} ${d === ctx.td ? 'today' : ''}" data-act="habit-day" data-id="${h.id}" data-value="${d}" aria-pressed="${!!h.done?.[d]}" aria-label="${h.title}, ${fmtDay(d)}">${h.done?.[d] ? icon('check') : ''}</button>`)}
          <span class="streak ${streak ? '' : 'muted'}" title="${streak} days in a row">${icon('flame')}<b class="num">${streak}</b></span>
          <button type="button" class="link-btn hdel" data-act="habit-delete" data-id="${h.id}" aria-label="Remove ${h.title}">${icon('x')}</button></li>`;
      })}</ul>`;
  },
};

/* ---------------- Focus timer (this device only) ---------------- */
const FKEY = 'atlas-focus';
const fRead = () => { try { return JSON.parse(localStorage.getItem(FKEY)) || {}; } catch { return {}; } };
const fWrite = (s) => { try { localStorage.setItem(FKEY, JSON.stringify(s)); } catch { /* full */ } };
function fLeft(s) { return s.endsAt ? Math.max(0, s.endsAt - Date.now()) : s.pausedLeft || 0; }
const mmss = (ms) => { const t = Math.ceil(ms / 1000); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
act('focus-start', (el) => { const min = +el.dataset.value; fWrite({ ...fRead(), mode: min <= 10 ? 'break' : 'focus', length: min * 60000, endsAt: Date.now() + min * 60000, pausedLeft: 0 }); });
act('focus-pause', () => { const s = fRead(); fWrite({ ...s, pausedLeft: fLeft(s), endsAt: 0 }); });
act('focus-resume', () => { const s = fRead(); fWrite({ ...s, endsAt: Date.now() + (s.pausedLeft || 0), pausedLeft: 0 }); });
act('focus-stop', () => { const s = fRead(); fWrite({ log: s.log || [] }); });
setInterval(() => {
  const s = fRead();
  const el = document.querySelector('[data-focus-clock]');
  if (s.endsAt && Date.now() >= s.endsAt) {
    const log = [...(s.log || []), { at: new Date().toISOString(), min: Math.round((s.length || 0) / 60000), mode: s.mode }].slice(-200);
    fWrite({ log });
    toast(s.mode === 'break' ? 'Break over. Back to it.' : `Focus done: ${Math.round((s.length || 0) / 60000)} minutes. Take a break.`, { ms: 10000 });
    redraw();
    return;
  }
  if (el && s.endsAt) {
    el.textContent = mmss(fLeft(s));
    const ring = document.querySelector('[data-focus-ring]');
    if (ring) ring.style.strokeDashoffset = String(ring.dataset.c * (1 - fLeft(s) / (s.length || 1)));
  }
}, 1000);

export const FOCUS_PIN = {
  id: 'focus', title: 'Focus', icon: 'timer',
  body(ctx) {
    const s = fRead();
    const left = fLeft(s);
    const running = !!s.endsAt; const paused = !s.endsAt && s.pausedLeft > 0;
    const today = (s.log || []).filter((l) => l.mode === 'focus' && l.at.slice(0, 10) === ctx.td);
    const minutes = today.reduce((a, l) => a + l.min, 0);
    const r = 46; const c = 2 * Math.PI * r;
    const p = running || paused ? left / (s.length || 1) : 1;
    return html`<div class="focus">
      <div class="focus-dial">${raw(`<svg viewBox="0 0 108 108" aria-hidden="true"><circle cx="54" cy="54" r="${r}" class="ring-bg"/><circle data-focus-ring data-c="${c}" cx="54" cy="54" r="${r}" class="ring-fg" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}" transform="rotate(-90 54 54)"/></svg>`)}
        <span class="focus-time"><b class="num" data-focus-clock>${running || paused ? mmss(left) : '25:00'}</b><span class="muted tiny">${running ? (s.mode === 'break' ? 'break' : 'focus') : paused ? 'paused' : 'ready'}</span></span></div>
      <div class="row">${running ? html`<button type="button" class="btn small" data-act="focus-pause">${icon('pause')} Pause</button><button type="button" class="btn small" data-act="focus-stop">${icon('square')} Stop</button>`
        : paused ? html`<button type="button" class="btn small btn-primary" data-act="focus-resume">${icon('play')} Resume</button><button type="button" class="btn small" data-act="focus-stop">${icon('square')} Stop</button>`
        : html`<button type="button" class="btn small btn-primary" data-act="focus-start" data-value="25">${icon('play')} 25 min</button><button type="button" class="btn small" data-act="focus-start" data-value="50">50</button><button type="button" class="btn small" data-act="focus-start" data-value="5">Break 5</button>`}</div>
      <p class="muted tiny">Today: ${today.length} session${today.length === 1 ? '' : 's'} · ${minutes} min</p>
    </div>`;
  },
};

/* ---------------- Countdowns ---------------- */
act('form-countdown-add', (f, v, input) => {
  const date = f.querySelector('[name="date"]').value;
  if (!v || !date) { toast('Give it a name and a date.'); return; }
  store.add('countdowns', { title: v, date });
  input.value = '';
});
act('countdown-delete', (el) => removeWithUndo('countdowns', el.dataset.id, 'Countdown removed'));

export const COUNTDOWNS_PIN = {
  id: 'countdowns', title: 'Countdowns', icon: 'hourglass',
  body(ctx) {
    const own = alive(ctx.doc.countdowns).map((c) => ({ ...c, mine: true }));
    const exams = alive(ctx.doc.blocked).filter((b) => (b.end || b.start) >= ctx.td).map((b) => ({ id: b.id, title: b.label, date: b.start, href: `#/calendar/${b.start}` }));
    const rows = [...own, ...exams].map((r) => ({ ...r, days: daysUntil(r.date, ctx.td) })).filter((r) => r.days >= 0 || r.mine).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);
    return html`<form data-form="countdown-add" class="cd-add"><input name="q" class="input" placeholder="What?" aria-label="Countdown name" autocomplete="off"><input name="date" type="date" class="input" aria-label="Date"><button class="icon-btn small" aria-label="Add countdown">${icon('plus')}</button></form>
      <ul class="cd-list">${rows.map((r) => html`<li><a class="cd-row" href="${r.href || `#/calendar/${r.date}`}">
        <b class="num cd-n">${r.days < 0 ? '✓' : r.days}</b><span class="grow"><b>${r.title}</b><span class="muted tiny">${r.days === 0 ? 'today' : r.days === 1 ? 'tomorrow' : r.days < 0 ? 'passed' : 'days'} · ${+r.date.slice(8)} ${MONTH_SHORT[+r.date.slice(5, 7) - 1]} ${r.date.slice(0, 4)}</span></span></a>
        ${r.mine ? html`<button type="button" class="link-btn" data-act="countdown-delete" data-id="${r.id}" aria-label="Remove ${r.title}">${icon('x')}</button>` : ''}</li>`)}</ul>
      ${!rows.length ? html`<p class="muted small">Holidays, a trip, a deadline: add a date above.</p>` : ''}`;
  },
};

export const MORE_PINS = [WEATHER_PIN, HABITS_PIN, FOCUS_PIN, COUNTDOWNS_PIN];
