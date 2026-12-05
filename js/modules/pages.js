// The pages. Each later phase replaces its page's render function.
import { html, icon } from './dom.js';
import { getThemePref } from './theme.js';

export const PAGES = {
  home: { title: 'Home', icon: 'house', phase: 3, blurb: 'Your life at a glance: a grid of tiles you can move and resize.' },
  money: { title: 'Money', icon: 'wallet', phase: 6, blurb: 'Earned against spent each month, with spending from Trackr.' },
  reminders: { title: 'Reminders', icon: 'bell', phase: 4, blurb: 'Today, upcoming, overdue, and what you finished.' },
  goals: { title: 'Goals', icon: 'target', phase: 5, blurb: 'What you are working towards, with milestones and photos.' },
  projects: { title: 'Projects', icon: 'folder-kanban', phase: 4, blurb: 'Projects with a board each: idea, doing, blocked, done.' },
  places: { title: 'Places', icon: 'map-pin', phase: 7, blurb: 'Places to visit on a map, and when you could go.' },
  calendar: { title: 'Calendar', icon: 'calendar', phase: 8, blurb: 'Events, trips, deadlines and exam weeks in one calendar.' },
  settings: { title: 'Settings', icon: 'settings', phase: 9, blurb: '' },
};

/** Order in the side bar. */
export const NAV = ['home', 'money', 'reminders', 'goals', 'projects', 'places', 'calendar'];

function pageHead(p, sub) {
  return html`<header class="page-head"><div><h1>${p.title}</h1>${sub ? html`<p class="sub">${sub}</p>` : ''}</div></header>`;
}

function upcoming(name) {
  const p = PAGES[name];
  return html`
    ${pageHead(p)}
    <section class="card empty">
      ${icon(p.icon)}
      <h2>${p.title}</h2>
      <p class="muted">${p.blurb}</p>
      <p class="muted">Built in phase ${p.phase}.</p>
    </section>`;
}

const THEME_LABELS = { system: ['Auto', 'monitor'], light: ['Light', 'sun'], dark: ['Dark', 'moon'] };

function settings() {
  const pref = getThemePref();
  return html`
    ${pageHead(PAGES.settings)}
    <div class="stack">
      <section class="card">
        <h2 style="margin-bottom:14px">Appearance</h2>
        <div class="settings-row">
          <div><div>Theme</div><div class="muted" style="font-size:var(--fs-s)">Auto follows your device.</div></div>
          <div class="segmented" role="group" aria-label="Theme">
            ${Object.entries(THEME_LABELS).map(([k, [label, ic]]) => html`
              <button type="button" data-action="theme" data-value="${k}" aria-pressed="${pref === k}">${icon(ic)}${label}</button>`)}
          </div>
        </div>
      </section>
      <section class="card">
        <h2 style="margin-bottom:6px">About</h2>
        <p class="muted">Atlas <span class="num" data-version></span></p>
      </section>
    </div>`;
}

export function renderPage(name) {
  return name === 'settings' ? settings() : upcoming(name);
}
