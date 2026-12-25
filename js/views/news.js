// News panel: headlines by topic, each opens the article in a new tab.
import { html, icon } from '../modules/dom.js';
import { panelShell, act } from '../modules/ui.js';
import { TOPICS, news, newsLoading, refreshNews, newsTop, DEFAULT_TOPICS, sharpImage, forYou, withoutHidden } from '../modules/news.js';
import { askMenu } from './ask.js';
import * as store from '../modules/store.js';
import { ago } from '../modules/sources.js';

const ui = { topic: 'all', choose: false, interests: false };
const interests = () => store.getDoc().settings.newsInterests || [];
const LEVELS = [['more', 'A lot'], ['less', 'A little'], ['hide', 'Hide']];
act('news-interests', () => { ui.interests = !ui.interests; });
act('form-news-interest', (f, v, input) => {
  const term = v.replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!term) return;
  const level = f.querySelector('[name="level"]').value;
  const list = interests().filter((x) => x.term.toLowerCase() !== term.toLowerCase());
  store.setSettings({ newsInterests: [...list, { term, level }] });
  input.value = '';
});
act('news-interest-level', (el) => store.setSettings({ newsInterests: interests().map((x, i) => (i === +el.dataset.i ? { ...x, level: el.value } : x)) }));
act('news-interest-remove', (el) => store.setSettings({ newsInterests: interests().filter((_, i) => i !== +el.dataset.i) }));
// Sharp pictures: the larger copy of each one (sharpImage); one that fails to load goes back to
// the feed's own picture for the rest of the visit.
const failed = new Set();
const pic = (url) => { const big = sharpImage(url); return big && !failed.has(big) ? big : url; };
const img = (url, cls) => html`<img class="${cls}" src="${pic(url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
if (typeof document !== 'undefined') {
  document.addEventListener('error', (e) => {
    const t = e.target;
    if (!(t instanceof HTMLImageElement) || !/news-(lead-)?img/.test(t.className)) return;
    const src = t.getAttribute('src');
    if (failed.has(src)) return;
    failed.add(src);
    document.dispatchEvent(new CustomEvent('atlas:redraw'));
  }, true);
}
const chosen = () => store.getDoc().settings.newsTopics || DEFAULT_TOPICS;
act('news-topic', (el) => { ui.topic = el.dataset.value; });
act('news-refresh', () => refreshNews(true, chosen()));
act('news-choose', () => { ui.choose = !ui.choose; });
act('news-toggle-topic', (el) => {
  const set = new Set(chosen());
  if (set.has(el.dataset.value)) set.delete(el.dataset.value); else set.add(el.dataset.value);
  if (!set.size) return;
  const list = TOPICS.map((t) => t.id).filter((id) => set.has(id));
  store.setSettings({ newsTopics: list });
  refreshNews(true, list);
});

export function newsRow(it, { big = false } = {}) {
  if (it.why) return newsRowWhy(it, big);
  const t = TOPICS.find((x) => x.id === it.topic);
  return html`<li><a class="news-row ${big ? 'big' : ''}" href="${it.link}" target="_blank" rel="noopener noreferrer">
    ${it.image ? img(it.image, 'news-img') : html`<span class="news-img none">${icon(t ? t.icon : 'newspaper')}</span>`}
    <span class="news-txt"><b>${it.title}</b>
      ${big && it.text ? html`<span class="news-sum">${it.text}</span>` : ''}
      <span class="muted tiny">${it.source}${t ? ` · ${t.name}` : ''}${it.date ? ` · ${ago(it.date)}` : ''}</span></span>
  </a></li>`;
}

function newsRowWhy(it, big) {
  const t = TOPICS.find((x) => x.id === it.topic);
  return html`<li><a class="news-row ${big ? 'big' : ''}" href="${it.link}" target="_blank" rel="noopener noreferrer">
    ${it.image ? img(it.image, 'news-img') : html`<span class="news-img none">${icon(t ? t.icon : 'newspaper')}</span>`}
    <span class="news-txt"><b>${it.title}</b>${big && it.text ? html`<span class="news-sum">${it.text}</span>` : ''}
      <span class="tiny news-why">Because: ${it.why.join(', ')}</span>
      <span class="muted tiny">${it.source}${it.date ? ` · ${ago(it.date)}` : ''}</span></span></a></li>`;
}
function interestsEditor() {
  const list = interests();
  return html`<section class="block news-int"><h4>${icon('sparkles')} My interests</h4>
    <p class="muted small">Words or subjects, each followed a lot, a little, or hidden. Stories are picked from the feeds you already have; “Because” says why. Sport stays out unless you add it.</p>
    ${list.length ? html`<ul class="int-list">${list.map((x, i) => html`<li><span class="grow">${x.term}</span><select class="input small-sel" data-act="news-interest-level" data-i="${i}" aria-label="Level for ${x.term}">${LEVELS.map(([v, l]) => html`<option value="${v}" ${x.level === v ? 'selected' : ''}>${l}</option>`)}</select>
      <button type="button" class="icon-btn small" data-act="news-interest-remove" data-i="${i}" aria-label="Remove ${x.term}">${icon('x')}</button></li>`)}</ul>` : ''}
    <form class="add-row" data-form="news-interest"><input class="input" name="q" placeholder="Climate, the Netherlands, AI, housing…" aria-label="A word or subject"><select class="input small-sel" name="level" aria-label="Level">${LEVELS.map(([v, l]) => html`<option value="${v}">${l}</option>`)}</select><button class="btn" type="submit">${icon('plus')} Add</button></form>
    <div class="row">${askMenu('news', {}, { label: 'Ask Claude for my interests' })}</div></section>`;
}
export function newsPanel() {
  const n = news();
  const mine = chosen();
  if (ui.topic !== 'all' && !mine.includes(ui.topic)) ui.topic = 'all';
  const all = withoutHidden(n.items || [], interests());
  const mineFor = ui.topic === 'all' ? forYou(n.items || [], interests(), { max: 12 }) : [];
  const items = ui.topic === 'all' ? newsTop(all, { max: 40, hours: 48, topics: mine }) : newsTop((n.items || []).filter((it) => it.topic === ui.topic), { max: 40, hours: 72, topics: [ui.topic] });
  const tabs = [{ id: 'all', name: 'Most important', icon: 'flame' }, ...TOPICS.filter((t) => mine.includes(t.id))];
  const body = html`<div class="tabs" role="tablist">${tabs.map((t) => html`<button type="button" role="tab" class="tab-btn ${ui.topic === t.id ? 'on' : ''}" aria-selected="${ui.topic === t.id}" data-act="news-topic" data-value="${t.id}">${icon(t.icon)} ${t.name}</button>`)}</div>
    <div class="row news-choose-row"><button type="button" class="btn small" data-act="news-choose" aria-expanded="${ui.choose}">${icon('settings')} ${ui.choose ? 'Done' : 'Choose topics'}</button>
      <button type="button" class="btn small" data-act="news-interests" aria-expanded="${ui.interests}">${icon('sparkles')} My interests${interests().length ? ` · ${interests().length}` : ''}</button></div>
    ${ui.interests ? interestsEditor() : ''}
    ${mineFor.length ? html`<section class="news-for"><h3 class="news-h">For you</h3><ul class="news-list">${mineFor.map((it) => newsRow(it, { big: true }))}</ul></section><h3 class="news-h">Top stories</h3>` : ''}
    ${ui.choose ? html`<div class="chips news-topics" role="group" aria-label="Topics">${TOPICS.map((t) => html`<button type="button" class="chip ${mine.includes(t.id) ? 'on' : ''}" aria-pressed="${mine.includes(t.id)}" data-act="news-toggle-topic" data-value="${t.id}">${icon(t.icon)} ${t.name}</button>`)}<p class="muted tiny">No sport, ever. The card on the board shows top stories, Europe and the world.</p></div>` : ''}
    ${n.error && !items.length ? html`<p class="warn">${n.error}</p>` : ''}
    ${items.length ? html`<ul class="news-list">${items.slice(0, 40).map((it) => newsRow(it, { big: true }))}</ul>`
      : html`<p class="muted">${newsLoading() ? 'Loading the news…' : 'No headlines yet.'}</p>`}
    <p class="muted tiny">BBC News, The Guardian, DW, France 24, Le Monde, NL Times, DutchNews, Brussels Times and RTL Today, read through rss2json.com (only the feed's address is sent). ${n.at ? `Updated ${ago(new Date(n.at).toISOString())}.` : ''}</p>`;
  const actionsHtml = html`${askMenu('news')}<button type="button" class="icon-btn" data-act="news-refresh" aria-label="Refresh the news" title="Refresh">${icon('refresh-cw')}</button>`;
  return panelShell({ title: 'News', sub: 'Europe, France, Benelux, UK, US, China and the world · no sport', body, actionsHtml });
}

/** The board's card: tap its button to change the kind of news (and fetch it fresh). Stories with
 * a picture come first; every row shows a little of its text; a story without a picture gets a
 * coloured tile with its topic's icon, so there's always an image. */
const CARD_KEY = 'atlas-news-card';
const cardTopics = () => [{ id: 'main', name: 'Top stories', icon: 'flame' }, ...TOPICS.filter((t) => chosen().includes(t.id) && t.id !== 'top')];
export const cardTopic = () => { const all = cardTopics(); const id = (typeof localStorage !== 'undefined' && localStorage.getItem(CARD_KEY)) || 'main'; return all.find((t) => t.id === id) || all[0]; };
act('news-card-next', () => {
  const all = cardTopics(); const i = all.findIndex((t) => t.id === cardTopic().id);
  try { localStorage.setItem(CARD_KEY, all[(i + 1) % all.length].id); } catch { /* private mode */ }
  refreshNews(true, chosen());
});
const HUES = ['#5B6CE0', '#0C8599', '#D9480F', '#7048E8', '#2F9E44', '#C2255C', '#1971C2', '#E67700'];
function noImg(it, cls) {
  const i = Math.max(0, TOPICS.findIndex((x) => x.id === it.topic));
  const t = TOPICS[i];
  return html`<span class="${cls} none" style="--nh:${HUES[i % HUES.length]}">${icon(t ? t.icon : 'newspaper')}</span>`;
}
export function newsCard() {
  const n = news();
  const tp = cardTopic();
  const pool = tp.id === 'main' ? newsTop(n.items || [], { max: 14 }) : newsTop((n.items || []).filter((it) => it.topic === tp.id), { max: 14, hours: 72, topics: [tp.id] });
  // Pictures first, keeping the editors' order within each group.
  const top = [...pool.filter((it) => it.image), ...pool.filter((it) => !it.image)].slice(0, 7);
  const head = html`<button type="button" class="news-switch" data-act="news-card-next" title="Show another kind of news">${icon(tp.icon)} ${tp.name} ${icon('refresh-cw')}</button>`;
  if (!top.length) return html`<div class="news-wrap">${head}<p class="muted small">${n.error || (newsLoading() ? 'Loading the news…' : 'No headlines for this one yet.')}</p></div>`;
  const [lead, ...rest] = top;
  return html`<div class="news-wrap">${head}<div class="news-card">
    <a class="news-lead" href="${lead.link}" target="_blank" rel="noopener noreferrer">
      ${lead.image ? img(lead.image, 'news-lead-img') : noImg(lead, 'news-lead-img')}
      <span class="news-lead-txt"><span class="lbl">${lead.source}</span>
        <b>${lead.title}</b>${lead.text ? html`<span class="news-sum">${lead.text}</span>` : ''}
        <span class="muted tiny">${lead.date ? ago(lead.date) : ''}</span></span>
    </a>
    <ul class="news-list news-rest">${rest.map((it) => html`<li><a class="news-row" href="${it.link}" target="_blank" rel="noopener noreferrer">
      ${it.image ? img(it.image, 'news-img') : noImg(it, 'news-img')}
      <span class="news-txt"><b>${it.title}</b>${it.text ? html`<span class="news-sum">${it.text}</span>` : ''}<span class="muted tiny">${it.source}${it.date ? ` · ${ago(it.date)}` : ''}</span></span>
    </a></li>`)}</ul>
  </div></div>`;
}
