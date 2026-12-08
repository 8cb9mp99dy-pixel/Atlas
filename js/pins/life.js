// Learning and a small journal (mood + one line a day), on the board. Both are synced records
// (doc.learning, doc.journal) and can also be filled in from a connected Claude chat.
import { html, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { act, toast, removeWithUndo } from '../modules/ui.js';
import { fmtDay } from '../modules/dates.js';
import { weeksDays } from '../modules/habits.js';

const alive = (rows) => (rows || []).filter((r) => !r.deletedAt);
const KIND_ICON = { course: 'graduation-cap', book: 'book-open', language: 'globe', skill: 'zap', other: 'sparkles' };

/** "Spanish B1" → language, "Read Sapiens" → book… (the user can change it by tapping the icon). */
export function guessKind(t) {
  const s = String(t || '').toLowerCase();
  if (/\b(book|read|livre|lire|novel)\b/.test(s)) return 'book';
  if (/\b(course|cours|class|mooc|coursera|udemy|certificat|certificate|module)\b/.test(s)) return 'course';
  if (/\b(spanish|german|dutch|chinese|italian|english|french|japanese|espagnol|allemand|néerlandais|chinois|langue|language|[abc][12])\b/.test(s)) return 'language';
  return 'skill';
}
const KINDS = ['course', 'book', 'language', 'skill', 'other'];

act('form-learn-add', (f, v, input) => {
  if (!v) return;
  const link = (/(https?:\/\/\S+)/.exec(v) || [])[1] || '';
  const title = v.replace(link, '').trim() || link;
  store.add('learning', { title, kind: guessKind(title), link, progress: 0, notes: '', lastAt: null });
  input.value = '';
});
act('learn-step', (el) => {
  const l = store.get('learning', el.dataset.id);
  const was = l.progress || 0;
  const progress = Math.max(0, Math.min(100, was + Number(el.dataset.value)));
  store.update('learning', l.id, { progress, lastAt: new Date().toISOString() });
  if (progress === 100 && was < 100) toast(`Learned: ${l.title}. Well done.`, { undo: () => store.update('learning', l.id, { progress: was }) });
});
act('learn-kind', (el) => {
  const l = store.get('learning', el.dataset.id);
  store.update('learning', l.id, { kind: KINDS[(KINDS.indexOf(l.kind) + 1) % KINDS.length] });
});
act('learn-delete', (el) => removeWithUndo('learning', el.dataset.id, 'Removed from learning'));

export const LEARNING_PIN = {
  id: 'learning', title: 'Learning', icon: 'graduation-cap', href: '#/learning',
  body(ctx) {
    const list = alive(ctx.doc.learning).slice().sort((a, b) => ((a.progress || 0) >= 100) - ((b.progress || 0) >= 100) || String(b.lastAt || b.createdAt || '').localeCompare(String(a.lastAt || a.createdAt || '')));
    const open = list.filter((l) => (l.progress || 0) < 100);
    const pick = open.slice().sort((a, b) => String(a.lastAt || '').localeCompare(String(b.lastAt || '')))[0];
    return html`<form data-form="learn-add" class="quick-add"><input name="q" placeholder="Learn: Spanish B1, a course link, a book…" aria-label="Something to learn" autocomplete="off"></form>
      ${pick ? html`<p class="learn-today small">${icon('zap')} <span>15 minutes today: <b>${pick.title}</b></span></p>` : ''}
      ${list.length ? html`<ul class="learn-list">${list.map((l) => {
        const p = l.progress || 0;
        return html`<li class="${p >= 100 ? 'is-done' : ''}">
          <button type="button" class="learn-kind" data-act="learn-kind" data-id="${l.id}" title="${l.kind || 'skill'} (tap to change)" aria-label="Kind: ${l.kind || 'skill'}">${icon(KIND_ICON[l.kind] || 'sparkles')}</button>
          <span class="learn-txt">${l.link ? html`<a href="${l.link}" target="_blank" rel="noopener noreferrer"><b>${l.emoji ? `${l.emoji} ` : ''}${l.title}</b> ${icon('external-link')}</a>` : html`<input class="ghost learn-title" data-edit="learning:${l.id}:title" value="${l.title}" aria-label="Title">`}
            <span class="progress"><i style="width:${p}%"></i></span>
            <span class="muted tiny">${p >= 100 ? 'Learned' : `${p}%`}${l.lastAt ? ` · last ${fmtDay(l.lastAt.slice(0, 10))}` : ''}</span></span>
          <span class="learn-btns">${p < 100 ? html`<button type="button" class="chip" data-act="learn-step" data-id="${l.id}" data-value="10" aria-label="Add 10 percent">+10%</button>` : ''}
            <button type="button" class="link-btn" data-act="learn-delete" data-id="${l.id}" aria-label="Remove ${l.title}">${icon('x')}</button></span>
        </li>`;
      })}</ul>` : html`<p class="muted small">A language, a course, a book, a skill: add what you want to learn and move it forward 10% at a time.</p>`}`;
  },
};

/* ---------------- Journal: mood and one line a day ---------------- */
const MOODS = [[1, 'frown', 'Bad'], [2, 'annoyed', 'Meh'], [3, 'meh', 'Okay'], [4, 'smile', 'Good'], [5, 'laugh', 'Great']];
const entryOf = (doc, day) => alive(doc.journal).find((j) => j.date === day);
function ensureEntry(day) {
  const doc = store.getDoc();
  return entryOf(doc, day) || store.addFixed('journal', `journal-${day}`, { date: day, mood: null, text: '' });
}
act('journal-mood', (el) => {
  const e = ensureEntry(el.dataset.day);
  store.update('journal', e.id, { mood: e.mood === +el.dataset.value ? null : +el.dataset.value });
});
act('journal-text', (el) => {
  const v = String(el.value || '');
  const e = entryOf(store.getDoc(), el.dataset.day);
  if (!e && !v.trim()) return;
  store.update('journal', (e || ensureEntry(el.dataset.day)).id, { text: v });
});
act('form-journal-line', (f, v, input) => {
  const e = ensureEntry(f.dataset.day);
  store.update('journal', e.id, { text: v });
  toast('Saved in your journal.');
  input.blur();
});

export const JOURNAL_PIN = {
  id: 'journal', title: 'Journal', icon: 'notebook-pen', href: '#/journal',
  tools: (ctx) => html`<button type="button" class="icon-btn small" data-act="journal-media" data-day="${ctx.td}" aria-label="Add photos or videos to today" title="Photos or videos">${icon('camera')}</button><a class="icon-btn small" href="#/journal" aria-label="Open the journal">${icon('chevron-right')}</a>`,
  body(ctx) {
    const today = entryOf(ctx.doc, ctx.td);
    const days = weeksDays(ctx.td, 2); // last week and this one, Monday first
    const y = +ctx.td.slice(0, 4);
    const start = Date.UTC(y, 0, 1); const end = Date.UTC(y + 1, 0, 1);
    const dayNo = Math.floor((Date.UTC(y, +ctx.td.slice(5, 7) - 1, +ctx.td.slice(8)) - start) / 86400000) + 1;
    const total = Math.round((end - start) / 86400000);
    return html`<p class="small">How was today?</p>
      <div class="moods" role="radiogroup" aria-label="Today's mood">${MOODS.map(([n, ic, label]) => html`<button type="button" role="radio" aria-checked="${today?.mood === n}" class="mood m${n} ${today?.mood === n ? 'on' : ''}" data-act="journal-mood" data-day="${ctx.td}" data-value="${n}" title="${label}" aria-label="${label}">${icon(ic)}</button>`)}</div>
      <textarea class="jr-text" data-act="journal-text" data-day="${ctx.td}" rows="3" placeholder="Write about today… (saved when you leave the box)" aria-label="About today">${today?.text || ''}</textarea>
      <div class="jr-media-row">${todayMedia(ctx, today)}<button type="button" class="btn small" data-act="journal-media" data-day="${ctx.td}">${icon('camera')} Add photos</button></div>
      <div class="mood-strip" aria-label="Last week and this week, Monday first">${days.map((d) => { const e = entryOf(ctx.doc, d); return html`<span class="ms m${e?.mood || 0}" title="${fmtDay(d)}${e?.mood ? ` · ${MOODS[e.mood - 1][2]}` : ''}${e?.text ? ` · ${e.text}` : ''}"></span>`; })}</div>
      <p class="muted tiny year-line compact" title="Day ${dayNo} of ${total}"><span class="progress"><i style="width:${(dayNo / total * 100).toFixed(1)}%"></i></span>${dayNo}/${total}</p>`;
  },
};

function todayMedia(ctx, e) {
  if (!e) return '';
  const list = alive(ctx.doc.images).filter((i) => i.entity === 'journal' && i.entityId === e.id);
  if (!list.length) return '';
  return html`<a class="jr-strip" href="#/journal" aria-label="Today's photos and videos">${list.slice(0, 5).map((m) => { const t = ctx.thumb(m.id); return html`<span class="jr-mini ${m.kind === 'video' ? 'is-video' : ''}" style="${t ? `background-image:url('${t}')` : ''}">${m.kind === 'video' ? icon('play') : ''}</span>`; })}${list.length > 5 ? html`<span class="muted tiny">+${list.length - 5}</span>` : ''}</a>`;
}

export const LIFE_PINS = [LEARNING_PIN, JOURNAL_PIN];
