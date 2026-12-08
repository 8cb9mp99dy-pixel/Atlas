// Places → World (1.6): colour the countries you've lived in, visited, booked, planned or wish
// for. Click a country (or its dot, for the small ones) to set it; everything is yours to edit:
// the years, the cities, a note, an emoji, and each status's colour (with the pipette).
import { html, raw, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { act, toast, field, textarea, colourPick } from '../modules/ui.js';
import { emojiBtn } from '../modules/style.js';
import { COUNTRIES, COUNTRY_STATUSES, DEFAULT_COUNTRY_COLOURS, REGIONS, flag, worldStats, countriesByYear, drawWorldMap, zoomToCountry } from '../modules/world.js';

export const wui = { sel: null, list: '' };
const alive = (rows) => (rows || []).filter((r) => !r.deletedAt);
export const countryRows = (doc) => alive(doc.countries).filter((r) => r.status);
export const countryColours = (s) => ({ ...DEFAULT_COUNTRY_COLOURS, ...(s.countryColors || {}) });
const recOf = (code) => alive(store.getDoc().countries).find((r) => r.code === code);
const NAMES = Object.values(COUNTRIES).sort((a, b) => a.name.localeCompare(b.name));

export function setCountry(code, fields) {
  const r = recOf(code);
  if (r) return store.update('countries', r.id, fields);
  return store.addFixed('countries', `country-${code}`, { code, status: null, years: '', cities: '', note: '', emoji: null, favourite: false, ...fields });
}
act('world-pick', (el) => { wui.sel = el.dataset.value || null; requestAnimationFrame(() => zoomToCountry(document.querySelector('[data-world-map]'), wui.sel)); });
act('world-close', () => { wui.sel = null; });
act('world-status', (el) => {
  const code = el.dataset.code; const was = recOf(code)?.status || null;
  const next = was === el.dataset.value ? null : el.dataset.value || null;
  setCountry(code, { status: next });
  const c = COUNTRIES[code];
  toast(next ? `${flag(code)} ${c.name}: ${COUNTRY_STATUSES.find(([k]) => k === next)[1].toLowerCase()}` : `${flag(code)} ${c.name} cleared`, { undo: () => setCountry(code, { status: was }) });
});
act('world-fav', (el) => { const r = recOf(el.dataset.code); setCountry(el.dataset.code, { favourite: !(r && r.favourite) }); });
act('world-search', (el) => {
  const q = String(el.value || '').trim().toLowerCase();
  const hit = NAMES.find((c) => c.name.toLowerCase() === q) || NAMES.find((c) => c.name.toLowerCase().startsWith(q)) || NAMES.find((c) => c.name.toLowerCase().includes(q));
  if (!hit) { toast('No country by that name.'); return; }
  el.value = '';
  wui.sel = hit.code;
  requestAnimationFrame(() => zoomToCountry(document.querySelector('[data-world-map]'), hit.code));
});
act('country-colour', (el) => store.setSettings({ countryColors: { ...(store.getDoc().settings.countryColors || {}), [el.dataset.status]: el.value } }));
act('country-colours-reset', () => store.setSettings({ countryColors: {} }));
act('world-lived', () => store.setSettings({ livedCounts: store.getDoc().settings.livedCounts === false }));
act('world-list', (el) => { wui.list = wui.list === el.dataset.value ? '' : el.dataset.value; });
act('world-add-place', (el) => {
  const c = COUNTRIES[el.dataset.code];
  const p = store.add('places', { name: c.name, country: c.name, city: '', lat: c.lat, lng: c.lng, status: 'wishlist', bestMonths: [], idealDays: 4, budget: null, priority: 'normal', notes: '', links: [], visitedOn: null, rating: null, coverId: null });
  location.hash = `#/place/${p.id}`;
});

function statsHtml(st) {
  return html`<div class="world-stats">
    <div class="ws-big"><b class="num">${st.worldBeen}</b><span>countries<br><span class="muted tiny">of ${st.worldTotal}</span></span></div>
    <div class="ws-pct"><span class="ws-ring" style="--p:${(st.pct * 100).toFixed(1)}"><b class="num">${Math.round(st.pct * 100)}%</b></span><span class="muted tiny">of the world</span></div>
    <ul class="ws-regions">${st.byRegion.map((r) => html`<li><span class="small">${r.name}</span><span class="progress"><i style="width:${r.total ? (r.been / r.total * 100).toFixed(1) : 0}%"></i></span><span class="num tiny muted">${r.been}/${r.total}</span></li>`)}</ul>
  </div>`;
}

function legendHtml(ctx, rows) {
  const col = countryColours(ctx.settings);
  return html`<div class="world-legend">${COUNTRY_STATUSES.map(([k, name]) => {
    const n = rows.filter((r) => r.status === k).length;
    return html`<span class="wl-item">${colourPick(col[k], { act: 'country-colour', label: `Colour for ${name}`, data: { status: k } })}
      <button type="button" class="chip ${wui.list === k ? 'on' : ''}" data-act="world-list" data-value="${k}" aria-pressed="${wui.list === k}">${name} <b class="num">${n}</b></button></span>`;
  })}
    ${Object.keys(ctx.settings.countryColors || {}).length ? html`<button type="button" class="link-btn tiny" data-act="country-colours-reset">Default colours</button>` : ''}
    <label class="check-label tiny"><input type="checkbox" data-act="world-lived" ${ctx.settings.livedCounts !== false ? raw('checked') : ''}> Lived counts as visited</label>
  </div>`;
}

function countrySide(ctx, code) {
  const c = COUNTRIES[code];
  if (!c) return '';
  const r = recOf(code);
  const status = r?.status || null;
  const col = countryColours(ctx.settings);
  const places = alive(ctx.doc.places).filter((p) => String(p.country || '').toLowerCase() === c.name.toLowerCase());
  const trips = alive(ctx.doc.events).filter((e) => e.kind === 'trip' && places.some((p) => p.id === e.placeId));
  return html`<aside class="world-side" aria-label="${c.name}">
    <div class="row-between"><div class="wc-head"><span class="wc-flag">${flag(code)}</span><span><b class="wc-name">${c.name}</b><span class="muted tiny">${c.subregion || c.region}</span></span></div>
      <button type="button" class="icon-btn small" data-act="world-close" aria-label="Close">${icon('x')}</button></div>
    <div class="wc-status" role="group" aria-label="Where ${c.name} stands">${COUNTRY_STATUSES.map(([k, name]) => html`<button type="button" class="wc-st ${status === k ? 'on' : ''}" style="--sc:${col[k]}" aria-pressed="${status === k}" data-act="world-status" data-code="${code}" data-value="${k}"><i></i>${name}</button>`)}</div>
    ${r ? html`<div class="form-grid one">
      <div class="row">${emojiBtn('countries', r)}<button type="button" class="btn small ${r.favourite ? 'on' : ''}" data-act="world-fav" data-code="${code}" aria-pressed="${!!r.favourite}">${icon('star')} ${r.favourite ? 'A favourite' : 'Favourite'}</button></div>
      <label>When ${field('countries', r, 'years', { placeholder: '2019, 2024' })}</label>
      <label>Cities ${field('countries', r, 'cities', { placeholder: 'Lisbon, Porto' })}</label>
      <label>Note ${textarea('countries', r, 'note', { rows: 3, placeholder: 'Who you went with, what you loved' })}</label>
    </div>` : html`<p class="muted small">Pick where it stands: lived, visited, booked, planned or on your wishlist.</p>`}
    <h5>Your places here</h5>
    ${places.length ? html`<ul class="linked">${places.map((p) => html`<li><a href="#/place/${p.id}">${icon('map-pin')} ${p.emoji ? `${p.emoji} ` : ''}${p.name}<span class="muted tiny"> · ${p.status || 'wishlist'}</span></a></li>`)}${trips.map((t) => html`<li><a href="#/calendar/${t.start}">${icon('plane')} ${t.title}</a></li>`)}</ul>` : html`<p class="muted small">None yet.</p>`}
    <button type="button" class="btn small" data-act="world-add-place" data-code="${code}">${icon('plus')} A place to visit in ${c.name}</button>
  </aside>`;
}

function listSide(ctx, rows) {
  const col = countryColours(ctx.settings);
  const by = countriesByYear(rows);
  const max = Math.max(1, ...by.map((x) => x.n));
  const shown = COUNTRY_STATUSES.filter(([k]) => !wui.list || wui.list === k);
  return html`<aside class="world-side">
    <p class="muted small">Click a country on the map, or search it. Small countries have a dot.</p>
    ${shown.map(([k, name]) => {
      const list = rows.filter((r) => r.status === k).map((r) => ({ ...r, c: COUNTRIES[r.code] })).filter((r) => r.c).sort((a, b) => a.c.name.localeCompare(b.c.name));
      if (!list.length) return '';
      return html`<h5><i class="dot" style="background:${col[k]}"></i>${name} · ${list.length}</h5>
        <div class="wc-chips">${list.map((r) => html`<button type="button" class="chip" data-act="world-pick" data-value="${r.code}">${flag(r.code)} ${r.emoji ? `${r.emoji} ` : ''}${r.c.name}${r.favourite ? ' ★' : ''}</button>`)}</div>`;
    })}
    ${!rows.length ? html`<p class="small">Start with the countries you've been to: click them on the map.</p>` : ''}
    ${by.length ? html`<h5>New countries per year</h5><ol class="wy-bars">${by.map((x) => html`<li><span class="tiny muted num">${x.year}</span><span class="wy-bar"><i style="width:${(x.n / max) * 100}%"></i></span><b class="num tiny">${x.n}</b></li>`)}</ol>` : ''}
  </aside>`;
}

export function worldSection(ctx) {
  const rows = countryRows(ctx.doc);
  const st = worldStats(rows, { livedCounts: ctx.settings.livedCounts !== false });
  return html`${statsHtml(st)}
    <div class="world-bar">
      <input type="text" class="input world-search" list="world-names" data-act="world-search" placeholder="Find a country" aria-label="Find a country" autocomplete="off">
      <datalist id="world-names">${NAMES.map((c) => html`<option value="${c.name}"></option>`)}</datalist>
      ${legendHtml(ctx, rows)}
    </div>
    <div class="world-split">
      <div class="world-map" data-keep="world-map" data-world-map aria-label="World map: click a country"><p class="muted small map-off">Loading the world…</p></div>
      ${wui.sel ? countrySide(ctx, wui.sel) : listSide(ctx, rows)}
    </div>`;
}

export async function mountWorld(root, ctx) {
  const el = root.querySelector('[data-world-map]');
  if (!el) return;
  const rows = countryRows(ctx.doc);
  const status = Object.fromEntries(rows.map((r) => [r.code, r.status]));
  const dark = document.documentElement.dataset.theme === 'dark';
  try {
    el.querySelector('.map-off')?.remove();
    await drawWorldMap(el, {
      statusOf: (code) => status[code] || null, colours: countryColours(ctx.settings), selected: wui.sel,
      land: dark ? '#3A3A3F' : '#D4D4D8', line: dark ? '#1C1C1F' : '#FFFFFF',
      onPick: (code) => { wui.sel = code; document.dispatchEvent(new CustomEvent('atlas:redraw')); },
    });
  } catch (e) {
    el.innerHTML = `<p class="muted small map-off">The world map couldn't load (${String(e.message).replace(/</g, '&lt;')}).</p>`;
  }
}
