// The world map (1.6): every country's real shape, coloured by where you've been. No map tiles:
// only the countries (Natural Earth through the world-atlas package, public domain). The card
// draws the 1:50m shapes on a canvas; the page draws the 1:10m shapes (every small country, down
// to Monaco and the Vatican) in Leaflet, with a dot on the smallest ones so they can be tapped.
import { LIBS } from './config.js';
import { COUNTRY_ROWS } from './countries.js';
import { loadLeaflet } from './map.js';

export const COUNTRY_STATUSES = [
  ['lived', 'Lived', '#7048E8'],
  ['visited', 'Visited', '#2F9E44'],
  ['booked', 'Booked', '#1971C2'],
  ['planned', 'Planned', '#F08C00'],
  ['wishlist', 'Wishlist', '#E64980'],
];
export const DEFAULT_COUNTRY_COLOURS = Object.fromEntries(COUNTRY_STATUSES.map(([k, , c]) => [k, c]));

/** cca2 → { code, name, num, region, subregion, lat, lng, area, un } */
export const COUNTRIES = Object.fromEntries(COUNTRY_ROWS.map(([code, name, num, region, subregion, lat, lng, area, un]) => [code, { code, name, num, region, subregion, lat, lng, area, un: !!un }]));
const BY_NUM = Object.fromEntries(COUNTRY_ROWS.filter((r) => r[2]).map((r) => [r[2], r[0]]));
// Shapes without a number in the data: where they belong.
const BY_NAME = { Kosovo: 'XK', Somaliland: 'SO', 'N. Cyprus': 'CY', 'Cyprus U.N. Buffer Zone': 'CY', Akrotiri: 'CY', Dhekelia: 'CY', Baikonur: 'KZ', 'Siachen Glacier': 'IN', 'USNB Guantanamo Bay': 'CU' };
export const flag = (code) => (/^[A-Z]{2}$/.test(code || '') ? String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '');
export const REGIONS = ['Europe', 'Asia', 'Africa', 'Americas', 'Oceania'];
/** The countries counted for "% of the world": the 193 UN members, the Vatican and Palestine. */
export const isWorldCountry = (c) => !!c && (c.un || c.code === 'VA' || c.code === 'PS');

/** Pure: how far you've been. rows = doc.countries (alive). */
export function worldStats(rows, { livedCounts = true } = {}) {
  const been = new Set(rows.filter((r) => r.status === 'visited' || (livedCounts && r.status === 'lived')).map((r) => r.code));
  const world = Object.values(COUNTRIES).filter(isWorldCountry);
  const n = world.filter((c) => been.has(c.code)).length;
  const byRegion = REGIONS.map((name) => {
    const all = world.filter((c) => c.region === name);
    return { name, total: all.length, been: all.filter((c) => been.has(c.code)).length };
  });
  const count = (s) => rows.filter((r) => r.status === s).length;
  return { been: been.size, worldBeen: n, worldTotal: world.length, pct: world.length ? n / world.length : 0, byRegion, lived: count('lived'), visited: count('visited'), booked: count('booked'), planned: count('planned'), wishlist: count('wishlist') };
}
/** Pure: years → how many new countries each year (from the first year you list for each). */
export function countriesByYear(rows) {
  const out = {};
  for (const r of rows) {
    if (r.status !== 'visited' && r.status !== 'lived') continue;
    const ys = String(r.years || '').match(/\d{4}/g);
    if (!ys) continue;
    const y = Math.min(...ys.map(Number));
    out[y] = (out[y] || 0) + 1;
  }
  return Object.entries(out).map(([y, n]) => ({ year: +y, n })).sort((a, b) => a.year - b.year);
}

/* ---- TopoJSON → GeoJSON (only what world-atlas uses: quantized arcs, polygons) ---- */
export function topoFeatures(topo) {
  const { scale, translate } = topo.transform || {};
  const arcs = topo.arcs.map((arc) => {
    let x = 0; let y = 0;
    return arc.map(([dx, dy]) => {
      if (!scale) return [dx, dy];
      x += dx; y += dy;
      return [x * scale[0] + translate[0], y * scale[1] + translate[1]];
    });
  });
  const ring = (ids) => {
    const out = [];
    for (const i of ids) {
      const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i];
      for (let k = out.length ? 1 : 0; k < a.length; k++) out.push(a[k]);
    }
    // A ring that crosses the 180° line (Russia, Fiji) would streak across the map: keep it whole.
    for (let k = 1; k < out.length; k++) {
      const d = out[k][0] - out[k - 1][0];
      if (d > 180) out[k] = [out[k][0] - 360, out[k][1]];
      else if (d < -180) out[k] = [out[k][0] + 360, out[k][1]];
    }
    const mid = out.reduce((n, pt) => n + pt[0], 0) / (out.length || 1);
    if (mid < -180) return out.map(([x, y]) => [x + 360, y]);
    if (mid > 180) return out.map(([x, y]) => [x - 360, y]);
    return out;
  };
  const out = [];
  for (const g of topo.objects.countries.geometries) {
    const code = BY_NUM[g.id] || BY_NAME[g.properties?.name] || '';
    if (!code || !g.arcs) continue;
    const geometry = g.type === 'Polygon' ? { type: 'Polygon', coordinates: g.arcs.map(ring) }
      : g.type === 'MultiPolygon' ? { type: 'MultiPolygon', coordinates: g.arcs.map((p) => p.map(ring)) } : null;
    if (geometry) out.push({ type: 'Feature', properties: { code, name: COUNTRIES[code]?.name || g.properties?.name }, geometry });
  }
  return out;
}

const cache = {};
export function loadWorld(res = '50') {
  if (!cache[res]) {
    cache[res] = fetch(res === '10' ? LIBS.world10 : LIBS.world50)
      .then((r) => { if (!r.ok) throw new Error('The world map could not load.'); return r.json(); })
      .then(topoFeatures)
      .catch((e) => { delete cache[res]; throw e; });
  }
  return cache[res];
}

/* ---- The card: a canvas, redrawn only when the colours change ---- */
const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360));
const TOP = mercY(83.5); const BOTTOM = mercY(-57);
export async function drawWorldCard(canvas, statusOf, colours, { land = '#D9D9DE', line = '#FFFFFF' } = {}) {
  const feats = await loadWorld('50');
  const w = canvas.clientWidth || 400; const h = canvas.clientHeight || 220;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  // Fit the world (180°W–180°E, 83°N–57°S) in the box, centred.
  const k = Math.min(w / (2 * Math.PI), h / (TOP - BOTTOM));
  const ox = (w - 2 * Math.PI * k) / 2; const oy = (h - (TOP - BOTTOM) * k) / 2;
  const P = ([lng, lat]) => [ox + ((lng + 180) * Math.PI / 180) * k, oy + (TOP - mercY(lat)) * k];
  g.lineWidth = 0.5; g.strokeStyle = line; g.lineJoin = 'round';
  for (const f of feats) {
    const st = statusOf(f.properties.code);
    g.fillStyle = st ? colours[st] || land : land;
    g.beginPath();
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const poly of polys) for (const r of poly) r.forEach((pt, i) => { const [x, y] = P(pt); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.fill('evenodd'); g.stroke();
  }
  // Small countries you've ticked get a dot, so Luxembourg or Malta still shows.
  for (const c of Object.values(COUNTRIES)) {
    const st = statusOf(c.code);
    if (!st || c.area > 12000) continue;
    const [x, y] = P([c.lng, c.lat]);
    g.beginPath(); g.arc(x, y, 2.6, 0, Math.PI * 2); g.fillStyle = colours[st]; g.fill();
    g.lineWidth = 1; g.strokeStyle = line; g.stroke();
  }
}

/* ---- The page: Leaflet, no tiles, the 1:10m shapes ---- */
export async function drawWorldMap(el, { statusOf, colours, onPick, selected, land, line }) {
  const L = await loadLeaflet();
  let m = el._worldMap;
  if (!m || !el.isConnected) {
    m = L.map(el, { zoomControl: true, attributionControl: true, worldCopyJump: false, minZoom: 1, maxZoom: 9, zoomSnap: 0.25, preferCanvas: true, maxBounds: [[-75, -220], [88, 220]] });
    m.attributionControl.setPrefix('');
    m.attributionControl.addAttribution('Countries: Natural Earth');
    m.setView([40, 10], 2);
    el._worldMap = m;
    m._renderer = L.canvas({ padding: 0.5, tolerance: 3 });
    m._dots = L.layerGroup().addTo(m);
  }
  let feats;
  try { feats = await loadWorld('10'); } catch { feats = await loadWorld('50'); }
  const style = (f) => {
    const st = statusOf(f.properties.code);
    const sel = selected === f.properties.code;
    return { renderer: m._renderer, fillColor: st ? colours[st] : land, fillOpacity: 1, color: sel ? '#111' : line, weight: sel ? 2.2 : 0.6 };
  };
  if (!m._geo) {
    m._geo = L.geoJSON({ type: 'FeatureCollection', features: feats }, {
      style, renderer: m._renderer,
      onEachFeature: (f, layer) => {
        layer.bindTooltip(`${flag(f.properties.code)} ${f.properties.name}`, { sticky: true, direction: 'top', className: 'world-tip' });
        layer.on('click', () => m._onPick && m._onPick(f.properties.code));
      },
    }).addTo(m);
  } else m._geo.setStyle(style);
  m._onPick = onPick;
  // Tappable dots on the smallest countries (Luxembourg, Monaco, Malta, Singapore…).
  m._dots.clearLayers();
  for (const c of Object.values(COUNTRIES)) {
    if (c.area > 3000) continue;
    const st = statusOf(c.code);
    const dot = L.circleMarker([c.lat, c.lng], { renderer: m._renderer, radius: 5, weight: 1.5, color: line, fillColor: st ? colours[st] : '#A1A1AA', fillOpacity: 1 });
    dot.bindTooltip(`${flag(c.code)} ${c.name}`, { direction: 'top', className: 'world-tip' });
    dot.on('click', () => m._onPick && m._onPick(c.code));
    dot.addTo(m._dots);
  }
  setTimeout(() => m.invalidateSize(), 50);
  return m;
}
/** Zooms the page's map onto a country. */
export function zoomToCountry(el, code) {
  const m = el && el._worldMap;
  if (!m || !m._geo) return;
  let target = null;
  m._geo.eachLayer((l) => { if (l.feature.properties.code === code) target = l; });
  if (target) m.flyToBounds(target.getBounds(), { maxZoom: 6, padding: [30, 30], duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 0.8 });
  else if (COUNTRIES[code]) m.setView([COUNTRIES[code].lat, COUNTRIES[code].lng], 7);
}
