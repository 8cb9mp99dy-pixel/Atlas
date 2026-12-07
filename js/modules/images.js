// Pictures (goal covers, project covers, places, galleries). Shrunk in the browser to at most
// 1600 px WebP (JPEG where WebP can't be written) plus a 400 px thumbnail, then stored through
// the atlas_put_image function. The document only keeps { id, entity, entityId, caption,
// focus }; the picture itself is fetched by id and kept in memory.
import { rpc, getSecret } from './sync.js';
import * as store from './store.js';

const thumbs = new Map(); // id → data URL
const fulls = new Map();
const waiting = new Set();
let listed = false;
const listeners = new Set();
export const onImages = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach((fn) => fn());

const MAX_BYTES = 5 * 1024 * 1024;

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This file is not a picture Atlas can read.')); };
    img.src = url;
  });
}
function draw(img, max, quality) {
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(img, 0, 0, w, h);
  let url = c.toDataURL('image/webp', quality);
  let mime = 'image/webp';
  if (!url.startsWith('data:image/webp')) { url = c.toDataURL('image/jpeg', quality); mime = 'image/jpeg'; }
  return { url, mime, w, h };
}

/** Shrinks a file → { data, thumb, mime, w, h }. Pure browser work, no network. */
export async function compress(file) {
  if (!/^image\//.test(file.type)) throw new Error('Only pictures can be added here.');
  if (file.size > 25 * 1024 * 1024) throw new Error('This picture is over 25 MB.');
  const img = await loadImage(file);
  let full = draw(img, 1600, 0.8);
  if (full.url.length * 0.75 > MAX_BYTES) full = draw(img, 1200, 0.7);
  const thumb = draw(img, 400, 0.72);
  return { data: full.url, thumb: thumb.url, mime: full.mime, w: full.w, h: full.h };
}

/** Adds a picture to a record: kept here at once, sent to the cloud in the background. */
export async function addImage(file, entity, entityId, extra = {}) {
  const c = await compress(file);
  const rec = store.add('images', { entity, entityId, w: c.w, h: c.h, mime: c.mime, caption: '', focus: [50, 50], ...extra });
  thumbs.set(rec.id, c.thumb);
  fulls.set(rec.id, c.data);
  emit();
  try {
    await rpc('atlas_put_image', { secret: getSecret(), image_id: rec.id, mime: c.mime, data: c.data, thumb: c.thumb });
  } catch (e) {
    // Kept for this visit; the next save of the document tries the picture again.
    pendingUploads.set(rec.id, c);
    throw new Error(`Saved here, not yet in the cloud: ${e.message || e}`);
  }
  return rec;
}
const pendingUploads = new Map();
export async function retryUploads() {
  for (const [id, c] of pendingUploads) {
    try { await rpc('atlas_put_image', { secret: getSecret(), image_id: id, mime: c.mime, data: c.data, thumb: c.thumb }); pendingUploads.delete(id); } catch { return; }
  }
}

export async function deleteImageForGood(id) {
  thumbs.delete(id); fulls.delete(id);
  try { await rpc('atlas_delete_image', { secret: getSecret(), image_id: id }); } catch { /* removed again at the next purge */ }
}

/** The thumbnail of a picture, or '' while it loads (the screen redraws when it arrives). */
export function thumbUrl(id) {
  if (!id) return '';
  if (thumbs.has(id)) return thumbs.get(id);
  if (!listed) listAll();
  return '';
}
export function fullUrl(id) {
  if (!id) return '';
  if (fulls.has(id)) return fulls.get(id);
  if (!waiting.has(id)) {
    waiting.add(id);
    rpc('atlas_get_images', { secret: getSecret(), ids: [id] })
      .then((r) => { if (r && r[id]) { fulls.set(id, r[id].data); thumbs.set(id, r[id].thumb); emit(); } })
      .catch(() => {})
      .finally(() => waiting.delete(id));
  }
  return thumbs.get(id) || '';
}

let listing = null;
export function listAll() {
  if (listing) return listing;
  listing = rpc('atlas_list_images', { secret: getSecret() })
    .then((r) => { listed = true; for (const [id, v] of Object.entries(r || {})) thumbs.set(id, v.thumb); emit(); })
    .catch(() => { setTimeout(() => { listing = null; }, 30000); });
  return listing;
}

export const imagesOf = (entity, entityId) => store.list('images')
  .filter((i) => i.entity === entity && i.entityId === entityId)
  .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt));

/** Opens the file picker and adds what is chosen. */
export function pickImages({ multiple = false } = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.multiple = multiple;
    input.addEventListener('change', () => resolve([...input.files]));
    input.click();
  });
}

/** Full pictures for many ids at once (the journal export): { id: dataURL }. */
export async function fetchFulls(ids) {
  const out = {};
  const need = [];
  for (const id of ids) { if (fulls.has(id)) out[id] = fulls.get(id); else need.push(id); }
  for (let i = 0; i < need.length; i += 20) {
    const r = await rpc('atlas_get_images', { secret: getSecret(), ids: need.slice(i, i + 20) });
    for (const [id, v] of Object.entries(r || {})) { fulls.set(id, v.data); out[id] = v.data; }
  }
  for (const id of ids) if (!out[id] && thumbs.has(id)) out[id] = thumbs.get(id);
  return out;
}
