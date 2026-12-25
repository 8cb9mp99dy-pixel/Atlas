// 2.0 Phase 6a: the "Ask Claude" menu (askclaude.js writes the questions and links).
import { html, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { act, toast } from '../modules/ui.js';
import { askLinks, isMacComputer, questionsFor } from '../modules/askclaude.js';
import { claudeChatUrl } from './itempage.js';

/** A small menu of questions for that page. */
export function askMenu(kind, rec = {}, { label = 'Ask Claude' } = {}) {
  const qs = questionsFor(kind, rec);
  if (!qs.length) return '';
  return html`<details class="ask"><summary class="btn small">${icon('sparkles')} ${label}</summary>
    <div class="ask-menu" role="menu">${qs.map(([t, q]) => html`<div class="ask-row"><button type="button" class="ask-q" role="menuitem" data-act="ask-open" data-q="${q}">${t}</button>
      <button type="button" class="icon-btn small" data-act="ask-copy" data-q="${q}" aria-label="Copy the question: ${t}" title="Copy the question">${icon('copy')}</button></div>`)}
      <p class="muted tiny">Opens a new chat with the question written. Claude reads this through your Atlas connector and saves only what you agree to.${isMacComputer() ? ' Nothing opens? The Claude app may be missing: use Copy, or the web.' : ''}</p></div></details>`;
}
act('ask-open', (el) => {
  const { app, web } = askLinks(el.dataset.q);
  el.closest('details')?.removeAttribute('open');
  if (isMacComputer()) {
    // The app's own link; if the app isn't there the page stays: offer the web.
    location.href = app;
    setTimeout(() => { if (document.visibilityState === 'visible' && document.hasFocus()) toast('Claude app not opened? Open the chat on the web instead.', { undo: () => window.open(web, '_blank', 'noopener'), undoLabel: 'Open on the web', undoIcon: 'external-link', ms: 9000 }); }, 1800);
  } else window.open(web, '_blank', 'noopener');
});
act('ask-copy', async (el) => {
  try { await navigator.clipboard.writeText(el.dataset.q); toast('Question copied: paste it in a new Claude chat.'); } catch { toast('Copy did not work here: select the text in the menu instead.'); }
});
/* Settings → Claude: my own Claude project for Atlas, opened from anywhere (palette, the button). */
act('claude-project-save', (el) => {
  const input = el.closest('form, .row')?.querySelector('[name="claude-project"]');
  const url = claudeChatUrl(input?.value || '');
  if (input?.value.trim() && !url) { toast('Only a Claude link: https://claude.ai/project/… (or a chat).'); return; }
  store.setSettings({ claudeProject: url });
  toast(url ? 'Saved: “Open my Claude project” is in ⌘K and on Settings.' : 'Removed.');
});
act('claude-project-open', () => {
  const url = claudeChatUrl(store.getDoc().settings.claudeProject || '');
  if (!url) { location.hash = '#/settings/claude'; return; }
  window.open(url, '_blank', 'noopener');
});
