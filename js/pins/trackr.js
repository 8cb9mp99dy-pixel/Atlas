// 2.5 (the user's ask): more of Trackr on the Money tab, read-only like the rest (atlas-sources →
// trackrSummary: cash, pockets, goals). Every amount goes through fmtMoney, so the eye hides it.
import { html, icon } from '../modules/dom.js';
import { fmtMoney } from '../modules/money.js';
import { fmtDate } from '../modules/dates.js';
import { APPS } from '../modules/config.js';

const trackr = (ctx) => ctx.src('trackr').payload || {};
const empty = (what) => html`<p class="muted small">${what}</p>`;
const bar = (pct, color) => html`<span class="tk-bar"><i style="width:${Math.max(0, Math.min(100, pct))}%;${color ? `background:${color}` : ''}"></i></span>`;
const STATUS = { on: ['On track', 'gain'], behind: ['Behind', 'loss'], done: ['Reached', 'gain'], none: ['', ''] };

export const CASH_PIN = {
  id: 'cash', title: 'Cash', icon: 'landmark', href: APPS.trackr,
  body(ctx) {
    const c = trackr(ctx).cash;
    if (!c) return empty('Trackr sends your accounts at its next refresh.');
    return html`<p class="tk-big"><b class="num big-num">${fmtMoney(c.total, { whole: true })}</b> <span class="muted small">in ${c.accounts.length} account${c.accounts.length === 1 ? '' : 's'}</span></p>
      <ul class="tk-list">${c.accounts.map((a) => html`<li><span class="tk-ico">${icon(a.kind === 'cash' ? 'wallet' : 'landmark')}</span><span class="grow"><b>${a.name}</b>${a.pockets ? html`<span class="muted tiny">main ${fmtMoney(a.main, { whole: true })} · pockets ${fmtMoney(a.pockets, { whole: true })}</span>` : ''}</span><b class="num">${fmtMoney(a.total, { whole: true })}</b></li>`)}</ul>`;
  },
};
export const POCKETS_PIN = {
  id: 'pockets', title: 'Pockets', icon: 'piggy-bank', href: APPS.trackr,
  body(ctx) {
    const list = trackr(ctx).pockets || [];
    if (!list.length) return empty('No open pocket in Trackr.');
    return html`<ul class="tk-list">${list.map((p) => { const pct = p.target ? (p.saved / p.target) * 100 : null; return html`<li class="tk-pocket" style="${p.color ? `--pc:${p.color}` : ''}">
      <span class="tk-emoji">${p.icon || icon('piggy-bank')}</span>
      <span class="grow"><span class="row"><b class="grow">${p.name}</b><b class="num">${fmtMoney(p.saved, { whole: true })}</b></span>
        ${pct != null ? html`${bar(pct, p.color)}<span class="muted tiny">${Math.round(pct)}% of ${fmtMoney(p.target, { whole: true })}${p.account ? ` · ${p.account}` : ""}</span>` : html`<span class="muted tiny">${p.account}</span>`}</span></li>`; })}</ul>`;
  },
};
export const TGOALS_PIN = {
  id: 'tgoals', title: 'Money goals', icon: 'flag', href: APPS.trackr,
  body(ctx) {
    const list = trackr(ctx).goals || [];
    if (!list.length) return empty('No goal in Trackr (Plan → Goals).');
    return html`<ul class="tk-list">${list.map((g) => { const [st, cls] = STATUS[g.status] || STATUS.none; return html`<li>
      <span class="tk-emoji">${g.icon || icon('flag')}</span>
      <span class="grow"><span class="row"><b class="grow">${g.name}</b>${st ? html`<span class="tag ${cls}">${st}</span>` : ''}</span>
        ${bar(g.pct)}
        <span class="muted tiny">${fmtMoney(g.current, { whole: true })} of ${fmtMoney(g.target, { whole: true })}${g.status === 'done' ? (g.reachedAt ? ` · ${fmtDate(String(g.reachedAt).slice(0, 10))}` : '') : `${g.perMonth ? ` · ${fmtMoney(g.perMonth, { whole: true })}/month` : ''}${g.targetDate ? ` · by ${fmtDate(g.targetDate)}` : ''}`}</span></span></li>`; })}</ul>`;
  },
};
export const TRACKR_PINS = [CASH_PIN, POCKETS_PIN, TGOALS_PIN];
