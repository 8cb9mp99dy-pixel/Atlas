// Money panel: a month at a time. Earned and spent come from Trackr (read-only, "Open in
// Trackr"); Atlas keeps only what is still expected (invoices not paid yet, payslips to come).
import { html, raw, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { fmtMoney, fmtPct, expectedGroups, monthSummary } from '../modules/money.js';
import { fmtDate, fmtMonth } from '../modules/dates.js';
import { panelShell, field, select, act, toast, removeWithUndo, bars, sparkline } from '../modules/ui.js';
import { APPS } from '../modules/config.js';
import { ago } from '../modules/sources.js';

const ui = { month: null };

act('money-month', (el) => { ui.month = el.dataset.value; });
act('income-add', () => {
  store.add('income', { date: new Date().toISOString().slice(0, 10), source: '', description: '', amount: null, kind: 'invoice', status: 'expected', invoiceNumber: '' });
  requestAnimationFrame(() => document.querySelector('.income-row:last-child input')?.focus());
});
act('income-dup', (el) => {
  const r = store.get('income', el.dataset.id);
  const { id, createdAt, updatedAt, ...rest } = r;
  store.add('income', { ...rest, status: 'expected' });
  toast('Copied');
});
act('income-received', (el) => {
  const r = store.get('income', el.dataset.id);
  store.update('income', r.id, { status: 'received', receivedOn: new Date().toISOString().slice(0, 10) });
  toast(`Received: ${r.source || r.description || 'income'}. Trackr counts it once you log it there.`, { undo: () => store.update('income', r.id, { status: 'expected', receivedOn: null }) });
});
act('income-reopen', (el) => store.update('income', el.dataset.id, { status: 'expected', receivedOn: null }));
act('income-delete', (el) => removeWithUndo('income', el.dataset.id, 'Income deleted'));

export function moneyPanel(ctx) {
  const s = ctx.src('trackr');
  const t = s.payload || null;
  const months = t?.months || [];
  const key = ui.month && months.find((m) => m.ym === ui.month) ? ui.month : (t?.month?.ym || months.at(-1)?.ym);
  const idx = months.findIndex((m) => m.ym === key);
  const m = months[idx] || (t?.month) || null;
  const prev = idx > 0 ? months[idx - 1] : null;
  const sum = monthSummary(m, ctx.doc.income);
  const g = expectedGroups(ctx.doc.income, ctx.td);
  const received = store.list('income').filter((i) => i.status === 'received').sort((a, b) => String(b.receivedOn || b.date).localeCompare(String(a.receivedOn || a.date))).slice(0, 8);
  const cats = (key === t?.month?.ym ? t?.month?.byCategory : m?.byCategory) || [];
  const catMax = Math.max(1, ...cats.map((c) => c.amount));
  const row = (i) => html`<li class="income-row ${i.date && i.date < ctx.td && i.status === 'expected' ? 'late' : ''}">
    ${field('income', i, 'date', { type: 'date', label: 'Date' })}
    ${field('income', i, 'source', { placeholder: 'From (client, employer)', label: 'From' })}
    ${field('income', i, 'description', { placeholder: 'What for', cls: 'grow', label: 'Description' })}
    ${select('income', i, 'kind', [['invoice', 'Invoice'], ['payslip', 'Payslip'], ['other', 'Other']], { label: 'Kind' })}
    ${field('income', i, 'invoiceNumber', { placeholder: 'No.', cls: 'w-s', label: 'Invoice number' })}
    ${field('income', i, 'amount', { type: 'money', placeholder: '0,00', cls: 'num w-m right', label: 'Amount in euros' })}
    ${i.status === 'expected'
      ? html`<button type="button" class="btn small" data-act="income-received" data-id="${i.id}">${icon('check')} Received</button>`
      : html`<button type="button" class="btn small" data-act="income-reopen" data-id="${i.id}">Expected again</button>`}
    <button type="button" class="icon-btn small" data-act="income-dup" data-id="${i.id}" aria-label="Duplicate">${icon('copy')}</button>
    <button type="button" class="icon-btn small" data-act="income-delete" data-id="${i.id}" aria-label="Delete">${icon('trash-2')}</button>
  </li>`;
  const body = html`
    ${t ? html`<div class="month-nav">
      <button type="button" class="icon-btn" data-act="money-month" data-value="${months[idx - 1]?.ym || ''}" ${idx <= 0 ? raw('disabled') : ''} aria-label="Previous month">${icon('chevron-left')}</button>
      <h3>${key ? fmtMonth(key) : ''}</h3>
      <button type="button" class="icon-btn" data-act="money-month" data-value="${months[idx + 1]?.ym || ''}" ${idx < 0 || idx >= months.length - 1 ? raw('disabled') : ''} aria-label="Next month">${icon('chevron-right')}</button>
    </div>
    <div class="kpis">
      <div class="kpi"><span class="lbl">Earned · Trackr</span><b class="num big-num gain">${fmtMoney(sum.earned)}</b>${prev ? html`<span class="small muted num">${fmtMoney(sum.earned - prev.in, { sign: true })} vs last month</span>` : ''}</div>
      <div class="kpi"><span class="lbl">Spent · Trackr</span><b class="num big-num">${fmtMoney(sum.spent)}</b>${prev ? html`<span class="small muted num">${fmtMoney(sum.spent - prev.out, { sign: true })} vs last month</span>` : ''}</div>
      <div class="kpi"><span class="lbl">Net</span><b class="num big-num ${sum.net < 0 ? 'loss' : 'gain'}">${fmtMoney(sum.net, { sign: true })}</b></div>
      <div class="kpi"><span class="lbl">Savings rate</span><b class="num big-num">${fmtPct(sum.rate)}</b></div>
    </div>
    <div class="two-col">
      <section class="block"><h4>12 months</h4>${bars(months.slice(-12).map((x) => ({ label: x.ym.slice(5), a: x.in, b: x.out, title: `${fmtMonth(x.ym)}: earned ${fmtMoney(x.in)}, spent ${fmtMoney(x.out)}` })), { h: 120 })}
        <p class="legend"><i class="dot a"></i>earned <i class="dot b"></i>spent</p></section>
      <section class="block"><h4>Where it went</h4>${cats.length ? html`<ul class="cat-bars">${cats.slice(0, 8).map((c) => html`<li><span>${c.name}</span><span class="cat-bar"><i style="width:${(c.amount / catMax) * 100}%"></i></span><b class="num">${fmtMoney(c.amount, { whole: true })}</b></li>`)}</ul>` : html`<p class="muted small">No spending logged this month.</p>`}</section>
    </div>
    <section class="block"><h4>Net worth</h4><div class="nw-row"><b class="num big-num">${fmtMoney(t.netWorth)}</b><span class="nw-spark">${sparkline((t.netWorthTrend || []).map((p) => p.value), { w: 320, h: 50 })}</span></div>
      <p class="muted tiny">Financial net worth from Trackr: without things you own; the invested loan is never counted.</p></section>
    <p class="src-line"><span>Spending and earned come from Trackr (updated ${ago(s.fetchedAt)}). Change them in Trackr.</span>
      <a class="btn small" href="${APPS.trackr}" target="_blank" rel="noopener">Open in Trackr</a></p>`
    : html`<div class="pin-empty"><p>Trackr isn't connected yet, so earned and spent are empty.</p><a class="btn small" href="#/settings/connections">${icon('link')} Connections</a></div>`}
    <section class="block">
      <div class="block-head"><h4>Expected income <span class="muted num">${fmtMoney(g.total)}</span></h4>
        <button type="button" class="btn small" data-act="income-add">${icon('plus')} Add expected income</button></div>
      <p class="muted small">Invoices not paid yet and payslips to come. Kept in Atlas; once the money is in, mark it received (Trackr counts it from your bank).</p>
      ${g.late.length ? html`<h5 class="late">Late</h5><ul class="income-list">${g.late.map(row)}</ul>` : ''}
      ${g.thisMonth.length ? html`<h5>This month</h5><ul class="income-list">${g.thisMonth.map(row)}</ul>` : ''}
      ${g.later.length ? html`<h5>Later</h5><ul class="income-list">${g.later.map(row)}</ul>` : ''}
      ${!g.total && !g.late.length && !g.thisMonth.length && !g.later.length ? html`<p class="muted small">Nothing expected.</p>` : ''}
      ${received.length ? html`<details class="received"><summary>Received lately (${received.length})</summary><ul class="income-list">${received.map(row)}</ul></details>` : ''}
    </section>`;
  return panelShell({ title: 'Money', sub: 'Spending from Trackr · expected income in Atlas', body, wide: true });
}
export { fmtDate };
