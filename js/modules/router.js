// Hash router: #/, #/money, #/reminders/abc… The back button and deep links work because the
// browser keeps the hash in its history; we only listen to hashchange.

export const ROUTES = ['home', 'money', 'reminders', 'goals', 'goal', 'projects', 'project', 'places', 'place', 'calendar', 'settings', 'note', 'news', 'journal', 'income', 'habits', 'focus', 'countdowns', 'learning', 'notes', 'wellness', 'review', 'exam', 'wishlist'];

/** '#/places/123?view=map' → { name: 'places', params: ['123'], query: { view: 'map' } }. Unknown → home. */
export function parseHash(hash) {
  const raw = String(hash || '').replace(/^#\/?/, '');
  const [pathPart, queryPart = ''] = raw.split('?');
  const parts = pathPart.split('/').filter(Boolean).map(decodeURIComponent);
  const first = (parts[0] || 'home').toLowerCase();
  const name = ROUTES.includes(first) ? first : 'home';
  const params = name === first ? parts.slice(1) : [];
  const query = {};
  for (const pair of queryPart.split('&').filter(Boolean)) {
    const [k, v = ''] = pair.split('=');
    query[decodeURIComponent(k)] = decodeURIComponent(v);
  }
  return { name, params, query };
}

/** { name: 'places', params: ['123'] } → '#/places/123'. Home is '#/'. */
export function buildHash(name, params = [], query = {}) {
  const path = name === 'home' && !params.length ? '' : [name, ...params].map(encodeURIComponent).join('/');
  const qs = Object.entries(query).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return `#/${path}${qs ? `?${qs}` : ''}`;
}

export function go(name, params, query) {
  location.hash = buildHash(name, params, query);
}

export function startRouter(onRoute) {
  const run = () => onRoute(parseHash(location.hash));
  window.addEventListener('hashchange', run);
  run();
}
