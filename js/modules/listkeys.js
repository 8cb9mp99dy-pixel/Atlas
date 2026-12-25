// Lists that continue (2.0): Enter on a "- ", "– ", "— ", "* ", "• ", "[ ] " or "1. " line starts
// the next line with the same marker (a box always unticked, a number +1), keeping the indent.
// Enter on an empty list line removes the marker and ends the list. Shift+Enter is a plain line.
// Every multi-line text field gets it (main.js → bindListKeys). The edit goes through
// execCommand('insertText') so ⌘Z still undoes it.

const MARK = /^([ \t]*)([-–—*•][ \t]+|\[[ xX]\][ \t]+|(\d{1,4})([.)])[ \t]+)/;

/** Pure: what Enter should do at [start, end] in `text` → { from, to, insert, caret } or null (default). */
export function listEnter(text, start, end = start) {
  const s = String(text || '');
  const lineStart = s.lastIndexOf('\n', start - 1) + 1;
  let lineEnd = s.indexOf('\n', end); if (lineEnd < 0) lineEnd = s.length;
  const line = s.slice(lineStart, lineEnd);
  const m = MARK.exec(line);
  if (!m) return null;
  const prefixEnd = lineStart + m[0].length;
  if (start < prefixEnd) return null; // caret inside the marker: a plain Enter
  const rest = line.slice(m[0].length);
  if (!rest.trim() && start === end) {
    // An empty item: the marker goes, the list ends here.
    return { from: lineStart, to: lineEnd, insert: '', caret: lineStart };
  }
  const indent = m[1];
  let next;
  if (m[3]) next = `${Number(m[3]) + 1}${m[4]} `;
  else if (m[2].startsWith('[')) next = '[ ] ';
  else next = `${m[2].trim()} `;
  const insert = `\n${indent}${next}`;
  return { from: start, to: end, insert, caret: start + insert.length };
}

/** Applies an edit to a textarea in a way the browser can undo; falls back to setRangeText. */
export function applyEdit(el, e) {
  el.focus();
  el.setSelectionRange(e.from, e.to);
  let ok = false;
  try { ok = document.execCommand && document.execCommand('insertText', false, e.insert); } catch { ok = false; }
  if (!ok || el.value.slice(e.from, e.from + e.insert.length) !== e.insert) {
    if (e.insert === '' && e.from === e.to) { /* nothing */ } else el.setRangeText(e.insert, e.from, e.to, 'end');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  el.setSelectionRange(e.caret, e.caret);
}

/** Enter in any textarea (not while composing an accent, not with Shift / ⌘ / Ctrl / Alt). */
export function bindListKeys(doc = document) {
  doc.addEventListener('keydown', (ev) => {
    const el = ev.target;
    if (ev.key !== 'Enter' || ev.shiftKey || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.isComposing || ev.keyCode === 229) return;
    if (!(el instanceof HTMLTextAreaElement) || el.readOnly || el.disabled) return;
    if (el.classList.contains('nd-line')) return; // the note page's lines handle Enter themselves (notedoc.js)
    const e = listEnter(el.value, el.selectionStart, el.selectionEnd);
    if (!e) return;
    ev.preventDefault();
    applyEdit(el, e);
  });
}
