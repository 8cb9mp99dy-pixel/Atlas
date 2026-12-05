// News panel: headlines by topic, each opens the article in a new tab.
import { html, icon } from '../modules/dom.js';
import { panelShell, act } from '../modules/ui.js';
import { TOPICS, news, newsLoading, refreshNews } from '../modules/news.js';
import { ago } from '../modules/sources.js';

const ui = { topic: 'all' };
act('news-topic', (el) => { ui.topic = el.dataset.value; });
act('news-refresh', () => refreshNews(true));

export function newsRow(it, { big = false } = {}) {
  const t = TOPICS.find((x) => x.id === it.topic);
  return html`<li><a class="news-row ${big ? 'big' : ''}" href="${it.link}" target="_blank" rel="noopener noreferrer">
    ${it.image ? html`<img class="news-img" src="${it.image}" alt="" loading="lazy" referrerpolicy="no-referrer">` : html`<span class="news-img none">${icon(t ? t.icon : 'newspaper')}</span>`}
    <span class="news-txt"><b>${it.title}</b>
      ${big && it.text ? html`<span class="news-sum">${it.text}</span>` : ''}
      <span class="muted tiny">${t ? t.name : it.source} · ${it.date ? ago(it.date) : ''}</span></span>
  </a></li>`;
}

export function newsPanel() {
  const n = news();
  const items = (n.items || []).filter((it) => ui.topic === 'all' || it.topic === ui.topic);
  const tabs = [{ id: 'all', name: 'All', icon: 'newspaper' }, ...TOPICS];
  const body = html`<div class="tabs" role="tablist">${tabs.map((t) => html`<button type="button" role="tab" class="tab-btn ${ui.topic === t.id ? 'on' : ''}" aria-selected="${ui.topic === t.id}" data-act="news-topic" data-value="${t.id}">${icon(t.icon)} ${t.name}</button>`)}</div>
    ${n.error && !items.length ? html`<p class="warn">${n.error}</p>` : ''}
    ${items.length ? html`<ul class="news-list">${items.slice(0, 40).map((it) => newsRow(it, { big: true }))}</ul>`
      : html`<p class="muted">${newsLoading() ? 'Loading the news…' : 'No headlines yet.'}</p>`}
    <p class="muted tiny">BBC News feeds, read through rss2json.com (only the feed's address is sent). ${n.at ? `Updated ${ago(new Date(n.at).toISOString())}.` : ''}</p>`;
  const actionsHtml = html`<button type="button" class="icon-btn" data-act="news-refresh" aria-label="Refresh the news" title="Refresh">${icon('refresh-cw')}</button>`;
  return panelShell({ title: 'News', sub: 'World, Europe, business and tech', body, actionsHtml });
}
