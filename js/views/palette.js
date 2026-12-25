// ⌘K: one box to find anything and make anything. Empty: the commands. Typing: matches from every
// part of Atlas, and the first line always offers to make a reminder from what you typed.
import { html, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { fold } from '../modules/select.js';
import { searchItems } from './capture-pop.js';
import { act } from '../modules/ui.js';
import { go } from '../modules/router.js';

const ui = { open: false, q: '', sel: 0 };
let runCapture = () => {};
let newNote = () => {};
export function configurePalette(opts) { runCapture = opts.capture; newNote = opts.newNote; }

const COMMANDS = [
  { t: 'New note on the board', i: 'pencil', run: () => newNote() },
  { t: 'To buy: everything I want to buy', i: 'shopping-bag', run: () => go('wishlist') },
  { t: 'Open my Claude project', i: 'sparkles', run: () => document.dispatchEvent(new CustomEvent('atlas:act', { detail: 'claude-project-open' })) },
  { t: 'New reminder', i: 'bell', run: () => focusCapture('reminder') },
  { t: 'New event', i: 'calendar', run: () => focusCapture('event') },
  { t: 'New goal', i: 'target', run: () => document.dispatchEvent(new CustomEvent('atlas:act', { detail: 'new-goal' })) },
  { t: 'New project', i: 'folder-kanban', run: () => document.dispatchEvent(new CustomEvent('atlas:act', { detail: 'new-project' })) },
  { t: 'New place to visit', i: 'map-pin', run: () => document.dispatchEvent(new CustomEvent('atlas:act', { detail: 'new-place' })) },
  { t: 'Expected income', i: 'wallet', run: () => { go('income'); document.dispatchEvent(new CustomEvent('atlas:act', { detail: 'income-add' })); } },
  { t: 'Money', i: 'wallet', k: 'g m', run: () => go('money') },
  { t: 'Reminders', i: 'bell', k: 'g r', run: () => go('reminders') },
  { t: 'Goals', i: 'target', k: 'g o', run: () => go('goals') },
  { t: 'Projects', i: 'folder-kanban', k: 'g p', run: () => go('projects') },
  { t: 'Places', i: 'map', k: 'g l', run: () => go('places') },
  { t: 'Calendar', i: 'calendar', k: 'g c', run: () => go('calendar') },
  { t: 'News', i: 'newspaper', k: 'g n', run: () => go('news') },
  { t: 'Journal: photos, videos, export', i: 'notebook-pen', k: 'g j', run: () => go('journal') },
  { t: 'Connect your Claude chat', i: 'plug', run: () => go('settings', ['claude']) },
  { t: 'Connect Hybrid', i: 'dumbbell', run: () => go('settings', ['hybrid']) },
  { t: 'Settings', i: 'settings', k: 'g s', run: () => go('settings') },
  { t: 'Show or hide amounts', i: 'eye', run: () => store.setSettings({ hideAmounts: !store.getDoc().settings.hideAmounts }) },
  { t: 'Connect another device', i: 'link', run: () => go('settings', ['devices']) },
  { t: 'Calendar feed for Apple Calendar', i: 'calendar', run: () => go('settings', ['feed']) },
];

function focusCapture(type) {
  document.dispatchEvent(new CustomEvent('atlas:capture', { detail: type }));
}

// 2.0: the same search as the top bar (searchItems), plus the commands when nothing is typed.
function rows() {
  const q = ui.q.trim();
  if (!q) return COMMANDS.map((c) => ({ ...c, kind: 'Command' }));
  const fq = fold(q);
  const cmds = COMMANDS.filter((c) => fold(c.t).includes(fq)).map((c) => ({ ...c, kind: 'Command' }));
  const items = searchItems(q).map((r) => ({ t: r.t, i: r.i, kind: r.k === '↵' ? r.group : r.k, k: r.main ? '↵' : '', run: r.run, main: r.main, parts: r.parts }));
  const firstAdd = items.findIndex((x) => x.kind === 'Add as…' || /^Add /.test(x.t));
  return [...items.slice(0, firstAdd < 0 ? items.length : firstAdd), ...cmds, ...(firstAdd < 0 ? [] : items.slice(firstAdd))].slice(0, 40);
}

export function openPalette(q = '') { ui.open = true; ui.q = q; ui.sel = 0; draw(true); }
export function closePalette() { ui.open = false; draw(); }
export const paletteOpen = () => ui.open;

function draw(focus = false) {
  const root = document.getElementById('palette-root');
  if (!root) return;
  if (!ui.open) { root.innerHTML = ''; return; }
  const list = rows();
  ui.sel = Math.max(0, Math.min(ui.sel, list.length - 1));
  const listHtml = String(html`${list.map((r, i) => html`<li role="option" id="pal-${i}" aria-selected="${i === ui.sel}" class="${i === ui.sel ? 'on' : ''}" data-pal="${i}">
    ${icon(r.i)}<span class="grow">${r.parts ? r.parts.map((x) => (x.m ? html`<mark>${x.t}</mark>` : x.t)) : r.t}</span><span class="muted tiny">${r.k ? r.k : r.kind}</span></li>`)}`);
  if (!root.firstElementChild) {
    root.innerHTML = String(html`<div class="pal-backdrop" data-pal-close></div>
      <div class="pal" role="dialog" aria-modal="true" aria-label="Search and commands">
        <div class="pal-input">${icon('search')}<input type="text" placeholder="Search everything · start with + to add" aria-label="Search or add" role="combobox" aria-expanded="true" aria-controls="pal-list" autocomplete="off"><kbd>esc</kbd></div>
        <ul id="pal-list" role="listbox"></ul>
      </div>`);
    const input = root.querySelector('input');
    input.value = ui.q;
    input.addEventListener('input', () => { ui.q = input.value; ui.sel = 0; draw(); });
    input.addEventListener('keydown', (e) => {
      const n = rows().length;
      if (e.key === 'ArrowDown') { e.preventDefault(); ui.sel = (ui.sel + 1) % n; draw(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); ui.sel = (ui.sel - 1 + n) % n; draw(); }
      else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); const i = rows().findIndex((x) => /^Add /.test(x.t)); if (i >= 0) run(i); }
      else if (e.key === 'Enter') { e.preventDefault(); run(ui.sel); }
      else if (e.key === 'Escape') { e.preventDefault(); closePalette(); }
    });
    root.addEventListener('click', (e) => {
      if (e.target.closest('[data-pal-close]')) return closePalette();
      const li = e.target.closest('[data-pal]');
      if (li) run(+li.dataset.pal);
    });
  }
  const ul = root.querySelector('#pal-list');
  ul.innerHTML = listHtml;
  root.querySelector('input').setAttribute('aria-activedescendant', `pal-${ui.sel}`);
  ul.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  if (focus) root.querySelector('input').focus();
}

function run(i) {
  const r = rows()[i];
  closePalette();
  if (r) r.run();
}

act('open-palette', () => openPalette());
