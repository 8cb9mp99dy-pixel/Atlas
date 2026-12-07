// @ts-nocheck
// atlas-mcp: Atlas as a custom connector for the user's claude.ai chat (an MCP server over
// Streamable HTTP, JSON answers). URL: <project>/functions/v1/atlas-mcp/<key>. Atlas makes the
// key (Settings → Claude → "Connect your Claude chat") and keeps only its SHA-256 in atlas_keys
// (kind 'mcp', 002_atlas_links.sql). The key reads the board (no money figures) and adds to it;
// it never sees the Atlas secret and cannot reach Trackr, Racine or Apple Calendar.
// Writes go through atlas_server_write (service role only) with the version read, so a change
// made on a device at the same moment is never overwritten: read again and retry (3 times).
// Every record written gets a fresh updatedAt and the row's updated_at moves, so every device
// fetches it and merges it record by record.
// Deployed with JWT check off (claude.ai has no Supabase login); the key is the key.

const SERVER = { name: 'atlas', title: 'Atlas', version: '1.0.0' };
const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'content-type, accept, mcp-protocol-version, mcp-session-id, authorization' };
const TZ = 'Europe/Amsterdam';
const INSTRUCTIONS = 'Atlas is the user\'s personal dashboard (reminders, calendar, goals, places/trips, habits, notes, learning). Read with get_board before adding. Dates YYYY-MM-DD, times HH:MM 24h, Europe/Amsterdam. Atlas cannot change Trackr, Racine or Apple Calendar.';

/* ---------- Schemas (also used to check what arrives) ---------- */
const S = (description, extra = {}) => ({ type: 'string', description, ...extra });
const DATE = S('A day as YYYY-MM-DD', { pattern: '^\\d{4}-\\d{2}-\\d{2}$' });
const TIME = S('A time as HH:MM, 24 h', { pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' });
const ID = S('An id from get_board or search', { minLength: 1, maxLength: 100 });
const TITLE = S('Short title', { minLength: 1, maxLength: 300 });
const NOTES = S('Optional notes', { maxLength: 4000 });
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const ADD = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const EDIT = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const TOOLS = [
  { name: 'get_board', title: 'Read the Atlas board', annotations: RO,
    description: 'Today\'s date, open reminders, events of the next 60 days, goals with progress, places, habits (done today?), the last 15 notes, learning, recent journal days and countdowns, with their ids. No money figures.',
    inputSchema: obj({}) },
  { name: 'search', title: 'Search Atlas', annotations: RO,
    description: 'Search everything in Atlas (reminders, goals, projects, places, events, notes, habits, learning, journal) by words. Returns kind, id and title.',
    inputSchema: obj({ query: S('Words to look for', { minLength: 1, maxLength: 200 }) }, ['query']) },
  { name: 'add_reminder', title: 'Add a reminder', annotations: ADD,
    description: 'Add a reminder (a to-do), optionally on a day and at a time.',
    inputSchema: obj({ title: TITLE, due: DATE, time: TIME, notes: NOTES }, ['title']) },
  { name: 'complete_reminder', title: 'Complete a reminder', annotations: EDIT,
    description: 'Mark an open reminder as done (a repeating one comes back on its next day).',
    inputSchema: obj({ id: ID }, ['id']) },
  { name: 'add_event', title: 'Add an event', annotations: ADD,
    description: 'Add an event to the Atlas calendar (not to Apple Calendar). Leave the times out for an all-day event.',
    inputSchema: obj({ title: TITLE, date: DATE, end_date: DATE, start_time: TIME, end_time: TIME,
      kind: S('What kind of event (default personal)', { enum: ['personal', 'trip', 'deadline', 'exam', 'work', 'custom'] }), notes: NOTES }, ['title', 'date']) },
  { name: 'add_note', title: 'Pin a note', annotations: ADD,
    description: 'Pin a note on the board.',
    inputSchema: obj({ text: S('The note', { minLength: 1, maxLength: 4000 }), tint: S('Card colour (default light)', { enum: ['light', 'dark'] }) }, ['text']) },
  { name: 'add_goal', title: 'Add a goal', annotations: ADD,
    description: 'Add a goal. With metric_target it is measured by a number (e.g. 500 km, 12 books), else by a percent the user sets.',
    inputSchema: obj({ title: TITLE, why: NOTES, target_date: DATE, metric_unit: S('Unit of the number, e.g. km, books', { maxLength: 30 }),
      metric_target: { type: 'number', description: 'The number to reach' }, metric_current: { type: 'number', description: 'Where it stands now (default 0)' } }, ['title']) },
  { name: 'update_goal', title: 'Update a goal', annotations: EDIT,
    description: 'Update a goal: current (goals measured by a number), percent (goals measured by a percent) or status.',
    inputSchema: obj({ id: ID, current: { type: 'number', description: 'New current number (numeric goals)' },
      percent: { type: 'number', minimum: 0, maximum: 100, description: '0 to 100 (percent goals)' },
      status: S('active, done or dropped', { enum: ['active', 'done', 'dropped'] }) }, ['id']) },
  { name: 'add_place', title: 'Add a place', annotations: ADD,
    description: 'Add a place to visit (or one visited) to Atlas\'s places and trips.',
    inputSchema: obj({ name: TITLE, city: S('City', { maxLength: 120 }), country: S('Country', { maxLength: 120 }),
      status: S('Default wishlist', { enum: ['wishlist', 'planned', 'booked', 'visited'] }), notes: NOTES }, ['name']) },
  { name: 'add_habit', title: 'Add a habit', annotations: ADD,
    description: 'Add a habit to track every day.',
    inputSchema: obj({ title: TITLE }, ['title']) },
  { name: 'log_habit', title: 'Tick a habit', annotations: EDIT,
    description: 'Mark a habit as done on a day (today by default).',
    inputSchema: obj({ id: ID, date: DATE }, ['id']) },
  { name: 'add_learning', title: 'Add something to learn', annotations: ADD,
    description: 'Add a course, book, skill or language being learned.',
    inputSchema: obj({ title: TITLE, kind: S('Default course', { enum: ['course', 'book', 'skill', 'language', 'other'] }),
      link: S('A web link', { maxLength: 1000 }), progress: { type: 'number', minimum: 0, maximum: 100, description: 'Percent done, 0 to 100' }, notes: NOTES }, ['title']) },
  { name: 'add_journal', title: 'Write in the journal', annotations: EDIT,
    description: 'Journal entry for a day (today by default): mood 1 (bad) to 5 (great) and/or text. One entry per day: if the day has one, the mood is replaced and the text is added under what is there.',
    inputSchema: obj({ date: DATE, mood: { type: 'integer', minimum: 1, maximum: 5, description: '1 (bad) to 5 (great)' }, text: S('What to write', { maxLength: 8000 }) }) },
];

/** What a tool received → clean input, or throws a message for Claude. */
function checkInput(tool, input) {
  if (input == null) input = {};
  if (typeof input !== 'object' || Array.isArray(input)) throw new Error('The arguments must be an object.');
  const { properties, required } = tool.inputSchema;
  const out = {};
  for (const [k, v] of Object.entries(input)) {
    const p = properties[k];
    if (!p) throw new Error(`${k} is not a field of ${tool.name}.`);
    if (v == null || v === '') continue;
    if (p.type === 'string') {
      if (typeof v !== 'string') throw new Error(`${k} must be text.`);
      const s = v.trim();
      if (!s) continue;
      if (p.maxLength && s.length > p.maxLength) throw new Error(`${k} is too long (at most ${p.maxLength} characters).`);
      if (p.enum && !p.enum.includes(s)) throw new Error(`${k} must be one of: ${p.enum.join(', ')}.`);
      if (p.pattern && !new RegExp(p.pattern).test(s)) throw new Error(`${k} must be ${p === DATE ? 'YYYY-MM-DD' : p === TIME ? 'HH:MM' : 'valid'}.`);
      if (p === DATE && Number.isNaN(Date.parse(`${s}T12:00:00Z`))) throw new Error(`${k} is not a real day.`);
      out[k] = s;
    } else if (p.type === 'number' || p.type === 'integer') {
      const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
      if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error(`${k} must be a number.`);
      if (p.type === 'integer' && !Number.isInteger(n)) throw new Error(`${k} must be a whole number.`);
      if (p.minimum != null && n < p.minimum) throw new Error(`${k} must be at least ${p.minimum}.`);
      if (p.maximum != null && n > p.maximum) throw new Error(`${k} must be at most ${p.maximum}.`);
      out[k] = n;
    }
  }
  for (const k of required) if (out[k] == null) throw new Error(`${k} is missing.`);
  return out;
}

/* ---------- Dates ---------- */
function todayIn(tz = TZ, now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
const pad = (n) => String(n).padStart(2, '0');
const ymdUTC = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const addDays = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return ymdUTC(d); };
function addMonths(ymd, n) {
  const d = new Date(`${ymd}T12:00:00Z`); const day = d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return ymdUTC(d);
}
/** Same as js/modules/dates.js nextOccurrence. */
function nextOccurrence(from, rec) {
  if (!from || !rec || !rec.freq || rec.freq === 'none') return null;
  const n = Math.max(1, Math.round(+rec.interval || 1));
  if (rec.freq === 'daily') return addDays(from, n);
  if (rec.freq === 'weekly') return addDays(from, 7 * n);
  if (rec.freq === 'monthly') return addMonths(from, n);
  if (rec.freq === 'yearly') return addMonths(from, 12 * n);
  return null;
}

/* ---------- The document ---------- */
const alive = (rows) => (Array.isArray(rows) ? rows : []).filter((r) => r && !r.deletedAt);
const coll = (doc, c) => { if (!Array.isArray(doc[c])) doc[c] = []; return doc[c]; };
const nowIso = () => new Date().toISOString();
function addRecord(doc, c, fields) {
  const t = nowIso();
  const rec = { id: crypto.randomUUID(), createdAt: t, updatedAt: t, deletedAt: null, ...fields };
  coll(doc, c).push(rec);
  return rec;
}
function findAlive(doc, c, id, what) {
  const r = alive(doc[c]).find((x) => x.id === id);
  if (!r) throw new Error(`No ${what} with id ${id}. Use get_board or search for ids.`);
  return r;
}
const CURRENCY = /^(€|eur|euros?|\$|usd|chf|£|gbp)$/i;

function goalProgress(doc, g) {
  if (g.status === 'done') return { progress: 'done' };
  const mode = g.mode || 'manual';
  if (mode === 'numeric') {
    const money = CURRENCY.test(String(g.unit || '').trim());
    if (money) return { mode, progress: `${pctNumeric(g)}%` };
    return { mode, progress: `${+g.current || 0}/${+g.target || 0}${g.unit ? ` ${g.unit}` : ''}`, current: +g.current || 0, target: +g.target || 0, unit: g.unit || '' };
  }
  if (mode === 'milestones') {
    const ms = alive(doc.milestones).filter((m) => m.goalId === g.id);
    return { mode, progress: `${ms.filter((m) => m.done).length}/${ms.length} milestones` };
  }
  if (mode === 'linked') return { mode, progress: 'follows a Trackr pocket' };
  return { mode: 'manual', progress: `${Math.round(+g.percent || 0)}%` };
}
function pctNumeric(g) {
  const t = +g.target || 0; const c = +g.current || 0; const s = +g.startValue || 0;
  if (t === s) return c >= t ? 100 : 0;
  return Math.round(Math.max(0, Math.min(1, (c - s) / (t - s))) * 100);
}
const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

function board(doc, today) {
  const end = addDays(today, 60);
  return {
    today,
    timeZone: TZ,
    reminders: alive(doc.reminders).filter((r) => r.status !== 'done')
      .sort((a, b) => String(a.due || '9999').localeCompare(String(b.due || '9999')) || String(a.time || '').localeCompare(String(b.time || '')))
      .slice(0, 80).map((r) => ({ id: r.id, title: r.title, due: r.due || null, time: r.time || null, ...(r.priority === 'high' ? { priority: 'high' } : {}) })),
    events: alive(doc.events).filter((e) => (e.end || e.start) >= today && e.start <= end)
      .sort((a, b) => String(a.start).localeCompare(String(b.start)) || String(a.startTime || '').localeCompare(String(b.startTime || '')))
      .slice(0, 100).map((e) => ({ id: e.id, title: e.title, start: e.start, end: e.end || e.start, startTime: e.startTime || null, endTime: e.endTime || null, kind: e.kind || 'personal' })),
    goals: alive(doc.goals).filter((g) => g.status !== 'dropped').slice(0, 40)
      .map((g) => ({ id: g.id, title: g.title, status: g.status || 'active', targetDate: g.targetDate || null, ...goalProgress(doc, g) })),
    places: alive(doc.places).slice(0, 80).map((p) => ({ id: p.id, name: p.name, city: p.city || '', country: p.country || '', status: p.status || 'wishlist' })),
    habits: alive(doc.habits).map((h) => ({ id: h.id, title: h.title, doneToday: !!(h.done && h.done[today]) })),
    notes: alive(doc.notes).slice(-15).map((n) => ({ id: n.id, text: clip(n.text, 500) })),
    learning: alive(doc.learning).slice(0, 40).map((l) => ({ id: l.id, title: l.title, kind: l.kind || 'other', progress: +l.progress || 0, link: l.link || '' })),
    journal: alive(doc.journal).filter((j) => j.date && j.date <= today).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7)
      .map((j) => ({ id: j.id, date: j.date, mood: j.mood ?? null, text: clip(j.text, 300) })),
    countdowns: alive(doc.countdowns).filter((c) => c.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 10).map((c) => ({ id: c.id, title: c.title, date: c.date })),
  };
}

function search(doc, q) {
  const s = q.trim().toLowerCase();
  const hit = (...xs) => xs.some((x) => String(x || '').toLowerCase().includes(s));
  const out = [];
  const push = (kind, id, title, extra = {}) => out.push({ kind, id, title: clip(title, 120), ...extra });
  for (const r of alive(doc.reminders)) if (hit(r.title, r.notes, (r.tags || []).join(' '))) push('reminder', r.id, r.title, { due: r.due || null, done: r.status === 'done' });
  for (const g of alive(doc.goals)) if (hit(g.title, g.why, g.notes)) push('goal', g.id, g.title, { status: g.status || 'active' });
  for (const p of alive(doc.projects)) if (hit(p.title, p.description)) push('project', p.id, p.title);
  for (const p of alive(doc.places)) if (hit(p.name, p.city, p.country, p.notes)) push('place', p.id, p.name, { status: p.status || 'wishlist' });
  for (const e of alive(doc.events)) if (hit(e.title, e.notes)) push('event', e.id, e.title, { start: e.start });
  for (const n of alive(doc.notes)) if (hit(n.text)) push('note', n.id, n.text);
  for (const h of alive(doc.habits)) if (hit(h.title)) push('habit', h.id, h.title);
  for (const l of alive(doc.learning)) if (hit(l.title, l.notes, l.link)) push('learning', l.id, l.title);
  for (const j of alive(doc.journal)) if (hit(j.text)) push('journal', j.id, j.text, { date: j.date });
  for (const c of alive(doc.countdowns)) if (hit(c.title)) push('countdown', c.id, c.title, { date: c.date });
  return { query: q, results: out.slice(0, 40) };
}

/* ---------- Write tools: change the document, answer one line ---------- */
const NONE = { freq: 'none', interval: 1 };
const WRITES = {
  add_reminder(doc, v) {
    const r = addRecord(doc, 'reminders', { title: v.title, due: v.due || null, time: v.time || null, allDay: !v.time, priority: 'normal', status: 'open', completedAt: null, recurrence: NONE, tags: [], notes: v.notes || '' });
    return `Added reminder '${r.title}'${r.due ? ` for ${r.due}${r.time ? ` ${r.time}` : ''}` : ''} (id ${r.id}).`;
  },
  complete_reminder(doc, v) {
    const r = findAlive(doc, 'reminders', v.id, 'reminder');
    if (r.status === 'done') return `'${r.title}' was already done.`;
    const t = nowIso();
    Object.assign(r, { status: 'done', completedAt: t, updatedAt: t });
    if (r.recurrence && r.recurrence.freq && r.recurrence.freq !== 'none' && r.due) {
      const { id: _i, createdAt: _c, updatedAt: _u, completedAt: _d, status: _s, deletedAt: _x, ...rest } = r;
      const next = addRecord(doc, 'reminders', { ...rest, status: 'open', completedAt: null, due: nextOccurrence(r.due, r.recurrence) });
      return `Done: '${r.title}'. It comes back on ${next.due}.`;
    }
    return `Done: '${r.title}'.`;
  },
  add_event(doc, v) {
    if (v.end_date && v.end_date < v.date) throw new Error('end_date is before date.');
    if (v.end_time && !v.start_time) throw new Error('end_time needs a start_time.');
    const e = addRecord(doc, 'events', { title: v.title, start: v.date, end: v.end_date || v.date, allDay: !v.start_time, startTime: v.start_time || null, endTime: v.end_time || null, kind: v.kind || 'personal', notes: v.notes || '', placeId: null, goalId: '', projectId: '' });
    return `Added event '${e.title}' on ${e.start}${e.end !== e.start ? ` to ${e.end}` : ''}${e.startTime ? ` at ${e.startTime}` : ''} (id ${e.id}).`;
  },
  add_note(doc, v) {
    const n = addRecord(doc, 'notes', { text: v.text, tint: v.tint || 'light' });
    return `Pinned a ${n.tint} note on the board (id ${n.id}).`;
  },
  add_goal(doc, v) {
    const base = { title: v.title, why: v.why || '', area: 'personal', status: 'active', pinned: true, targetDate: v.target_date || null, notes: '', coverId: null, focus: [50, 50] };
    const numeric = v.metric_target != null;
    if (!numeric && (v.metric_unit || v.metric_current != null)) throw new Error('metric_target is needed for a goal measured by a number.');
    const g = addRecord(doc, 'goals', numeric
      ? { ...base, mode: 'numeric', unit: v.metric_unit || '', target: v.metric_target, current: v.metric_current ?? 0, startValue: 0, percent: 0 }
      : { ...base, mode: 'manual', percent: 0 });
    return `Added goal '${g.title}'${numeric ? ` (${g.current}/${g.target}${g.unit ? ` ${g.unit}` : ''})` : ''}${g.targetDate ? ` by ${g.targetDate}` : ''} (id ${g.id}).`;
  },
  update_goal(doc, v) {
    const g = findAlive(doc, 'goals', v.id, 'goal');
    if (v.current == null && v.percent == null && !v.status) throw new Error('Give current, percent or status.');
    const patch = {};
    if (v.current != null) {
      if (g.mode !== 'numeric') throw new Error(`'${g.title}' is not measured by a number${g.mode === 'manual' || !g.mode ? '; use percent' : ''}.`);
      patch.current = v.current;
    }
    if (v.percent != null) {
      if (g.mode && g.mode !== 'manual') throw new Error(`'${g.title}' is measured by ${g.mode === 'numeric' ? 'a number; use current' : g.mode === 'milestones' ? 'milestones, ticked in Atlas' : 'a Trackr pocket'}.`);
      patch.percent = Math.round(v.percent);
    }
    if (v.status) { patch.status = v.status; patch.doneAt = v.status === 'done' ? (g.doneAt || nowIso()) : null; }
    Object.assign(g, patch, { updatedAt: nowIso() });
    const bits = [patch.current != null && `now ${g.current}/${g.target}${g.unit ? ` ${g.unit}` : ''}`, patch.percent != null && `${g.percent}%`, patch.status && patch.status].filter(Boolean);
    return `Updated goal '${g.title}': ${bits.join(', ')}.`;
  },
  add_place(doc, v) {
    const p = addRecord(doc, 'places', { name: v.name, country: v.country || '', city: v.city || '', lat: null, lng: null, status: v.status || 'wishlist', bestMonths: [], idealDays: 4, budget: null, priority: 'normal', notes: v.notes || '', links: [], visitedOn: null, rating: null, coverId: null });
    return `Added place '${p.name}'${p.city || p.country ? ` (${[p.city, p.country].filter(Boolean).join(', ')})` : ''} as ${p.status} (id ${p.id}).`;
  },
  add_habit(doc, v) {
    const h = addRecord(doc, 'habits', { title: v.title, done: {} });
    return `Added habit '${h.title}' (id ${h.id}).`;
  },
  log_habit(doc, v, today) {
    const h = findAlive(doc, 'habits', v.id, 'habit');
    const day = v.date || today;
    if (day > today) throw new Error('A habit cannot be ticked for a day still to come.');
    h.done = h.done && typeof h.done === 'object' && !Array.isArray(h.done) ? h.done : {};
    if (h.done[day]) return `'${h.title}' was already ticked for ${day}.`;
    h.done[day] = true;
    h.updatedAt = nowIso();
    return `Ticked '${h.title}' for ${day}.`;
  },
  add_learning(doc, v) {
    const l = addRecord(doc, 'learning', { title: v.title, kind: v.kind || 'course', link: v.link || '', progress: Math.round(v.progress ?? 0), notes: v.notes || '', lastAt: null });
    return `Added ${l.kind} '${l.title}' to learning (id ${l.id}).`;
  },
  add_journal(doc, v, today) {
    if (v.mood == null && !v.text) throw new Error('Give a mood, a text or both.');
    const day = v.date || today;
    const have = alive(doc.journal).find((j) => j.date === day);
    if (have) {
      if (v.mood != null) have.mood = v.mood;
      if (v.text) have.text = have.text ? `${have.text}\n\n${v.text}` : v.text;
      have.updatedAt = nowIso();
      return `Updated the journal for ${day}.`;
    }
    addRecord(doc, 'journal', { date: day, mood: v.mood ?? null, text: v.text || '' });
    return `Wrote the journal for ${day}.`;
  },
};

/* ---------- Database (service role) ---------- */
async function rpc(env, fn, body) {
  const res = await env.fetch(`${env.url}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: env.service, Authorization: `Bearer ${env.service}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text; try { msg = JSON.parse(text).message || text; } catch { /* text */ }
    throw new Error(String(msg || `HTTP ${res.status}`).slice(0, 200));
  }
  return text ? JSON.parse(text) : null;
}
async function sha256Hex(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const open = (env, hash) => rpc(env, 'atlas_server_open', { kind: 'mcp', key_hash: hash });

async function callTool(name, args, hash, env) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) { const e = new Error(`Unknown tool: ${name}`); e.code = -32602; throw e; }
  const v = checkInput(tool, args);
  const today = todayIn();
  if (name === 'get_board' || name === 'search') {
    const row = await open(env, hash);
    if (!row) throw new Error('This connector key was turned off in Atlas.');
    const doc = row.data || {};
    return name === 'get_board' ? board(doc, today) : search(doc, v.query);
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await open(env, hash);
    if (!row) throw new Error('This connector key was turned off in Atlas.');
    const doc = row.data && typeof row.data === 'object' ? row.data : {};
    const line = WRITES[name](doc, v, today);
    const w = await rpc(env, 'atlas_server_write', { owner: row.owner, new_data: doc, expected: row.updated_at });
    if (w && w.ok) return line;
  }
  throw new Error('Atlas was busy saving from a device. Try again in a moment.');
}

async function handleMessage(msg, hash, env) {
  const id = msg && msg.id !== undefined ? msg.id : null;
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return { jsonrpc: '2.0', id, error: { code: -32600, message: 'Invalid request' } };
  if (msg.id === undefined || msg.method.startsWith('notifications/')) return null;
  const reply = (result) => ({ jsonrpc: '2.0', id, result });
  if (msg.method === 'initialize') {
    const asked = msg.params && msg.params.protocolVersion;
    return reply({ protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0], capabilities: { tools: { listChanged: false } }, serverInfo: SERVER, instructions: INSTRUCTIONS });
  }
  if (msg.method === 'ping') return reply({});
  if (msg.method === 'tools/list') return reply({ tools: TOOLS });
  if (msg.method === 'tools/call') {
    const p = msg.params || {};
    try {
      const out = await callTool(p.name, p.arguments || {}, hash, env);
      if (typeof out === 'string') return reply({ content: [{ type: 'text', text: out }] });
      return reply({ content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out });
    } catch (e) {
      if (e.code === -32602) return { jsonrpc: '2.0', id, error: { code: -32602, message: e.message } };
      return reply({ content: [{ type: 'text', text: `Atlas: ${e.message}` }], isError: true });
    }
  }
  return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${msg.method}` } };
}

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

async function handle(req, env) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const url = new URL(req.url);
  const parts = url.pathname.split('/').filter(Boolean);
  const key = decodeURIComponent(parts[parts.length - 1] || '');
  if (!/^[A-Za-z0-9_-]{32,200}$/.test(key)) return json(404, { error: 'The URL must end with your connector key: …/atlas-mcp/<key> (Atlas → Settings → Claude).' });
  const hash = await sha256Hex(key);
  if (req.method === 'GET' && url.searchParams.has('check')) {
    try {
      const row = await open(env, hash);
      return json(200, { ok: !!row, server: SERVER.name, version: SERVER.version, key: row ? 'accepted' : 'unknown or turned off' });
    } catch (e) { return json(200, { ok: false, server: SERVER.name, version: SERVER.version, error: String(e.message || e).slice(0, 200) }); }
  }
  if (req.method === 'DELETE') return new Response(null, { status: 204, headers: CORS }); // no sessions to end
  if (req.method !== 'POST') return new Response('Atlas (MCP). Add this URL to Claude as a custom connector.', { status: 405, headers: { Allow: 'POST, DELETE, OPTIONS', ...CORS } });
  let known;
  try { known = await open(env, hash); } catch (e) { return json(500, { jsonrpc: '2.0', id: null, error: { code: -32603, message: `Atlas: ${String(e.message || e).slice(0, 200)}` } }); }
  if (!known) return json(404, { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Unknown connector key. Make a new one in Atlas → Settings → Claude.' } });
  let body;
  try { body = await req.json(); } catch { return json(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  const msgs = Array.isArray(body) ? body : [body];
  const out = [];
  for (const m of msgs) { const r = await handleMessage(m, hash, env); if (r) out.push(r); }
  if (!out.length) return new Response(null, { status: 202, headers: CORS });
  return json(200, Array.isArray(body) ? out : out[0]);
}

if (typeof Deno !== 'undefined') {
  Deno.serve((req) => handle(req, { url: Deno.env.get('SUPABASE_URL'), service: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), fetch }));
}
if (typeof module !== 'undefined') module.exports = { handle, TOOLS, checkInput, board, search, WRITES, nextOccurrence };
