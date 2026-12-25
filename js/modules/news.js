// News: public RSS feeds (BBC, The Guardian, DW, France 24, Le Monde, NL Times, DutchNews,
// Brussels Times, RTL Today) read through rss2json.com, which only ever receives the feed's
// address. Kept on this device for 30 minutes (localStorage "atlas-news"). Pure parts
// (newsParse, newsMerge) are tested in Node.
const BBC = 'BBC News'; const GUARDIAN = 'The Guardian'; const DW = 'DW';
const bbc = (p) => `https://feeds.bbci.co.uk/news/${p}rss.xml`;
const gdn = (p) => `https://www.theguardian.com/${p}/rss`;
/** Every topic you can pick (Settings → News or the News page). No sport anywhere. */
export const TOPICS = [
  { id: 'top', name: 'Top stories', icon: 'flame', feeds: [[BBC, bbc('')], [GUARDIAN, gdn('international')]] },
  { id: 'europe', name: 'Europe', icon: 'landmark', feeds: [[BBC, bbc('world/europe/')], [GUARDIAN, gdn('world/europe-news')], [DW, 'https://rss.dw.com/rdf/rss-en-eu']] },
  { id: 'france', name: 'France', icon: 'map-pin', feeds: [['France 24', 'https://www.france24.com/en/france/rss'], ['Le Monde', 'https://www.lemonde.fr/en/rss/une.xml']] },
  { id: 'benelux', name: 'Benelux', icon: 'map-pin', feeds: [['NL Times', 'https://nltimes.nl/rss'], ['DutchNews', 'https://www.dutchnews.nl/feed/'], ['Brussels Times', 'https://www.brusselstimes.com/feed'], ['RTL Today', 'https://today.rtl.lu/rss']] },
  { id: 'uk', name: 'UK', icon: 'map-pin', feeds: [[BBC, bbc('uk/')], [GUARDIAN, gdn('uk-news')]] },
  { id: 'us', name: 'United States', icon: 'map-pin', feeds: [[BBC, bbc('world/us_and_canada/')], [GUARDIAN, gdn('us-news')]] },
  { id: 'china', name: 'China & Asia', icon: 'map-pin', feeds: [[BBC, bbc('world/asia/china/')], [GUARDIAN, gdn('world/china')], [BBC, bbc('world/asia/')]] },
  { id: 'world', name: 'World', icon: 'globe', feeds: [[BBC, bbc('world/')], [GUARDIAN, gdn('world')]] },
  { id: 'business', name: 'Economy', icon: 'trending-up', feeds: [[BBC, bbc('business/')], [GUARDIAN, gdn('business')]] },
  { id: 'tech', name: 'Tech', icon: 'cpu', feeds: [[BBC, bbc('technology/')], [GUARDIAN, gdn('technology')]] },
  { id: 'science', name: 'Science & climate', icon: 'sparkles', feeds: [[BBC, bbc('science_and_environment/')], [GUARDIAN, gdn('environment')]] },
];
export const DEFAULT_TOPICS = ['top', 'europe', 'france', 'benelux', 'uk', 'us', 'china', 'world', 'business', 'tech'];
/** The topics on the board's card: what matters most, in Europe and the world. */
export const MAIN_TOPICS = ['top', 'europe', 'world'];
const SPORT = /\/(sport|sports|football|soccer|cricket|tennis|formula1|f1|rugby|golf|cycling)(\/|$)|\b(premier league|champions league|world cup|grand prix|eredivisie|ligue 1|transfer window|match report|nba|nfl)\b/i;
/** True for a sports story (left out everywhere). */
export const isSport = (it) => SPORT.test(it.link || '') || SPORT.test(it.title || '');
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
  }).filter(Boolean).map((it) => (isSport(it) ? { ...it, sport: true } : it));
}

/** The feeds give small thumbnails (BBC 240 px, The Guardian 140 px), blurry once stretched on
 * a card. The same picture, larger: BBC's 800 px size; The Guardian's public 1000 px copy;
 * WordPress sites without the "-300x200" size; France 24 at 1024. If the larger one fails to
 * load, the card falls back to the feed's own picture (views/news.js). */
export function sharpImage(url) {
  const u = String(url || '');
  let m;
  if ((m = /^https:\/\/ichef\.bbci\.co\.uk\/(ace\/(?:standard|ws))\/\d+\/(.+)$/.exec(u))) return `https://ichef.bbci.co.uk/${m[1]}/800/${m[2]}`;
  if ((m = /^https:\/\/i\.guim\.co\.uk\/img\/media\/([0-9a-f]+)\/([0-9_]+)\/master\/\d+\.jpg/.exec(u))) return `https://media.guim.co.uk/${m[1]}/${m[2]}/1000.jpg`;
  if (/^https:\/\/s\.france24\.com\/media\/display\//.test(u)) return u.replace(/\/w:\d+\//, '/w:1024/');
  if (/\/wp-content\/uploads\//.test(u)) return u.replace(/-\d{2,4}x\d{2,4}(\.(?:jpe?g|png|webp))(\?.*)?$/i, '$1');
  return u;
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
  items = items.filter((it) => !it.sport);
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

/* ---- 2.0 Phase 6c: news that follows my interests (settings.newsInterests = [{ term, level }]) ---- */
const foldN = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const LEVEL = { more: 3, less: 1 };
/** Pure: the stories that match your interests, best first, each with `why` (the words that
 * picked it). A "hide" word keeps a story out; sport stays out unless an interest names it. */
export function forYou(items, interests = [], { max = 20, now = Date.now(), hours = 72 } = {}) {
  const list = (interests || []).filter((x) => x && x.term && (LEVEL[x.level] != null || x.level === 'hide'));
  if (!list.length) return [];
  const re = (t) => new RegExp(`(^|[^a-z0-9])${foldN(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
  const terms = list.map((x) => ({ ...x, re: re(x.term) }));
  const sportOk = terms.some((x) => x.level !== 'hide' && /sport|football|tennis|cycling|formula|rugby|golf|cricket/.test(foldN(x.term)));
  const out = []; const seen = new Set();
  for (const it of items) {
    if (it.sport && !sportOk) continue;
    if (it.date && now - Date.parse(it.date) > hours * 3600000) continue;
    const hay = foldN(`${it.title} ${it.text || ''}`);
    if (terms.some((x) => x.level === 'hide' && x.re.test(hay))) continue;
    const hits = terms.filter((x) => x.level !== 'hide' && x.re.test(hay));
    if (!hits.length || seen.has(it.id)) continue;
    seen.add(it.id);
    const inTitle = hits.filter((x) => x.re.test(foldN(it.title))).length;
    out.push({ ...it, why: hits.map((x) => x.term), score: hits.reduce((a, x) => a + LEVEL[x.level], 0) + inTitle });
  }
  return out.sort((a, b) => b.score - a.score || String(b.date || '').localeCompare(String(a.date || ''))).slice(0, max);
}
/** The "hide" words also keep stories out of Top stories. */
export function withoutHidden(items, interests = []) {
  const hide = (interests || []).filter((x) => x && x.level === 'hide' && x.term).map((x) => foldN(x.term));
  if (!hide.length) return items;
  return items.filter((it) => { const hay = foldN(`${it.title} ${it.text || ''}`); return !hide.some((h) => hay.includes(h)); });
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

export async function refreshNews(force = false, topics = DEFAULT_TOPICS) {
  const c = read();
  const sig = [...topics].sort().join(',');
  if (busy || (!force && c.at && c.sig === sig && Date.now() - c.at < FRESH)) return c;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return c;
  busy = true;
  listeners.forEach((fn) => fn());
  try {
    const want = new Set([...topics, ...MAIN_TOPICS]);
    const jobs = TOPICS.filter((t) => want.has(t.id)).flatMap((t) => t.feeds.map(([source, feed]) => ({ topic: t.id, source, feed })));
    const lists = await Promise.all(jobs.map(async (j) => {
      try {
        const r = await fetch(API + encodeURIComponent(j.feed));
        return r.ok ? newsParse(await r.json(), j.topic, j.source) : [];
      } catch { return []; }
    }));
    const items = newsMerge(lists, 300);
    cache = items.length ? { items, at: Date.now(), sig } : { ...c, error: 'News could not be loaded right now.' };
    try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* full */ }
  } finally {
    busy = false;
    listeners.forEach((fn) => fn());
  }
  return cache;
}
