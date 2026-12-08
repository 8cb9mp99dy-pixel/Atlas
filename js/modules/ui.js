// Shared screen pieces: toasts with Undo, the detail panel over the board, confirm, the
// action registry for every click (data-act), and in-place editing (data-edit) for every value.
import { html, raw, icon, escapeHtml, $ } from './dom.js';
import * as store from './store.js';
import { parseAmount } from './money.js';

/* ---- Actions: any element with data-act="name" calls actions[name](el, event). ---- */
export const actions = {};
export const act = (name, fn) => { actions[name] = fn; };

/* ---- Toasts ---- */
let toastTimer = null;
export function toast(message, { undo, ms = 6000, undoLabel = 'Undo', undoIcon = 'undo-2' } = {}) {
  const root = $('#toasts');
  if (!root) return;
  clearTimeout(toastTimer);
  root.innerHTML = String(html`<div class="toast" role="status">
    <span>${message}</span>
    ${undo ? html`<button type="button" class="toast-btn" data-act="toast-undo">${icon(undoIcon)} ${undoLabel}</button>` : ''}
    <button type="button" class="icon-btn small" data-act="toast-close" aria-label="Dismiss">${icon('x')}</button>
  </div>`);
  actions['toast-undo'] = () => { undo?.(); root.innerHTML = ''; };
  actions['toast-close'] = () => { root.innerHTML = ''; };
  toastTimer = setTimeout(() => { root.innerHTML = ''; }, ms);
}

/** Soft delete with 10 s of Undo. */
export function removeWithUndo(coll, id, label = 'Deleted') {
  const rec = store.remove(coll, id);
  if (!rec) return;
  toast(`${label}: ${rec.title || rec.name || rec.label || rec.text?.slice(0, 30) || 'item'}`, {
    undo: () => store.restore(coll, id), ms: 10000,
  });
}

/* ---- Confirm (only for bulk destructive actions) ---- */
export function confirmBox(message, okLabel = 'Delete') {
  return new Promise((resolve) => {
    const root = $('#modal-root');
    root.innerHTML = String(html`<div class="modal-backdrop"></div>
      <div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="cf-t">
        <p id="cf-t">${message}</p>
        <div class="row-end"><button type="button" class="btn" data-cf="0">Cancel</button>
        <button type="button" class="btn btn-danger" data-cf="1">${okLabel}</button></div>
      </div>`);
    const done = (v) => { root.innerHTML = ''; resolve(v); };
    root.querySelectorAll('[data-cf]').forEach((b) => b.addEventListener('click', () => done(b.dataset.cf === '1')));
    root.querySelector('[data-cf="0"]').focus();
    root.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { root.removeEventListener('keydown', esc); done(false); } });
  });
}

/* ---- In-place editing ----
   <input data-edit="coll:id:key" data-type="text|number|money|date|time|check|tags|months">
   A change is written at once (and on Enter / leaving the field). */
export function readEdit(el) {
  const type = el.dataset.type || (el.type === 'checkbox' ? 'check' : 'text');
  if (type === 'check') return el.checked;
  const v = el.value;
  if (type === 'number') return v === '' ? null : Number(v);
  if (type === 'money') return parseAmount(v);
  if (type === 'tags') return v.split(',').map((s) => s.trim()).filter(Boolean);
  if (type === 'date' || type === 'time' || type === 'select') return v || null;
  return v;
}
export function applyEdit(el) {
  const [coll, id, key] = (el.dataset.edit || '').split(':');
  if (!coll || !key) return;
  const value = readEdit(el);
  if (coll === 'settings') { store.setSettings({ [key]: value }); return; }
  const rec = store.get(coll, id);
  if (!rec) return;
  if (JSON.stringify(rec[key]) === JSON.stringify(value)) return;
  store.update(coll, id, { [key]: value });
}

/** An input that looks like text until you edit it. */
export function field(coll, rec, key, { type = 'text', placeholder = '', cls = '', label = '', attrs = '' } = {}) {
  const v = rec[key];
  const id = `f-${coll}-${rec.id}-${key}`;
  const value = type === 'tags' ? (v || []).join(', ') : type === 'money' ? (v == null ? '' : String(v).replace('.', ',')) : (v ?? '');
  const inputType = { number: 'number', date: 'date', time: 'time', money: 'text' }[type] || 'text';
  return html`<input id="${id}" class="ghost ${cls}" type="${inputType}" ${type === 'money' ? raw('inputmode="decimal"') : ''}
    data-edit="${coll}:${rec.id}:${key}" data-type="${type}" value="${value}" placeholder="${placeholder}"
    aria-label="${label || placeholder || key}" ${raw(attrs)}>`;
}
export function textarea(coll, rec, key, { placeholder = '', rows = 3, label = '' } = {}) {
  return html`<textarea class="ghost area" rows="${rows}" data-edit="${coll}:${rec.id}:${key}" placeholder="${placeholder}" aria-label="${label || placeholder || key}">${rec[key] || ''}</textarea>`;
}
export function select(coll, rec, key, options, { label = '' } = {}) {
  return html`<select class="ghost sel" data-edit="${coll}:${rec.id}:${key}" data-type="select" aria-label="${label || key}">
    ${options.map(([v, t]) => html`<option value="${v}" ${String(rec[key] ?? '') === String(v) ? raw('selected') : ''}>${t}</option>`)}
  </select>`;
}

/* ---- The detail panel (one page: it slides over the board, the board stays behind) ---- */
export function panelShell({ title, sub = '', body, actionsHtml = '', wide = false }) {
  return html`<div class="panel-backdrop" data-act="close-panel"></div>
  <section class="panel ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="panel-title">
    <header class="panel-head">
      <button type="button" class="exit-btn" data-act="close-panel" aria-label="Exit to the board (Esc)" title="Back to the board (Esc)">${icon('arrow-left')} Exit</button>
      <div class="panel-title"><h2 id="panel-title">${title}</h2>${sub ? html`<p class="muted small">${sub}</p>` : ''}</div>
      <div class="panel-actions">${actionsHtml}</div>
    </header>
    <div class="panel-body">${body}</div>
  </section>`;
}

export const chip = (label, { on = false, act: a = '', value = '', cls = '' } = {}) =>
  html`<button type="button" class="chip ${on ? 'on' : ''} ${cls}" aria-pressed="${on}" data-act="${a}" data-value="${value}">${label}</button>`;

/** A colour field with a pipette, used wherever a colour is chosen. attrs: data-* for its action
 * (the input's change runs it, like any input[type=color] with data-act). The pipette takes a
 * colour from anywhere on screen where the browser can (EyeDropper); elsewhere it opens the
 * system colour picker, which has its own pipette (Safari on the Mac and the iPhone). */
export function colourPick(value, { act: a, label = 'Colour', data = {} } = {}) {
  const v = /^#[0-9a-f]{6}$/i.test(value || '') ? value : '#868E96';
  const d = Object.entries(data).map(([k, x]) => ` data-${k}="${escapeHtml(String(x))}"`).join('');
  return raw(`<span class="colour-pick"><input type="color" value="${v}" data-act="${a}"${d} aria-label="${escapeHtml(label)}"><button type="button" class="link-btn pipette" data-act="eyedrop" aria-label="Pick a colour from the screen: ${escapeHtml(label)}" title="Pick a colour from the screen">${icon('pipette')}</button></span>`);
}
act('eyedrop', async (el) => {
  const input = el.closest('.colour-pick')?.querySelector('input[type=color]');
  if (!input) return;
  if (!('EyeDropper' in window)) { input.click(); return; }
  try {
    const { sRGBHex } = await new window.EyeDropper().open();
    const hex = /^#[0-9a-f]{6}$/i.test(sRGBHex) ? sRGBHex : rgbToHex(sRGBHex);
    if (!hex) return;
    input.value = hex;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  } catch { /* closed with Esc */ }
});
function rgbToHex(s) {
  const m = String(s).match(/(\d+)\D+(\d+)\D+(\d+)/);
  return m ? `#${[m[1], m[2], m[3]].map((x) => (+x).toString(16).padStart(2, '0')).join('')}` : '';
}

export function empty(text, buttonLabel, a, value = '') {
  return html`<div class="empty-state"><p class="muted">${text}</p>${buttonLabel ? html`<button type="button" class="btn" data-act="${a}" data-value="${value}">${icon('plus')} ${buttonLabel}</button>` : ''}</div>`;
}

/** Progress ring (SVG), 0..1. */
export function ring(p, size = 36, label = '') {
  const r = (size - 6) / 2; const c = 2 * Math.PI * r; const v = Math.max(0, Math.min(1, p || 0));
  return raw(`<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${escapeHtml(label || `${Math.round(v * 100)}%`)}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-bg"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-fg" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - v)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    <text x="50%" y="50%" dominant-baseline="central" text-anchor="middle">${Math.round(v * 100)}</text></svg>`);
}

/** Small line chart (sparkline) from numbers. */
export function sparkline(values, { w = 160, h = 40, cls = '' } = {}) {
  const v = values.filter((x) => x != null && isFinite(x));
  if (v.length < 2) return raw('');
  const min = Math.min(...v); const max = Math.max(...v); const span = max - min || 1;
  const pts = v.map((x, i) => `${(i / (v.length - 1)) * w},${h - 3 - ((x - min) / span) * (h - 6)}`).join(' ');
  return raw(`<svg class="spark ${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/></svg>`);
}

/** Bars: [{ label, a, b }] two series side by side (earned / spent). */
export function bars(rows, { h = 70, labels = true } = {}) {
  const max = Math.max(1, ...rows.flatMap((r) => [Math.abs(r.a || 0), Math.abs(r.b || 0)]));
  return html`<div class="bars" style="height:${h / 16}rem">${rows.map((r) => html`<div class="bar-col" title="${r.title || r.label}">
    <div class="bar-pair"><i class="bar a" style="height:${(Math.abs(r.a || 0) / max) * 100}%"></i><i class="bar b" style="height:${(Math.abs(r.b || 0) / max) * 100}%"></i></div>
    ${labels ? html`<span>${r.label}</span>` : ''}</div>`)}</div>`;
}

/* ---- Carousel: slides you swipe (scroll-snap) or step with the arrows. ---- */
act('car-step', (el) => {
  const track = el.closest('[data-carousel]')?.querySelector('.car-track');
  if (!track) return;
  const dir = +el.dataset.value || 1;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  track.scrollBy({ left: dir * track.clientWidth, behavior: reduce ? 'auto' : 'smooth' });
});
/** slides: html strings. Arrows show when there is more than one. */
export function carousel(slides, { label = 'Slides', id = '' } = {}) {
  const many = slides.length > 1;
  return html`<div class="carousel" data-carousel="${id}" role="region" aria-roledescription="carousel" aria-label="${label}">
    <div class="car-track" tabindex="0">${slides.map((s, i) => html`<div class="car-slide" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${slides.length}">${s}</div>`)}</div>
    ${many ? html`<button type="button" class="car-btn prev" data-act="car-step" data-value="-1" aria-label="Previous">${icon('chevron-left')}</button>
    <button type="button" class="car-btn next" data-act="car-step" data-value="1" aria-label="Next">${icon('chevron-right')}</button>
    <span class="car-count tiny">${slides.length}</span>` : ''}
  </div>`;
}
