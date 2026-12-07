// Money panel: a month at a time. Earned and spent come from Trackr (read-only, "Open in
// Trackr"); Atlas keeps only what is still expected (invoices not paid yet, payslips to come).
import { html, raw, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { fmtMoney, fmtPct, expectedGroups, monthSummary, INCOME_SECTIONS, PAY_METHODS, incomeSection, sectionTotals, siteDomain } from '../modules/money.js';
import { thumbUrl, pickImages, addImage } from '../modules/images.js';
import { fmtDate, fmtMonth } from '../modules/dates.js';
import { panelShell, field, select, act, toast, removeWithUndo, bars, sparkline } from '../modules/ui.js';
import { APPS } from '../modules/config.js';
import { ago } from '../modules/sources.js';

const ui = { month: null, section: 'all', logoFor: null };

act('money-month', (el) => { ui.month = el.dataset.value; });
act('income-add', (el) => {
  const section = el.dataset.value || (ui.section !== 'all' ? ui.section : 'freelance');
  store.add('income', { date: new Date().toISOString().slice(0, 10), source: '', description: '', amount: null, kind: section === 'salary' ? 'payslip' : 'invoice', section, method: '', status: 'expected', invoiceNumber: '' });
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
act('income-section', (el) => { ui.section = el.dataset.value; });
act('payer-logo', (el) => { ui.logoFor = ui.logoFor === el.dataset.id ? null : el.dataset.id; });
/** One payer per name (client, employer, platform): its website gives a logo, or a picture you upload. */
export function payerOf(doc, name) {
  const k = String(name || '').trim().toLowerCase();
  return k ? (doc.payers || []).find((p) => !p.deletedAt && String(p.name || '').trim().toLowerCase() === k) || null : null;
}
function ensurePayer(name) { return payerOf(store.getDoc(), name) || store.add('payers', { name: String(name).trim(), site: '', logoId: null }); }
act('form-payer-site', (f, v) => {
  const name = f.dataset.name;
  if (!name) { toast('Type who pays first.'); return; }
  const site = siteDomain(v);
  if (v && !site) { toast('Type a website like acme.com'); return; }
  store.update('payers', ensurePayer(name).id, { site });
  ui.logoFor = null;
});
act('payer-upload', async (el) => {
  const name = el.dataset.name;
  if (!name) { toast('Type who pays first.'); return; }
  const [file] = await pickImages({ multiple: false });
  if (!file) return;
  const p = ensurePayer(name);
  const img = await addImage(file, 'payer', p.id).catch((e) => { toast(e.message); return null; });
  if (img) store.update('payers', p.id, { logoId: img.id });
  ui.logoFor = null;
});
act('payer-logo-clear', (el) => { const p = payerOf(store.getDoc(), el.dataset.name); if (p) store.update('payers', p.id, { logoId: null, site: '' }); ui.logoFor = null; });
/** The payer's logo (uploaded picture, else the website's icon), else their initials. */
export function payerLogo(doc, name, { size = '' } = {}) {
  const p = payerOf(doc, name);
  const src = (p && p.logoId && thumbUrl(p.logoId)) || (p && p.site ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(p.site)}&sz=128` : '');
  const initials = String(name || '?').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';
  let h = 0; for (const c of String(name || '')) h = (h * 31 + c.charCodeAt(0)) % 360;
  return src ? html`<img class="payer-logo ${size}" src="${src}" alt="" referrerpolicy="no-referrer" loading="lazy">` : html`<span class="payer-logo ${size} initials" style="--ph:${h}">${initials}</span>`;
}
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
  const methodName = (k) => (PAY_METHODS.find(([v]) => v === k) || [])[1] || '';
  const row = (i) => {
    const sec = incomeSection(i);
    const late = i.date && i.date < ctx.td && i.status === 'expected';
    const p = payerOf(ctx.doc, i.source);
    return html`<li class="income-card ${late ? 'late' : ''} ${i.status === 'received' ? 'is-received' : ''}">
    <button type="button" class="payer-btn" data-act="payer-logo" data-id="${i.id}" title="Logo for ${i.source || 'this payer'}" aria-label="Change the logo of ${i.source || 'this payer'}">${payerLogo(ctx.doc, i.source)}</button>
    <div class="ic-main">
      <div class="ic-line1">${field('income', i, 'source', { placeholder: 'Who pays (client, employer)', cls: 'ic-source', label: 'Who pays' })}
        <span class="ic-eur">€${field('income', i, 'amount', { type: 'money', placeholder: '0,00', cls: 'num right ic-amount', label: 'Amount in euros' })}</span></div>
      <div class="ic-line2">${field('income', i, 'description', { placeholder: 'What for', cls: 'grow', label: 'Description' })}</div>
      <div class="ic-line3">
        ${field('income', i, 'date', { type: 'date', label: 'Expected on' })}
        ${select('income', { ...i, section: sec }, 'section', INCOME_SECTIONS.map(([k, n]) => [k, n]), { label: 'Section' })}
        ${select('income', i, 'method', PAY_METHODS, { label: 'How it is paid' })}
        ${sec === 'freelance' || sec === 'business' ? field('income', i, 'invoiceNumber', { placeholder: 'Invoice no.', cls: 'ic-inv', label: 'Invoice number' }) : ''}
        ${late ? html`<span class="badge err">late</span>` : ''}
      </div>
      ${ui.logoFor === i.id ? html`<div class="payer-edit">
        <form data-form="payer-site" data-name="${i.source || ''}" class="row"><input name="q" class="input" value="${p?.site || ''}" placeholder="Their website, e.g. acme.com" aria-label="Website for the logo" autocomplete="off"><button class="btn small">Use its logo</button></form>
        <div class="row"><button type="button" class="btn small" data-act="payer-upload" data-name="${i.source || ''}">${icon('upload')} Upload a logo</button>
        ${p && (p.site || p.logoId) ? html`<button type="button" class="btn small" data-act="payer-logo-clear" data-name="${i.source || ''}">No logo</button>` : ''}</div>
        <p class="muted tiny">Every line from ${i.source || 'this payer'} gets it. With a website, only its address is sent to Google's icon service.</p></div>` : ''}
    </div>
    <div class="ic-acts">${i.status === 'expected'
      ? html`<button type="button" class="btn small" data-act="income-received" data-id="${i.id}">${icon('check')} Received</button>`
      : html`<button type="button" class="btn small" data-act="income-reopen" data-id="${i.id}">Expected again</button>`}
      <button type="button" class="icon-btn small" data-act="income-dup" data-id="${i.id}" aria-label="Duplicate">${icon('copy')}</button>
      <button type="button" class="icon-btn small" data-act="income-delete" data-id="${i.id}" aria-label="Delete">${icon('trash-2')}</button></div>
  </li>`;
  };
  const secs = sectionTotals(ctx.doc.income);
  const inSec = (rows) => (ui.section === 'all' ? rows : rows.filter((i) => incomeSection(i) === ui.section));
  const gl = { late: inSec(g.late), thisMonth: inSec(g.thisMonth), later: inSec(g.later) };
  const recv = inSec(received);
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
    <section class="block income-block">
      <div class="block-head"><h4>Expected income <span class="muted num">${fmtMoney(g.total)}</span></h4>
        <button type="button" class="btn small btn-primary" data-act="income-add">${icon('plus')} Add expected income</button></div>
      ${secs.length ? html`<div class="income-secs">${secs.map((x) => html`<button type="button" class="income-sec ${ui.section === x.key ? 'on' : ''}" data-act="income-section" data-value="${ui.section === x.key ? 'all' : x.key}" aria-pressed="${ui.section === x.key}">
        <span class="is-ico">${icon(x.icon)}</span><span class="is-txt"><span class="muted tiny">${x.name} · ${x.count}</span><b class="num">${fmtMoney(x.total, { whole: true })}</b></span>
        <span class="is-bar"><i style="width:${g.total ? Math.round((x.total / g.total) * 100) : 0}%"></i></span></button>`)}</div>` : ''}
      <div class="chips income-tabs" role="tablist" aria-label="Section">${[['all', 'All'], ...INCOME_SECTIONS.map(([k, n]) => [k, n])].map(([k, n]) => html`<button type="button" role="tab" aria-selected="${ui.section === k}" class="chip ${ui.section === k ? 'on' : ''}" data-act="income-section" data-value="${k}">${n}</button>`)}</div>
      ${gl.late.length ? html`<h5 class="late">Late</h5><ul class="income-list">${gl.late.map(row)}</ul>` : ''}
      ${gl.thisMonth.length ? html`<h5>This month</h5><ul class="income-list">${gl.thisMonth.map(row)}</ul>` : ''}
      ${gl.later.length ? html`<h5>Later</h5><ul class="income-list">${gl.later.map(row)}</ul>` : ''}
      ${!gl.late.length && !gl.thisMonth.length && !gl.later.length ? html`<div class="pin-empty"><p class="muted small">Nothing expected${ui.section !== 'all' ? ' in this section' : ''}.</p>
        <div class="row">${INCOME_SECTIONS.slice(0, 3).map(([k, n, ic]) => html`<button type="button" class="btn small" data-act="income-add" data-value="${k}">${icon(ic)} ${n}</button>`)}</div></div>` : ''}
      <p class="muted tiny">Kept in Atlas until the money is in: then mark it received (Trackr counts it from your bank). Tap a logo to give a payer its logo.</p>
      ${recv.length ? html`<details class="received"><summary>Received lately (${recv.length})</summary><ul class="income-list">${recv.map(row)}</ul></details>` : ''}
    </section>`;
  return panelShell({ title: 'Money', sub: 'Spending from Trackr · expected income in Atlas', body, wide: true });
}
export { fmtDate };
