// News panel: headlines by topic, each opens the article in a new tab.
import { html, icon } from '../modules/dom.js';
import { panelShell, act } from '../modules/ui.js';
import { TOPICS, news, newsLoading, refreshNews, newsTop, DEFAULT_TOPICS } from '../modules/news.js';
import * as store from '../modules/store.js';
import { ago } from '../modules/sources.js';

const ui = { topic: 'all', choose: false };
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
  const t = TOPICS.find((x) => x.id === it.topic);
  return html`<li><a class="news-row ${big ? 'big' : ''}" href="${it.link}" target="_blank" rel="noopener noreferrer">
    ${it.image ? html`<img class="news-img" src="${it.image}" alt="" loading="lazy" referrerpolicy="no-referrer">` : html`<span class="news-img none">${icon(t ? t.icon : 'newspaper')}</span>`}
    <span class="news-txt"><b>${it.title}</b>
      ${big && it.text ? html`<span class="news-sum">${it.text}</span>` : ''}
      <span class="muted tiny">${it.source}${t ? ` · ${t.name}` : ''}${it.date ? ` · ${ago(it.date)}` : ''}</span></span>
  </a></li>`;
}

export function newsPanel() {
  const n = news();
  const mine = chosen();
  if (ui.topic !== 'all' && !mine.includes(ui.topic)) ui.topic = 'all';
  const items = ui.topic === 'all' ? newsTop(n.items || [], { max: 40, hours: 48, topics: mine }) : newsTop((n.items || []).filter((it) => it.topic === ui.topic), { max: 40, hours: 72, topics: [ui.topic] });
  const tabs = [{ id: 'all', name: 'Most important', icon: 'flame' }, ...TOPICS.filter((t) => mine.includes(t.id))];
  const body = html`<div class="tabs" role="tablist">${tabs.map((t) => html`<button type="button" role="tab" class="tab-btn ${ui.topic === t.id ? 'on' : ''}" aria-selected="${ui.topic === t.id}" data-act="news-topic" data-value="${t.id}">${icon(t.icon)} ${t.name}</button>`)}</div>
    <div class="row news-choose-row"><button type="button" class="btn small" data-act="news-choose" aria-expanded="${ui.choose}">${icon('settings')} ${ui.choose ? 'Done' : 'Choose topics'}</button></div>
    ${ui.choose ? html`<div class="chips news-topics" role="group" aria-label="Topics">${TOPICS.map((t) => html`<button type="button" class="chip ${mine.includes(t.id) ? 'on' : ''}" aria-pressed="${mine.includes(t.id)}" data-act="news-toggle-topic" data-value="${t.id}">${icon(t.icon)} ${t.name}</button>`)}<p class="muted tiny">No sport, ever. The card on the board shows top stories, Europe and the world.</p></div>` : ''}
    ${n.error && !items.length ? html`<p class="warn">${n.error}</p>` : ''}
    ${items.length ? html`<ul class="news-list">${items.slice(0, 40).map((it) => newsRow(it, { big: true }))}</ul>`
      : html`<p class="muted">${newsLoading() ? 'Loading the news…' : 'No headlines yet.'}</p>`}
    <p class="muted tiny">BBC News, The Guardian, DW, France 24, Le Monde, NL Times, DutchNews, Brussels Times and RTL Today, read through rss2json.com (only the feed's address is sent). ${n.at ? `Updated ${ago(new Date(n.at).toISOString())}.` : ''}</p>`;
  const actionsHtml = html`<button type="button" class="icon-btn" data-act="news-refresh" aria-label="Refresh the news" title="Refresh">${icon('refresh-cw')}</button>`;
  return panelShell({ title: 'News', sub: 'Europe, France, Benelux, UK, US, China and the world · no sport', body, actionsHtml });
}

/** The board's card: the biggest story with its text, then the next ones. */
export function newsCard() {
  const n = news();
  const top = newsTop(n.items || []);
  if (!top.length) return html`<p class="muted small">${n.error || 'Loading the news…'}</p>`;
  const [lead, ...rest] = top;
  return html`<div class="news-wrap"><div class="news-card">
    <a class="news-lead" href="${lead.link}" target="_blank" rel="noopener noreferrer">
      ${lead.image ? html`<img class="news-lead-img" src="${lead.image}" alt="" loading="lazy" referrerpolicy="no-referrer">` : html`<span class="news-lead-img none">${icon('newspaper')}</span>`}
      <span class="news-lead-txt"><span class="lbl">${icon('flame')} Top story · ${lead.source}</span>
        <b>${lead.title}</b>${lead.text ? html`<span class="news-sum">${lead.text}</span>` : ''}
        <span class="muted tiny">${lead.date ? ago(lead.date) : ''}</span></span>
    </a>
    <ul class="news-list news-rest">${rest.slice(0, 6).map((it) => newsRow(it))}</ul>
  </div></div>`;
}
