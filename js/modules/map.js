// Maps with Leaflet (loaded on first use) and CARTO's light or dark tiles from OpenStreetMap
// data (credited on the map). Place search goes to Nominatim, at most one request a second,
// with answers kept for the visit.
import { LIBS } from './config.js';

let leaflet = null;
function loadCss(href) {
  if (document.querySelector(`link[href="${href}"]`)) return;
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.append(l);
}
export function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)?.dataset.ready) return resolve();
    const s = document.createElement('script'); s.src = src; s.async = true;
    s.onload = () => { s.dataset.ready = '1'; resolve(); };
    s.onerror = () => reject(new Error(`Could not load ${src.split('/npm/')[1] || src}`));
    document.head.append(s);
  });
}
export async function loadLeaflet() {
  if (leaflet) return leaflet;
  loadCss(LIBS.leafletCss);
  await loadScript(LIBS.leafletJs);
  leaflet = window.L;
  return leaflet;
}

// Black and white: lighter = further away, black = been there.
export const STATUS_COLOURS = { wishlist: '#C7C7CC', planned: '#8E8E93', booked: '#48484A', visited: '#0C0C0D' };

function tiles(L) {
  const dark = document.documentElement.dataset.theme === 'dark';
  return L.tileLayer(`https://{s}.basemaps.cartocdn.com/${dark ? 'dark_all' : 'light_all'}/{z}/{x}/{y}{r}.png`, {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
    subdomains: 'abcd', maxZoom: 19,
  });
}

/** Draws (or updates) a map in `el`. places: [{ id, name, lat, lng, status }]. */
export async function drawMap(el, places, { onPick, onMapClick, small = false } = {}) {
  const L = await loadLeaflet();
  let m = el._atlasMap;
  const theme = document.documentElement.dataset.theme;
  if (!m || !el.isConnected) {
    m = L.map(el, { zoomControl: !small, attributionControl: true, scrollWheelZoom: !small, worldCopyJump: true });
    m._atlasTheme = theme;
    m._tiles = tiles(L).addTo(m);
    m._layer = L.layerGroup().addTo(m);
    el._atlasMap = m;
    m.setView([48, 8], small ? 2 : 3);
    if (onMapClick) m.on('click', (e) => onMapClick(e.latlng));
  } else if (m._atlasTheme !== theme) {
    m.removeLayer(m._tiles); m._tiles = tiles(L).addTo(m); m._atlasTheme = theme;
  }
  m._layer.clearLayers();
  const pts = [];
  for (const p of places) {
    if (p.lat == null || p.lng == null) continue;
    const c = STATUS_COLOURS[p.status || 'wishlist'];
    const mk = L.circleMarker([p.lat, p.lng], { radius: small ? 5 : 8, color: '#fff', weight: 2, fillColor: c, fillOpacity: 1 });
    mk.bindTooltip(p.name, { direction: 'top' });
    if (onPick) mk.on('click', () => onPick(p));
    mk.addTo(m._layer);
    pts.push([p.lat, p.lng]);
  }
  const key = pts.map((x) => x.join(',')).join(';');
  if (m._fitKey !== key) {
    m._fitKey = key;
    if (pts.length === 1) m.setView(pts[0], small ? 4 : 6);
    else if (pts.length > 1) m.fitBounds(pts, { padding: [24, 24], maxZoom: 6 });
  }
  setTimeout(() => m.invalidateSize(), 50);
  return m;
}

/* ---- Nominatim: one request a second at most, answers cached ---- */
const cache = new Map();
let lastAt = 0;
export async function searchPlaces(q) {
  const key = q.trim().toLowerCase();
  if (key.length < 2) return [];
  if (cache.has(key)) return cache.get(key);
  const wait = Math.max(0, lastAt + 1100 - Date.now());
  if (wait) await new Promise((r) => setTimeout(r, wait));
  lastAt = Date.now();
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&accept-language=en&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('The place search is busy. Try again in a moment.');
  const rows = (await res.json()).map((r) => ({
    name: r.name || r.display_name.split(',')[0],
    city: r.address?.city || r.address?.town || r.address?.village || r.address?.state || '',
    country: r.address?.country || '',
    lat: +r.lat, lng: +r.lon, label: r.display_name,
  }));
  cache.set(key, rows);
  return rows;
}
export async function reverse(lat, lng) {
  const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  if (cache.has(key)) return cache.get(key);
  const wait = Math.max(0, lastAt + 1100 - Date.now());
  if (wait) await new Promise((r) => setTimeout(r, wait));
  lastAt = Date.now();
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=en&lat=${lat}&lon=${lng}`);
    const r = await res.json();
    const out = { name: r.address?.city || r.address?.town || r.address?.village || r.name || 'New place', city: r.address?.city || r.address?.town || '', country: r.address?.country || '' };
    cache.set(key, out);
    return out;
  } catch { return { name: 'New place', city: '', country: '' }; }
}
