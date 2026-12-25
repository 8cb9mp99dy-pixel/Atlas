// 2.0 Phase 5c: the Import window, shared by every list that has an "Import" button.
// Paste text or choose a .txt / .csv; a preview always comes first (what will be added, lines not
// understood and why, duplicates), you untick or fix lines, then confirm. One Undo takes the
// whole import back. Everything is set as text (textContent / value), never as HTML.
import { html, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { act, toast } from '../modules/ui.js';
import { IMPORTS, templateText, parseImport, parseLine } from '../modules/importer.js';

const st = { open: null, rows: [], text: '', file: '' };
const root = () => document.getElementById('modal-root');
const alive = (rows) => (rows || []).filter((r) => !r.deletedAt);

/** The "Import" button a list shows. */
export function importBtn(kind, coll = '', id = '') {
  return html`<button type="button" class="btn small import-btn" data-act="import-open" data-kind="${kind}" data-coll="${coll}" data-id="${id}" title="Add many at once from a text file or pasted text">${icon('upload')} Import</button>`;
}

/** Names already in the target list (to spot duplicates). */
function existingNames({ kind, coll, id }) {
  const rec = coll && id ? store.get(coll, id) : null;
  const doc = store.getDoc();
  switch (kind) {
    case 'needs': case 'reqs': return (rec?.needs || []).map((x) => x.t);
    case 'food': return (rec?.food || []).map((x) => x.t);
    case 'milestones': return alive(doc.milestones).filter((m) => m.goalId === id).map((m) => m.title);
    case 'cards': return alive(doc.items).filter((m) => m.projectId === id).map((m) => m.title);
    case 'wishes': return alive(doc.wishes).map((w) => w.title);
    case 'reminders': return alive(doc.reminders).filter((r) => r.status !== 'done').map((r) => r.title);
    case 'places': return alive(doc.places).map((p) => p.name);
    case 'learning': case 'habits': case 'countdowns': return alive(doc[kind]).map((x) => x.title);
    case 'income': return alive(doc.income).map((x) => x.source);
    default: return [];
  }
}

/** Adds the ticked rows; returns a function that takes them all back. */
function apply(target, rows) {
  const { kind, coll, id } = target;
  const vals = rows.map((r) => ({ ...r.values, _done: r.done }));
  const listField = { needs: 'needs', reqs: 'needs', food: 'food' }[kind];
  if (listField) {
    const before = (store.get(coll, id)[listField] || []).map((x) => ({ ...x }));
    const add = vals.map(({ _done, ...v }) => ({ ...v, done: !!_done }));
    store.update(coll, id, { [listField]: [...before, ...add] });
    return () => store.update(coll, id, { [listField]: before });
  }
  const made = [];
  const put = (c, rec) => made.push([c, store.add(c, rec).id]);
  const max = (list) => Math.max(0, ...list.map((x) => x.order ?? 0));
  let order = kind === 'milestones' ? max(store.list('milestones').filter((m) => m.goalId === id)) : kind === 'cards' ? max(store.list('items').filter((m) => m.projectId === id)) : 0;
  for (const v of vals) {
    if (kind === 'wishes') put('wishes', { title: v.title, price: v.price ?? null, category: v.category || '', priority: v.priority || 'normal', url: v.url || '', why: v.why || '', targetDate: '', status: v._done ? 'bought' : 'want', goalId: '', pocketId: '', coverId: null });
    else if (kind === 'milestones') put('milestones', { goalId: id, title: v.title, due: v.due || null, done: !!v._done, order: ++order });
    else if (kind === 'cards') put('items', { projectId: id, column: v._done ? 'done' : 'idea', title: v.title, due: v.due || null, order: ++order });
    else if (kind === 'reminders') put('reminders', { title: v.title, due: v.due || null, time: v.time || null, priority: v.priority || 'normal', status: v._done ? 'done' : 'open', completedAt: v._done ? new Date().toISOString() : null, recurrence: { freq: 'none', interval: 1 }, tags: [], notes: '', allDay: !v.time });
    else if (kind === 'places') put('places', { name: v.name, city: v.city || '', country: v.country || '', status: v.status || 'wishlist', priority: 'normal', bestMonths: [], notes: '', needs: [] });
    else if (kind === 'learning') put('learning', { title: v.title, kind: 'skill', link: v.link || '', progress: Math.max(0, Math.min(100, Math.round(v.progress || 0))), notes: '', lastAt: null });
    else if (kind === 'habits') put('habits', { title: v.title, done: {} });
    else if (kind === 'countdowns') put('countdowns', { title: v.title, date: v.date || null });
    else if (kind === 'income') put('income', { source: v.source, amount: v.amount ?? null, date: v.date || null, description: v.description || '', vat: false, kind: 'invoice', section: 'freelance', status: 'expected', invoiceNumber: '' });
  }
  return () => { for (const [c, rid] of made) store.purge(c, rid); };
}

function draw() {
  const el = root();
  if (!st.open) { el.innerHTML = ''; return; }
  const spec = IMPORTS[st.open.kind];
  const ok = st.rows.filter((r) => r.on).length;
  const bad = st.rows.filter((r) => r.error).length;
  const dups = st.rows.filter((r) => r.dup).length;
  el.innerHTML = String(html`<div class="modal-backdrop" data-act="import-close"></div>
  <section class="modal import-modal" role="dialog" aria-modal="true" aria-labelledby="imp-title">
    <header class="modal-head"><h2 id="imp-title">Import into ${spec.name}</h2><button type="button" class="icon-btn" data-act="import-close" aria-label="Close">${icon('x')}</button></header>
    <p class="muted small">One per line, fields separated by <b>|</b>: ${spec.fields.map((f) => f.label).join(' | ')}. Only the name is needed. Lines starting with # are comments.</p>
    <div class="row imp-tools"><button type="button" class="btn small" data-act="import-template">${icon('download')} Download template</button>
      <label class="btn small">${icon('upload')} Choose a file<input type="file" accept=".txt,.csv,text/plain,text/csv" data-import-file hidden></label>
      <span class="muted tiny">${st.file}</span></div>
    <textarea class="input imp-text" data-import-text rows="6" placeholder="${spec.examples.join('\n')}" aria-label="Text to import"></textarea>
    ${st.rows.length ? html`<p class="small imp-sum"><b>${ok}</b> to add${bad ? html` · <span class="loss">${bad} not understood</span>` : ''}${dups ? html` · ${dups} already there` : ''}</p>
    <ol class="imp-rows">${st.rows.map((r, i) => html`<li class="${r.error ? 'is-bad' : ''} ${r.dup ? 'is-dup' : ''}">
      <label class="check"><input type="checkbox" data-act="import-row" data-i="${i}" ${r.on ? 'checked' : ''} ${r.error ? 'disabled' : ''} aria-label="Add line ${r.n}"><span class="box"></span></label>
      <span class="imp-n muted tiny">${r.n}</span>
      <input class="ghost grow imp-line" data-import-line="${i}" aria-label="Line ${r.n}">
      <span class="imp-why tiny">${r.error ? r.error : r.dup ? 'already in the list' : r.done ? 'done' : ''}</span></li>`)}</ol>` : html`<p class="muted small">Paste or choose a file: a preview comes first, nothing is added before you confirm.</p>`}
    <footer class="modal-foot"><button type="button" class="btn" data-act="import-close">Cancel</button>
      <button type="button" class="btn btn-primary" data-act="import-go" ${ok ? '' : 'disabled'}>${icon('check')} Add ${ok || ''}</button></footer>
  </section>`);
  // Text goes in as values, never as markup.
  const ta = el.querySelector('[data-import-text]'); ta.value = st.text;
  el.querySelectorAll('[data-import-line]').forEach((inp) => { inp.value = st.rows[+inp.dataset.importLine].raw; });
}
function reparse() {
  const keep = new Map(st.rows.map((r) => [r.raw, r.on]));
  st.rows = parseImport(st.text, st.open.kind, { existing: existingNames(st.open), csv: /\.csv$/i.test(st.file) });
  for (const r of st.rows) if (keep.has(r.raw) && !r.error) r.on = keep.get(r.raw);
}

act('import-open', (el) => {
  st.open = { kind: el.dataset.kind, coll: el.dataset.coll || '', id: el.dataset.id || '' };
  st.rows = []; st.text = ''; st.file = '';
  draw();
  root().querySelector('[data-import-text]')?.focus();
});
act('import-close', () => { st.open = null; draw(); });
act('import-row', (el) => { const r = st.rows[+el.dataset.i]; if (r && !r.error) r.on = el.checked; draw(); });
act('import-template', () => {
  const kind = st.open.kind;
  const blob = new Blob([templateText(kind)], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `atlas-import-${kind}.txt`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});
act('import-go', () => {
  const rows = st.rows.filter((r) => r.on && !r.error);
  if (!rows.length) return;
  const target = st.open;
  const undo = apply(target, rows);
  st.open = null; draw();
  toast(`${rows.length} added to ${IMPORTS[target.kind].name}.`, { undo, ms: 12000 });
});
if (typeof document !== 'undefined') {
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.matches?.('[data-import-text]')) { st.text = el.value.slice(0, 200000); clearTimeout(st.t); st.t = setTimeout(() => { reparse(); draw(); const ta = root().querySelector('[data-import-text]'); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 350); }
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.matches?.('[data-import-line]')) {
      // A fixed line is read again on its own.
      const i = +el.dataset.importLine; const r = st.rows[i];
      const p = parseLine(el.value, st.open.kind, { sep: '|' });
      st.rows[i] = { ...r, raw: el.value, ...p, dup: false, on: !p.error };
      draw();
    } else if (el.matches?.('[data-import-file]') && el.files[0]) {
      const f = el.files[0];
      if (f.size > 1024 * 1024) { toast('That file is over 1 MB: too big for a list.'); return; }
      f.text().then((t) => { st.text = t; st.file = f.name; reparse(); draw(); });
    }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && st.open) { e.stopPropagation(); st.open = null; draw(); } }, true);
}
