// A note on its own page (2.0): #/note/<id>. A wide column to write in (saved while you type,
// main.js), the boxes to tick, tags, pictures, colour, pin, delete, previous / next, and a
// button that opens the same page alone in its own window (#/note/<id>?solo=1).
import { askMenu } from './ask.js';
import { html, raw, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { panelShell, act, removeWithUndo, colourPick } from '../modules/ui.js';
import { emojiBtn } from '../modules/style.js';
import { noteParse, rich, byPinned } from '../pins/pins.js';
import { fmtDate } from '../modules/dates.js';
import { chatsBlock } from './itempage.js';
import { toLines, toText, kindOf, isDone, enterAt, backspaceAt, autoMarker, toggleBox, makeBox } from '../modules/notedoc.js';

/* ---- NOTEPAGE-2: write with real boxes and points; the note stays text (notedoc.js) ---- */
const MODE_KEY = 'atlas-note-mode';
const mode = () => { try { return localStorage.getItem(MODE_KEY) === 'text' ? 'text' : 'doc'; } catch { return 'doc'; } };
act('note-mode', () => { try { localStorage.setItem(MODE_KEY, mode() === 'text' ? 'doc' : 'text'); } catch { /* private */ } });
/** The lines as they are on screen now (a line being typed may be ahead of the saved note). */
function domLines(doc) {
  return [...doc.querySelectorAll('.nd-row')].map((r) => ({ indent: r.dataset.indent || '', marker: r.dataset.marker || '', text: r.querySelector('.nd-line').value }));
}
function saveLines(id, lines, focus) {
  const text = toText(lines);
  // Draw the lines at once (before the save and its redraw), so the next key you type lands in the new line.
  const doc = document.querySelector(`.nd[data-id="${id}"]`);
  if (doc && focus) {
    const tmp = document.createElement('div');
    tmp.innerHTML = String(docEditor({ id, text }));
    doc.replaceWith(tmp.firstElementChild);
    const [i, at] = focus;
    const el = document.querySelector(`[data-nl="${id}:${i}"]`);
    if (el) { el.focus(); try { el.setSelectionRange(at, at); } catch { /* fine */ } }
  }
  store.update('notes', id, { text });
}
const grow = (el) => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; };
const typing = new Map();
if (typeof document !== 'undefined') {
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!el.matches?.('.nd-line')) return;
    grow(el);
    const doc = el.closest('.nd'); const id = doc.dataset.id;
    const row = el.closest('.nd-row');
    // "- ", "[ ] " or "1. " typed at the start of a plain line: it becomes a point, a box, a number.
    if (!row.dataset.marker && +row.dataset.i > 0) {
      const l = autoMarker({ indent: row.dataset.indent || '', marker: '', text: el.value });
      if (l.marker) { const lines = domLines(doc); lines[+row.dataset.i] = l; clearTimeout(typing.get(id)); saveLines(id, lines, [+row.dataset.i, l.text.length]); return; }
    }
    clearTimeout(typing.get(id));
    typing.set(id, setTimeout(() => { if (doc.isConnected) store.update('notes', id, { text: toText(domLines(doc)) }); }, 600));
  });
  document.addEventListener('keydown', (e) => {
    const el = e.target;
    if (!el.matches?.('.nd-line') || e.isComposing || e.keyCode === 229) return;
    const doc = el.closest('.nd'); const id = doc.dataset.id;
    const i = +el.closest('.nd-row').dataset.i;
    const at = el.selectionStart; const atStart = at === 0 && el.selectionEnd === 0;
    if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault(); clearTimeout(typing.get(id));
      const r = enterAt(domLines(doc), i, at); saveLines(id, r.lines, r.focus);
    } else if (e.key === 'Backspace' && atStart && i > 0) {
      e.preventDefault(); clearTimeout(typing.get(id));
      const r = backspaceAt(domLines(doc), i); saveLines(id, r.lines, r.focus);
    } else if ((e.key === 'ArrowUp' && atStart) || (e.key === 'ArrowDown' && at === el.value.length)) {
      const to = doc.querySelector(`[data-nl="${id}:${i + (e.key === 'ArrowUp' ? -1 : 1)}"]`);
      if (to) { e.preventDefault(); to.focus(); const p = e.key === 'ArrowUp' ? to.value.length : 0; to.setSelectionRange(p, p); }
    } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault(); clearTimeout(typing.get(id));
      saveLines(id, toggleBox(domLines(doc), i), [i, at]);
    }
  });
}
act('nd-check', (el) => { const doc = el.closest('.nd'); store.update('notes', doc.dataset.id, { text: toText(toggleBox(domLines(doc), +el.dataset.value)) }); });
act('nd-box', (el) => {
  const doc = document.querySelector(`.nd[data-id="${el.dataset.id}"]`); if (!doc) return;
  const active = document.activeElement?.closest?.('.nd-row');
  const lines = domLines(doc);
  if (active && +active.dataset.i > 0) { const i = +active.dataset.i; saveLines(el.dataset.id, makeBox(lines, i), [i, 0]); return; }
  lines.push({ indent: '', marker: '[ ] ', text: '' }); saveLines(el.dataset.id, lines, [lines.length - 1, 0]);
});
function docEditor(n) {
  const lines = toLines(n.text);
  if (lines.length === 1 && !lines[0].text) lines.push({ indent: '', marker: '', text: '' });
  return html`<div class="nd" data-id="${n.id}">${lines.map((l, i) => {
    const k = i === 0 ? 'title' : kindOf(l);
    const rows = Math.max(1, Math.ceil(l.text.length / (i === 0 ? 40 : 72)));
    return html`<div class="nd-row nd-${k} ${k === 'todo' && isDone(l) ? 'is-done' : ''}" data-i="${i}" data-indent="${i === 0 ? "" : l.indent}" data-marker="${i === 0 ? '' : l.marker}" style="${l.indent ? `--ind:${l.indent.replace(/	/g, '  ').length}` : ''}">
      ${k === 'todo' ? html`<button type="button" class="nd-box" data-act="nd-check" data-value="${i}" role="checkbox" aria-checked="${isDone(l)}" aria-label="${isDone(l) ? 'Done' : 'To do'}: ${l.text}">${isDone(l) ? icon('check') : ''}</button>`
        : k === 'bullet' ? html`<span class="nd-dot" aria-hidden="true">•</span>` : k === 'num' ? html`<span class="nd-num num" aria-hidden="true">${l.marker.trim()}</span>` : ''}
      <textarea class="nd-line" rows="${rows}" data-nl="${n.id}:${i}" aria-label="${i === 0 ? 'Title' : `Line ${i}`}" placeholder="${i === 0 ? 'Title' : i === 1 && lines.length === 2 ? 'Write… “- ” a point, “[ ] ” a box' : ''}" spellcheck="true">${i === 0 ? `${l.indent}${l.marker}${l.text}` : l.text}</textarea></div>`;
  })}</div>`;
}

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
    ${mode() === 'doc' ? html`<div class="np-doc">${docEditor(n)}
      <p class="muted tiny np-hint">Enter continues a list · “- ”, “[ ] ”, “1. ” at the start make a point, a box, a number · ⌘Enter ticks · saved as you type · <button type="button" class="link-btn" data-act="note-mode">Write as plain text</button></p></div>` : ''}
    <div class="np-write" ${mode() === 'doc' ? raw('hidden') : ''}>
      <textarea class="note-text np-text" data-edit="notes:${n.id}:text" aria-label="Note" rows="${Math.max(14, Math.min(60, lines + 4))}"
        placeholder="Title on the first line&#10;[ ] a box to tick&#10;- a point · #tag · a link">${n.text || ''}</textarea>
      <p class="muted tiny np-hint">First line = the title · <b>[ ]</b> a box · <b>-</b>, <b>*</b>, <b>1.</b> lists continue when you press Enter (Shift+Enter: a plain line) · <b>#word</b> a tag · saved as you type · <button type="button" class="link-btn" data-act="note-mode">Write with boxes</button></p>
    </div>
    <aside class="np-side">
      ${mode() === 'doc' ? html`<section class="np-card"><button type="button" class="btn small" data-act="nd-box" data-id="${n.id}">${icon('list-checks')} Add a box</button></section>` : ''}
      ${p.todo && mode() === 'text' ? html`<section class="np-card"><h4>${icon('list-checks')} To tick <span class="muted tiny">${p.done}/${p.todo}</span></h4>
        <div class="note-progress"><i style="width:${Math.round((p.done / p.todo) * 100)}%"></i></div>
        <ul class="np-todos">${p.lines.filter((l) => l.kind === 'todo').map((l) => html`<li class="note-todo ${l.done ? 'done' : ''}"><label class="check"><input type="checkbox" data-act="note-check" data-id="${n.id}" data-value="${l.i}" ${l.done ? raw('checked') : ''} aria-label="${l.text}"><span class="box"></span></label><span>${rich(l.text)}</span></li>`)}</ul>
        </section>` : ''}
      ${p.todo - p.done ? html`<section class="np-card"><button type="button" class="btn small" data-act="note-to-reminders" data-id="${n.id}">${icon('bell')} Send the ${p.todo - p.done} open boxes to Reminders</button></section>` : ''}
      ${p.tags.length ? html`<section class="np-card"><h4>${icon('hash')} Tags</h4><div class="chips">${p.tags.map((t) => html`<a class="chip" href="#/notes">#${t}</a>`)}</div></section>` : ''}
      ${chatsBlock('notes', n)}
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
  const actionsHtml = html`${askMenu('note', n)}
    ${nb.prev ? html`<a class="icon-btn" href="#/note/${nb.prev.id}${solo ? '?solo=1' : ''}" aria-label="Previous note" title="Previous note">${icon('chevron-left')}</a>` : ''}
    ${nb.count > 1 ? html`<span class="muted tiny np-count">${nb.index + 1} / ${nb.count}</span>` : ''}
    ${nb.next ? html`<a class="icon-btn" href="#/note/${nb.next.id}${solo ? '?solo=1' : ''}" aria-label="Next note" title="Next note">${icon('chevron-right')}</a>` : ''}
    ${solo ? '' : html`<button type="button" class="icon-btn" data-act="note-window" data-id="${n.id}" aria-label="Open in its own window" title="Open in its own window">${icon('external-link')}</button>`}
    <button type="button" class="icon-btn" data-act="note-page-delete" data-id="${n.id}" aria-label="Delete note" title="Delete">${icon('trash-2')}</button>`;
  return panelShell({ title: p.title || 'New note', sub: html`<a href="#/notes">All notes</a>`, body, actionsHtml, wide: true });
}
