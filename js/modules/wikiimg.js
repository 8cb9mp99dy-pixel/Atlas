// A photo for a place that has none: Wikipedia's lead image for that name (only the place's
// name is sent). Kept on this device (localStorage "atlas-wiki-img", 30 days).
const KEY = 'atlas-wiki-img';
const DAYS30 = 30 * 86400000;
let cache = null;
const pending = new Set();
function read() {
  if (cache) return cache;
  try { cache = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { cache = {}; }
  return cache;
}
/** The picture URL for `name` if known ('' if Wikipedia has none); starts a lookup otherwise. */
export function wikiImage(name) {
  const k = String(name || '').trim();
  if (!k) return '';
  const c = read()[k];
  if (c && Date.now() - c.at < DAYS30) return c.url;
  if (!pending.has(k) && typeof fetch !== 'undefined' && navigator.onLine !== false) {
    pending.add(k);
    fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(k.replace(/ /g, '_'))}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const url = j && (j.originalimage?.source || j.thumbnail?.source) || '';
        read()[k] = { url: /^https:\/\//.test(url) ? url : '', at: Date.now() };
        try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* full */ }
        if (url) document.dispatchEvent(new CustomEvent('atlas:redraw'));
      })
      .catch(() => {})
      .finally(() => pending.delete(k));
  }
  return c ? c.url : '';
}
/** A steady hue for a name, so a place without a photo still has its own colour. */
export function nameHue(name) {
  let h = 0;
  for (const ch of String(name || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 360;
}
