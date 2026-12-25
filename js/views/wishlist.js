// 2.0 Phase 5b: To buy (#/wishlist), everything you want to buy, from socks to a house.
// doc.wishes = [{ id, title, price, url, coverId, category, priority (low|normal|high), why,
//   targetDate, status (want|saving|bought|dropped), goalId, pocketId, boughtAt, paid }]
// WISH-0: a picture grid (or a compact list). A name is enough; a pasted link is kept and its
// site gives a first name (Atlas never reads a shop page: browsers block it, and it would send
// your link away). "Bought" asks the price paid and moves the item to the history.
import { askMenu } from './ask.js';
import { importBtn } from './import.js';
import { html, raw, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { fmtMoney, parseAmount } from '../modules/money.js';
import { fmtDate, ymd } from '../modules/dates.js';
import { panelShell, field, select, chip, act, toast, removeWithUndo } from '../modules/ui.js';
import { addImage, pickImages, thumbUrl } from '../modules/images.js';
import { normUrl, hostOf } from '../modules/blocks.js';
import { realGoals } from '../modules/select.js';
import { nameHue } from '../modules/wikiimg.js';

export const WISH_STATUSES = [['want', 'Want'], ['saving', 'Saving'], ['bought', 'Bought'], ['dropped', 'No longer wanted']];
const PRIOS = [['high', 'High'], ['normal', 'Normal'], ['low', 'Low']];
const PRIO_N = { high: 0, normal: 1, low: 2 };
const alive = (rows) => (rows || []).filter((r) => !r.deletedAt);
const ui = { view: (() => { try { return localStorage.getItem('atlas-wish-view') || 'grid'; } catch { return 'grid'; } })(), sort: 'priority', cat: '', status: 'open', priceFor: null };

/** Pure: what you typed or pasted → { title, url, price }. "Tent 289 €", "https://shop.com/tent-2p", "Shoes | 135". */
export function parseWishInput(text) {
  const s = String(text || '').trim();
  if (!s) return null;
  const urlMatch = s.match(/https?:\/\/\S+|\b[a-z0-9-]+(\.[a-z0-9-]+)+\/\S*/i);
  const url = urlMatch ? normUrl(urlMatch[0]) : '';
  let rest = urlMatch ? (s.slice(0, urlMatch.index) + s.slice(urlMatch.index + urlMatch[0].length)).trim() : s;
  let price = null;
  const pm = rest.match(/(?:€\s*)?(\d[\d.,]*)\s*(?:€|eur\b)|€\s*(\d[\d.,]*)|\|\s*(\d[\d.,]*)\s*$/i);
  if (pm) { price = parseAmount(pm[1] || pm[2] || pm[3]); rest = (rest.slice(0, pm.index) + rest.slice(pm.index + pm[0].length)).replace(/\s*\|\s*$/, '').trim(); }
  let title = rest.replace(/\s+/g, ' ').trim();
  if (!title && url) {
    // A first name from the link: the last part of its path, else the site.
    try {
      const u = new URL(url);
      const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '').replace(/\.[a-z]{2,5}$/i, '').replace(/[-_+]+/g, ' ').replace(/\b\d{5,}\b/g, '').trim();
      title = last && /[a-z]/i.test(last) ? last.charAt(0).toUpperCase() + last.slice(1) : hostOf(url);
    } catch { title = hostOf(url); }
  }
  return { title: title || 'Something to buy', url, price };
}
/** Pure: totals of the open items (want + saving), per category and overall. */
export function wishTotals(wishes) {
  const open = alive(wishes).filter((w) => w.status !== 'bought' && w.status !== 'dropped');
  const byCat = {};
  for (const w of open) { const c = w.category || 'Other'; byCat[c] = (byCat[c] || 0) + (+w.price || 0); }
  const bought = alive(wishes).filter((w) => w.status === 'bought');
  return { total: open.reduce((a, w) => a + (+w.price || 0), 0), count: open.length, byCat: Object.entries(byCat).sort((a, b) => b[1] - a[1]), spent: bought.reduce((a, w) => a + (+(w.paid ?? w.price) || 0), 0) };
}
/** Pure: sorted copy. by = priority | price | category | status | date. */
export function sortWishes(list, by) {
  const s = (a, b) => (by === 'price' ? (+b.price || 0) - (+a.price || 0)
    : by === 'category' ? String(a.category || 'zz').localeCompare(String(b.category || 'zz'))
    : by === 'status' ? WISH_STATUSES.findIndex(([v]) => v === a.status) - WISH_STATUSES.findIndex(([v]) => v === b.status)
    : by === 'date' ? String(a.targetDate || '9').localeCompare(String(b.targetDate || '9'))
    : (PRIO_N[a.priority] ?? 1) - (PRIO_N[b.priority] ?? 1)) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  return list.slice().sort(s);
}

export function addWish(text, extra = {}) {
  const p = parseWishInput(text);
  if (!p) return null;
  return store.add('wishes', { title: p.title, url: p.url, price: p.price, category: '', priority: 'normal', why: '', targetDate: '', status: 'want', goalId: '', pocketId: '', coverId: null, ...extra });
}
act('form-wish-add', (f, v, input) => {
  const w = addWish(v);
  if (!w) return;
  input.value = '';
  toast(`Added to To buy: ${w.title}`, { undo: () => store.purge('wishes', w.id) });
});
act('wish-view', (el) => { ui.view = el.dataset.value; try { localStorage.setItem('atlas-wish-view', ui.view); } catch { /* private */ } });
act('wish-sort', (el) => { ui.sort = el.value; });
act('wish-cat', (el) => { ui.cat = ui.cat === el.dataset.value ? '' : el.dataset.value; });
act('wish-status-filter', (el) => { ui.status = el.dataset.value; });
act('wish-pic', async (el) => {
  const [file] = await pickImages();
  if (!file) return;
  try { const img = await addImage(file, 'wish', el.dataset.id, { role: 'cover' }); store.update('wishes', el.dataset.id, { coverId: img.id }); } catch (e) { toast(e.message); }
});
act('wish-bought', (el) => { ui.priceFor = el.dataset.id; });
act('form-wish-paid', (f) => {
  const id = f.dataset.id;
  const w = store.get('wishes', id);
  const raw = f.querySelector('[name="paid"]').value;
  const paid = raw.trim() ? parseAmount(raw) : (+w.price || null);
  const before = { status: w.status, boughtAt: w.boughtAt || null, paid: w.paid ?? null };
  store.update('wishes', id, { status: 'bought', boughtAt: ymd(new Date()), paid });
  ui.priceFor = null;
  toast(`Bought: ${w.title}. It moved to the history.`, { undo: () => store.update('wishes', id, before) });
});
act('wish-unbuy', (el) => store.update('wishes', el.dataset.id, { status: 'want', boughtAt: null }));
act('wish-delete', (el) => removeWithUndo('wishes', el.dataset.id, 'Removed from To buy'));

function pic(w, cls = '') {
  const t = thumbUrl(w.coverId);
  return html`<span class="wish-pic ${cls} ${t ? '' : 'empty'}" style="--gh:${nameHue(w.title || 'x')};${t ? `background-image:url('${t}')` : ''}">${t ? '' : html`<span class="wp-name">${w.title}</span>`}</span>`;
}
function editRow(w, goals) {
  return html`<div class="wish-edit form-grid">
    <label>Name ${field('wishes', w, 'title', { label: 'Name' })}</label>
    <label>Price ${field('wishes', w, 'price', { type: 'money', placeholder: '€' })}</label>
    <label>Link ${field('wishes', w, 'url', { placeholder: 'https://…', label: 'Link' })}</label>
    <label>Category ${field('wishes', w, 'category', { placeholder: 'Gear, home, clothes…', label: 'Category' })}</label>
    <label>Priority ${select('wishes', w, 'priority', PRIOS)}</label>
    <label>Status ${select('wishes', w, 'status', WISH_STATUSES)}</label>
    <label>By ${field('wishes', w, 'targetDate', { type: 'date', label: 'Target date' })}</label>
    <label>Goal ${select('wishes', w, 'goalId', [['', '—'], ...goals.map((g) => [g.id, g.title])])}</label>
    <label class="full">Why I want it ${field('wishes', w, 'why', { placeholder: 'Why it would make life better', label: 'Why' })}</label>
  </div>`;
}
function buyForm(w) {
  return html`<form class="add-row wish-paid" data-form="wish-paid" data-id="${w.id}"><input class="input" name="paid" data-type="money" inputmode="decimal" placeholder="Price paid (${w.price ? fmtMoney(w.price) : '€'})" aria-label="Price paid"><button class="btn btn-primary" type="submit">${icon('check')} Bought</button></form>`;
}

export function wishlistPanel(ctx, params = []) {
  const all = alive(ctx.doc.wishes);
  const open = all.filter((w) => w.status !== 'bought' && w.status !== 'dropped');
  const t = wishTotals(all);
  const cats = [...new Set(all.map((w) => w.category).filter(Boolean))].sort();
  const goals = realGoals(ctx.doc);
  let list = ui.status === 'open' ? open : all.filter((w) => w.status === ui.status);
  if (ui.cat) list = list.filter((w) => (w.category || '') === ui.cat);
  list = sortWishes(list, ui.sort);
  const openId = params[0] || null;
  const card = (w) => html`<article class="wish-card ${openId === w.id ? 'is-open' : ''}" data-id="${w.id}">
    <a class="wish-hit" href="#/wishlist/${openId === w.id ? '' : w.id}" aria-label="${w.title}">${pic(w)}</a>
    <div class="wish-txt"><b class="wish-title">${w.title}</b>
      <span class="row small"><span class="num grow">${w.price ? fmtMoney(w.price, { whole: +w.price >= 100 }) : html`<span class="muted">no price</span>`}</span>
        <span class="tag">${WISH_STATUSES.find(([v]) => v === w.status)?.[1] || 'Want'}</span>${w.priority === 'high' ? html`<span class="prio" title="High priority">!</span>` : ''}</span>
      ${w.status === 'bought' ? html`<span class="muted tiny">Bought ${w.boughtAt ? fmtDate(w.boughtAt) : ''}${w.paid != null ? ` · ${fmtMoney(w.paid)}` : ''}</span>` : ''}</div>
  </article>`;
  const row = (w) => html`<tr class="${openId === w.id ? 'is-open' : ''}"><td><a href="#/wishlist/${w.id}">${w.title}</a></td><td class="num">${w.price ? fmtMoney(w.price) : '—'}</td><td>${w.category || ''}</td><td>${PRIOS.find(([v]) => v === w.priority)?.[1] || 'Normal'}</td><td><span class="tag">${WISH_STATUSES.find(([v]) => v === w.status)?.[1] || 'Want'}</span></td><td>${w.targetDate ? fmtDate(w.targetDate) : ''}</td></tr>`;
  const openRec = openId ? all.find((w) => w.id === openId) : null;
  const detail = openRec ? html`<section class="block wish-detail" data-key="wish-${openRec.id}">
      <div class="wd-top">${pic(openRec, 'big')}<div class="grow">
        <div class="row"><button type="button" class="btn small" data-act="wish-pic" data-id="${openRec.id}">${icon('image')} ${openRec.coverId ? 'Change picture' : 'Add a picture'}</button>
          ${normUrl(openRec.url) ? html`<a class="btn small" href="${normUrl(openRec.url)}" target="_blank" rel="noopener noreferrer">${icon('external-link')} ${hostOf(openRec.url)}</a>` : ''}
          ${openRec.status === 'bought' ? html`<button type="button" class="btn small" data-act="wish-unbuy" data-id="${openRec.id}">Not bought after all</button>` : ui.priceFor === openRec.id ? '' : html`<button type="button" class="btn small btn-primary" data-act="wish-bought" data-id="${openRec.id}">${icon('check')} Bought</button>`}
          <button type="button" class="icon-btn small" data-act="wish-delete" data-id="${openRec.id}" aria-label="Remove">${icon('trash-2')}</button></div>
        ${ui.priceFor === openRec.id ? buyForm(openRec) : ''}
        ${editRow(openRec, goals)}</div></div></section>` : '';
  const body = html`
    <form class="add-row wish-add" data-form="wish-add"><input class="input" name="q" placeholder="A name, or paste a link: “Tent for two 289 €”" aria-label="Something to buy" autocomplete="off"><button class="btn btn-primary" type="submit">${icon('plus')} Add</button>${importBtn('wishes')}</form>
    <p class="muted tiny">Atlas keeps the link but doesn't read the shop's page (browsers don't allow it): type the price yourself.</p>
    <div class="wish-sum"><span><b class="num big-num">${fmtMoney(t.total, { whole: true })}</b> <span class="muted small">wanted · ${t.count} item${t.count === 1 ? '' : 's'}</span></span>
      ${t.byCat.map(([c, v]) => html`<button type="button" class="chip ${ui.cat === c ? 'on' : ''}" data-act="wish-cat" data-value="${c === 'Other' ? '' : c}">${c} <b class="num">${fmtMoney(v, { whole: true })}</b></button>`)}
      ${t.spent ? html`<span class="muted small">· ${fmtMoney(t.spent, { whole: true })} bought so far</span>` : ''}</div>
    <div class="row-between wish-bar"><div class="chips">${[['open', 'Wanted'], ['bought', 'History'], ['dropped', 'No longer wanted']].map(([v, l]) => chip(l, { on: ui.status === v, act: 'wish-status-filter', value: v }))}
        ${cats.length ? cats.map((c) => chip(c, { on: ui.cat === c, act: 'wish-cat', value: c })) : ''}</div>
      <div class="row"><select class="input small-sel" data-act="wish-sort" aria-label="Sort by">${[['priority', 'Priority'], ['price', 'Price'], ['category', 'Category'], ['status', 'Status'], ['date', 'Target date']].map(([v, l]) => html`<option value="${v}" ${ui.sort === v ? raw('selected') : ''}>Sort: ${l}</option>`)}</select>
        <div class="seg">${[['grid', 'layout-grid', 'Pictures'], ['list', 'list', 'List']].map(([v, ic, l]) => html`<button type="button" class="btn small ${ui.view === v ? 'on' : ''}" aria-pressed="${ui.view === v}" data-act="wish-view" data-value="${v}">${icon(ic)} ${l}</button>`)}</div></div></div>
    ${detail}
    ${list.length ? (ui.view === 'list' ? html`<table class="wish-table"><thead><tr><th>Item</th><th>Price</th><th>Category</th><th>Priority</th><th>Status</th><th>By</th></tr></thead><tbody>${list.map(row)}</tbody></table>`
      : html`<div class="wish-grid">${list.map(card)}</div>`) : html`<p class="muted">${ui.status === 'open' ? 'Nothing on your list. Add the first thing above.' : 'Nothing here yet.'}</p>`}`;
  return panelShell({ actionsHtml: askMenu('wishes', openRec || {}), title: 'To buy', sub: `${t.count} wanted · ${fmtMoney(t.total, { whole: true })}`, body, wide: true });
}

/** The board card (hidden at first: add it in Edit layout). */
export const WISHES_PIN = {
  id: 'wishes', title: 'To buy', icon: 'shopping-bag', href: '#/wishlist',
  body(ctx) {
    const t = wishTotals(ctx.doc.wishes);
    const top = sortWishes(alive(ctx.doc.wishes).filter((w) => w.status === 'want' || w.status === 'saving' || !w.status), 'priority').slice(0, 4);
    if (!top.length) return html`<form class="quick-add" data-form="wish-add"><input name="q" class="ghost" placeholder="Something to buy…" aria-label="Something to buy" autocomplete="off"></form><p class="muted small">Your list of things to buy, from socks to a house.</p>`;
    return html`<p class="small"><b class="num big-num">${fmtMoney(t.total, { whole: true })}</b> <span class="muted">wanted · ${t.count}</span></p>
      <div class="wish-mini">${top.map((w) => html`<a href="#/wishlist/${w.id}" title="${w.title}">${pic(w, 'mini')}<span class="tiny">${w.title}</span></a>`)}</div>`;
  },
};
