// The journal as a clean book: one HTML page (for print / PDF and inside the .zip) and Markdown.
// Pure: entries + a way to name each picture or video → strings.
const MOOD = { 1: 'Bad', 2: 'Meh', 3: 'Okay', 4: 'Good', 5: 'Great' };
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const longDay = (ymd) => { const d = new Date(`${ymd}T12:00:00`); return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };

/** Journal days with something in them, oldest first, for a year ('all' = every year). */
export function bookEntries(doc, year = 'all') {
  const media = (doc.images || []).filter((i) => !i.deletedAt && i.entity === 'journal');
  return (doc.journal || []).filter((j) => !j.deletedAt && j.date && (year === 'all' || j.date.startsWith(String(year))))
    .map((j) => ({ ...j, media: media.filter((m) => m.entityId === j.id).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))) }))
    .filter((j) => j.mood || (j.text && j.text.trim()) || j.media.length)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** src(m) → the address of a picture (or a video's poster); video(m) → the video's address or ''. */
export function bookHtml(entries, { title = 'Journal', src = () => '', video = () => '', print = false } = {}) {
  let month = '';
  const body = entries.map((e) => {
    const ym = e.date.slice(0, 7);
    const head = ym !== month ? `<h2 class="month">${MONTHS[+ym.slice(5) - 1]} ${ym.slice(0, 4)}</h2>` : '';
    month = ym;
    const pics = e.media.map((m) => {
      const s = src(m);
      if (m.kind === 'video') {
        const v = video(m);
        return v && !print ? `<figure class="vid"><video controls preload="metadata" poster="${esc(s)}" src="${esc(v)}"></video></figure>`
          : `<figure class="vid">${s ? `<img src="${esc(s)}" alt="">` : ''}<figcaption>▶ Video${m.duration ? ` · ${Math.floor(m.duration / 60)}:${String(m.duration % 60).padStart(2, '0')}` : ''}${v ? ` · <a href="${esc(v)}">${esc(v.split('/').pop())}</a>` : ''}</figcaption></figure>`;
      }
      return s ? `<figure><img src="${esc(s)}" alt=""></figure>` : '';
    }).join('');
    const text = String(e.text || '').trim().split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
    return `${head}<article class="day"><header><h3>${esc(longDay(e.date))}</h3>${e.mood ? `<span class="mood m${e.mood}">${MOOD[e.mood]}</span>` : ''}</header>${text}${pics ? `<div class="media n${Math.min(e.media.length, 3)}">${pics}</div>` : ''}</article>`;
  }).join('\n');
  const span = entries.length ? `${longDay(entries[0].date)} – ${longDay(entries[entries.length - 1].date)}` : '';
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>
:root{color-scheme:light}body{margin:0;background:#f4f4f2;color:#141414;font:17px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,system-ui,sans-serif}
main{max-width:46rem;margin:0 auto;padding:3rem 1.5rem 5rem}
.cover{margin:0 0 3rem}.cover h1{font-size:2.6rem;letter-spacing:-.03em;margin:0}.cover p{color:#666;margin:.25rem 0 0}
h2.month{font-size:.8rem;text-transform:uppercase;letter-spacing:.12em;color:#888;margin:3rem 0 1rem;padding-bottom:.4rem;border-bottom:1px solid #ddd}
.day{background:#fff;border-radius:18px;padding:1.4rem 1.6rem;margin:0 0 1rem;box-shadow:0 1px 2px rgba(0,0,0,.05);break-inside:avoid}
.day header{display:flex;justify-content:space-between;align-items:baseline;gap:1rem}.day h3{margin:0;font-size:1.1rem;letter-spacing:-.01em}
.day p{margin:.6rem 0 0;white-space:normal}
.mood{font-size:.75rem;font-weight:700;padding:.15rem .6rem;border-radius:99px;background:#eee}.m1{background:#fde2e0}.m2{background:#fdeedd}.m3{background:#eee}.m4{background:#e1f3e6}.m5{background:#d6f0dc}
.media{display:grid;gap:.5rem;margin-top:1rem;grid-template-columns:repeat(2,1fr)}.media.n1{grid-template-columns:1fr}.media.n3{grid-template-columns:repeat(3,1fr)}
figure{margin:0}figure img,figure video{width:100%;border-radius:12px;display:block;object-fit:cover;background:#eee;max-height:28rem}
.vid figcaption{font-size:.8rem;color:#666;margin-top:.3rem}
footer{color:#999;font-size:.8rem;margin-top:3rem;text-align:center}
@media print{body{background:#fff;font-size:12pt}main{padding:0}.day{box-shadow:none;border:1px solid #e5e5e5}a{color:inherit}@page{margin:16mm}}
</style></head><body><main><section class="cover"><h1>${esc(title)}</h1><p>${entries.length} day${entries.length === 1 ? '' : 's'}${span ? ` · ${esc(span)}` : ''}</p></section>
${body || '<p>Nothing written yet.</p>'}
<footer>From Atlas</footer></main>${print ? '<script>window.addEventListener("load",()=>setTimeout(()=>print(),400))</script>' : ''}</body></html>`;
}

export function bookMarkdown(entries, { title = 'Journal', name = () => '' } = {}) {
  const out = [`# ${title}`, ''];
  let month = '';
  for (const e of entries) {
    const ym = e.date.slice(0, 7);
    if (ym !== month) { out.push(`## ${MONTHS[+ym.slice(5) - 1]} ${ym.slice(0, 4)}`, ''); month = ym; }
    out.push(`### ${longDay(e.date)}${e.mood ? ` · ${MOOD[e.mood]}` : ''}`, '');
    if (e.text && e.text.trim()) out.push(e.text.trim(), '');
    for (const m of e.media) { const n = name(m); if (n) out.push(m.kind === 'video' ? `[Video](${n})` : `![](${n})`); }
    if (e.media.length) out.push('');
  }
  return out.join('\n');
}
