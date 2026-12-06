// News panel: headlines by topic, each opens the article in a new tab.
import { html, icon } from '../modules/dom.js';
import { panelShell, act } from '../modules/ui.js';
import { TOPICS, news, newsLoading, refreshNews, newsTop } from '../modules/news.js';
import { ago } from '../modules/sources.js';

const ui = { topic: 'all' };
const ALL = TOPICS.map((t) => t.id);
act('news-topic', (el) => { ui.topic = el.dataset.value; });
act('news-refresh', () => refreshNews(true));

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
  const items = ui.topic === 'all' ? newsTop(n.items || [], { max: 40, hours: 48, topics: ALL }) : (n.items || []).filter((it) => it.topic === ui.topic);
  const tabs = [{ id: 'all', name: 'Most important', icon: 'flame' }, ...TOPICS];
  const body = html`<div class="tabs" role="tablist">${tabs.map((t) => html`<button type="button" role="tab" class="tab-btn ${ui.topic === t.id ? 'on' : ''}" aria-selected="${ui.topic === t.id}" data-act="news-topic" data-value="${t.id}">${icon(t.icon)} ${t.name}</button>`)}</div>
    ${n.error && !items.length ? html`<p class="warn">${n.error}</p>` : ''}
    ${items.length ? html`<ul class="news-list">${items.slice(0, 40).map((it) => newsRow(it, { big: true }))}</ul>`
      : html`<p class="muted">${newsLoading() ? 'Loading the news…' : 'No headlines yet.'}</p>`}
    <p class="muted tiny">BBC News, The Guardian and DW feeds, read through rss2json.com (only the feed's address is sent). ${n.at ? `Updated ${ago(new Date(n.at).toISOString())}.` : ''}</p>`;
  const actionsHtml = html`<button type="button" class="icon-btn" data-act="news-refresh" aria-label="Refresh the news" title="Refresh">${icon('refresh-cw')}</button>`;
  return panelShell({ title: 'News', sub: 'Europe and the world, what matters most first', body, actionsHtml });
}

/** The board's card: the biggest story with its text, then the next ones. */
export function newsCard() {
  const n = news();
  const top = newsTop(n.items || []);
  if (!top.length) return html`<p class="muted small">${n.error || 'Loading the news…'}</p>`;
  const [lead, ...rest] = top;
  return html`<div class="news-wrap"><div class="news-card">
    <a class="news-lead" href="${lead.link}" target="_blank" rel="noopener noreferrer">
      ${lead.image ? html`<img class="news-lead-img" src="${lead.image}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
      <span class="news-lead-txt"><span class="lbl">${icon('flame')} Top story · ${lead.source}</span>
        <b>${lead.title}</b>${lead.text ? html`<span class="news-sum">${lead.text}</span>` : ''}
        <span class="muted tiny">${lead.date ? ago(lead.date) : ''}</span></span>
    </a>
    <ul class="news-list news-rest">${rest.map((it) => newsRow(it, { big: true }))}</ul>
  </div></div>`;
}
