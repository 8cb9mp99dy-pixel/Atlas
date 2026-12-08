// The journal page: a day at a time (mood, as much text as you like, photos and videos), every
// day you wrote, newest first, and an export as a clean book (print / PDF, or a .zip with the
// photos and videos, or plain Markdown).
import { html, raw, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { panelShell, act, toast, removeWithUndo } from '../modules/ui.js';
import { addImage, pickImages, thumbUrl, fullUrl, fetchFulls } from '../modules/images.js';
import { addVideo, videoUrl, videoUrls, MAX_VIDEO } from '../modules/media.js';
import { bookEntries, bookHtml, bookMarkdown, longDay } from '../modules/journal-book.js';
import { makeZip } from '../modules/zip.js';

const MOODS = [[1, 'frown', 'Bad'], [2, 'annoyed', 'Meh'], [3, 'meh', 'Okay'], [4, 'smile', 'Good'], [5, 'laugh', 'Great']];
const ui = { busy: '', view: null, play: null, year: 'all', exporting: '', recap: '' };
const alive = (rows) => (rows || []).filter((r) => !r.deletedAt);
const redraw = () => document.dispatchEvent(new CustomEvent('atlas:redraw'));
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const entryOf = (day) => alive(store.getDoc().journal).find((j) => j.date === day);
export function ensureEntry(day) { return entryOf(day) || store.addFixed('journal', `journal-${day}`, { date: day, mood: null, text: '' }); }
const mediaOf = (doc, id) => alive(doc.images).filter((i) => i.entity === 'journal' && i.entityId === id).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));

function pickFiles(accept) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = accept; input.multiple = true;
    input.addEventListener('change', () => resolve([...input.files]));
    input.click();
  });
}
/** Photos and videos chosen together: pictures are shrunk, videos sent to the private bucket. */
export async function addJournalMedia(day, files) {
  if (!files.length) return;
  const e = ensureEntry(day);
  let n = 0;
  for (const f of files) {
    try {
      if (/^video\//.test(f.type) || /\.(mov|mp4|m4v|webm)$/i.test(f.name)) {
        ui.busy = `Video ${files.length > 1 ? `${n + 1} of ${files.length}` : ''}: starting…`; redraw();
        await addVideo(f, 'journal', e.id, (step) => { ui.busy = step; redraw(); });
      } else {
        ui.busy = `Adding photo${files.length > 1 ? ` ${n + 1} of ${files.length}` : ''}…`; redraw();
        await addImage(f, 'journal', e.id);
      }
      n++;
    } catch (err) { toast(err.message || String(err), { ms: 9000 }); }
  }
  ui.busy = ''; redraw();
  if (n) toast(`${n} added to ${day === today() ? 'today' : longDay(day)}.`);
}
act('journal-media', async (el) => addJournalMedia(el.dataset.day, await pickFiles('image/*,video/*')));
act('journal-photo', async (el) => addJournalMedia(el.dataset.day, await pickImages({ multiple: true })));
act('jr-mood', (el) => { const e = ensureEntry(el.dataset.day); store.update('journal', e.id, { mood: e.mood === +el.dataset.value ? null : +el.dataset.value }); });
act('jr-write', (el) => { ensureEntry(el.dataset.day); requestAnimationFrame(() => document.querySelector(`[data-jr-day="${el.dataset.day}"] textarea`)?.focus()); });
act('jr-view', (el) => { ui.view = el.dataset.id; ui.play = null; });
act('jr-play', (el) => { ui.play = el.dataset.id; ui.view = null; });
act('jr-close', () => { ui.view = null; ui.play = null; });
act('jr-remove', (el) => removeWithUndo('images', el.dataset.id, 'Removed from the journal'));
act('jr-year', (el) => { ui.year = el.value; });
act('jr-fav', (el) => { const m = store.get('images', el.dataset.id); if (m) store.update('images', m.id, { fav: !m.fav }); });
act('jr-recap', (el) => { ui.recap = el.dataset.value; });

/** Pure: a month of the journal in numbers, and its best photos (starred first, then one per day). */
export function monthRecap(doc, ym) {
  const days = alive(doc.journal).filter((e) => e.date.slice(0, 7) === ym).sort((a, b) => a.date.localeCompare(b.date));
  const moods = days.filter((e) => e.mood).map((e) => e.mood);
  const words = days.reduce((n, e) => n + (String(e.text || '').match(/\S+/g) || []).length, 0);
  const media = days.flatMap((e) => mediaOf(doc, e.id).filter((m) => m.kind !== 'video').map((m) => ({ ...m, day: e.date })));
  const perDay = new Set(); const best = [];
  for (const m of media.filter((x) => x.fav)) best.push(m);
  for (const m of media) { if (!m.fav && !perDay.has(m.day)) { perDay.add(m.day); best.push(m); } }
  const good = days.filter((e) => e.mood >= 4 && e.text).sort((a, b) => b.mood - a.mood || String(b.text).length - String(a.text).length)[0] || null;
  return { written: days.filter((e) => String(e.text || '').trim()).length, mood: moods.length ? moods.reduce((a, b) => a + b, 0) / moods.length : null, moods: days.map((e) => [e.date, e.mood || 0]), words, photos: media.length, best: best.slice(0, 8), good };
}
const shiftYm = (ym, n) => { const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
function recapHtml(doc, td) {
  const ym = ui.recap || td.slice(0, 7);
  const r = monthRecap(doc, ym);
  const name = longDay(`${ym}-01`).split(' ').slice(2).join(' ');
  return html`<section class="block jr-recap">
    <div class="row-between"><h4>${icon('sparkles')} ${name} in your journal</h4>
      <div class="row"><button type="button" class="icon-btn small" data-act="jr-recap" data-value="${shiftYm(ym, -1)}" aria-label="Month before">${icon('chevron-left')}</button>
      <button type="button" class="icon-btn small" data-act="jr-recap" data-value="${shiftYm(ym, 1)}" aria-label="Month after" ${ym >= td.slice(0, 7) ? raw('disabled') : ''}>${icon('chevron-right')}</button></div></div>
    <div class="kpis"><div class="kpi"><span class="muted tiny">Days written</span><b class="num">${r.written}</b></div>
      <div class="kpi"><span class="muted tiny">Average mood</span><b class="num">${r.mood ? `${r.mood.toFixed(1)} · ${MOODS[Math.round(r.mood) - 1][2]}` : '—'}</b></div>
      <div class="kpi"><span class="muted tiny">Words</span><b class="num">${r.words}</b></div>
      <div class="kpi"><span class="muted tiny">Photos</span><b class="num">${r.photos}</b></div></div>
    ${r.moods.length ? html`<div class="mood-strip big" aria-label="Mood each day">${r.moods.map(([d, m]) => html`<span class="ms m${m}" title="${longDay(d)}"></span>`)}</div>` : ''}
    ${r.best.length ? html`<div class="jr-best">${r.best.map((m) => { const t = thumbUrl(m.id); return html`<button type="button" class="jr-best-tile" style="${t ? `background-image:url('${t}')` : ''}" data-act="jr-view" data-id="${m.id}" aria-label="Photo of ${longDay(m.day)}">${m.fav ? html`<span class="jr-star">${icon('star')}</span>` : ''}</button>`; })}</div>
      <p class="muted tiny">Star a photo (on its day below) to keep it in the month's best.</p>` : html`<p class="muted small">No photos this month yet.</p>`}
    ${r.good ? html`<blockquote class="jr-quote">“${String(r.good.text).slice(0, 220)}${String(r.good.text).length > 220 ? '…' : ''}”<span class="muted tiny"> · ${longDay(r.good.date)}</span></blockquote>` : ''}
  </section>`;
}
act('form-jr-day', (f) => {
  const d = f.querySelector('[name="day"]').value;
  if (!d) return;
  ensureEntry(d);
  requestAnimationFrame(() => document.querySelector(`[data-jr-day="${d}"]`)?.scrollIntoView({ block: 'center' }));
});

/* ---------- Export ---------- */
function download(name, data, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
const bookTitle = () => `Journal${ui.year === 'all' ? '' : ` ${ui.year}`}`;
const fileBase = () => `atlas-journal${ui.year === 'all' ? '' : `-${ui.year}`}`;
async function withBusy(label, fn) {
  ui.exporting = label; redraw();
  try { await fn(); } catch (e) { toast(`Export stopped: ${e.message || e}`, { ms: 9000 }); } finally { ui.exporting = ''; redraw(); }
}
act('jr-print', () => withBusy('Preparing the book…', async () => {
  const entries = bookEntries(store.getDoc(), ui.year);
  if (!entries.length) { toast('Nothing to export for this period.'); return; }
  const w = window.open('', '_blank');
  if (!w) { toast('Allow pop-ups for Atlas to print the journal.'); return; }
  w.document.write('<p style="font:16px system-ui;padding:2rem">Preparing your journal…</p>');
  const pics = await fetchFulls(entries.flatMap((e) => e.media.map((m) => m.id)));
  w.document.open();
  w.document.write(bookHtml(entries, { title: bookTitle(), src: (m) => pics[m.id] || '', print: true }));
  w.document.close();
}));
act('jr-zip', () => withBusy('Gathering photos and videos…', async () => {
  const entries = bookEntries(store.getDoc(), ui.year);
  if (!entries.length) { toast('Nothing to export for this period.'); return; }
  const all = entries.flatMap((e) => e.media.map((m, i) => ({ m, e, i })));
  const pics = await fetchFulls(all.map((x) => x.m.id));
  const vids = await videoUrls(all.filter((x) => x.m.kind === 'video').map((x) => x.m.path));
  const files = []; const names = {}; const posters = {};
  const b64 = (dataUrl) => { const s = atob(dataUrl.split(',')[1] || ''); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  for (const { m, e, i } of all) {
    const base = `media/${e.date}-${i + 1}`;
    const pic = pics[m.id];
    if (m.kind === 'video') {
      if (pic) { posters[m.id] = `${base}-poster.jpg`; files.push({ name: posters[m.id], data: b64(pic) }); }
      const url = vids[m.path];
      if (url) {
        ui.exporting = `Downloading videos (${Object.keys(names).length + 1})…`; redraw();
        const r = await fetch(url);
        if (r.ok) { const ext = (m.path.split('.').pop() || 'mp4'); names[m.id] = `${base}.${ext}`; files.push({ name: names[m.id], data: new Uint8Array(await r.arrayBuffer()) }); }
      }
    } else if (pic) {
      const ext = /^data:image\/webp/.test(pic) ? 'webp' : 'jpg';
      names[m.id] = `${base}.${ext}`; files.push({ name: names[m.id], data: b64(pic) });
    }
  }
  const title = bookTitle();
  files.unshift(
    { name: 'journal.html', data: bookHtml(entries, { title, src: (m) => (m.kind === 'video' ? posters[m.id] : names[m.id]) || '', video: (m) => names[m.id] || '' }) },
    { name: 'journal.md', data: bookMarkdown(entries, { title, name: (m) => names[m.id] || '' }) },
    { name: 'journal.json', data: JSON.stringify(entries.map((e) => ({ date: e.date, mood: e.mood || null, text: e.text || '', media: e.media.map((m) => names[m.id] || posters[m.id] || null).filter(Boolean) })), null, 2) },
  );
  ui.exporting = 'Making the .zip…'; redraw();
  download(`${fileBase()}.zip`, makeZip(files), 'application/zip');
  toast('Journal downloaded: open journal.html inside the .zip to read it.', { ms: 9000 });
}));
act('jr-md', () => {
  const entries = bookEntries(store.getDoc(), ui.year);
  if (!entries.length) { toast('Nothing to export for this period.'); return; }
  download(`${fileBase()}.md`, bookMarkdown(entries, { title: bookTitle() }), 'text/markdown');
});

/* ---------- The page ---------- */
function mediaGrid(doc, e, editable = true) {
  const list = mediaOf(doc, e.id);
  if (!list.length) return '';
  return html`<div class="jr-media n${Math.min(list.length, 4)}">${list.map((m) => {
    const t = thumbUrl(m.id);
    const isV = m.kind === 'video';
    return html`<div class="jr-tile ${isV ? 'is-video' : ''}">
      <button type="button" class="jr-thumb" style="${t ? `background-image:url('${t}')` : ''}" data-act="${isV ? 'jr-play' : 'jr-view'}" data-id="${m.id}" aria-label="${isV ? 'Play the video' : 'See the photo'}">
        ${isV ? html`<span class="jr-play">${icon('play')}</span>${m.duration ? html`<span class="jr-dur">${Math.floor(m.duration / 60)}:${String(m.duration % 60).padStart(2, '0')}</span>` : ''}` : ''}</button>
      ${editable ? html`<button type="button" class="jr-x" data-act="jr-remove" data-id="${m.id}" aria-label="Remove">${icon('x')}</button>${isV ? '' : html`<button type="button" class="jr-fav ${m.fav ? 'on' : ''}" data-act="jr-fav" data-id="${m.id}" aria-pressed="${!!m.fav}" aria-label="${m.fav ? 'Starred' : 'Star this photo'}">${icon('star')}</button>`}` : ''}
    </div>`;
  })}</div>`;
}
function dayCard(doc, e, td) {
  return html`<article class="jr-day" data-jr-day="${e.date}">
    <header class="jr-day-head"><h4>${e.date === td ? 'Today' : longDay(e.date)}${e.date === td ? html` <span class="muted small">${longDay(e.date)}</span>` : ''}</h4>
      <div class="moods small" role="radiogroup" aria-label="Mood">${MOODS.map(([n, ic, label]) => html`<button type="button" role="radio" aria-checked="${e.mood === n}" class="mood m${n} ${e.mood === n ? 'on' : ''}" data-act="jr-mood" data-day="${e.date}" data-value="${n}" title="${label}" aria-label="${label}">${icon(ic)}</button>`)}</div></header>
    <textarea class="ghost area jr-text" rows="${Math.min(14, Math.max(3, String(e.text || '').split('\n').length + 1))}" data-edit="journal:${e.id}:text" placeholder="What happened, what you felt, what you want to remember…" aria-label="Journal for ${longDay(e.date)}">${e.text || ''}</textarea>
    ${mediaGrid(doc, e)}
    <div class="row"><button type="button" class="btn small" data-act="journal-media" data-day="${e.date}">${icon('camera')} Photos or videos</button></div>
  </article>`;
}

export function journalPanel(ctx) {
  const doc = ctx.doc;
  const td = ctx.td;
  const entries = alive(doc.journal).slice().sort((a, b) => b.date.localeCompare(a.date));
  const todayE = entries.find((e) => e.date === td);
  const past = entries.filter((e) => e.date !== td && (e.mood || (e.text && e.text.trim()) || mediaOf(doc, e.id).length));
  const years = [...new Set(entries.map((e) => e.date.slice(0, 4)))].sort().reverse();
  const viewing = ui.view && store.get('images', ui.view);
  const playing = ui.play && store.get('images', ui.play);
  let month = '';
  const body = html`
    ${ui.busy ? html`<p class="jr-busy">${icon('refresh-cw')} ${ui.busy}</p>` : ''}
    ${todayE ? dayCard(doc, todayE, td) : html`<article class="jr-day jr-empty" data-jr-day="${td}"><h4>Today <span class="muted small">${longDay(td)}</span></h4>
      <div class="moods" role="radiogroup" aria-label="Today's mood">${MOODS.map(([n, ic, label]) => html`<button type="button" role="radio" aria-checked="false" class="mood m${n}" data-act="jr-mood" data-day="${td}" data-value="${n}" title="${label}" aria-label="${label}">${icon(ic)}</button>`)}</div>
      <div class="row"><button type="button" class="btn small btn-primary" data-act="jr-write" data-day="${td}">${icon('pencil')} Write about today</button>
      <button type="button" class="btn small" data-act="journal-media" data-day="${td}">${icon('camera')} Photos or videos</button></div></article>`}
    ${recapHtml(doc, td)}
    <form data-form="jr-day" class="row jr-other"><span class="muted small">Another day:</span><input name="day" type="date" class="input" max="${td}" aria-label="Day to write about"><button class="btn small">Open</button></form>
    ${past.map((e) => { const ym = e.date.slice(0, 7); const h = ym !== month ? html`<h5 class="jr-month">${longDay(`${ym}-01`).split(' ').slice(2).join(' ')}</h5>` : ''; month = ym; return html`${h}${dayCard(doc, e, td)}`; })}
    <section class="block jr-export">
      <h4>${icon('download')} Export</h4>
      <p class="muted small">A clean book of your days, with mood, text, photos and videos.</p>
      <div class="row"><label class="muted small">Period <select class="input" data-act="jr-year" aria-label="Which year"><option value="all" ${ui.year === 'all' ? raw('selected') : ''}>Every year</option>${years.map((y) => html`<option value="${y}" ${ui.year === y ? raw('selected') : ''}>${y}</option>`)}</select></label></div>
      <div class="row">
        <button type="button" class="btn small btn-primary" data-act="jr-print" ${ui.exporting ? raw('disabled') : ''}>${icon('printer')} Print or save as PDF</button>
        <button type="button" class="btn small" data-act="jr-zip" ${ui.exporting ? raw('disabled') : ''}>${icon('download')} Download all (.zip)</button>
        <button type="button" class="btn small" data-act="jr-md" ${ui.exporting ? raw('disabled') : ''}>${icon('file-text')} Text only (.md)</button>
      </div>
      ${ui.exporting ? html`<p class="jr-busy">${icon('refresh-cw')} ${ui.exporting}</p>` : ''}
      <p class="muted tiny">The .zip holds journal.html (open it to read your book, videos play inside), the photos and videos in full size, journal.md and journal.json. Videos up to ${Math.round(MAX_VIDEO / 1048576)} MB each.</p>
    </section>
    ${viewing ? html`<div class="jr-viewer" data-act="jr-close" role="dialog" aria-label="Photo"><img src="${fullUrl(viewing.id) || thumbUrl(viewing.id)}" alt=""><button type="button" class="icon-btn jr-close" data-act="jr-close" aria-label="Close">${icon('x')}</button></div>` : ''}
    ${playing ? html`<div class="jr-viewer" role="dialog" aria-label="Video">${videoUrl(playing.path) ? html`<video controls autoplay playsinline src="${videoUrl(playing.path)}" poster="${thumbUrl(playing.id)}"></video>` : html`<p class="muted">Loading the video…</p>`}<button type="button" class="icon-btn jr-close" data-act="jr-close" aria-label="Close">${icon('x')}</button></div>` : ''}`;
  return panelShell({ title: 'Journal', sub: 'Your days: mood, words, photos and videos', body });
}
