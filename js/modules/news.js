// News: public RSS feeds (BBC) read through rss2json.com, which only ever receives the feed's
// address. Kept on this device for 30 minutes (localStorage "atlas-news"). Pure parts
// (newsParse, newsMerge) are tested in Node.
export const TOPICS = [
  { id: 'world', name: 'World', icon: 'globe', feed: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
  { id: 'europe', name: 'Europe', icon: 'landmark', feed: 'https://feeds.bbci.co.uk/news/world/europe/rss.xml' },
  { id: 'business', name: 'Business', icon: 'trending-up', feed: 'https://feeds.bbci.co.uk/news/business/rss.xml' },
  { id: 'tech', name: 'Tech', icon: 'cpu', feed: 'https://feeds.bbci.co.uk/news/technology/rss.xml' },
];
const KEY = 'atlas-news';
const FRESH = 30 * 60 * 1000;
const API = 'https://api.rss2json.com/v1/api.json?rss_url=';

const strip = (s) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

/** An rss2json answer → [{ id, title, link, text, date (ISO), image, topic, source }]. */
export function newsParse(json, topic) {
  if (!json || json.status !== 'ok' || !Array.isArray(json.items)) return [];
  const source = strip(json.feed && json.feed.title).replace(/\s*-\s*.*$/, '') || 'News';
  return json.items.map((it) => {
    const link = String(it.link || it.guid || '');
    if (!/^https:\/\//.test(link) || !strip(it.title)) return null;
    const img = it.thumbnail || (it.enclosure && it.enclosure.link) || '';
    const d = Date.parse(String(it.pubDate || '').replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(it.pubDate || '') ? '' : 'Z'));
    return {
      id: link.replace(/[?#].*$/, ''), title: strip(it.title), link, text: strip(it.description).slice(0, 240),
      date: Number.isFinite(d) ? new Date(d).toISOString() : null,
      image: /^https:\/\//.test(img) ? img : '', topic, source,
    };
  }).filter(Boolean);
}

/** Several lists → one, newest first, each story once (the first topic that had it keeps it). */
export function newsMerge(lists, max = 60) {
  const seen = new Set();
  const out = [];
  for (const it of lists.flat()) { if (seen.has(it.id)) continue; seen.add(it.id); out.push(it); }
  return out.sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, max);
}

/* ---- The browser part ---- */
let cache = null;
let busy = false;
const listeners = new Set();
export const onNews = (fn) => listeners.add(fn);
function read() {
  if (cache) return cache;
  try { cache = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { cache = {}; }
  return cache;
}
/** { items, at, error } as kept on this device. */
export function news() { return read(); }
export const newsLoading = () => busy;

export async function refreshNews(force = false) {
  const c = read();
  if (busy || (!force && c.at && Date.now() - c.at < FRESH)) return c;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return c;
  busy = true;
  listeners.forEach((fn) => fn());
  try {
    const lists = await Promise.all(TOPICS.map(async (t) => {
      try {
        const r = await fetch(API + encodeURIComponent(t.feed));
        return r.ok ? newsParse(await r.json(), t.id) : [];
      } catch { return []; }
    }));
    const items = newsMerge(lists);
    cache = items.length ? { items, at: Date.now() } : { ...c, error: 'News could not be loaded right now.' };
    try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* full */ }
  } finally {
    busy = false;
    listeners.forEach((fn) => fn());
  }
  return cache;
}
