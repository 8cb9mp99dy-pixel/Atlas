// A note on its own page (2.0): #/note/<id>. A wide column to write in (saved while you type,
// main.js), the boxes to tick, tags, pictures, colour, pin, delete, previous / next, and a
// button that opens the same page alone in its own window (#/note/<id>?solo=1).
import { html, raw, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { panelShell, act, removeWithUndo, colourPick } from '../modules/ui.js';
import { emojiBtn } from '../modules/style.js';
import { noteParse, rich, byPinned } from '../pins/pins.js';
import { fmtDate } from '../modules/dates.js';

const alive = (rows) => (rows || []).filter((r) => !r.deletedAt);

/** Pure: the notes before and after `id`, in the wall's order (pinned first, newest first). */
export function noteNeighbours(notes, id) {
  const list = alive(notes).slice().sort(byPinned);
  const i = list.findIndex((n) => n.id === id);
  return { prev: i > 0 ? list[i - 1] : null, next: i >= 0 && i < list.length - 1 ? list[i + 1] : null, index: i, count: list.length };
}

act('note-window', (el) => {
  const url = `${location.origin}${location.pathname}#/note/${el.dataset.id}?solo=1`;
  const w = window.open(url, `atlas-note-${el.dataset.id}`, 'popup,width=900,height=960');
  if (!w) location.hash = `#/note/${el.dataset.id}`;
});
act('note-page-delete', (el) => {
  const { next, prev } = noteNeighbours(store.getDoc().notes, el.dataset.id);
  removeWithUndo('notes', el.dataset.id, 'Note removed');
  location.hash = next ? `#/note/${next.id}` : prev ? `#/note/${prev.id}` : '#/notes';
});

export function notePanel(ctx, id, query = {}) {
  const n = alive(ctx.doc.notes).find((x) => x.id === id);
  if (!n) return panelShell({ title: 'Note', body: html`<p class="muted">This note is gone. It may be in the Trash (Settings → Data &amp; Trash).</p><p><a class="btn" href="#/notes">All notes</a></p>` });
  const p = noteParse(n.text);
  const nb = noteNeighbours(ctx.doc.notes, id);
  const pics = alive(ctx.doc.images).filter((i) => i.entity === 'note' && i.entityId === n.id);
  const solo = query.solo === '1';
  const lines = String(n.text || '').split('\n').length;
  const body = html`<div class="np ${n.tint === 'dark' ? 'is-dark' : ''}" data-note="${n.id}" style="${/^#[0-9a-f]{6}$/i.test(n.color || '') ? `--nc:${n.color}` : ''}">
    <div class="np-write">
      <textarea class="note-text np-text" data-edit="notes:${n.id}:text" aria-label="Note" rows="${Math.max(14, Math.min(60, lines + 4))}"
        placeholder="Title on the first line&#10;[ ] a box to tick&#10;- a point · #tag · a link">${n.text || ''}</textarea>
      <p class="muted tiny np-hint">First line = the title · <b>[ ]</b> a box · <b>-</b>, <b>*</b>, <b>1.</b> lists continue when you press Enter (Shift+Enter: a plain line) · <b>#word</b> a tag · saved as you type</p>
    </div>
    <aside class="np-side">
      ${p.todo ? html`<section class="np-card"><h4>${icon('list-checks')} To tick <span class="muted tiny">${p.done}/${p.todo}</span></h4>
        <div class="note-progress"><i style="width:${Math.round((p.done / p.todo) * 100)}%"></i></div>
        <ul class="np-todos">${p.lines.filter((l) => l.kind === 'todo').map((l) => html`<li class="note-todo ${l.done ? 'done' : ''}"><label class="check"><input type="checkbox" data-act="note-check" data-id="${n.id}" data-value="${l.i}" ${l.done ? raw('checked') : ''} aria-label="${l.text}"><span class="box"></span></label><span>${rich(l.text)}</span></li>`)}</ul>
        ${p.todo - p.done ? html`<button type="button" class="btn small" data-act="note-to-reminders" data-id="${n.id}">${icon('bell')} Send the boxes to Reminders</button>` : ''}</section>` : ''}
      ${p.tags.length ? html`<section class="np-card"><h4>${icon('hash')} Tags</h4><div class="chips">${p.tags.map((t) => html`<a class="chip" href="#/notes">#${t}</a>`)}</div></section>` : ''}
      <section class="np-card"><h4>${icon('image')} Pictures</h4>
        ${pics.length ? html`<div class="np-pics">${pics.map((i) => { const t = ctx.thumb(i.id); return html`<span class="np-pic" style="${t ? `background-image:url('${t}')` : ''}"><button type="button" class="note-pic-x" data-act="note-pic-remove" data-id="${i.id}" aria-label="Remove picture">${icon('x')}</button></span>`; })}</div>` : ''}
        <button type="button" class="btn small" data-act="note-pic" data-id="${n.id}">${icon('plus')} Add a picture</button></section>
      <section class="np-card"><h4>${icon('palette')} Look</h4>
        <div class="row">${colourPick(n.color || '#FFD43B', { act: 'rec-colour', label: 'Note colour', data: { coll: 'notes', id: n.id } })}
          ${emojiBtn('notes', n, { size: 'small' })}
          <button type="button" class="btn small" data-act="note-tint" data-id="${n.id}">${raw('<span class="tint-dot"></span>')} ${n.tint === 'dark' ? 'Dark' : 'Light'}</button>
          <button type="button" class="btn small" data-act="note-pin" data-id="${n.id}" aria-pressed="${!!n.pinned}">${icon('star')} ${n.pinned ? 'Pinned' : 'Pin first'}</button></div>
        <p class="muted tiny">Written ${fmtDate(String(n.createdAt || '').slice(0, 10))}${n.updatedAt ? ` · changed ${fmtDate(String(n.updatedAt).slice(0, 10))}` : ''}</p></section>
    </aside></div>`;
  const actionsHtml = html`
    ${nb.prev ? html`<a class="icon-btn" href="#/note/${nb.prev.id}${solo ? '?solo=1' : ''}" aria-label="Previous note" title="Previous note">${icon('chevron-left')}</a>` : ''}
    ${nb.count > 1 ? html`<span class="muted tiny np-count">${nb.index + 1} / ${nb.count}</span>` : ''}
    ${nb.next ? html`<a class="icon-btn" href="#/note/${nb.next.id}${solo ? '?solo=1' : ''}" aria-label="Next note" title="Next note">${icon('chevron-right')}</a>` : ''}
    ${solo ? '' : html`<button type="button" class="icon-btn" data-act="note-window" data-id="${n.id}" aria-label="Open in its own window" title="Open in its own window">${icon('external-link')}</button>`}
    <button type="button" class="icon-btn" data-act="note-page-delete" data-id="${n.id}" aria-label="Delete note" title="Delete">${icon('trash-2')}</button>`;
  return panelShell({ title: p.title || 'New note', sub: html`<a href="#/notes">All notes</a>`, body, actionsHtml, wide: true });
}
