// Side bar, tab bar, sheets and the current page.
import { html, icon, $ } from './dom.js';
import { PAGES, NAV, renderPage } from './pages.js';
import { buildHash } from './router.js';
import { setThemePref } from './theme.js';
import { VERSION } from './version.js';

let current = 'home';

const link = (name, cls) => html`
  <a class="${cls}" href="${buildHash(name)}" ${current === name ? html`aria-current="page"` : ''}>
    ${icon(PAGES[name].icon)}<span class="label">${PAGES[name].title}</span>
  </a>`;

function drawSidebar() {
  $('#sidebar').innerHTML = html`
    <div class="brand"><img class="brand-mark" src="assets/icons/icon-48.png" alt="" width="28" height="28"><span class="brand-name">Atlas</span></div>
    ${NAV.map((n) => link(n, 'nav-link'))}
    <div class="spacer"></div>
    ${link('settings', 'nav-link')}`;
}

function drawTabbar() {
  const tab = (name) => link(name, 'tab');
  const moreActive = !['home', 'calendar', 'places'].includes(current);
  $('#tabbar').innerHTML = html`
    ${tab('home')}
    ${tab('calendar')}
    <button type="button" class="tab tab-plus" data-action="sheet" data-value="new" aria-label="New">
      <span class="plus">${icon('plus')}</span>
    </button>
    ${tab('places')}
    <button type="button" class="tab" data-action="sheet" data-value="more" ${moreActive ? html`aria-current="page"` : ''}>
      ${icon('ellipsis')}<span>More</span>
    </button>`;
}

const SHEETS = {
  more: { title: 'More', items: ['money', 'reminders', 'goals', 'projects', 'settings'] },
  // Until quick capture (Phase 3), "+" takes you to the page where each thing lives.
  new: { title: 'New', items: ['reminders', 'goals', 'projects', 'places', 'calendar', 'money'] },
};

let lastFocus = null;

export function openSheet(kind) {
  const s = SHEETS[kind];
  if (!s) return;
  lastFocus = document.activeElement;
  $('#sheet-root').innerHTML = html`
    <div class="sheet-backdrop" data-action="close-sheet"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <div class="sheet-head">
        <h2 id="sheet-title">${s.title}</h2>
        <button type="button" class="icon-btn" data-action="close-sheet" aria-label="Close">${icon('x')}</button>
      </div>
      <ul class="sheet-list">
        ${s.items.map((n) => html`<li><a href="${buildHash(n)}" data-action="close-sheet">${icon(PAGES[n].icon)}${PAGES[n].title}</a></li>`)}
      </ul>
    </div>`;
  $('.sheet a, .sheet button', $('#sheet-root'))?.focus();
}

export function closeSheet() {
  if (!$('#sheet-root').innerHTML) return;
  $('#sheet-root').innerHTML = '';
  lastFocus?.focus?.();
}

export function show(route) {
  current = route.name;
  document.title = route.name === 'home' ? 'Atlas' : `${PAGES[route.name].title} · Atlas`;
  drawSidebar();
  drawTabbar();
  const main = $('#main');
  main.innerHTML = renderPage(route.name);
  const v = $('[data-version]', main);
  if (v) v.textContent = VERSION;
  window.scrollTo(0, 0);
}

export function wireEvents() {
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const { action, value } = el.dataset;
    if (action === 'theme') {
      setThemePref(value);
      document.querySelectorAll('[data-action="theme"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === value)));
    } else if (action === 'sheet') {
      openSheet(value);
    } else if (action === 'close-sheet') {
      closeSheet();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSheet();
  });
}
