// Atlas offline: the page and its files are kept on the device. Network first (you always get
// the newest version when online), the kept copy when offline. Library files from jsDelivr are
// pinned to a version, so they are served from the copy once kept. Supabase is never cached.
// The address is shared with Trackr and Racine: Atlas only reads and clears its own atlas-* caches.
const CACHE = 'atlas-2.4.0';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'assets/icons.svg', 'assets/icons/icon-48.png', 'assets/icons/icon-192.png',
  'css/tokens.css', 'css/base.css', 'css/board.css', 'css/panels.css', 'css/look.css', 'js/main.js',
  'assets/fonts/inter-latin-wght-normal.woff2', 'assets/fonts/newsreader-latin-opsz-normal.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('atlas-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'skip') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.endsWith('supabase.co') || url.hostname.endsWith('openstreetmap.org') || url.hostname.endsWith('rss2json.com')) return;
  if (url.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(caches.open(CACHE).then((c) => c.match(req)).then((hit) => hit || fetch(req).then((res) => { if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone())); return res; })));
    return;
  }
  // Trackr and Racine live on this same address (other folders): never touch their requests.
  if (url.origin !== location.origin || !url.pathname.startsWith(new URL('./', self.registration.scope).pathname)) return;
  e.respondWith(fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.open(CACHE).then((c) => c.match(req, { ignoreSearch: true }).then((hit) => hit || c.match('index.html')))));
});
