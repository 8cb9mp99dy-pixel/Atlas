// News: public RSS feeds (BBC, The Guardian, DW) read through rss2json.com, which only ever receives the feed's
// address. Kept on this device for 30 minutes (localStorage "atlas-news"). Pure parts
// (newsParse, newsMerge) are tested in Node.
const BBC = 'BBC News'; const GUARDIAN = 'The Guardian'; const DW = 'DW';
export const TOPICS = [
  { id: 'top', name: 'Top stories', icon: 'newspaper', feeds: [[BBC, 'https://feeds.bbci.co.uk/news/rss.xml'], [GUARDIAN, 'https://www.theguardian.com/international/rss']] },
  { id: 'europe', name: 'Europe', icon: 'landmark', feeds: [[BBC, 'https://feeds.bbci.co.uk/news/world/europe/rss.xml'], [GUARDIAN, 'https://www.theguardian.com/world/europe-news/rss'], [DW, 'https://rss.dw.com/rdf/rss-en-eu']] },
  { id: 'world', name: 'World', icon: 'globe', feeds: [[BBC, 'https://feeds.bbci.co.uk/news/world/rss.xml'], [GUARDIAN, 'https://www.theguardian.com/world/rss']] },
  { id: 'business', name: 'Business', icon: 'trending-up', feeds: [[BBC, 'https://feeds.bbci.co.uk/news/business/rss.xml']] },
  { id: 'tech', name: 'Tech', icon: 'cpu', feeds: [[BBC, 'https://feeds.bbci.co.uk/news/technology/rss.xml']] },
];
/** The topics on the board's card: what matters most, in Europe and the world. */
export const MAIN_TOPICS = ['top', 'europe', 'world'];
const KEY = 'atlas-news';
const FRESH = 30 * 60 * 1000;
const API = 'https://api.rss2json.com/v1/api.json?rss_url=';

const strip = (s) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

/** An rss2json answer → [{ id, title, link, text, date (ISO), image, topic, source }]. */
export function newsParse(json, topic, sourceName = '') {
  if (!json || json.status !== 'ok' || !Array.isArray(json.items)) return [];
  const source = sourceName || strip(json.feed && json.feed.title).replace(/\s*[-|]\s*.*$/, '') || 'News';
  return json.items.map((it, rank) => {
    const link = String(it.link || it.guid || '');
    if (!/^https:\/\//.test(link) || !strip(it.title)) return null;
    const img = it.thumbnail || (it.enclosure && it.enclosure.link) || '';
    const d = Date.parse(String(it.pubDate || '').replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(it.pubDate || '') ? '' : 'Z'));
    return {
      id: link.replace(/[?#].*$/, ''), title: strip(it.title), link, text: strip(it.description).slice(0, 240),
      date: Number.isFinite(d) ? new Date(d).toISOString() : null,
      image: /^https:\/\//.test(img) ? img : '', topic, source, rank,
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

/** The stories that matter most right now: from the main topics, at most `hours` old, each
 * feed's own order first (editors put the biggest story on top), sources taking turns,
 * and the same story from two papers once (by its first words). */
export function newsTop(items, { max = 7, hours = 36, now = Date.now(), topics = MAIN_TOPICS } = {}) {
  const fresh = items.filter((it) => topics.includes(it.topic) && (!it.date || now - Date.parse(it.date) < hours * 3600000));
  const pool = fresh.length >= max ? fresh : items.filter((it) => topics.includes(it.topic));
  const key = (t) => t.toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ').filter((w) => w.length > 3).slice(0, 4).join(' ');
  const sorted = pool.slice().sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99) || topics.indexOf(a.topic) - topics.indexOf(b.topic) || String(b.date || '').localeCompare(String(a.date || '')));
  const seen = new Set(); const out = [];
  for (const it of sorted) {
    const k = key(it.title);
    if (seen.has(it.id) || (k && seen.has(k))) continue;
    seen.add(it.id); if (k) seen.add(k);
    out.push(it);
    if (out.length >= max) break;
  }
  return out;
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
    const jobs = TOPICS.flatMap((t) => t.feeds.map(([source, feed]) => ({ topic: t.id, source, feed })));
    const lists = await Promise.all(jobs.map(async (j) => {
      try {
        const r = await fetch(API + encodeURIComponent(j.feed));
        return r.ok ? newsParse(await r.json(), j.topic, j.source) : [];
      } catch { return []; }
    }));
    const items = newsMerge(lists, 160);
    cache = items.length ? { items, at: Date.now() } : { ...c, error: 'News could not be loaded right now.' };
    try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* full */ }
  } finally {
    busy = false;
    listeners.forEach((fn) => fn());
  }
  return cache;
}
