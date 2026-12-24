// Routes on goals and trips (1.10): a Komoot tour shown with Komoot's own embed (paste the
// "Integrate" code or the tour link), or a GPX file drawn on Atlas's map with its distance,
// climb and elevation profile. Kept on the record: rec.routes = [{ id, kind, name, … }].
// Pure parts (parseKomoot, komootEmbedUrl, parseGpx, simplify, profilePath) are tested in Node.
import { html, icon } from './dom.js';
import * as store from './store.js';
import { act, toast } from './ui.js';
import { loadLeaflet } from './map.js';

/* ---------------- Komoot ---------------- */

const unent = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
/** An embed code (<iframe src="…/tour/ID/embed?share_token=…">) or a tour link → the parts Atlas
 * keeps, or null. Only komoot.com / komoot.de tours; nothing else from the code is kept. */
export function parseKomoot(input) {
  const s = unent(input).trim();
  const src = (/src\s*=\s*["']([^"']+)["']/i.exec(s) || [null, s])[1].trim();
  const m = /^https?:\/\/(?:www\.)?komoot\.(?:com|de)\/(?:[a-z]{2}-[a-z]{2}\/)?(?:smarttour|tour)\/(\d{1,15})(?:\/embed)?\/?(?:\?([^#\s]*))?/i.exec(src);
  if (!m) return null;
  const q = new URLSearchParams(m[2] || '');
  const pick = (k, re) => (re.test(q.get(k) || '') ? q.get(k) : '');
  const height = +(/height\s*=\s*["']?(\d{3,4})/i.exec(s) || [])[1] || 0;
  return {
    tour: m[1],
    token: pick('share_token', /^[A-Za-z0-9_-]{8,120}$/),
    hl: pick('hl', /^[a-z]{2}$/),
    layout: pick('layout', /^[a-z]{3,12}$/),
    profile: q.get('profile') === '0' ? '0' : '1',
    line: pick('line', /^[0-9a-fA-F]{6}$/),
    height: Math.min(800, Math.max(360, height || 560)),
  };
}
/** The iframe address, rebuilt from the kept parts only. */
export function komootEmbedUrl(k) {
  const q = new URLSearchParams();
  if (k.token) q.set('share_token', k.token);
  if (k.hl) q.set('hl', k.hl);
  q.set('layout', k.layout || 'classic');
  q.set('profile', k.profile === '0' ? '0' : '1');
  if (k.line) q.set('line', k.line);
  return `https://www.komoot.com/tour/${encodeURIComponent(k.tour)}/embed?${q.toString()}`;
}
export const komootPageUrl = (k) => `https://www.komoot.com/tour/${encodeURIComponent(k.tour)}${k.token ? `?share_token=${encodeURIComponent(k.token)}` : ''}`;

/* ---------------- GPX ---------------- */

const R = 6371.0088;
const rad = (d) => (d * Math.PI) / 180;
export function haversineKm(a, b) {
  const dLat = rad(b[0] - a[0]); const dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** At most `max` points, spread along the distance; the first and last are always kept. */
export function simplify(pts, max = 1500) {
  if (pts.length <= max) return pts;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + haversineKm(pts[i - 1], pts[i]));
  const total = cum[cum.length - 1] || 1;
  const out = [pts[0]]; let j = 0;
  for (let k = 1; k < max - 1; k++) {
    const at = (total * k) / (max - 1);
    while (j < cum.length - 1 && cum[j] < at) j++;
    if (out[out.length - 1] !== pts[j]) out.push(pts[j]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}
/** GPX text → { name, pts: [[lat, lon, ele|null]], km, up, down } (tracks first, then routes).
 * Throws with a readable message when there is no point. Works without a DOM (regex). */
export function parseGpx(text) {
  const t = String(text || '');
  if (!/<gpx[\s>]/i.test(t)) throw new Error('This is not a GPX file.');
  const name = unent((/<(?:trk|rte)>\s*<name>([^<]{1,200})<\/name>/i.exec(t) || /<metadata>[\s\S]*?<name>([^<]{1,200})<\/name>/i.exec(t) || [])[1] || '').trim();
  const grab = (tag) => {
    const re = new RegExp(`<${tag}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${tag}>)`, 'gi');
    const out = []; let m;
    while ((m = re.exec(t))) {
      const lat = +(/lat\s*=\s*["']([-\d.]+)/i.exec(m[1]) || [])[1];
      const lon = +(/lon\s*=\s*["']([-\d.]+)/i.exec(m[1]) || [])[1];
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
      const e = +(/<ele>\s*([-\d.]+)\s*<\/ele>/i.exec(m[2] || '') || [])[1];
      out.push([lat, lon, Number.isFinite(e) ? e : null]);
    }
    return out;
  };
  let pts = grab('trkpt');
  if (pts.length < 2) pts = grab('rtept');
  if (pts.length < 2) throw new Error('No track in this GPX file.');
  let km = 0; let up = 0; let down = 0; let last = null;
  for (let i = 1; i < pts.length; i++) km += haversineKm(pts[i - 1], pts[i]);
  // Climb with a 3 m dead band, so GPS noise doesn't add up.
  for (const p of pts) {
    if (p[2] == null) continue;
    if (last == null) { last = p[2]; continue; }
    const d = p[2] - last;
    if (d >= 3) { up += d; last = p[2]; } else if (d <= -3) { down -= d; last = p[2]; }
  }
  const small = simplify(pts).map(([a, b, e]) => [Math.round(a * 1e5) / 1e5, Math.round(b * 1e5) / 1e5, e == null ? null : Math.round(e)]);
  return { name, pts: small, km: Math.round(km * 10) / 10, up: Math.round(up), down: Math.round(down) };
}
/** The elevation profile as an SVG path in a w×h box (area under the line), or '' without heights. */
export function profilePath(pts, w = 600, h = 80) {
  const withEle = pts.filter((p) => p[2] != null);
  if (withEle.length < 2) return '';
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + haversineKm(pts[i - 1], pts[i]));
  const total = cum[cum.length - 1] || 1;
  const es = withEle.map((p) => p[2]); const lo = Math.min(...es); const hi = Math.max(...es); const span = Math.max(20, hi - lo);
  const xy = [];
  pts.forEach((p, i) => { if (p[2] != null) xy.push([(cum[i] / total) * w, h - 4 - ((p[2] - lo) / span) * (h - 10)]); });
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  return { area: `${line}L${w} ${h}L0 ${h}Z`, line, lo, hi };
}
/** Walking / cycling time guess (Naismith-like): 4.5 km/h + 1 h per 600 m up; bike 18 km/h + 1 h per 900 m. */
export function routeHours(km, up, kind = 'walk') {
  return kind === 'bike' ? km / 18 + up / 900 : km / 4.5 + up / 600;
}
const fmtH = (h) => { const m = Math.round(h * 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };

/* ---------------- Actions ---------------- */

const newId = () => Math.random().toString(36).slice(2, 10);
const routesOf = (coll, id) => (store.get(coll, id)?.routes || []).slice();
act('form-route-komoot', (f, v) => {
  const { coll, id } = f.dataset;
  const k = parseKomoot(v);
  if (!k) { toast('Paste the Komoot code (Share → Embed / Integrate) or the tour link.'); return; }
  const list = routesOf(coll, id);
  if (list.some((r) => r.kind === 'komoot' && r.komoot?.tour === k.tour)) { toast('This Komoot tour is already here.'); return; }
  list.push({ id: newId(), kind: 'komoot', name: 'Komoot tour', komoot: k });
  store.update(coll, id, { routes: list });
  f.reset?.();
  toast('Komoot map added.', { undo: () => store.update(coll, id, { routes: list.slice(0, -1) }) });
});
act('route-gpx', (el) => {
  const { coll, id } = el.dataset;
  const input = document.createElement('input');
  input.type = 'file'; input.accept = '.gpx,application/gpx+xml,application/xml,text/xml';
  input.addEventListener('change', async () => {
    const file = input.files[0]; if (!file) return;
    if (file.size > 15e6) { toast('This GPX file is over 15 MB.'); return; }
    try {
      const g = parseGpx(await file.text());
      const list = routesOf(coll, id);
      list.push({ id: newId(), kind: 'gpx', name: g.name || file.name.replace(/\.gpx$/i, ''), gpx: g, mode: 'walk' });
      store.update(coll, id, { routes: list });
      toast(`Route added: ${g.km} km${g.up ? `, ${g.up} m up` : ''}.`, { undo: () => store.update(coll, id, { routes: list.slice(0, -1) }) });
    } catch (e) { toast(e.message || 'Could not read this GPX file.'); }
  });
  input.click();
});
act('route-mode', (el) => {
  const { coll, id, i } = el.dataset;
  const list = routesOf(coll, id); if (!list[+i]) return;
  list[+i] = { ...list[+i], mode: list[+i].mode === 'bike' ? 'walk' : 'bike' };
  store.update(coll, id, { routes: list });
});
act('route-gpx-download', (el) => {
  const { coll, id, i } = el.dataset;
  const r = routesOf(coll, id)[+i]; if (!r?.gpx) return;
  const pts = r.gpx.pts.map(([a, b, e]) => `<trkpt lat="${a}" lon="${b}">${e == null ? '' : `<ele>${e}</ele>`}</trkpt>`).join('');
  const esc = (s) => String(s).replace(/[<&>"]/g, (c) => ({ '<': '&lt;', '&': '&amp;', '>': '&gt;', '"': '&quot;' }[c]));
  const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Atlas" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${esc(r.name)}</name><trkseg>${pts}</trkseg></trk></gpx>`], { type: 'application/gpx+xml' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${(r.name || 'route').replace(/[^\w\- ]+/g, '').trim() || 'route'}.gpx`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

/* ---------------- The card ---------------- */

/** "Routes" on a goal or a place: each Komoot tour or GPX map, then the ways to add one. */
export function routesBlock(coll, rec) {
  const list = rec.routes || [];
  const row = (r, i) => {
    const name = html`<input class="ghost h-input route-name" data-lst="${coll}:${rec.id}:routes:${i}:name" value="${r.name || ''}" placeholder="Route name" aria-label="Route name">`;
    const del = html`<button type="button" class="icon-btn small" data-act="lst-delete" data-coll="${coll}" data-id="${rec.id}" data-field="routes" data-i="${i}" aria-label="Remove this route">${icon('trash-2')}</button>`;
    if (r.kind === 'komoot' && r.komoot) {
      return html`<li class="route">
        <div class="route-head">${icon('map')} ${name}<a class="link-btn tiny" href="${komootPageUrl(r.komoot)}" target="_blank" rel="noopener">Open in Komoot ${icon('external-link')}</a>${del}</div>
        <iframe class="route-komoot" src="${komootEmbedUrl(r.komoot)}" style="height:${r.komoot.height}px" loading="lazy" title="${r.name || 'Komoot tour'}"
          allow="fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"></iframe></li>`;
    }
    if (r.kind === 'gpx' && r.gpx) {
      const g = r.gpx; const p = profilePath(g.pts);
      return html`<li class="route">
        <div class="route-head">${icon('route')} ${name}
          <button type="button" class="chip small" data-act="route-mode" data-coll="${coll}" data-id="${rec.id}" data-i="${i}" title="Walking or cycling time">${r.mode === 'bike' ? 'By bike' : 'On foot'}</button>
          <button type="button" class="icon-btn small" data-act="route-gpx-download" data-coll="${coll}" data-id="${rec.id}" data-i="${i}" aria-label="Download the GPX">${icon('download')}</button>${del}</div>
        <div class="route-map" data-keep="route-${r.id}" data-route-map="${coll}:${rec.id}:${r.id}" aria-label="Map of ${r.name || 'the route'}"><p class="muted small map-off">Loading the map…</p></div>
        <div class="route-stats">
          <span><b class="num">${g.km}</b> km</span>
          ${g.up ? html`<span>${icon('trending-up')}<b class="num">${g.up}</b> m</span><span>${icon('trending-down')}<b class="num">${g.down}</b> m</span>` : ''}
          <span>${icon('clock')}≈ <b class="num">${fmtH(routeHours(g.km, g.up, r.mode))}</b></span></div>
        ${p ? html`<svg class="route-profile" viewBox="0 0 600 80" preserveAspectRatio="none" role="img" aria-label="Elevation from ${p.lo} to ${p.hi} m"><path class="area" d="${p.area}"></path><path class="line" d="${p.line}"></path></svg>
          <div class="route-axis muted tiny"><span>${p.lo} m</span><span>${p.hi} m</span></div>` : ''}</li>`;
    }
    return '';
  };
  return html`<section class="block gp-card routes-card">
    <div class="block-head"><h4>${icon('map')} Routes</h4>${list.length ? html`<span class="muted tiny">${list.length}</span>` : ''}</div>
    ${list.length ? html`<ul class="route-list">${list.map(row)}</ul>` : html`<p class="muted small">A Komoot tour or a GPX track, shown on a map.</p>`}
    <form class="route-add" data-form="route-komoot" data-coll="${coll}" data-id="${rec.id}">
      <input name="q" class="input" placeholder="Paste a Komoot embed code or tour link" aria-label="Komoot embed code or link" autocomplete="off">
      <button class="btn small" type="submit">${icon('plus')} Add</button>
      <button type="button" class="btn small" data-act="route-gpx" data-coll="${coll}" data-id="${rec.id}">${icon('upload')} Import GPX</button></form>
  </section>`;
}

/** After a redraw: draw the GPX maps that aren't drawn yet (or changed). */
export async function mountRoutes(root) {
  const els = root.querySelectorAll('[data-route-map]');
  if (!els.length) return;
  let L;
  try { L = await loadLeaflet(); } catch { els.forEach((el) => { el.innerHTML = '<p class="muted small map-off">The map needs a connection.</p>'; }); return; }
  const dark = document.documentElement.dataset.theme === 'dark';
  for (const el of els) {
    const [coll, id, rid] = el.dataset.routeMap.split(':');
    const r = (store.get(coll, id)?.routes || []).find((x) => x.id === rid);
    if (!r?.gpx) continue;
    const key = `${rid}:${r.gpx.pts.length}:${dark}`;
    if (el._key === key && el._map) { el._map.invalidateSize(); continue; }
    el._key = key;
    if (el._map) { el._map.remove(); el._map = null; }
    el.innerHTML = '';
    const m = L.map(el, { scrollWheelZoom: false, attributionControl: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>', maxZoom: 18, className: 'atlas-tiles' }).addTo(m);
    const ll = r.gpx.pts.map((p) => [p[0], p[1]]);
    const ink = dark ? '#F2F2F4' : '#0C0C0D'; const paper = dark ? '#0C0C0D' : '#FFFFFF';
    L.polyline(ll, { color: paper, weight: 8, opacity: 0.9 }).addTo(m);
    L.polyline(ll, { color: ink, weight: 4, opacity: 1 }).addTo(m);
    L.circleMarker(ll[0], { radius: 7, color: paper, weight: 3, fillColor: ink, fillOpacity: 1 }).bindTooltip('Start').addTo(m);
    L.circleMarker(ll[ll.length - 1], { radius: 7, color: ink, weight: 3, fillColor: paper, fillOpacity: 1 }).bindTooltip('Finish').addTo(m);
    m.fitBounds(ll, { padding: [24, 24] });
    el._map = m;
    setTimeout(() => m.invalidateSize(), 60);
  }
}
