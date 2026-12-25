// 2.0 Phase 4: the shared parts of the goal and trip pages (GOAL-2, TRIP-1: tabs).
// - coverHero: the picture in its own proportions (never cropped or stretched), the title, why,
//   progress, facts. Landscape = full width; portrait = beside the title on a computer, on top on
//   a phone; at most ~60 % of the window high. Click = full size; "Set the focus" is a separate mode.
// - pageTabs: only the parts with content are tabs; empty ones wait behind "+ Add…". A part
//   with content is always shown, so nothing a goal holds can disappear.
// - chatsBlock: links to Claude chats and projects (claude.ai/chat/… or claude.ai/project/… only).
import { html, raw, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { act, toast } from '../modules/ui.js';
import { fullUrl, thumbUrl } from '../modules/images.js';

const ui = { tab: {}, focusing: null };

/** Pure: is this a link to a Claude chat or project? Returns the clean https address or ''. */
export function claudeChatUrl(u) {
  let url;
  try { url = new URL(String(u || '').trim().replace(/^(?!https?:)/i, 'https://')); } catch { return ''; }
  if (url.protocol !== 'https:' || url.hostname !== 'claude.ai' || url.username || url.password || url.port) return '';
  if (!/^\/(chat|project)\/[A-Za-z0-9-]{6,}\/?$/.test(url.pathname)) return '';
  return `https://claude.ai${url.pathname.replace(/\/$/, '')}`;
}

/** Pure: which tabs to show. parts = [{ id, name, has }]; shown = ids added on purpose. */
export function visibleParts(parts, shown = []) {
  const on = parts.filter((p) => p.always || p.has || shown.includes(p.id));
  const off = parts.filter((p) => !on.includes(p));
  return { on, off };
}

/** Orientation of a picture from its record: 'landscape' | 'portrait' | 'square'. Pure. */
export function shapeOf(img) {
  const w = +img?.w || 0; const h = +img?.h || 0;
  if (!w || !h) return 'landscape';
  const r = w / h;
  return r > 1.15 ? 'landscape' : r < 0.87 ? 'portrait' : 'square';
}

act('page-tab', (el) => { ui.tab[el.dataset.id] = el.dataset.value; });
act('page-add-part', (el) => {
  const v = el.value; if (!v) return;
  const [coll, id] = el.dataset.id.split(':');
  const rec = store.get(coll, id);
  store.update(coll, id, { shownParts: [...new Set([...(rec.shownParts || []), v])] });
  ui.tab[el.dataset.id] = v;
});
act('cover-focus-mode', (el) => { ui.focusing = ui.focusing === el.dataset.id ? null : el.dataset.id; toast(ui.focusing ? 'Click the picture where the small cards should look.' : 'Focus saved.'); });
act('cover-focus', (el, e) => {
  const r = el.getBoundingClientRect();
  const fx = Math.round(((e.clientX - r.left) / r.width) * 100); const fy = Math.round(((e.clientY - r.top) / r.height) * 100);
  const [coll, id] = el.dataset.id.split(':');
  store.update(coll, id, { focus: [fx, fy] });
  ui.focusing = null;
  toast('The small cards now look at that part of the picture.');
});
act('cover-open', (el) => {
  const src = el.dataset.src; if (!src) return;
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="lightbox" data-act="lightbox-close" role="dialog" aria-label="Picture"><img src="${src.replace(/"/g, '&quot;')}" alt=""><button type="button" class="btn small lb-x" data-act="lightbox-close">Close</button></div>`;
  root.querySelector('.lb-x').focus();
});
act('lightbox-close', () => { document.getElementById('modal-root').innerHTML = ''; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.querySelector('.lightbox')) { e.stopPropagation(); document.getElementById('modal-root').innerHTML = ''; } }, true);

export function coverHero({ coll, rec, titleHtml, belowHtml, coverAct, coverLabel = 'cover' }) {
  const key = `${coll}:${rec.id}`;
  const img = rec.coverId ? store.get('images', rec.coverId) : null;
  const src = rec.coverId ? fullUrl(rec.coverId) || thumbUrl(rec.coverId) : '';
  const shape = shapeOf(img);
  const focusing = ui.focusing === key;
  const pic = src ? html`<figure class="hero-pic ${shape} ${focusing ? 'is-focusing' : ''}">
      <img src="${src}" alt="" ${img?.w ? raw(`width="${img.w}" height="${img.h}"`) : ''} ${focusing ? raw(`data-act="cover-focus" data-id="${key}"`) : raw(`data-act="cover-open" data-src="${src}" role="button" tabindex="0" aria-label="Open the picture full size"`)}>
      ${focusing && rec.focus ? html`<span class="hero-dot" style="left:${rec.focus[0]}%;top:${rec.focus[1]}%"></span>` : ''}
      <figcaption class="hero-tools">
        <button type="button" class="btn small" data-act="${coverAct}" data-id="${rec.id}">${icon('image')} Change</button>
        <button type="button" class="btn small ${focusing ? 'on' : ''}" data-act="cover-focus-mode" data-id="${key}" title="Choose what the small cards show">${icon('crosshair')} ${focusing ? 'Click the picture…' : 'Set the focus'}</button>
        <button type="button" class="btn small" data-act="${coverAct}-remove" data-id="${rec.id}">Remove</button>
      </figcaption></figure>` : '';
  return html`<header class="hero ${src ? `has-pic ${shape}` : 'no-pic'}">
    ${pic}
    <div class="hero-txt">${titleHtml}${belowHtml}
      ${src ? '' : html`<button type="button" class="btn small hero-add" data-act="${coverAct}" data-id="${rec.id}">${icon('image')} Add a ${coverLabel}</button>`}</div>
  </header>`;
}

/** Tabs + the active part. parts = [{ id, name, count?, has, always?, html }]. */
export function pageTabs(coll, rec, parts) {
  const key = `${coll}:${rec.id}`;
  const { on, off } = visibleParts(parts, rec.shownParts || []);
  const active = on.find((p) => p.id === ui.tab[key]) || on[0];
  return html`<nav class="page-tabs" role="tablist" aria-label="Parts">
      ${on.map((p) => html`<button type="button" role="tab" class="pt-btn ${p === active ? 'on' : ''}" aria-selected="${p === active}" data-act="page-tab" data-id="${key}" data-value="${p.id}">${p.name}${p.count ? html` <span class="muted tiny">${p.count}</span>` : ''}</button>`)}
      ${off.length ? html`<select class="pt-add" data-act="page-add-part" data-id="${key}" aria-label="Add a part"><option value="">+ Add…</option>${off.map((p) => html`<option value="${p.id}">${p.name}</option>`)}</select>` : ''}
    </nav>
    <div class="page-part" role="tabpanel">${active ? active.html : ''}</div>`;
}

/* ---- Claude chats ---- */
act('form-chat-add', (f) => {
  const url = claudeChatUrl(f.querySelector('[name="url"]').value);
  if (!url) { toast('Only Claude links: claude.ai/chat/… or claude.ai/project/…'); return; }
  const name = f.querySelector('[name="name"]').value.trim() || (url.includes('/project/') ? 'Claude project' : 'Claude chat');
  const { coll, id } = f.dataset;
  const rec = store.get(coll, id);
  store.update(coll, id, { chats: [...(rec.chats || []), { name, url }] });
  f.reset();
});
act('chat-delete', (el) => {
  const rec = store.get(el.dataset.coll, el.dataset.id);
  const before = rec.chats || [];
  store.update(el.dataset.coll, el.dataset.id, { chats: before.filter((_, i) => i !== +el.dataset.i) });
  toast('Chat link removed', { undo: () => store.update(el.dataset.coll, el.dataset.id, { chats: before }) });
});
export function chatsBlock(coll, rec) {
  const list = (rec.chats || []).filter((c) => claudeChatUrl(c.url));
  return html`<section class="block chats-block"><h4>${icon('message-circle')} Claude chats</h4>
    ${list.length ? html`<ul class="chat-list">${list.map((c, i) => html`<li><a href="${claudeChatUrl(c.url)}" target="_blank" rel="noopener noreferrer">${icon('message-circle')}<span class="grow">${c.name}</span><span class="muted tiny">${c.url.includes('/project/') ? 'project' : 'chat'}</span></a>
      <button type="button" class="icon-btn small" data-act="chat-delete" data-coll="${coll}" data-id="${rec.id}" data-i="${i}" aria-label="Remove ${c.name}">${icon('x')}</button></li>`)}</ul>` : html`<p class="muted small">Paste the link of a Claude chat or project about this, to find it again in one click.</p>`}
    <form class="add-row chat-add" data-form="chat-add" data-coll="${coll}" data-id="${rec.id}">
      <input class="input" name="url" placeholder="https://claude.ai/chat/…" aria-label="Claude chat link" inputmode="url" autocomplete="off">
      <input class="input" name="name" placeholder="Name (optional)" aria-label="Name of the chat" autocomplete="off">
      <button class="btn" type="submit">${icon('plus')} Add</button></form>
  </section>`;
}

/** Pictures in their own shapes (no cropping): a masonry of the gallery. */
export function galleryBlock(entity, rec, list) {
  return html`<section class="block"><div class="block-head"><h4>${icon('image')} Pictures</h4><button type="button" class="btn small" data-act="gallery-add" data-entity="${entity}" data-id="${rec.id}">${icon('upload')} Add</button></div>
    ${list.length ? html`<div class="masonry">${list.map((i) => { const t = thumbUrl(i.id); const full = fullUrl(i.id) || t; return html`<figure class="${shapeOf(i)}"><img src="${t || ''}" alt="${i.caption || 'Photo'}" loading="lazy" ${i.w ? raw(`width="${i.w}" height="${i.h}"`) : ''} data-act="cover-open" data-src="${full || ''}" role="button" tabindex="0">
      <figcaption><input class="ghost grow" data-edit="images:${i.id}:caption" value="${i.caption || ''}" placeholder="Caption" aria-label="Caption"><button type="button" class="icon-btn small" data-act="gallery-delete" data-id="${i.id}" aria-label="Remove photo">${icon('trash-2')}</button></figcaption></figure>`; })}</div>` : html`<p class="muted small">No pictures yet.</p>`}
  </section>`;
}

/** A checklist whose items can carry a kind, a due date and a link (trip requirements, food).
 * Items stay { t, done } plus optional { kind, due, url }: old lists keep working. */
export function richListBlock(coll, rec, fieldName, { title, ico = 'list-checks', placeholder, kinds = [], titleKey = '', tools = '' }) {
  const list = rec[fieldName] || [];
  const done = list.filter((x) => x.done).length;
  const safeUrl = (u) => { const s = String(u || '').trim(); return /^https?:\/\//i.test(s) ? s : s && /^[^\s/]+\.[^\s]+/.test(s) ? `https://${s}` : ''; };
  return html`<section class="block ck-block rich-list">${titleKey ? headInputLite(coll, rec, titleKey, title, ico) : html`<h4>${icon(ico)} ${title}</h4>`}${list.length ? html`<span class="ck-count muted tiny">${done}/${list.length} ready</span>` : ''}
    ${list.length ? html`<ul class="ck-list">${list.map((x, i) => html`<li class="${x.done ? 'is-done' : ''}" data-key="rl-${fieldName}-${i}">
      <label class="check"><input type="checkbox" data-act="lst-toggle" data-coll="${coll}" data-id="${rec.id}" data-field="${fieldName}" data-i="${i}" ${x.done ? 'checked' : ''} aria-label="Ready: ${x.t}"><span class="box"></span></label>
      <input class="ghost grow" data-lst="${coll}:${rec.id}:${fieldName}:${i}:t" value="${x.t}" aria-label="Item">
      ${kinds.length ? html`<select class="ghost sel rl-kind" data-lst="${coll}:${rec.id}:${fieldName}:${i}:kind" aria-label="Kind">${[['', '—'], ...kinds].map(([v, t]) => html`<option value="${v}" ${(x.kind || '') === v ? raw('selected') : ''}>${t}</option>`)}</select>` : ''}
      <input class="ghost rl-due" type="date" data-lst="${coll}:${rec.id}:${fieldName}:${i}:due" value="${x.due || ''}" aria-label="Due date (optional)">
      <input class="ghost rl-url" data-lst="${coll}:${rec.id}:${fieldName}:${i}:url" value="${x.url || ''}" placeholder="link" aria-label="Link (optional)" inputmode="url">
      ${safeUrl(x.url) ? html`<a class="icon-btn small" href="${safeUrl(x.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open the link">${icon('external-link')}</a>` : ''}
      <button type="button" class="icon-btn small" data-act="lst-delete" data-coll="${coll}" data-id="${rec.id}" data-field="${fieldName}" data-i="${i}" aria-label="Remove">${icon('x')}</button></li>`)}</ul>` : ''}
    ${tools ? html`<div class="ck-tools">${tools}</div>` : ''}
    <form class="add-row" data-form="lst-need" data-coll="${coll}" data-id="${rec.id}" data-field="${fieldName}"><input class="input" name="q" placeholder="${placeholder}" aria-label="${placeholder}"><button class="btn" type="submit">${icon('plus')} Add</button></form>
  </section>`;
}
function headInputLite(coll, rec, key, fallback, ico) {
  return html`<h4 class="h-row">${icon(ico)}<input class="ghost h-input" data-edit="${coll}:${rec.id}:${key}" value="${rec[key] || fallback}" aria-label="Section name"></h4>`;
}
