// Claude in Atlas, the pure part (Node-tested): the tools Claude may use, a short description of
// the board for its system prompt, checks on what a tool receives, and a tiny Markdown reader.
// Nothing here talks to the network or the store: views/claude.js does.

const DATE = { type: 'string', description: 'A day as YYYY-MM-DD' };
const TIME = { type: 'string', description: 'A time as HH:MM (24 h)' };

export const CLAUDE_TOOLS = [
  { name: 'add_reminder', description: 'Add a reminder (a to-do) to Atlas. Use for things to do, optionally on a day and at a time.',
    input_schema: { type: 'object', properties: { title: { type: 'string' }, due: DATE, time: TIME, notes: { type: 'string' } }, required: ['title'], additionalProperties: false } },
  { name: 'complete_reminder', description: 'Mark an open reminder as done, by the id given in the board summary or by search.',
    input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false } },
  { name: 'add_event', description: 'Add an event to the Atlas calendar (not to Apple Calendar). Leave the times out for an all-day event.',
    input_schema: { type: 'object', properties: { title: { type: 'string' }, date: DATE, end_date: DATE, start_time: TIME, end_time: TIME, notes: { type: 'string' } }, required: ['title', 'date'], additionalProperties: false } },
  { name: 'add_note', description: 'Pin a note on the board.',
    input_schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false } },
  { name: 'add_goal', description: 'Add a goal, optionally with a target day.',
    input_schema: { type: 'object', properties: { title: { type: 'string' }, why: { type: 'string' }, target_date: DATE }, required: ['title'], additionalProperties: false } },
  { name: 'add_habit', description: 'Add a habit to track every day.',
    input_schema: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'], additionalProperties: false } },
  { name: 'add_countdown', description: 'Add a countdown to a day.',
    input_schema: { type: 'object', properties: { title: { type: 'string' }, date: DATE }, required: ['title', 'date'], additionalProperties: false } },
  { name: 'search_atlas', description: 'Search everything in Atlas (reminders, goals, projects, places, events, notes, income) by words.',
    input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'], additionalProperties: false } },
];

const isYmd = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`));
const isHm = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** What a tool received → { ok, input } or { error } (the input may be cut short while streaming). */
export function checkToolInput(name, input) {
  const tool = CLAUDE_TOOLS.find((t) => t.name === name);
  if (!tool) return { error: `Unknown tool ${name}.` };
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'The input must be an object.' };
  const props = tool.input_schema.properties;
  for (const k of tool.input_schema.required) if (typeof input[k] !== 'string' || !input[k].trim()) return { error: `${k} is missing.` };
  const out = {};
  for (const [k, v] of Object.entries(input)) {
    if (!props[k]) return { error: `${k} is not a field of ${name}.` };
    if (v == null || v === '') continue;
    if (typeof v !== 'string') return { error: `${k} must be text.` };
    if (props[k] === DATE && !isYmd(v)) return { error: `${k} must be YYYY-MM-DD.` };
    if (props[k] === TIME && !isHm(v)) return { error: `${k} must be HH:MM.` };
    out[k] = v.trim().slice(0, 2000);
  }
  return { ok: true, input: out };
}

const alive = (rows) => (rows || []).filter((r) => r && !r.deletedAt);
const line = (parts) => parts.filter(Boolean).join(' · ');

/** The board in a few lines, for the system prompt. Amounts only when they are shown on screen. */
export function boardContext(doc, { today, now = '', ext = [], sources = {}, hideAmounts = false } = {}) {
  const out = [`Today is ${today}${now ? `, ${now}` : ''}.`];
  const open = alive(doc.reminders).filter((r) => r.status !== 'done').sort((a, b) => String(a.due || '9').localeCompare(String(b.due || '9'))).slice(0, 40);
  out.push(`\nOpen reminders (${open.length}):`, ...open.map((r) => `- [${r.id}] ${r.title}${r.due ? ` · due ${r.due}${r.time ? ` ${r.time}` : ''}` : ''}${r.priority === 'high' ? ' · high priority' : ''}`));
  const soon = alive(doc.events).filter((e) => e.end >= today).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 25);
  const linked = (ext || []).filter((e) => e.end >= today).slice(0, 25);
  out.push('\nUpcoming events:', ...[...soon.map((e) => ({ ...e, src: 'Atlas' })), ...linked.map((e) => ({ ...e, src: e.calName || 'Apple Calendar' }))]
    .sort((a, b) => a.start.localeCompare(b.start)).slice(0, 35)
    .map((e) => `- ${e.start}${e.end && e.end !== e.start ? ` to ${e.end}` : ''}${e.startTime ? ` ${e.startTime}` : ''} ${e.title} (${e.src})`));
  const goals = alive(doc.goals).filter((g) => g.status !== 'done' && g.status !== 'dropped');
  if (goals.length) out.push('\nGoals:', ...goals.slice(0, 20).map((g) => `- ${line([g.title, g.targetDate && `by ${g.targetDate}`, g.mode === 'percent' && `${g.percent || 0}%`])}`));
  const projects = alive(doc.projects).filter((p) => p.status !== 'done' && p.status !== 'archived');
  if (projects.length) out.push('\nProjects:', ...projects.slice(0, 15).map((p) => `- ${line([p.title, p.deadline && `deadline ${p.deadline}`])}`));
  const habits = alive(doc.habits);
  if (habits.length) out.push('\nHabits:', ...habits.map((h) => `- ${h.title}${h.done && h.done[today] ? ' (done today)' : ''}`));
  const cds = alive(doc.countdowns);
  if (cds.length) out.push('\nCountdowns:', ...cds.map((c) => `- ${c.title}: ${c.date}`));
  const places = alive(doc.places).filter((p) => p.status === 'wishlist' || p.status === 'planned');
  if (places.length) out.push(`\nPlaces to visit: ${places.slice(0, 20).map((p) => p.name).join(', ')}`);
  const notes = alive(doc.notes).slice(-8);
  if (notes.length) out.push('\nNotes on the board:', ...notes.map((n) => `- ${String(n.text || '').replace(/\s+/g, ' ').slice(0, 160)}`));
  const r = sources.racine;
  if (r && r.followUps && r.followUps.length) out.push(`\nPeople to get back to (Racine): ${r.followUps.slice(0, 8).map((p) => `${p.name} (${p.daysSince} days)`).join(', ')}`);
  if (r && r.birthdays && r.birthdays.length) out.push(`Birthdays soon: ${r.birthdays.map((b) => `${b.name} ${b.date}`).join(', ')}`);
  const t = sources.trackr;
  if (hideAmounts) out.push('\nMoney: the amounts are hidden on screen right now. Do not mention any money figures.');
  else if (t && t.month) {
    out.push(`\nMoney this month (Trackr, euros): in ${Math.round(t.month.in)}, out ${Math.round(t.month.out)}${t.month.byCategory && t.month.byCategory.length ? `; biggest spending: ${t.month.byCategory.slice(0, 4).map((c) => `${c.name} ${Math.round(c.amount)}`).join(', ')}` : ''}.`);
    if (t.netWorth != null) out.push(`Financial net worth: ${Math.round(t.netWorth)}.`);
  }
  return out.join('\n');
}

export const SYSTEM_PROMPT = `You are Claude, inside Atlas: one person's private dashboard (reminders, calendar, goals, projects, places, habits, notes, and summaries from their budget app Trackr and their people app Racine).
Answer in the language the person writes in (often French). Be short and concrete: they often read on a phone.
You can add things to Atlas with the tools. Do it when they ask, or when it plainly helps, and say in one line what you added. Ask before adding more than five things at once. Dates you write in tools are YYYY-MM-DD, resolved from today's date below.
You cannot change Trackr, Racine or Apple Calendar: Atlas only reads them. Nothing you add moves money.
Use plain text with at most a few short bullet points; no tables, no headings.`;

/** A small, safe Markdown: escapes everything, then **bold**, *italic*, \`code\`, "- " lists and line breaks. */
export function mdLite(text) {
  const esc = String(text || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const inline = (s) => s.replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>');
  const out = []; let list = null;
  for (const l of esc.split('\n')) {
    const m = /^\s*(?:[-*•]|\d+\.)\s+(.*)$/.exec(l);
    if (m) { if (!list) { list = []; } list.push(`<li>${inline(m[1])}</li>`); continue; }
    if (list) { out.push(`<ul>${list.join('')}</ul>`); list = null; }
    const h = /^#{1,4}\s+(.*)$/.exec(l);
    out.push(h ? `<p><b>${inline(h[1])}</b></p>` : l.trim() ? `<p>${inline(l)}</p>` : '');
  }
  if (list) out.push(`<ul>${list.join('')}</ul>`);
  return out.join('');
}

/** Keeps the conversation sent to Claude short: the last `max` messages, starting on a typed question. */
export function trimHistory(messages, max = 40) {
  if (messages.length <= max) return messages;
  let i = messages.length - max;
  while (i < messages.length && !(messages[i].role === 'user' && typeof messages[i].content === 'string')) i++;
  return messages.slice(i);
}
