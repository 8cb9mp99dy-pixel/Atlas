// Money panel: a month at a time. Earned and spent come from Trackr (read-only, "Open in
// Trackr"); Atlas keeps only what is still expected (invoices not paid yet, payslips to come).
import { importBtn } from './import.js';
import { html, raw, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { fmtMoney, fmtPct, expectedGroups, monthSummary, INCOME_SECTIONS, PAY_METHODS, incomeSection, sectionTotals, expectedByPayer, siteDomain, parseAmount, incomeVat, incomeAmountPatch, incomeVatToggle, vatByDefault, VAT_RATE } from '../modules/money.js';
import { ymd } from '../modules/dates.js';
import { thumbUrl, pickImages, addImage } from '../modules/images.js';
import { fmtDate, fmtMonth } from '../modules/dates.js';
import { panelShell, field, select, act, toast, removeWithUndo, bars, sparkline } from '../modules/ui.js';
import { APPS } from '../modules/config.js';
import { ago } from '../modules/sources.js';

const ui = { month: null, section: 'all', logoFor: null };

act('money-month', (el) => { ui.month = el.dataset.value; });
act('income-add', (el) => {
  const section = el.dataset.value || (ui.section !== 'all' ? ui.section : 'freelance');
  const r = store.add('income', { date: ymd(new Date()), source: '', description: '', amount: null, gross: null, vat: vatByDefault(section), kind: section === 'salary' ? 'payslip' : 'invoice', section, method: '', status: 'expected', invoiceNumber: '' });
  requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector(`#f-income-${CSS.escape(r.id)}-source`)?.focus()));
});
// The amount as typed: with VAT on, it is what the client pays and Atlas keeps it ÷ 1.21.
act('income-amount', (el) => {
  const r = store.get('income', el.dataset.id);
  if (!r) return;
  store.update('income', r.id, incomeAmountPatch(r, parseAmount(el.value)));
});
act('income-vat', (el) => {
  const r = store.get('income', el.dataset.id);
  if (!r) return;
  store.update('income', r.id, incomeVatToggle(r));
});
act('income-dup', (el) => {
  const r = store.get('income', el.dataset.id);
  const { id, createdAt, updatedAt, ...rest } = r;
  store.add('income', { ...rest, status: 'expected' });
  toast('Copied');
});
act('income-received', (el) => {
  const r = store.get('income', el.dataset.id);
  store.update('income', r.id, { status: 'received', receivedOn: ymd(new Date()) });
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
// A logo from a link: Atlas tries to copy the picture into its own storage; if the site doesn't
// allow that, it keeps the link.
act('form-payer-url', async (f, v) => {
  const name = f.dataset.name;
  if (!name) { toast('Type who pays first.'); return; }
  const url = String(v || '').trim();
  if (!/^https?:\/\/\S+$/i.test(url)) { toast('Paste a link that starts with https://'); return; }
  const p = ensurePayer(name);
  try {
    const res = await fetch(url, { mode: 'cors' });
    const blob = await res.blob();
    if (!res.ok || !blob.type.startsWith('image/')) throw new Error('not a picture');
    const img = await addImage(new File([blob], 'logo', { type: blob.type }), 'payer', p.id);
    store.update('payers', p.id, { logoId: img.id, logoUrl: '' });
    toast('Logo saved in Atlas.');
  } catch {
    store.update('payers', p.id, { logoUrl: url, logoId: null });
    toast('Logo linked (this site does not let Atlas copy it, so the link is kept).');
  }
  ui.logoFor = null;
});
// Rename a payer: every line with that name follows, and so does its logo.
act('form-payer-rename', (f, v) => {
  const from = String(f.dataset.name || '').trim(); const to = String(v || '').trim();
  if (!from || !to || from === to) return;
  const rows = store.list('income').filter((i) => String(i.source || '').trim().toLowerCase() === from.toLowerCase());
  for (const i of rows) store.update('income', i.id, { source: to });
  const p = payerOf(store.getDoc(), from);
  if (p) store.update('payers', p.id, { name: to });
  toast(`Renamed: ${rows.length} line${rows.length === 1 ? '' : 's'}`, { undo: () => { for (const i of rows) store.update('income', i.id, { source: i.source }); if (p) store.update('payers', p.id, { name: p.name }); } });
  ui.logoFor = null;
});
act('payer-upload', async (el) => {
  const name = el.dataset.name;
  if (!name) { toast('Type who pays first.'); return; }
  const [file] = await pickImages({ multiple: false });
  if (!file) return;
  const p = ensurePayer(name);
  const img = await addImage(file, 'payer', p.id).catch((e) => { toast(e.message); return null; });
  if (img) store.update('payers', p.id, { logoId: img.id, logoUrl: '' });
  ui.logoFor = null;
});
act('payer-logo-clear', (el) => { const p = payerOf(store.getDoc(), el.dataset.name); if (p) store.update('payers', p.id, { logoId: null, site: '', logoUrl: '' }); ui.logoFor = null; });
/** The payer's logo (uploaded picture, else the website's icon), else their initials. */
export function payerLogo(doc, name, { size = '' } = {}) {
  const p = payerOf(doc, name);
  const src = (p && p.logoId && thumbUrl(p.logoId)) || (p && /^https?:\/\//i.test(p.logoUrl || '') ? p.logoUrl : '') || (p && p.site ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(p.site)}&sz=128` : '');
  const initials = String(name || '?').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';
  let h = 0; for (const c of String(name || '')) h = (h * 31 + c.charCodeAt(0)) % 360;
  return src ? html`<img class="payer-logo ${size}" src="${src}" alt="" referrerpolicy="no-referrer" loading="lazy">` : html`<span class="payer-logo ${size} initials" style="--ph:${h}">${initials}</span>`;
}
act('income-delete', (el) => removeWithUndo('income', el.dataset.id, 'Income deleted'));

/** MONEY-3 (2.0, the user's pick): the month in one sentence first; the details open below. */
function moneySentence(sum, month, ym) {
  const inv = month && month.investedCount ? +month.invested || 0 : null;
  return html`<p class="money-sentence">In ${ym ? fmtMonth(ym).split(' ')[0] : 'this month'} you earned <b class="num gain">${fmtMoney(sum.earned, { whole: true })}</b>, spent <b class="num">${fmtMoney(sum.spent, { whole: true })}</b>${inv != null ? html` and invested <b class="num">${fmtMoney(inv, { whole: true })}</b>` : ''}. You ${sum.net < 0 ? 'are short' : 'kept'} <b class="num ${sum.net < 0 ? 'loss' : 'gain'}">${fmtMoney(Math.abs(sum.net), { whole: true })}</b>.</p>`;
}
act('money-details', (el) => { ui.details = !el.parentElement.open; });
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
  const cats = (key === t?.month?.ym ? t?.month?.byCategory : m?.byCategory) || [];
  const catMax = Math.max(1, ...cats.map((c) => c.amount));
  const body = html`
    ${t ? html`<div class="month-nav">
      <button type="button" class="icon-btn" data-act="money-month" data-value="${months[idx - 1]?.ym || ''}" ${idx <= 0 ? raw('disabled') : ''} aria-label="Previous month">${icon('chevron-left')}</button>
      <h3>${key ? fmtMonth(key) : ''}</h3>
      <button type="button" class="icon-btn" data-act="money-month" data-value="${months[idx + 1]?.ym || ''}" ${idx < 0 || idx >= months.length - 1 ? raw('disabled') : ''} aria-label="Next month">${icon('chevron-right')}</button>
    </div>
    ${moneySentence(sum, key === ctx.td.slice(0, 7) ? t.month : null, key)}
    <details class="money-details" ${ui.details ? raw('open') : ''}><summary data-act="money-details">Details: every figure, 12 months, where it went, net worth</summary>
    <div class="kpis">
      <div class="kpi"><span class="lbl">Earned · Trackr</span><b class="num big-num gain">${fmtMoney(sum.earned)}</b>${prev ? html`<span class="small muted num">${fmtMoney(sum.earned - prev.in, { sign: true })} vs last month</span>` : ''}</div>
      <div class="kpi"><span class="lbl">Spent · Trackr</span><b class="num big-num">${fmtMoney(sum.spent)}</b>${prev ? html`<span class="small muted num">${fmtMoney(sum.spent - prev.out, { sign: true })} vs last month</span>` : ''}</div>
      <div class="kpi"><span class="lbl">Net</span><b class="num big-num ${sum.net < 0 ? 'loss' : 'gain'}">${fmtMoney(sum.net, { sign: true })}</b></div>
      ${key === ctx.td.slice(0, 7) ? investedCell(ctx.src('trackr').payload?.month, { kpi: true }) : ''}
      <div class="kpi"><span class="lbl">Savings rate</span><b class="num big-num">${fmtPct(sum.rate)}</b></div>
    </div>
    <div class="two-col">
      <section class="block"><h4>12 months</h4>${bars(months.slice(-12).map((x) => ({ label: x.ym.slice(5), a: x.in, b: x.out, title: `${fmtMonth(x.ym)}: earned ${fmtMoney(x.in)}, spent ${fmtMoney(x.out)}` })), { h: 120 })}
        <p class="legend"><i class="dot a"></i>earned <i class="dot b"></i>spent</p></section>
      <section class="block"><h4>Where it went</h4>${cats.length ? html`<ul class="cat-bars">${cats.slice(0, 8).map((c) => html`<li><span>${c.name}</span><span class="cat-bar"><i style="width:${(c.amount / catMax) * 100}%"></i></span><b class="num">${fmtMoney(c.amount, { whole: true })}</b></li>`)}</ul>` : html`<p class="muted small">No spending logged this month.</p>`}</section>
    </div>
    <section class="block"><h4>Net worth</h4><div class="nw-row"><b class="num big-num">${fmtMoney(t.netWorth)}</b><span class="nw-spark">${sparkline((t.netWorthTrend || []).map((p) => p.value), { w: 320, h: 50 })}</span></div>
      <p class="muted tiny">Financial net worth from Trackr: without things you own; the invested loan is never counted.</p></section>
    </details>
    <p class="src-line"><span>Spending and earned come from Trackr (updated ${ago(s.fetchedAt)}). Change them in Trackr.</span>
      <a class="btn small" href="${APPS.trackr}" target="_blank" rel="noopener">Open in Trackr</a></p>`
    : html`<div class="pin-empty"><p>Trackr isn't connected yet, so earned and spent are empty.</p><a class="btn small" href="#/settings/connections">${icon('link')} Connections</a></div>`}
    <a class="block income-teaser" href="#/income">
      <span class="lbl">${icon('clock')} Expected income</span><b class="num big-num">${fmtMoney(g.total, { whole: true })}</b>
      <span class="small muted">${g.late.length ? `${g.late.length} late · ` : ''}${g.thisMonth.length} this month · ${g.later.length} later</span>
      <span class="btn small">Open ${icon('chevron-right')}</span>
    </a>`;
  return panelShell({ title: 'Money', sub: 'Spending from Trackr · expected income in Atlas', body, wide: true });
}
function vatLine(i) {
  const v = incomeVat(i);
  if (!v) return '';
  return html`<div class="ic-vat tiny"><span>Client pays <b class="num">${fmtMoney(v.gross)}</b></span><span>VAT ${Math.round(VAT_RATE * 100)}% <b class="num">${fmtMoney(v.vat)}</b></span><span>You keep <b class="num gain">${fmtMoney(v.net)}</b></span></div>`;
}
function incomeRow(ctx, i) {
  const sec = incomeSection(i);
  const late = i.date && i.date < ctx.td && i.status === 'expected';
  const p = payerOf(ctx.doc, i.source);
  return html`<li class="income-card ${late ? 'late' : ''} ${i.status === 'received' ? 'is-received' : ''}">
  <button type="button" class="payer-btn" data-act="payer-logo" data-id="${i.id}" title="Logo for ${i.source || 'this payer'}" aria-label="Change the logo of ${i.source || 'this payer'}">${payerLogo(ctx.doc, i.source)}</button>
  <div class="ic-main">
    <div class="ic-line1">${field('income', i, 'source', { placeholder: 'Who pays (client, employer)', cls: 'ic-source', label: 'Who pays' })}
      <span class="ic-eur">€<input id="f-income-${i.id}-amount" class="ghost num right ic-amount" type="text" inputmode="decimal" data-type="money" data-act="income-amount" data-id="${i.id}"
        value="${(i.vat ? i.gross : i.amount) == null ? '' : String(i.vat ? i.gross : i.amount).replace('.', ',')}" placeholder="0,00" aria-label="${i.vat ? 'Amount the client pays, VAT included' : 'Amount in euros'}"></span>
      <button type="button" class="chip small vat-chip ${i.vat ? 'on' : ''}" data-act="income-vat" data-id="${i.id}" aria-pressed="${!!i.vat}" title="${i.vat ? 'VAT included: Atlas keeps the amount ÷ 1.21' : 'No VAT (salary)'}">${i.vat ? `incl. ${Math.round(VAT_RATE * 100)}% VAT` : '+ VAT'}</button></div>
    ${vatLine(i)}
    <div class="ic-line2">${field('income', i, 'description', { placeholder: 'What for', cls: 'grow', label: 'Description' })}</div>
    <div class="ic-line3">
      ${field('income', i, 'date', { type: 'date', label: 'Expected on' })}
      ${select('income', { ...i, section: sec }, 'section', INCOME_SECTIONS.map(([k, n]) => [k, n]), { label: 'Section' })}
      ${select('income', i, 'method', PAY_METHODS, { label: 'How it is paid' })}
      ${sec === 'freelance' || sec === 'business' ? field('income', i, 'invoiceNumber', { placeholder: 'Invoice no.', cls: 'ic-inv', label: 'Invoice number' }) : ''}
      ${late ? html`<span class="badge err">late</span>` : ''}
    </div>
    ${ui.logoFor === i.id ? html`<div class="payer-edit">
      <form data-form="payer-rename" data-name="${i.source || ''}" class="row"><input name="q" class="input" value="${i.source || ''}" placeholder="Name" aria-label="Payer's name" autocomplete="off"><button class="btn small">Rename everywhere</button></form>
      <form data-form="payer-url" data-name="${i.source || ''}" class="row"><input name="q" class="input" type="url" value="${p?.logoUrl || ''}" placeholder="Link to a logo (https://…/logo.png)" aria-label="Link to a logo" autocomplete="off"><button class="btn small">Use this logo</button></form>
      <form data-form="payer-site" data-name="${i.source || ''}" class="row"><input name="q" class="input" value="${p?.site || ''}" placeholder="Their website, e.g. acme.com" aria-label="Website for the logo" autocomplete="off"><button class="btn small">Use its logo</button></form>
      <div class="row"><button type="button" class="btn small" data-act="payer-upload" data-name="${i.source || ''}">${icon('upload')} Upload a logo</button>
      ${p && (p.site || p.logoId || p.logoUrl) ? html`<button type="button" class="btn small" data-act="payer-logo-clear" data-name="${i.source || ''}">No logo</button>` : ''}</div>
      <p class="muted tiny">Uploaded pictures and copied links are kept in Atlas's own storage. Every line from ${i.source || 'this payer'} gets it. With a website, only its address is sent to Google's icon service.</p></div>` : ''}
  </div>
  <div class="ic-acts">${i.status === 'expected'
    ? html`<button type="button" class="btn small" data-act="income-received" data-id="${i.id}">${icon('check')} Received</button>`
    : html`<button type="button" class="btn small" data-act="income-reopen" data-id="${i.id}">Expected again</button>`}
    <button type="button" class="icon-btn small" data-act="income-dup" data-id="${i.id}" aria-label="Duplicate">${icon('copy')}</button>
    <button type="button" class="icon-btn small" data-act="income-delete" data-id="${i.id}" aria-label="Delete">${icon('trash-2')}</button></div>
</li>`;
}

/* 2.0: "Saved" = the euros invested this month in Trackr ("Count as investing" ticked), not a %. */
export function investedCell(month, { kpi = false } = {}) {
  const v = month && month.invested;
  const none = !month || v == null || (!v && !month.investedCount);
  const cap = none ? html`<span class="tiny muted">Tick “Count as investing” in Trackr</span>` : html`<span class="tiny muted">invested</span>`;
  return kpi
    ? html`<div class="kpi"><span class="lbl">Saved</span><b class="num big-num ${v < 0 ? 'loss' : ''}">${fmtMoney(v || 0, { whole: true })}</b>${cap}</div>`
    : html`<div class="saved-cell"><span class="lbl">Saved</span><b class="num ${v < 0 ? 'loss' : ''}">${fmtMoney(v || 0, { whole: true })}</b>${cap}</div>`;
}

/* ---------- Expected income: its own page (1.6) ---------- */
const ymOf = (d) => String(d || '').slice(0, 7);
function addMonthsYm(ym, n) { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
/** Pure: received by month for the last 6 months and expected for this one and the next 5 (late counts now). */
export function incomeTimeline(income, td) {
  const now = ymOf(td);
  const rows = (income || []).filter((i) => !i.deletedAt);
  const out = [];
  for (let k = -6; k <= 5; k++) {
    const ym = addMonthsYm(now, k);
    const got = rows.filter((i) => i.status === 'received' && ymOf(i.receivedOn || i.date) === ym).reduce((s, i) => s + (+i.amount || 0), 0);
    const exp = rows.filter((i) => i.status === 'expected' && (k === 0 ? (!i.date || ymOf(i.date) <= ym) : ymOf(i.date) === ym)).reduce((s, i) => s + (+i.amount || 0), 0);
    out.push({ ym, got, exp, now: k === 0, past: k < 0 });
  }
  return out;
}
export function incomePanel(ctx) {
  const g = expectedGroups(ctx.doc.income, ctx.td);
  const yr = ctx.td.slice(0, 4);
  const received = store.list('income').filter((i) => i.status === 'received' && String(i.receivedOn || i.date || '').startsWith(yr)).sort((a, b) => String(b.receivedOn || b.date).localeCompare(String(a.receivedOn || a.date)));
  const in30 = (() => { const lim = new Date(Date.parse(ctx.td) + 30 * 86400000).toISOString().slice(0, 10); return [...g.thisMonth, ...g.later].filter((i) => i.date && i.date <= lim); })();
  const sum = (rows) => rows.reduce((s2, i) => s2 + (+i.amount || 0), 0);
  const tl = incomeTimeline(ctx.doc.income, ctx.td);
  const max = Math.max(1, ...tl.map((x) => Math.max(x.got, x.exp)));
  const topPayers = expectedByPayer(ctx.doc.income, ctx.td).sort((a, b2) => b2.total - a.total).slice(0, 6);
  const secs = sectionTotals(ctx.doc.income);
  const inSec = (rows) => (ui.section === 'all' ? rows : rows.filter((i) => incomeSection(i) === ui.section));
  const gl = { late: inSec(g.late), thisMonth: inSec(g.thisMonth), later: inSec(g.later) };
  const recv = inSec(received);
  const body = html`
    <div class="row-end">${importBtn('income')}</div>
    <div class="gd-kpis">
      <div class="kpi"><span class="lbl">Expected</span><b class="num big-num">${fmtMoney(g.total, { whole: true })}</b><span class="small muted">${g.late.length + g.thisMonth.length + g.later.length} payments</span></div>
      <div class="kpi ${g.late.length ? 'is-late' : ''}"><span class="lbl">Late</span><b class="num big-num ${g.late.length ? 'loss' : ''}">${fmtMoney(sum(g.late), { whole: true })}</b><span class="small muted">${g.late.length ? `${g.late.length} to chase` : 'nothing late'}</span></div>
      <div class="kpi"><span class="lbl">Next 30 days</span><b class="num big-num">${fmtMoney(sum(in30), { whole: true })}</b><span class="small muted">${in30.length} payments</span></div>
      <div class="kpi"><span class="lbl">Received in ${yr}</span><b class="num big-num gain">${fmtMoney(sum(received), { whole: true })}</b><span class="small muted">${received.length} marked received</span></div>
    </div>
    <div class="two-col">
      <section class="block"><h4>Month by month</h4>
        <div class="inc-tl" role="img" aria-label="Received in the last 6 months and expected in the next 6">${tl.map((x) => html`<div class="inc-col ${x.now ? 'now' : ''}" title="${fmtMonth(x.ym)}: ${x.past ? `received ${fmtMoney(x.got)}` : `expected ${fmtMoney(x.exp)}${x.got ? `, received ${fmtMoney(x.got)}` : ''}`}">
          <span class="inc-bars"><i class="got" style="height:${(x.got / max) * 100}%"></i><i class="exp" style="height:${(x.exp / max) * 100}%"></i></span><span class="tiny muted">${fmtMonth(x.ym).slice(0, 3)}</span></div>`)}</div>
        <p class="legend"><i class="dot a"></i>received <i class="dot exp-dot"></i>expected</p></section>
      <section class="block"><h4>Who owes you</h4>${topPayers.length ? html`<ul class="inc-payers">${topPayers.map((x) => html`<li>${payerLogo(ctx.doc, x.name, { size: 'small' })}<span class="grow"><b>${x.name}</b><span class="muted tiny"> · ${x.n} payment${x.n > 1 ? 's' : ''}${x.next ? ` · next ${fmtDate(x.next)}` : ''}</span>
        <span class="progress"><i style="width:${g.total ? Math.round((x.total / g.total) * 100) : 0}%"></i></span></span><b class="num">${fmtMoney(x.total, { whole: true })}</b></li>`)}</ul>` : html`<p class="muted small">Nobody owes you anything right now.</p>`}</section>
    </div>
    <section class="block income-block">
      <div class="block-head"><h4>Every payment</h4>
        <button type="button" class="btn small btn-primary" data-act="income-add">${icon('plus')} Add expected income</button></div>
      ${secs.length ? html`<div class="income-secs">${secs.map((x) => html`<button type="button" class="income-sec ${ui.section === x.key ? 'on' : ''}" data-act="income-section" data-value="${ui.section === x.key ? 'all' : x.key}" aria-pressed="${ui.section === x.key}">
        <span class="is-ico">${icon(x.icon)}</span><span class="is-txt"><span class="muted tiny">${x.name} · ${x.count}</span><b class="num">${fmtMoney(x.total, { whole: true })}</b></span>
        <span class="is-bar"><i style="width:${g.total ? Math.round((x.total / g.total) * 100) : 0}%"></i></span></button>`)}</div>` : ''}
      <div class="chips income-tabs" role="tablist" aria-label="Section">${[['all', 'All'], ...INCOME_SECTIONS.map(([k, n]) => [k, n])].map(([k, n]) => html`<button type="button" role="tab" aria-selected="${ui.section === k}" class="chip ${ui.section === k ? 'on' : ''}" data-act="income-section" data-value="${k}">${n}</button>`)}</div>
      ${gl.late.length ? html`<h5 class="late">Late</h5><ul class="income-list">${gl.late.map((i) => incomeRow(ctx, i))}</ul>` : ''}
      ${gl.thisMonth.length ? html`<h5>This month</h5><ul class="income-list">${gl.thisMonth.map((i) => incomeRow(ctx, i))}</ul>` : ''}
      ${gl.later.length ? html`<h5>Later</h5><ul class="income-list">${gl.later.map((i) => incomeRow(ctx, i))}</ul>` : ''}
      ${!gl.late.length && !gl.thisMonth.length && !gl.later.length ? html`<div class="pin-empty"><p class="muted small">Nothing expected${ui.section !== 'all' ? ' in this section' : ''}.</p>
        <div class="row">${INCOME_SECTIONS.slice(0, 3).map(([k, n, ic]) => html`<button type="button" class="btn small" data-act="income-add" data-value="${k}">${icon(ic)} ${n}</button>`)}</div></div>` : ''}
      <p class="muted tiny">Kept in Atlas until the money is in: then mark it received (Trackr counts it from your bank). Tap a logo to give a payer its logo.</p>
      ${recv.length ? html`<details class="received" open><summary>Received in ${ctx.td.slice(0, 4)} (${recv.length} · ${fmtMoney(recv.reduce((s2, i) => s2 + (+i.amount || 0), 0), { whole: true })})</summary><ul class="income-list">${recv.map((i) => incomeRow(ctx, i))}</ul></details>` : ''}
    </section>`;
  return panelShell({ title: 'Expected income', sub: 'Invoices and pay still to come · kept in Atlas until the money is in', body, wide: true });
}
export { fmtDate };
