// Small DOM helpers. Markup is built with the `html` tag, which escapes every value it is given;
// only `raw()` passes trusted, static markup through.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(String(s));

const part = (v) => {
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(part).join('');
  if (v === false || v == null) return '';
  return escapeHtml(v);
};

export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((v, i) => { out += part(v) + strings[i + 1]; });
  return raw(out);
}

export const icon = (name, label) => raw(
  `<svg class="icon" ${label ? `role="img" aria-label="${escapeHtml(label)}"` : 'aria-hidden="true"'}><use href="assets/icons.svg#i-${escapeHtml(name)}"></use></svg>`,
);

export const $ = (sel, root = document) => root.querySelector(sel);

/* ---- Morph: makes a live element look like new markup, touching only what changed ----
 * A redraw used to replace whole cards and pages, so pictures loaded again, animations
 * replayed and numbers blinked for a frame. Morph keeps every node that is still there and
 * only changes its text or attributes. Siblings are matched by key (id, data-key, data-pin,
 * data-id with data-act, a link's href) or else by place. [data-keep] elements (maps, canvases)
 * keep their content; a field you are typing in keeps its value. */
const keyOf = (n) => {
  if (n.nodeType !== 1) return '';
  const a = (k) => n.getAttribute(k);
  return a('id') || a('data-key') || a('data-pin') || (a('data-id') ? `${a('data-act') || a('data-edit') || ''}|${a('data-id')}` : '') || (n.tagName === 'A' && a('href') ? `a|${a('href')}` : '') || a('data-edit') || a('data-lst') || '';
};
const sameKind = (a, b) => a.nodeType === b.nodeType && (a.nodeType !== 1 || (a.tagName === b.tagName && keyOf(a) === keyOf(b)));
function syncAttrs(from, to) {
  for (const { name } of [...from.attributes]) if (!to.hasAttribute(name)) from.removeAttribute(name);
  for (const { name, value } of [...to.attributes]) if (from.getAttribute(name) !== value) from.setAttribute(name, value);
}
export function morph(from, to) {
  if (from.nodeType !== 1) { if (from.nodeValue !== to.nodeValue) from.nodeValue = to.nodeValue; return; }
  const keep = from.getAttribute('data-keep');
  if (keep && keep === to.getAttribute('data-keep')) {
    if (from.getAttribute('class') !== to.getAttribute('class')) from.setAttribute('class', to.getAttribute('class') || '');
    return;
  }
  syncAttrs(from, to);
  const tag = from.tagName;
  const active = typeof document !== 'undefined' && from === document.activeElement;
  if (tag === 'TEXTAREA') { if (!active && from.value !== to.value) from.value = to.value; return; }
  morphChildren(from, to);
  if (tag === 'INPUT') {
    if (from.type === 'checkbox' || from.type === 'radio') from.checked = to.hasAttribute('checked');
    else if (!active && from.value !== (to.getAttribute('value') ?? '')) from.value = to.getAttribute('value') ?? '';
  } else if (tag === 'SELECT' && !active) {
    const sel = [...to.options].findIndex((o) => o.hasAttribute('selected'));
    from.selectedIndex = sel >= 0 ? sel : 0;
  }
}
export function morphChildren(from, to) {
  const keyed = new Map();
  for (const c of from.childNodes) { const k = keyOf(c); if (k && !keyed.has(`${c.tagName}#${k}`)) keyed.set(`${c.tagName}#${k}`, c); }
  let cur = from.firstChild;
  for (const n of [...to.childNodes]) {
    const k = keyOf(n);
    let match = null;
    if (k) { match = keyed.get(`${n.tagName}#${k}`) || null; if (match) keyed.delete(`${n.tagName}#${k}`); } else if (cur && sameKind(cur, n)) match = cur;
    if (match) {
      if (match === cur) cur = cur.nextSibling; else from.insertBefore(match, cur);
      morph(match, n);
    } else from.insertBefore(n, cur);
  }
  while (cur) { const nx = cur.nextSibling; from.removeChild(cur); cur = nx; }
}
