// Weather from Open-Meteo (free, no key). Only the place's coordinates are sent. Kept on this
// device for 30 minutes (localStorage "atlas-weather"). weatherKind / weatherLabel are pure.
const KEY = 'atlas-weather';
const FRESH = 30 * 60 * 1000;

/** WMO weather code → { icon, label }. */
export function weatherKind(code) {
  const c = Number(code);
  if (c === 0) return { icon: 'sun', label: 'Clear' };
  if (c <= 2) return { icon: 'cloud-sun', label: c === 1 ? 'Mostly clear' : 'Partly cloudy' };
  if (c === 3) return { icon: 'cloud', label: 'Cloudy' };
  if (c === 45 || c === 48) return { icon: 'cloud-fog', label: 'Fog' };
  if (c >= 51 && c <= 57) return { icon: 'cloud-drizzle', label: 'Drizzle' };
  if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return { icon: 'cloud-rain', label: c >= 80 ? 'Showers' : 'Rain' };
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return { icon: 'cloud-snow', label: 'Snow' };
  if (c >= 95) return { icon: 'cloud-lightning', label: 'Thunder' };
  return { icon: 'cloud', label: '—' };
}

/** Open-Meteo answer → { now: { temp, code, wind, feels }, days: [{ date, code, max, min, rain }], hours: [{ time, temp, code }] }. */
export function weatherParse(j) {
  if (!j || !j.current || !j.daily) return null;
  const d = j.daily;
  const days = (d.time || []).map((date, i) => ({ date, code: d.weather_code[i], max: Math.round(d.temperature_2m_max[i]), min: Math.round(d.temperature_2m_min[i]), rain: d.precipitation_probability_max ? d.precipitation_probability_max[i] : null }));
  const h = j.hourly || { time: [] };
  const nowIso = j.current.time;
  const start = Math.max(0, h.time.findIndex((t) => t >= nowIso));
  const hours = h.time.slice(start, start + 12).map((time, i) => ({ time, temp: Math.round(h.temperature_2m[start + i]), code: h.weather_code[start + i] }));
  return { now: { temp: Math.round(j.current.temperature_2m), feels: Math.round(j.current.apparent_temperature), code: j.current.weather_code, wind: Math.round(j.current.wind_speed_10m) }, days, hours };
}

let cache = null;
let busy = false;
const listeners = new Set();
export const onWeather = (fn) => listeners.add(fn);
function read() {
  if (!cache) { try { cache = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { cache = {}; } }
  return cache;
}
/** What is kept for this place, or {}. */
export function weather(place) {
  const c = read();
  return place && c.key === `${place.lat},${place.lng}` ? c : {};
}
let lastTry = 0; let lastKey = '';
export async function refreshWeather(place, force = false) {
  if (!place || busy) return;
  const c = read();
  const key = `${place.lat},${place.lng}`;
  if (!force && c.key === key && Date.now() - c.at < FRESH) return;
  // After a failed try, wait 2 minutes: the card asks at every redraw, and a redraw follows each try.
  if (!force && lastKey === key && Date.now() - lastTry < 120000) return;
  if (navigator.onLine === false) return;
  lastTry = Date.now(); lastKey = key;
  busy = true;
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lng}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&hourly=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=7`;
    const r = await fetch(url);
    const data = r.ok ? weatherParse(await r.json()) : null;
    cache = data ? { key, at: Date.now(), data } : { ...c, error: 'Weather could not be loaded.' };
    try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* full */ }
  } catch { cache = { ...c, error: 'Weather could not be loaded.' }; } finally {
    busy = false;
    listeners.forEach((fn) => fn());
  }
}
