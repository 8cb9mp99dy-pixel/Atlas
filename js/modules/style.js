// Your own touch on anything you made in Atlas (1.6, the user's ask): an emoji and a colour on
// reminders, goals, projects, places, events, notes, habits, countdowns and learning. What comes
// from another app (Trackr, Racine, Hybrid, Apple Calendar) keeps its own look.
import { html, raw, icon, escapeHtml, $ } from './dom.js';
import * as store from './store.js';
import { act, colourPick } from './ui.js';

export const EMOJIS = [
  '⭐', '🔥', '✅', '❤️', '💡', '🎯', '🚀', '📌', '⚡', '🌱', '🌍', '✈️', '🏖️', '🏔️', '🗺️', '🏠', '🏢', '🎓',
  '📚', '✍️', '💻', '📱', '🎧', '🎵', '🎨', '📷', '🎬', '🎮', '⚽', '🏃', '🚴', '🏊', '🧘', '💪', '🥗', '🍎',
  '☕', '🍷', '🍕', '🎂', '🎁', '🎉', '💼', '💰', '💶', '📈', '🧾', '🏦', '🛒', '🚗', '🚆', '⏰', '📅', '🗓️',
  '📝', '📞', '✉️', '🤝', '👨‍👩‍👧', '👶', '🐶', '🐱', '🌸', '🌞', '🌙', '❄️', '🌧️', '🍀', '💤', '💧', '🧠', '🩺',
  '💊', '🛠️', '🔧', '🧹', '🧺', '🔒', '🔑', '❗', '❓', '💬', '🙏', '😊', '😎', '🥳', '😴', '🤔', '😅', '🇫🇷',
  '🇳🇱', '🇧🇪', '🇱🇺', '🇪🇸', '🇮🇹', '🇩🇪', '🇬🇧', '🇺🇸', '🇯🇵', '🇨🇳', '🇵🇹', '🇨🇭', '🇬🇷', '🇲🇦',
];
const COLLS = new Set(['reminders', 'goals', 'projects', 'places', 'events', 'notes', 'habits', 'countdowns', 'learning', 'journal', 'countries']);

/** "🔥 " or "" : put it before a title. */
export const emo = (r) => (r && r.emoji ? `${r.emoji} ` : '');
/** A css custom property with the record's own colour, for cards that use --rc. */
export const rc = (r) => (r && /^#[0-9a-f]{6}$/i.test(r.color || '') ? `--rc:${r.color};` : '');

/** The emoji button: shows the record's emoji, or a "smile +" to add one. */
export function emojiBtn(coll, r, { size = '' } = {}) {
  return html`<button type="button" class="emoji-btn ${size} ${r.emoji ? 'has' : ''}" data-act="emoji-open" data-coll="${coll}" data-id="${r.id}" aria-label="${r.emoji ? `Emoji ${r.emoji}: change` : 'Add an emoji'}" title="${r.emoji ? 'Change the emoji' : 'Add an emoji'}">${r.emoji ? r.emoji : icon('smile-plus')}</button>`;
}
/** Emoji + colour (with the pipette) + "no colour", for a record's own page. */
export function styleTools(coll, r, { label = 'Colour' } = {}) {
  return html`<div class="style-tools" role="group" aria-label="Emoji and colour">${emojiBtn(coll, r)}
    ${colourPick(r.color || '#868E96', { act: 'rec-colour', label, data: { coll, id: r.id } })}
    ${r.color ? html`<button type="button" class="link-btn tiny" data-act="rec-colour-clear" data-coll="${coll}" data-id="${r.id}">No colour</button>` : ''}</div>`;
}
act('rec-colour', (el) => { if (COLLS.has(el.dataset.coll)) store.update(el.dataset.coll, el.dataset.id, { color: el.value }); });
act('rec-colour-clear', (el) => { if (COLLS.has(el.dataset.coll)) store.update(el.dataset.coll, el.dataset.id, { color: null }); });

/* The picker: a grid of emojis, a field for any other one (the keyboard's own emoji list works:
   ⌃⌘Space on a Mac), and "None". */
let target = null;
function closePicker() { const root = $('#modal-root'); if (root) root.innerHTML = ''; target = null; }
act('emoji-open', (el) => {
  if (!COLLS.has(el.dataset.coll)) return;
  target = { coll: el.dataset.coll, id: el.dataset.id };
  const rec = store.get(target.coll, target.id);
  const root = $('#modal-root');
  root.innerHTML = String(html`<div class="modal-backdrop" data-act="emoji-close"></div>
    <div class="modal emoji-modal" role="dialog" aria-modal="true" aria-label="Choose an emoji">
      <div class="row-between"><b>Emoji</b><button type="button" class="icon-btn small" data-act="emoji-close" aria-label="Close">${icon('x')}</button></div>
      <form class="emoji-own" data-form="emoji-own"><input name="q" class="input" placeholder="Type or paste any emoji" aria-label="Any emoji" maxlength="16" autocomplete="off" value="${rec?.emoji || ''}"><button class="btn small btn-primary">Use</button></form>
      <div class="emoji-grid">${EMOJIS.map((e) => html`<button type="button" class="emoji-cell ${rec?.emoji === e ? 'on' : ''}" data-act="emoji-pick" data-value="${e}" aria-label="${e}">${e}</button>`)}</div>
      <div class="row-end"><button type="button" class="btn small" data-act="emoji-pick" data-value="">No emoji</button></div>
    </div>`);
  root.querySelector('.emoji-own input')?.focus();
  root.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { e.stopPropagation(); root.removeEventListener('keydown', esc); closePicker(); } });
});
function setEmoji(v) {
  if (!target) return;
  const clean = String(v || '').trim().slice(0, 16);
  store.update(target.coll, target.id, { emoji: clean || null });
  closePicker();
}
act('emoji-pick', (el) => setEmoji(el.dataset.value));
act('emoji-close', () => closePicker());
act('form-emoji-own', (f, v) => setEmoji(v));
export { escapeHtml, raw };
