// NOTEPAGE-2 (2.0, the user's pick): a note is written "what you see is what you get" (boxes are
// boxes, points are points) but it stays plain text underneath, so search, the connector, the
// cards and old notes keep working. Pure: text ⇄ lines, and the edits the page makes.
//
// A line = { indent, marker, text }. indent + marker + text is exactly the line of the note, so
// toText(toLines(t)) === t for any text.
const MARK = /^([ \t]*)([-–—*•][ \t]+|\[[ xX]\][ \t]+|\d{1,4}[.)][ \t]+)?(.*)$/;

export function toLines(text) {
  return String(text ?? '').split('\n').map((raw) => {
    const m = MARK.exec(raw);
    return { indent: m[1] || '', marker: m[2] || '', text: m[3] || '' };
  });
}
export const toText = (lines) => lines.map((l) => `${l.indent}${l.marker}${l.text}`).join('\n');

export function kindOf(l) {
  if (!l.marker) return 'text';
  if (l.marker[0] === '[') return 'todo';
  if (/^\d/.test(l.marker)) return 'num';
  return 'bullet';
}
export const isDone = (l) => /^\[[xX]\]/.test(l.marker);

/** The marker the next line gets when you press Enter at the end of a line. */
export function nextMarker(l) {
  const k = kindOf(l);
  if (k === 'todo') return l.marker.replace(/^\[[ xX]\]/, '[ ]');
  if (k === 'num') return l.marker.replace(/^\d+/, (n) => String(+n + 1));
  return l.marker;
}

/** Enter in line i with the caret at `at`: split it; the new line continues the list. An empty
 * item ends the list instead (its marker goes). Returns { lines, focus: [line, caret] }. */
export function enterAt(lines, i, at) {
  const out = lines.map((l) => ({ ...l }));
  const l = out[i];
  if (l.marker && !l.text.trim() && i > 0) {
    out[i] = { indent: '', marker: '', text: '' };
    return { lines: out, focus: [i, 0] };
  }
  const before = l.text.slice(0, at); const after = l.text.slice(at);
  out[i] = { ...l, text: before };
  const marker = i === 0 ? '' : l.marker ? nextMarker(l) : '';
  out.splice(i + 1, 0, { indent: l.marker ? l.indent : '', marker, text: after });
  return { lines: out, focus: [i + 1, 0] };
}
/** Backspace at the very start of line i: a marker goes first, then the line joins the one above. */
export function backspaceAt(lines, i) {
  const out = lines.map((l) => ({ ...l }));
  const l = out[i];
  if (l.marker || l.indent) { out[i] = { indent: '', marker: '', text: l.text }; return { lines: out, focus: [i, 0] }; }
  if (i === 0) return { lines: out, focus: [0, 0] };
  const prev = out[i - 1];
  const caret = prev.text.length;
  out[i - 1] = { ...prev, text: prev.text + l.text };
  out.splice(i, 1);
  return { lines: out, focus: [i - 1, caret] };
}
/** Typing "- " or "[ ] " or "1. " at the start of a plain line turns it into that kind of line. */
export function autoMarker(l) {
  if (l.marker) return l;
  const m = MARK.exec(l.text);
  if (!m[2]) return l;
  return { indent: l.indent + (m[1] || ''), marker: m[2].replace(/^\[\s\]/, '[ ]'), text: m[3] };
}
export function toggleBox(lines, i) {
  const out = lines.map((l) => ({ ...l }));
  const l = out[i];
  if (kindOf(l) === 'todo') out[i] = { ...l, marker: isDone(l) ? l.marker.replace(/^\[[xX]\]/, '[ ]') : l.marker.replace(/^\[ \]/, '[x]') };
  return out;
}
/** Turns line i into a box (or back into text). */
export function makeBox(lines, i) {
  const out = lines.map((l) => ({ ...l }));
  const l = out[i];
  out[i] = kindOf(l) === 'todo' ? { ...l, marker: '' } : { ...l, marker: '[ ] ' };
  return out;
}
