// Videos (journal): kept in the private Storage bucket atlas-media through the atlas-media Edge
// Function (signed links only, under the board's own folder). The document keeps an images
// record { kind: 'video', path, mime, size, duration, w, h }; its poster (a frame taken in the
// browser) is stored like any picture under the same id, so thumbUrl(id) shows it.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { getSecret } from './sync.js';
import { addImage } from './images.js';

export const MAX_VIDEO = 50 * 1024 * 1024;
const links = new Map(); // path → { url, at }
const asking = new Set();
const listeners = new Set();
export const onMedia = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach((fn) => fn());

async function call(body) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/atlas-media`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, secret: getSecret() }),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || `The media function answered ${res.status}.`);
  return out;
}

/** A frame from the video (at 0.5 s, or its middle if shorter) as a JPEG blob, and its size. */
export function videoPoster(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    const fail = () => { URL.revokeObjectURL(url); reject(new Error('Atlas can\'t read this video. Try an mp4 or a mov from your phone.')); };
    v.onerror = fail;
    v.onloadedmetadata = () => { v.currentTime = Math.min(0.5, (v.duration || 1) / 2); };
    v.onseeked = () => {
      const c = document.createElement('canvas');
      c.width = v.videoWidth || 640; c.height = v.videoHeight || 360;
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      c.toBlob((b) => { URL.revokeObjectURL(url); if (b) resolve({ blob: b, w: c.width, h: c.height, duration: Math.round(v.duration || 0) }); else fail(); }, 'image/jpeg', 0.85);
    };
    setTimeout(() => { if (!v.videoWidth) fail(); }, 15000);
  });
}

const extOf = (f) => {
  const e = (/\.([a-z0-9]+)$/i.exec(f.name || '') || [])[1]?.toLowerCase();
  if (['mp4', 'mov', 'm4v', 'webm'].includes(e)) return e;
  return { 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/x-m4v': 'm4v' }[f.type] || 'mp4';
};

/** Uploads a video and adds it to a record (with its poster). Throws a readable error. */
export async function addVideo(file, entity, entityId, onStep = () => {}) {
  if (!/^video\//.test(file.type) && !/\.(mp4|mov|m4v|webm)$/i.test(file.name || '')) throw new Error('This file is not a video.');
  if (file.size > MAX_VIDEO) throw new Error(`This video is ${Math.round(file.size / 1048576)} MB; the limit is 50 MB. Trim it or send a shorter one.`);
  onStep('Reading the video…');
  const poster = await videoPoster(file);
  const ext = extOf(file);
  onStep('Sending the video…');
  const { path, url } = await call({ action: 'upload', ext });
  const mime = { mov: 'video/quicktime', webm: 'video/webm', m4v: 'video/x-m4v' }[ext] || 'video/mp4';
  const put = await fetch(url, { method: 'PUT', headers: { 'Content-Type': mime, 'x-upsert': 'false' }, body: file });
  if (!put.ok) throw new Error(`The video could not be stored (${put.status}).`);
  const posterFile = new File([poster.blob], 'poster.jpg', { type: 'image/jpeg' });
  return addImage(posterFile, entity, entityId, { kind: 'video', path, mime, size: file.size, duration: poster.duration });
}

/** A 1-hour link to play a video, or '' while it is asked for (onMedia fires when it arrives). */
export function videoUrl(path) {
  if (!path) return '';
  const hit = links.get(path);
  if (hit && Date.now() - hit.at < 50 * 60000) return hit.url;
  if (!asking.has(path)) {
    asking.add(path);
    call({ action: 'read', paths: [path] })
      .then((r) => { const u = r.links && r.links[path]; if (u) { links.set(path, { url: u, at: Date.now() }); emit(); } })
      .catch(() => {})
      .finally(() => asking.delete(path));
  }
  return hit ? hit.url : '';
}
/** Read links for many videos at once (the export). */
export async function videoUrls(paths) {
  const out = {};
  for (let i = 0; i < paths.length; i += 50) {
    const r = await call({ action: 'read', paths: paths.slice(i, i + 50) });
    Object.assign(out, r.links || {});
  }
  return out;
}
export async function deleteVideo(path) { try { await call({ action: 'delete', paths: [path] }); } catch { /* tried again never: the bucket keeps it */ } }
