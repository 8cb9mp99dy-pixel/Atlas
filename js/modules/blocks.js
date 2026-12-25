// Blocks you can put on any page (1.9): links that open the site, a checklist ("what I need"),
// and sections you name yourself. They edit a list kept on the record: rec[field] = [...].
// Inputs carry data-lst="coll:id:field:i:key"; main.js calls applyListEdit on change.
import { html, icon } from './dom.js';
import * as store from './store.js';
import { act, toast } from './ui.js';

/** "example.com/x" → "https://example.com/x"; nothing for an empty or unsafe address. Pure. */
export function normUrl(u) {
  const s = String(u || '').trim();
  if (!s || /\s/.test(s)) return '';
  if (/^(https?:|mailto:)/i.test(s)) return s;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return ''; // javascript:, data: … never
  const bare = s.replace(/^\/+/, '');
  return /^[^/.]+\.[^/]+/.test(bare) ? `https://${bare}` : '';
}
/** The site's name without www: "https://www.utmb.world/x" → "utmb.world". Pure. */
export function hostOf(u) {
  try { return new URL(normUrl(u)).hostname.replace(/^www\./, ''); } catch { return ''; }
}

const ui = { editing: new Set() };
const listOf = (coll, id, fieldName) => (store.get(coll, id)?.[fieldName] || []).map((x) => ({ ...x }));
const put = (coll, id, fieldName, list) => store.update(coll, id, { [fieldName]: list });
/** Focus a field once the redraw has made it (tries for about a second). */
export function focusSoon(sel, tries = 20) {
  setTimeout(() => { const el = document.querySelector(sel); if (el) el.focus(); else if (tries > 0) focusSoon(sel, tries - 1); }, 60);
}
const focusLater = (sel) => focusSoon(sel);

export function applyListEdit(el) {
  const [coll, id, fieldName, i, key] = (el.dataset.lst || '').split(':');
  if (!coll || !key) return;
  const list = listOf(coll, id, fieldName);
  if (!list[+i]) return;
  const v = el.value.trim();
  if (list[+i][key] === v) return;
  list[+i][key] = v;
  put(coll, id, fieldName, list);
}

act('lst-add', (el) => {
  const { coll, id, field: f } = el.dataset;
  const list = listOf(coll, id, f);
  list.push(f === 'sections' ? { title: '', text: '' } : { t: '', done: false });
  put(coll, id, f, list);
  focusLater(`[data-lst="${coll}:${id}:${f}:${list.length - 1}:${f === 'sections' ? 'title' : 't'}"]`);
});
act('lst-delete', (el) => {
  const { coll, id, field: f, i } = el.dataset;
  const before = listOf(coll, id, f);
  const list = before.slice(); list.splice(+i, 1);
  put(coll, id, f, list);
  toast('Removed', { undo: () => put(coll, id, f, before) });
});
act('lst-toggle', (el) => {
  const { coll, id, field: f, i } = el.dataset;
  const list = listOf(coll, id, f);
  if (!list[+i]) return;
  list[+i].done = !list[+i].done;
  put(coll, id, f, list);
});
act('lst-move', (el) => {
  const { coll, id, field: f, i, dir } = el.dataset;
  const list = listOf(coll, id, f); const a = +i; const b = a + +dir;
  if (b < 0 || b >= list.length) return;
  [list[a], list[b]] = [list[b], list[a]];
  put(coll, id, f, list);
});
act('link-edit', (el) => {
  const k = `${el.dataset.coll}:${el.dataset.id}:${el.dataset.i}`;
  if (ui.editing.has(k)) ui.editing.delete(k); else { ui.editing.add(k); focusLater(`[data-lst="${el.dataset.coll}:${el.dataset.id}:links:${el.dataset.i}:url"]`); }
});
// Forms: paste a link / type a need, Enter adds it.
act('form-lst-link', (f, v, input) => {
  const url = normUrl(v);
  if (!url) { if (v) toast('That doesn’t look like a web address'); return; }
  const { coll, id } = f.dataset;
  put(coll, id, 'links', [...listOf(coll, id, 'links'), { url, label: '' }]);
  input.value = '';
});
act('form-lst-need', (f, v, input) => {
  if (!v) return;
  const { coll, id, field: fl } = f.dataset;
  put(coll, id, fl || 'needs', [...listOf(coll, id, fl || 'needs'), { t: v, done: false }]);
  input.value = '';
});

const favicon = (u) => { const h = hostOf(u); return h ? `https://icons.duckduckgo.com/ip3/${h}.ico` : ''; };

/** Links that open their site. Tap the pencil to change one. */
export function linksBlock(coll, rec, { title = 'Links', hint = 'Paste a link: a race page, a booking, a shop…' } = {}) {
  const links = rec.links || [];
  const row = (l, i) => {
    const k = `${coll}:${rec.id}:${i}`;
    const url = normUrl(l.url);
    const tools = html`<button type="button" class="icon-btn small" data-act="link-edit" data-coll="${coll}" data-id="${rec.id}" data-i="${i}" aria-label="Change link" title="Change">${icon(ui.editing.has(k) ? 'check' : 'pencil')}</button>
      <button type="button" class="icon-btn small" data-act="lst-delete" data-coll="${coll}" data-id="${rec.id}" data-field="links" data-i="${i}" aria-label="Remove link">${icon('trash-2')}</button>`;
    if (ui.editing.has(k) || !url) {
      return html`<li class="lk lk-edit" data-key="lk-${k}">
        <input class="input" data-lst="${coll}:${rec.id}:links:${i}:url" value="${l.url || ''}" placeholder="https://…" aria-label="Address" inputmode="url">
        <input class="input" data-lst="${coll}:${rec.id}:links:${i}:label" value="${l.label || ''}" placeholder="Name (optional)" aria-label="Name">
        ${tools}</li>`;
    }
    return html`<li class="lk" data-key="lk-${k}"><a class="lk-a" href="${url}" target="_blank" rel="noopener noreferrer">
        <span class="lk-ico"><img src="${favicon(url)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()"><span>${(hostOf(url)[0] || '?').toUpperCase()}</span></span>
        <span class="lk-txt"><b>${l.label || hostOf(url)}</b><span class="muted tiny">${hostOf(url)}</span></span>${icon('external-link')}</a>${tools}</li>`;
  };
  return html`<section class="block lk-block"><h4>${icon('link')} ${title}${links.length ? html` <span class="muted">${links.length}</span>` : ''}</h4>
    ${links.length ? html`<ul class="lk-list">${links.map(row)}</ul>` : ''}
    <form class="add-row" data-form="lst-link" data-coll="${coll}" data-id="${rec.id}"><input class="input" name="q" placeholder="${hint}" aria-label="New link" inputmode="url"><button class="btn" type="submit">${icon('plus')} Add</button></form>
  </section>`;
}

/** A checklist kept on the record (rec[field] = [{ t, done }]). */
export function checkBlock(coll, rec, fieldName, { title = 'What I need', titleKey = '', placeholder = 'Add something you need', ico = 'list-checks', tools = '', extras = false } = {}) {
  const list = rec[fieldName] || [];
  const done = list.filter((x) => x.done).length;
  return html`<section class="block ck-block">${headInput(coll, rec, titleKey, title, ico)}${list.length ? html`<span class="ck-count muted tiny">${done}/${list.length} ready</span>` : ''}
    ${list.length ? html`<ul class="ck-list">${list.map((x, i) => html`<li class="${x.done ? 'is-done' : ''}" data-key="ck-${fieldName}-${i}">
      <label class="check"><input type="checkbox" data-act="lst-toggle" data-coll="${coll}" data-id="${rec.id}" data-field="${fieldName}" data-i="${i}" ${x.done ? 'checked' : ''} aria-label="Ready: ${x.t}"><span class="box"></span></label>
      <input class="ghost grow" data-lst="${coll}:${rec.id}:${fieldName}:${i}:t" value="${x.t}" aria-label="Item">
      ${extras ? html`<input class="ghost ck-qty" data-lst="${coll}:${rec.id}:${fieldName}:${i}:qty" value="${x.qty ?? ''}" placeholder="qty" aria-label="Quantity" inputmode="numeric">
        <input class="ghost ck-price" data-lst="${coll}:${rec.id}:${fieldName}:${i}:price" value="${x.price ?? ''}" placeholder="€" aria-label="Price" inputmode="decimal">
        <input class="ghost ck-url" data-lst="${coll}:${rec.id}:${fieldName}:${i}:url" value="${x.url || ''}" placeholder="link" aria-label="Link" inputmode="url">
        ${normUrl(x.url) ? html`<a class="icon-btn small" href="${normUrl(x.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open the link">${icon('external-link')}</a>` : ''}
        <input class="ghost ck-note" data-lst="${coll}:${rec.id}:${fieldName}:${i}:note" value="${x.note || ''}" placeholder="note" aria-label="Note">` : ''}
      <button type="button" class="icon-btn small" data-act="lst-delete" data-coll="${coll}" data-id="${rec.id}" data-field="${fieldName}" data-i="${i}" aria-label="Remove">${icon('x')}</button></li>`)}</ul>` : ''}
    ${tools ? html`<div class="ck-tools">${tools}</div>` : ''}
    <form class="add-row" data-form="lst-need" data-coll="${coll}" data-id="${rec.id}" data-field="${fieldName}"><input class="input" name="q" placeholder="${placeholder}" aria-label="${placeholder}"><button class="btn" type="submit">${icon('plus')} Add</button></form>
  </section>`;
}

/** Sections you add and name yourself: a title and free text each. */
export function sectionsBlock(coll, rec) {
  const list = rec.sections || [];
  return html`${list.map((s, i) => html`<section class="block sec-block" data-key="sec-${coll}-${rec.id}-${i}">
      <div class="sec-head">${icon('notebook-pen')}<input class="ghost h-input grow" data-lst="${coll}:${rec.id}:sections:${i}:title" value="${s.title}" placeholder="Name this section" aria-label="Section name">
        <button type="button" class="icon-btn small" data-act="lst-move" data-coll="${coll}" data-id="${rec.id}" data-field="sections" data-i="${i}" data-dir="-1" aria-label="Move up" ${i ? '' : 'disabled'}>${icon('chevron-up')}</button>
        <button type="button" class="icon-btn small" data-act="lst-delete" data-coll="${coll}" data-id="${rec.id}" data-field="sections" data-i="${i}" aria-label="Remove section">${icon('trash-2')}</button></div>
      <textarea class="ghost area" rows="3" data-lst="${coll}:${rec.id}:sections:${i}:text" placeholder="Write anything" aria-label="${s.title || 'Section'}">${s.text}</textarea></section>`)}
    <button type="button" class="btn small sec-add" data-act="lst-add" data-coll="${coll}" data-id="${rec.id}" data-field="sections">${icon('plus')} Add a section</button>`;
}

/** A section heading you can rename: the value lives on rec[titleKey], else the default. */
export function headInput(coll, rec, titleKey, fallback, ico) {
  if (!titleKey) return html`<h4>${icon(ico)} ${fallback}</h4>`;
  return html`<h4 class="h-edit">${icon(ico)}<input class="ghost h-input" data-edit="${coll}:${rec.id}:${titleKey}" value="${rec[titleKey] || ''}" placeholder="${fallback}" aria-label="Rename “${fallback}”" title="Click to rename"></h4>`;
}
