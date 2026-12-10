// More cards for the board: weather, habits, a focus timer and countdowns. Each card is
// interactive on the board itself; nothing here needs another page.
import { html, raw, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { act, toast, removeWithUndo } from '../modules/ui.js';
import { fmtDay, MONTH_SHORT, localDay } from '../modules/dates.js';
import { weather, refreshWeather, weatherKind } from '../modules/weather.js';
import { habitStreak, weekDays, daysUntil } from '../modules/habits.js';
import { searchPlaces, reverse } from '../modules/map.js';

const alive = (rows) => (rows || []).filter((r) => !r.deletedAt);
const redraw = () => document.dispatchEvent(new CustomEvent('atlas:redraw'));
const DOW1 = ['M', 'T', 'W', 'T', 'F', 'S', 'S']; // weeks start on Monday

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
  id: 'habits', title: 'Habits', icon: 'flame', href: '#/habits',
  body(ctx) {
    const days = weekDays(ctx.td);
    const list = alive(ctx.doc.habits);
    return html`<form data-form="habit-add" class="quick-add"><input name="q" placeholder="New habit: read 20 min" aria-label="New habit" autocomplete="off"></form>
      ${list.length ? html`<div class="habit-days muted tiny" aria-hidden="true">${days.map((d) => html`<span class="${d === ctx.td ? 'is-today' : ''}">${DOW1[(new Date(`${d}T12:00:00`).getDay() + 6) % 7]}</span>`)}<span></span></div>` : html`<p class="muted small" style="margin-top:8px">Tick a day each time you do it. Your streak shows on the right.</p>`}
      <ul class="habits">${list.map((h) => {
        const streak = habitStreak(h.done, ctx.td);
        return html`<li style="${h.color ? `--rc:${h.color}` : ''}"><span class="habit-name">${h.emoji ? `${h.emoji} ` : ''}${h.title}</span>
          ${days.map((d) => html`<button type="button" class="hday ${h.done?.[d] ? 'on' : ''} ${d === ctx.td ? 'today' : ''}" ${d > ctx.td ? raw('disabled') : ''} data-act="habit-day" data-id="${h.id}" data-value="${d}" aria-pressed="${!!h.done?.[d]}" aria-label="${h.title}, ${fmtDay(d)}">${h.done?.[d] ? icon('check') : ''}</button>`)}
          <span class="streak ${streak ? '' : 'muted'}" title="${streak} days in a row">${icon('flame')}<b class="num">${streak}</b></span>
          <button type="button" class="link-btn hdel" data-act="habit-delete" data-id="${h.id}" aria-label="Remove ${h.title}">${icon('x')}</button></li>`;
      })}</ul>`;
  },
};

/* ---------------- Focus timers (this device only) ---------------- */
// Several timers can run at once. Each one: { id, label, mode, length, endsAt, pausedLeft }.
// Time can be added or taken off while it runs; a soft chime plays when one ends.
const FKEY = 'atlas-focus';
export function fRead() {
  let s; try { s = JSON.parse(localStorage.getItem(FKEY)) || {}; } catch { s = {}; }
  if (!Array.isArray(s.timers)) { // the single timer of 1.4
    const t = s.endsAt || s.pausedLeft ? [{ id: 'f1', label: s.mode === 'break' ? 'Break' : 'Focus', mode: s.mode || 'focus', length: s.length || 0, endsAt: s.endsAt || 0, pausedLeft: s.pausedLeft || 0 }] : [];
    s = { timers: t, log: s.log || [] };
  }
  return s;
}
/** Every timer that ended on this device: [{ at, min, mode, label }]. */
export const focusLog = () => fRead().log || [];
const fWrite = (s) => { try { localStorage.setItem(FKEY, JSON.stringify(s)); } catch { /* full */ } };
const fLeft = (t) => (t.endsAt ? Math.max(0, t.endsAt - Date.now()) : t.pausedLeft || 0);
export const mmss = (ms) => { const t = Math.ceil(ms / 1000); const h = Math.floor(t / 3600); const m = Math.floor((t % 3600) / 60); const sec = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${String(m).padStart(2, '0')}:${sec}`; };
function fEdit(id, fn) { const s = fRead(); s.timers = s.timers.map((t) => (t.id === id ? fn(t) : t)); fWrite(s); }
function fStart(min, label) {
  const s = fRead();
  const ms = Math.round(min * 60000);
  const mode = /break|pause/i.test(label || '') || (!label && min <= 10) ? 'break' : 'focus';
  s.timers.push({ id: `f${Date.now().toString(36)}`, label: label || (mode === 'break' ? 'Break' : 'Focus'), mode, length: ms, endsAt: Date.now() + ms, pausedLeft: 0 });
  fWrite(s); unlockAudio();
}
const fUi = { custom: false };
act('focus-start', (el) => fStart(+el.dataset.value, el.dataset.label || ''));
act('form-focus-custom', (f, v) => {
  const min = parseFloat(String(f.querySelector('[name="min"]').value).replace(',', '.'));
  if (!(min > 0) || min > 24 * 60) { toast('Give the minutes, for example 40.'); return; }
  fStart(min, v); fUi.custom = false;
});
act('focus-custom', () => { fUi.custom = !fUi.custom; });
act('focus-pause', (el) => fEdit(el.dataset.id, (t) => ({ ...t, pausedLeft: fLeft(t), endsAt: 0 })));
act('focus-resume', (el) => { fEdit(el.dataset.id, (t) => ({ ...t, endsAt: Date.now() + (t.pausedLeft || 0), pausedLeft: 0 })); unlockAudio(); });
act('focus-stop', (el) => { const s = fRead(); fWrite({ ...s, timers: s.timers.filter((t) => t.id !== el.dataset.id) }); });
/** Adds (or takes off) minutes while it runs or is paused; the ring keeps its meaning. */
act('focus-add', (el) => fEdit(el.dataset.id, (t) => {
  const d = +el.dataset.value * 60000;
  const left = Math.max(1000, fLeft(t) + d);
  return t.endsAt ? { ...t, endsAt: Date.now() + left, length: Math.max(t.length + d, left) } : { ...t, pausedLeft: left, length: Math.max(t.length + d, left) };
}));
act('focus-label', (el) => fEdit(el.dataset.id, (t) => ({ ...t, label: String(el.value || '').trim().slice(0, 40) || t.label })));

/* A kitchen-timer chime: three bell notes, played twice, nothing to download. It plays through
   an <audio> element (a WAV made here, unlocked by your first tap) so it still rings when the
   phone's silent switch would mute Web Audio, with Web Audio as the fallback. */
let audio = null; let bell = null; let bellUrl = '';
const NOTES = [[880, 0], [1175, 0.32], [1568, 0.64], [880, 1.4], [1175, 1.72], [1568, 2.04]];
/** Pure: the chime as 16-bit mono PCM samples. */
export function chimeSamples(rate = 22050, vol = 0.5) {
  const n = Math.round(rate * 3.3); const out = new Float32Array(n);
  for (const [f, at] of NOTES) {
    const s0 = Math.round(at * rate);
    for (let i = 0; i < rate * 1.2 && s0 + i < n; i++) {
      const t = i / rate;
      const env = t < 0.015 ? t / 0.015 : Math.exp(-(t - 0.015) * 5.5);
      out[s0 + i] += vol * env * (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(4 * Math.PI * f * t));
    }
  }
  return out;
}
function wavOf(x, rate) {
  const b = new DataView(new ArrayBuffer(44 + x.length * 2));
  const w = (o, str) => [...str].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); b.setUint32(4, 36 + x.length * 2, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, x.length * 2, true);
  x.forEach((v, i) => b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}
function wavUrl() { if (!bellUrl) bellUrl = wavOf(chimeSamples(22050), 22050); return bellUrl; }
let silentUrl = '';
/* 1.9.1: the tap that unlocks sound plays a SILENT clip, never the chime (before, the chime itself
   was played "muted", and on some phones it rang out at a random tap). The chime is only loaded
   into the element when it must ring: a timer ends, or you press the bell. */
function unlockAudio() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* not there */ }
  try {
    if (!bell && typeof Audio !== 'undefined') {
      silentUrl = silentUrl || wavOf(new Float32Array(2205), 22050);
      bell = new Audio(silentUrl); bell.preload = 'auto';
    }
    if (bell && !bell._unlocked && !bell._unlocking && bell.src === silentUrl) {
      bell._unlocking = true;
      const p = bell.play();
      const done = () => { bell._unlocking = false; bell._unlocked = true; };
      if (p && p.then) p.then(done, () => { bell._unlocking = false; }); else done();
    }
  } catch { /* no audio element */ }
  try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch { audio = null; }
}
if (typeof document !== 'undefined') document.addEventListener('pointerdown', () => { if (fRead().timers.length && !(bell && bell._unlocked)) unlockAudio(); }, { capture: true });
function webAudioChime() {
  if (!audio) return;
  const go = () => {
    const t0 = audio.currentTime + 0.05;
    NOTES.forEach(([f, at]) => {
      const o = audio.createOscillator(); const g = audio.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t0 + at);
      g.gain.linearRampToValueAtTime(0.35, t0 + at + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 1.1);
      o.connect(g).connect(audio.destination);
      o.start(t0 + at); o.stop(t0 + at + 1.2);
    });
  };
  if (audio.state === 'suspended') audio.resume().then(go, () => {}); else go();
}
export function chime() {
  unlockAudio();
  if (bell) {
    if (bell.src !== wavUrl()) bell.src = wavUrl();
    bell.muted = false; bell.volume = 1; bell.currentTime = 0;
    const p = bell.play();
    if (p && p.catch) p.catch(() => webAudioChime());
    return;
  }
  webAudioChime();
}
setInterval(() => {
  const s = fRead();
  if (!s.timers.length) return;
  const done = s.timers.filter((t) => t.endsAt && Date.now() >= t.endsAt);
  if (done.length) {
    const log = [...(s.log || []), ...done.map((t) => ({ at: new Date().toISOString(), min: Math.round((t.length || 0) / 60000), mode: t.mode, label: t.label }))].slice(-300);
    fWrite({ timers: s.timers.filter((t) => !done.includes(t)), log });
    // Rings only for a timer that just ended: not one that ran out while Atlas was closed.
    if (done.some((t) => Date.now() - t.endsAt < 90000)) chime();
    for (const t of done) toast(t.mode === 'break' ? `${t.label} over. Back to it.` : `${t.label} done: ${Math.round((t.length || 0) / 60000)} minutes. Take a break.`, { ms: 12000 });
    redraw();
    return;
  }
  for (const t of s.timers) {
    if (!t.endsAt) continue;
    for (const el of document.querySelectorAll(`[data-focus-clock="${t.id}"]`)) el.textContent = mmss(fLeft(t));
    for (const ring of document.querySelectorAll(`[data-focus-ring="${t.id}"]`)) ring.style.strokeDashoffset = String(ring.dataset.c * (1 - fLeft(t) / (t.length || 1)));
  }
}, 1000);

export function timerHtml(t) {
  const left = fLeft(t); const running = !!t.endsAt;
  const r = 46; const c = 2 * Math.PI * r;
  const p = left / (t.length || 1);
  return html`<li class="ftimer ${t.mode === 'break' ? 'is-break' : ''}">
    <div class="focus-dial">${raw(`<svg viewBox="0 0 108 108" aria-hidden="true"><circle cx="54" cy="54" r="${r}" class="ring-bg"/><circle data-focus-ring="${t.id}" data-c="${c}" cx="54" cy="54" r="${r}" class="ring-fg" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}" transform="rotate(-90 54 54)"/></svg>`)}
      <span class="focus-time"><b class="num" data-focus-clock="${t.id}">${mmss(left)}</b><span class="muted tiny">${running ? (t.mode === 'break' ? 'break' : 'focus') : 'paused'}</span></span></div>
    <div class="ftimer-side">
      <input type="text" class="ghost ftimer-label" data-act="focus-label" data-id="${t.id}" value="${t.label}" aria-label="Timer name" maxlength="40">
      <div class="ftimer-adj" role="group" aria-label="Change the time left">
        <button type="button" class="chip" data-act="focus-add" data-id="${t.id}" data-value="-5" aria-label="5 minutes less">−5</button>
        <button type="button" class="chip" data-act="focus-add" data-id="${t.id}" data-value="-1" aria-label="1 minute less">−1</button>
        <button type="button" class="chip" data-act="focus-add" data-id="${t.id}" data-value="1" aria-label="1 minute more">+1</button>
        <button type="button" class="chip" data-act="focus-add" data-id="${t.id}" data-value="5" aria-label="5 minutes more">+5</button>
      </div>
      <div class="row">${running ? html`<button type="button" class="btn small" data-act="focus-pause" data-id="${t.id}">${icon('pause')} Pause</button>`
        : html`<button type="button" class="btn small btn-primary" data-act="focus-resume" data-id="${t.id}">${icon('play')} Resume</button>`}
        <button type="button" class="btn small" data-act="focus-stop" data-id="${t.id}" aria-label="Stop ${t.label}">${icon('square')} Stop</button></div>
    </div></li>`;
}

export const FOCUS_PIN = {
  id: 'focus', title: 'Focus', icon: 'timer', href: '#/focus',
  tools: () => html`<button type="button" class="icon-btn small" data-act="focus-test-sound" aria-label="Play the end sound" title="Play the end sound">${icon('bell')}</button>`,
  body(ctx) {
    const s = fRead();
    const today = (s.log || []).filter((l) => l.mode === 'focus' && localDay(l.at) === ctx.td);
    const minutes = today.reduce((a, l) => a + l.min, 0);
    return html`<div class="focus">
      ${s.timers.length ? html`<ul class="ftimers">${s.timers.map(timerHtml)}</ul>` : ''}
      <div class="ftimer-new"><span class="muted tiny">${s.timers.length ? 'Another timer' : 'Start a timer'}</span>
        <div class="row">
          <button type="button" class="btn small ${s.timers.length ? '' : 'btn-primary'}" data-act="focus-start" data-value="25">${icon('play')} 25 min</button>
          <button type="button" class="btn small" data-act="focus-start" data-value="50">50</button>
          <button type="button" class="btn small" data-act="focus-start" data-value="5" data-label="Break">Break 5</button>
          <button type="button" class="btn small" data-act="focus-custom" aria-expanded="${fUi.custom}">${icon('plus')} Own time</button>
        </div>
        ${fUi.custom ? html`<form data-form="focus-custom" class="ftimer-form"><input name="q" class="input" placeholder="Name (Tea, Reading…)" aria-label="Timer name" autocomplete="off"><input name="min" class="input num" type="number" min="0.5" max="1440" step="0.5" value="15" aria-label="Minutes"><span class="muted small">min</span><button class="btn small btn-primary">Start</button></form>` : ''}
      </div>
      <p class="muted tiny">Today: ${today.length} focus session${today.length === 1 ? '' : 's'} · ${minutes} min</p>
    </div>`;
  },
};
act('focus-test-sound', () => { unlockAudio(); chime(); });

/* ---------------- Countdowns ---------------- */
act('form-countdown-add', (f, v, input) => {
  const date = f.querySelector('[name="date"]').value;
  if (!v || !date) { toast('Give it a name and a date.'); return; }
  store.add('countdowns', { title: v, date });
  input.value = '';
});
act('countdown-delete', (el) => removeWithUndo('countdowns', el.dataset.id, 'Countdown removed'));

export const COUNTDOWNS_PIN = {
  id: 'countdowns', title: 'Countdowns', icon: 'hourglass', href: '#/countdowns',
  body(ctx) {
    const own = alive(ctx.doc.countdowns).map((c) => ({ ...c, mine: true }));
    const exams = alive(ctx.doc.blocked).filter((b) => (b.end || b.start) >= ctx.td).map((b) => ({ id: b.id, title: b.label, date: b.start, href: `#/calendar/${b.start}` }));
    const rows = [...own, ...exams].map((r) => ({ ...r, days: daysUntil(r.date, ctx.td) })).filter((r) => r.date && (r.days >= 0 || r.mine)).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);
    return html`<form data-form="countdown-add" class="cd-add"><input name="q" class="input" placeholder="What?" aria-label="Countdown name" autocomplete="off"><input name="date" type="date" class="input" aria-label="Date"><button class="icon-btn small" aria-label="Add countdown">${icon('plus')}</button></form>
      <ul class="cd-list">${rows.map((r) => html`<li><a class="cd-row" href="${r.href || `#/calendar/${r.date}`}">
        <b class="num cd-n" style="${r.color ? `color:${r.color}` : ''}">${r.days < 0 ? '✓' : r.days}</b><span class="grow"><b>${r.emoji ? `${r.emoji} ` : ''}${r.title}</b><span class="muted tiny">${r.days === 0 ? 'today' : r.days === 1 ? 'tomorrow' : r.days < 0 ? 'passed' : 'days'} · ${+r.date.slice(8)} ${MONTH_SHORT[+r.date.slice(5, 7) - 1]} ${r.date.slice(0, 4)}</span></span></a>
        ${r.mine ? html`<button type="button" class="link-btn" data-act="countdown-delete" data-id="${r.id}" aria-label="Remove ${r.title}">${icon('x')}</button>` : ''}</li>`)}</ul>
      ${!rows.length ? html`<p class="muted small">Holidays, a trip, a deadline: add a date above.</p>` : ''}`;
  },
};

// Countdowns left the board in 1.9 (the user's choice); its page and data stay.
export const MORE_PINS = [WEATHER_PIN, HABITS_PIN, FOCUS_PIN];
