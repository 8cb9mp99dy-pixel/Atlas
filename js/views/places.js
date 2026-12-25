// Places to visit: a map and a wall of polaroids, filters, a search to add one (or tap the
// map), and on each place "When could I go?" — free windows that avoid your calendar and exam
// weeks, best months first; one tap books it as a trip.
import { askMenu } from './ask.js';
import { importBtn } from './import.js';
import { html, raw, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { MONTH_SHORT, fmtDate, fmtDay, ymd, addDays, parseYmd, daysBetween } from '../modules/dates.js';
import { fmtMoney } from '../modules/money.js';
import { freeWindows } from '../modules/freewindows.js';
import { datedItems } from '../modules/select.js';
import { panelShell, field, textarea, select, chip, empty, act, toast, removeWithUndo } from '../modules/ui.js';
import { addImage, pickImages, imagesOf, thumbUrl, fullUrl } from '../modules/images.js';
import { searchPlaces, reverse, drawMap, STATUS_COLOURS } from '../modules/map.js';
import { go } from '../modules/router.js';
import { linksBlock, checkBlock } from '../modules/blocks.js';
import { routesBlock } from '../modules/routes.js';
import { worldSection, mountWorld } from './world.js';
import { emojiBtn, styleTools } from '../modules/style.js';
import { coverHero, pageTabs, chatsBlock, galleryBlock, richListBlock } from './itempage.js';

const STATUSES = [['wishlist', 'Wishlist'], ['planned', 'Planned'], ['booked', 'Booked'], ['visited', 'Visited']];
export const ui = { tab: 'world', status: '', month: '', maxBudget: '', maxDays: '', search: '', results: [], searching: false, searchError: '', go: { length: null, months: 6, results: null, forId: null } };

let searchTimer = null;
export function onPlaceSearch(value) {
  ui.search = value;
  clearTimeout(searchTimer);
  if (value.trim().length < 2) { ui.results = []; return false; }
  searchTimer = setTimeout(async () => {
    ui.searching = true; ui.searchError = '';
    try { ui.results = await searchPlaces(value); } catch (e) { ui.searchError = e.message; ui.results = []; }
    ui.searching = false;
    document.dispatchEvent(new CustomEvent('atlas:redraw'));
  }, 450);
  return true;
}

function addPlace(fields) {
  const p = store.add('places', { name: 'New place', country: '', city: '', lat: null, lng: null, status: 'wishlist', bestMonths: [], idealDays: 4, budget: null, priority: 'normal', notes: '', links: [], visitedOn: null, rating: null, coverId: null, ...fields });
  ui.search = ''; ui.results = [];
  go('place', [p.id]);
  return p;
}
act('new-place', () => { go('places'); requestAnimationFrame(() => document.querySelector('[data-place-search]')?.focus()); });
act('place-pick-result', (el) => { const r = ui.results[+el.dataset.i]; if (r) addPlace({ name: r.name, city: r.city, country: r.country, lat: r.lat, lng: r.lng }); });
act('place-add-blank', () => addPlace({ name: ui.search.trim() || 'New place' }));
act('places-tab', (el) => { ui.tab = el.dataset.value; });
act('places-status', (el) => { ui.status = ui.status === el.dataset.value ? '' : el.dataset.value; });
act('places-month', (el) => { ui.month = el.value; });
act('place-delete', (el) => { removeWithUndo('places', el.dataset.id, 'Place deleted'); go('places'); });
act('place-month', (el) => {
  const p = store.get('places', el.dataset.id); const m = +el.dataset.value;
  const set = new Set(p.bestMonths || []); set.has(m) ? set.delete(m) : set.add(m);
  store.update('places', p.id, { bestMonths: [...set].sort((a, b) => a - b) });
});
act('place-cover-remove', (el) => store.update('places', el.dataset.id, { coverId: null }));
act('place-rate', (el) => store.update('places', el.dataset.id, { rating: +el.dataset.value }));
act('place-cover', async (el) => {
  const [file] = await pickImages();
  if (!file) return;
  try { const img = await addImage(file, 'place', el.dataset.id, { role: 'cover' }); store.update('places', el.dataset.id, { coverId: img.id }); } catch (e) { toast(e.message); }
});
act('go-find', (el) => {
  const p = store.get('places', el.dataset.id);
  const len = +document.querySelector('[data-go-length]')?.value || p.idealDays || 4;
  const months = +document.querySelector('[data-go-months]')?.value || 6;
  ui.go = { length: len, months, forId: p.id, results: findWindows(p, len, months) };
});
act('go-book', (el) => {
  const p = store.get('places', el.dataset.id);
  const ev = store.add('events', { title: `Trip: ${p.name}`, start: el.dataset.start, end: el.dataset.end, allDay: true, kind: 'trip', placeId: p.id, notes: '' });
  const was = p.status;
  store.update('places', p.id, { status: 'planned' });
  ui.go.results = findWindows(p, ui.go.length, ui.go.months);
  toast(`Trip to ${p.name} planned: ${fmtDay(ev.start)} – ${fmtDay(ev.end)}`, { undo: () => { store.purge('events', ev.id); store.update('places', p.id, { status: was }); } });
});

export function findWindows(p, length, months) {
  const doc = store.getDoc();
  const busy = datedItems(doc).filter((i) => i.kind !== 'reminder' && i.kind !== 'deadline').map((i) => ({ start: i.start, end: i.end }));
  return freeWindows({ from: ymd(addDays(new Date(), 1)), months, length, busy, bestMonths: p.bestMonths || [], max: 8 });
}

function filtered() {
  return store.list('places').filter((p) => (!ui.status || (p.status || 'wishlist') === ui.status)
    && (!ui.month || (p.bestMonths || []).includes(+ui.month))
    && (!ui.maxBudget || (p.budget || 0) <= +ui.maxBudget)
    && (!ui.maxDays || (p.idealDays || 0) <= +ui.maxDays));
}

export function placesPanel(ctx) {
  const tabs = html`<div class="tabs big-tabs" role="tablist" aria-label="Places">${[['world', 'World', 'globe'], ['places', 'Places to visit', 'map-pin']].map(([k, t, i]) => html`<button type="button" role="tab" aria-selected="${ui.tab === k}" class="tab-btn ${ui.tab === k ? 'on' : ''}" data-act="places-tab" data-value="${k}">${icon(i)} ${t}</button>`)}</div>`;
  if (ui.tab === 'world') return panelShell({ title: 'Places', sub: 'The countries you\'ve been to, and where you want to go', body: html`${tabs}${worldSection(ctx)}`, wide: true });
  const list = filtered();
  const body = html`${tabs}
    <div class="row-end">${importBtn('places')}</div>
    <div class="place-search">
      <input class="input" data-place-search value="${ui.search}" placeholder="Add a place: search a city, a park, a museum…" aria-label="Search a place to add" autocomplete="off">
      ${ui.search.trim().length >= 2 ? html`<ul class="results" role="listbox">
        ${ui.searching ? html`<li class="muted small">Searching…</li>` : ''}
        ${ui.searchError ? html`<li class="warn small">${ui.searchError}</li>` : ''}
        ${ui.results.map((r, i) => html`<li><button type="button" data-act="place-pick-result" data-i="${i}">${icon('map-pin')} <b>${r.name}</b> <span class="muted small">${[r.city, r.country].filter(Boolean).join(', ')}</span></button></li>`)}
        <li><button type="button" data-act="place-add-blank">${icon('plus')} Add “${ui.search.trim()}” without a map point</button></li>
      </ul>` : ''}
      <p class="muted tiny">Or click anywhere on the map. Search by OpenStreetMap Nominatim.</p>
    </div>
    <div class="places-split">
      <div class="map-big" data-keep="places-map" data-places-map aria-label="Map of your places"></div>
      <div>
        <div class="chips">${STATUSES.map(([v, t]) => chip(html`<i class="dot" style="background:${STATUS_COLOURS[v]}"></i>${t} ${store.list('places').filter((p) => (p.status || 'wishlist') === v).length}`, { on: ui.status === v, act: 'places-status', value: v }))}</div>
        <div class="filters">
          <label>Good in <select class="ghost sel" data-act="places-month" data-filter="month" aria-label="Good in month"><option value="">any month</option>${MONTH_SHORT.map((m, i) => html`<option value="${i + 1}" ${String(ui.month) === String(i + 1) ? raw('selected') : ''}>${m}</option>`)}</select></label>
          <label>Budget ≤ <input class="ghost w-m" data-filter="maxBudget" inputmode="numeric" value="${ui.maxBudget}" placeholder="any" aria-label="Maximum budget"></label>
          <label>Days ≤ <input class="ghost w-s" data-filter="maxDays" inputmode="numeric" value="${ui.maxDays}" placeholder="any" aria-label="Maximum days"></label>
        </div>
        ${list.length ? html`<div class="polaroids">${list.map((p) => {
          const t = thumbUrl(p.coverId);
          return html`<a class="polaroid" href="#/place/${p.id}" style="--rot:${(p.id.charCodeAt(0) % 5) - 2}deg">
            <span class="polaroid-photo" style="${t ? `background-image:url('${t}')` : ''}">${t ? '' : icon('map-pin')}</span>
            <span class="hand">${p.emoji ? `${p.emoji} ` : ''}${p.name}</span>
            <span class="muted tiny"><i class="dot" style="background:${STATUS_COLOURS[p.status || 'wishlist']}"></i>${STATUSES.find(([v]) => v === (p.status || 'wishlist'))[1]}${p.idealDays ? ` · ${p.idealDays} d` : ''}${p.budget ? ` · ${fmtMoney(p.budget, { whole: true })}` : ''}</span>
          </a>`;
        })}</div>` : empty(store.list('places').length ? 'No place matches these filters.' : 'Search above or click the map to add the first place.', null)}
      </div>
    </div>`;
  return panelShell({ title: 'Places to visit', sub: `${store.list('places').length} places`, body, wide: true });
}

export function placePanel(ctx, id, query = {}) {
  const p = store.get('places', id);
  if (!p || p.deletedAt) return panelShell({ title: 'Place', body: empty('This place was deleted.', 'All places', 'nav', 'places') });
  if (query.go && ui.go.forId !== p.id) ui.go = { length: p.idealDays || 4, months: 6, forId: p.id, results: findWindows(p, p.idealDays || 4, 6) };
  if (ui.go.forId !== p.id) ui.go = { length: p.idealDays || 4, months: 6, forId: p.id, results: null };
  const cover = p.coverId ? fullUrl(p.coverId) : '';
  const trips = store.list('events').filter((e) => e.placeId === p.id).sort((a, b) => a.start.localeCompare(b.start));
  const gallery = imagesOf('place', p.id).filter((i) => i.id !== p.coverId);
  // 2.0 Phase 4 (TRIP-1): the same page as a goal: the picture, then Overview · Route · Food ·
  // Requirements (the old "to pack / to book" items, now with a kind, a due date and a link) ·
  // Links & chats · Pictures · Notes. Empty parts wait behind "+ Add…".
  const overview = html`
    <div class="form-grid">
      <label>City ${field('places', p, 'city')}</label>
      <label>Country ${field('places', p, 'country')}</label>
      <label>Status ${select('places', p, 'status', STATUSES)}</label>
      <label>Priority ${select('places', p, 'priority', [['low', 'Low'], ['normal', 'Normal'], ['high', 'High']])}</label>
      <label>Ideal length (days) ${field('places', p, 'idealDays', { type: 'number' })}</label>
      <label>Budget (€) ${field('places', p, 'budget', { type: 'money', placeholder: 'whole trip' })}</label>
    </div>
    <section class="block"><h4>Best months</h4><div class="months" role="group" aria-label="Best months">${MONTH_SHORT.map((m, i) => html`<button type="button" class="chip ${(p.bestMonths || []).includes(i + 1) ? 'on' : ''}" aria-pressed="${(p.bestMonths || []).includes(i + 1)}" data-act="place-month" data-id="${p.id}" data-value="${i + 1}">${m}</button>`)}</div></section>
    <section class="block go-block" id="when"><h4>When could I go?</h4>
      <div class="go-form">
        <label>For <input class="input w-s" type="number" min="1" max="60" data-go-length value="${ui.go.length || p.idealDays || 4}" aria-label="Trip length in days"> days</label>
        <label>in the next <select class="input" data-go-months aria-label="Horizon">${[3, 6, 12].map((n) => html`<option value="${n}" ${ui.go.months === n ? raw('selected') : ''}>${n} months</option>`)}</select></label>
        <button type="button" class="btn btn-primary" data-act="go-find" data-id="${p.id}">${icon('search')} Find free dates</button>
      </div>
      ${ui.go.results ? (ui.go.results.length ? html`<ol class="windows">${ui.go.results.map((w) => html`<li>
          <span class="grow"><b>${fmtDay(w.start)} – ${fmtDay(w.end)}</b> <span class="muted small">${w.reasons.join(' · ') || 'free'}</span></span>
          <button type="button" class="btn small" data-act="go-book" data-id="${p.id}" data-start="${w.start}" data-end="${w.end}">${icon('calendar')} Plan this trip</button></li>`)}</ol>`
        : html`<p class="muted small">No free stretch that long. Try fewer days or a longer horizon.</p>`) : html`<p class="muted small">Atlas looks at your events, other trips and exam weeks, and puts the best months first.</p>`}
      ${trips.length ? html`<h5>Trips</h5><ul class="linked">${trips.map((t) => html`<li><a href="#/calendar/${t.start}">${icon('calendar')} ${fmtDate(t.start)} – ${fmtDate(t.end || t.start)}</a></li>`)}</ul>` : ''}
    </section>
    ${p.status === 'visited' ? html`<section class="block"><h4>Visited</h4><div class="form-grid">
      <label>On ${field('places', p, 'visitedOn', { type: 'date' })}</label>
      <div class="stars" role="group" aria-label="Rating">${[1, 2, 3, 4, 5].map((n) => html`<button type="button" class="star ${(p.rating || 0) >= n ? 'on' : ''}" data-act="place-rate" data-id="${p.id}" data-value="${n}" aria-label="${n} star${n > 1 ? 's' : ''}">★</button>`)}</div></div></section>` : ''}
`;
  const reqs = p.needs || []; const food = p.food || [];
  const links = (p.links || []).length + (p.chats || []).length;
  const next = trips.find((t) => (t.end || t.start) >= ctx.td);
  const left = next ? daysBetween(parseYmd(ctx.td), parseYmd(next.start)) : null;
  const status = STATUSES.find(([v]) => v === p.status)?.[1] || '';
  const parts = [
    { id: 'overview', name: 'Overview', always: true, has: true, html: overview },
    { id: 'route', name: 'Route', count: (p.routes || []).length || '', has: (p.routes || []).length > 0, html: routesBlock('places', p) },
    { id: 'food', name: 'Food', count: food.length || '', has: food.length > 0, html: richListBlock('places', p, 'food', { title: 'Food', ico: 'utensils', placeholder: 'A place to eat, a dish to try, a meal to plan, food and water to carry…', kinds: [['eat', 'Place to eat'], ['dish', 'Dish to try'], ['meal', 'Meal to plan'], ['carry', 'To carry']], tools: importBtn('food', 'places', p.id) }) },
    { id: 'reqs', name: 'Requirements', count: reqs.length ? `${reqs.filter((x) => x.done).length}/${reqs.length}` : '', has: reqs.length > 0, html: richListBlock('places', p, 'needs', { title: 'Requirements', titleKey: 'needsTitle', ico: 'file-check', placeholder: 'Passport, visa, insurance, train tickets, a room, a headlamp…', kinds: [['doc', 'Document'], ['booking', 'Booking'], ['gear', 'Gear']], tools: importBtn('reqs', 'places', p.id) }) },
    { id: 'links', name: 'Links & chats', count: links || '', has: links > 0, html: html`<div class="gp-card">${linksBlock('places', p, { hint: 'Paste a link: hotel, guide, tickets…' })}</div>${chatsBlock('places', p)}` },
    { id: 'photos', name: 'Pictures', count: gallery.length || '', has: gallery.length > 0, html: galleryBlock('place', p, gallery) },
    { id: 'notes', name: 'Notes', has: !!p.notes, html: html`<section class="block gp-card"><h4>${icon('sticky-note')} Notes</h4>${textarea('places', p, 'notes', { placeholder: 'What to see, where to sleep, who to ask', rows: 5 })}</section>` },
  ];
  const body = html`
    ${coverHero({ coll: 'places', rec: p, coverAct: 'place-cover', coverLabel: 'photo', titleHtml: html`<div class="row title-row">${emojiBtn('places', p)}${field('places', p, 'name', { cls: 'title-input hero-title grow', label: 'Place' })}</div>`,
      belowHtml: html`<div class="gp-facts">
        ${next ? html`<span class="gp-fact">${icon('calendar')} ${fmtDay(next.start)}${next.end && next.end !== next.start ? ` – ${fmtDay(next.end)}` : ''}${left > 0 ? html` · <b class="num">${left}</b> days to go` : ''}</span>` : ''}
        ${status ? html`<span class="gp-fact">${status}</span>` : ''}
        ${p.budget ? html`<span class="gp-fact">${icon('wallet')} ${fmtMoney(p.budget, { whole: true })}</span>` : ''}
        ${reqs.length ? html`<span class="gp-fact">${icon('file-check')} ${reqs.filter((x) => !x.done).length} to do</span>` : ''}</div>` })}
    ${pageTabs('places', p, parts)}`;
  const actionsHtml = html`${askMenu('trip', p)}<button type="button" class="icon-btn" data-act="place-delete" data-id="${p.id}" aria-label="Delete place">${icon('trash-2')}</button>`;
  return panelShell({ title: p.name, sub: [p.city, p.country].filter(Boolean).join(', '), body, actionsHtml, wide: true });
}

/** After the panel is drawn: the big map. */
export async function mountPlacesMap(root, ctx) {
  if (ctx && root.querySelector('[data-world-map]')) mountWorld(root, ctx);
  const el = root.querySelector('[data-places-map]');
  if (!el) return;
  try {
    await drawMap(el, filtered(), {
      onPick: (p) => go('place', [p.id]),
      onMapClick: async ({ lat, lng }) => {
        const r = await reverse(lat, lng);
        addPlace({ name: r.name, city: r.city, country: r.country, lat, lng });
      },
    });
  } catch (e) {
    el.innerHTML = `<p class="muted small map-off">The map couldn't load (${e.message}). Your places are listed beside it.</p>`;
  }
}
export { parseYmd, daysBetween };
