// Claude panel: ask about your board, or have Claude add reminders, events, notes, goals, habits
// and countdowns. Uses your own Claude API key, kept in localStorage 'atlas-claude' (this device
// only: never synced, never in a backup). The official SDK (assets/vendor/anthropic-sdk.min.js)
// loads the first time you ask. The conversation stays on this device ('atlas-claude-chat').
// What is sent, when you ask: your question, the conversation so far and a short summary of the
// board (without money figures while the eye hides them).
import { html, raw, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { panelShell, act, toast } from '../modules/ui.js';
import { source } from '../modules/sources.js';
import { searchAll } from '../modules/select.js';
import { ymd, nextOccurrence } from '../modules/dates.js';
import { CLAUDE_TOOLS, SYSTEM_PROMPT, boardContext, checkToolInput, mdLite, trimHistory } from '../modules/claude.js';

const KEY = 'atlas-claude';
const CHAT = 'atlas-claude-chat';
const MODEL = 'claude-opus-5-5';
const redraw = () => document.dispatchEvent(new CustomEvent('atlas:redraw'));
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || '') || d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };

export const apiKey = () => read(KEY, {}).apiKey || '';
const ui = { busy: false, error: '', changeKey: false };
let chat = read(CHAT, { api: [], shown: [] });
const saveChat = () => {
  chat.api = trimHistory(chat.api, 40);
  chat.shown = chat.shown.slice(-60);
  write(CHAT, chat);
};

let sdk = null;
function loadSdk() {
  if (window.Anthropic) return Promise.resolve(window.Anthropic);
  if (!sdk) sdk = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'assets/vendor/anthropic-sdk.min.js';
    s.onload = () => (window.Anthropic ? res(window.Anthropic) : rej(new Error('The Claude library did not load.')));
    s.onerror = () => { sdk = null; rej(new Error('The Claude library could not be loaded (offline?).')); };
    document.head.appendChild(s);
  });
  return sdk;
}

/* ---------- The tools, run here on the store ---------- */
const NONE = { freq: 'none', interval: 1 };
function runTool(name, input, done) {
  const c = checkToolInput(name, input);
  if (c.error) return { error: c.error };
  const v = c.input;
  if (name === 'add_reminder') {
    const r = store.add('reminders', { title: v.title, due: v.due || null, time: v.time || null, allDay: !v.time, priority: 'normal', status: 'open', completedAt: null, recurrence: NONE, tags: [], notes: v.notes || '' });
    done.push({ label: `Reminder: ${r.title}`, undo: () => store.purge('reminders', r.id), href: '#/reminders' });
    return { ok: true, id: r.id };
  }
  if (name === 'complete_reminder') {
    const r = store.get('reminders', v.id);
    if (!r || r.deletedAt) return { error: 'No reminder with this id.' };
    if (r.status === 'done') return { ok: true, note: 'It was already done.' };
    store.update('reminders', r.id, { status: 'done', completedAt: new Date().toISOString() });
    let next = null;
    if (r.recurrence && r.recurrence.freq && r.recurrence.freq !== 'none' && r.due) {
      const { id: _i, createdAt: _c, updatedAt: _u, completedAt: _d, status: _s, ...rest } = r;
      next = store.add('reminders', { ...rest, status: 'open', completedAt: null, due: nextOccurrence(r.due, r.recurrence) });
    }
    done.push({ label: `Done: ${r.title}`, undo: () => { store.update('reminders', r.id, { status: 'open', completedAt: null }); if (next) store.purge('reminders', next.id); }, href: '#/reminders' });
    return { ok: true, next: next ? next.due : null };
  }
  if (name === 'add_event') {
    const end = v.end_date && v.end_date >= v.date ? v.end_date : v.date;
    const e = store.add('events', { title: v.title, start: v.date, end, allDay: !v.start_time, startTime: v.start_time || null, endTime: v.end_time || null, kind: 'personal', notes: v.notes || '', placeId: null, goalId: '', projectId: '' });
    done.push({ label: `Event: ${e.title} · ${e.start}`, undo: () => store.purge('events', e.id), href: `#/calendar/${e.start}` });
    return { ok: true, id: e.id };
  }
  if (name === 'add_note') {
    const n = store.add('notes', { text: v.text, tint: 'light' });
    done.push({ label: 'Note on the board', undo: () => store.purge('notes', n.id), href: '#/home' });
    return { ok: true, id: n.id };
  }
  if (name === 'add_goal') {
    const g = store.add('goals', { title: v.title, why: v.why || '', area: 'personal', status: 'active', mode: 'milestones', percent: 0, pinned: true, targetDate: v.target_date || null, notes: '', coverId: null, focus: [50, 50] });
    done.push({ label: `Goal: ${g.title}`, undo: () => store.purge('goals', g.id), href: `#/goal/${g.id}` });
    return { ok: true, id: g.id };
  }
  if (name === 'add_habit') {
    const h = store.add('habits', { title: v.title, done: {} });
    done.push({ label: `Habit: ${h.title}`, undo: () => store.purge('habits', h.id), href: '#/home' });
    return { ok: true, id: h.id };
  }
  if (name === 'add_countdown') {
    const cd = store.add('countdowns', { title: v.title, date: v.date });
    done.push({ label: `Countdown: ${cd.title} · ${cd.date}`, undo: () => store.purge('countdowns', cd.id), href: '#/home' });
    return { ok: true, id: cd.id };
  }
  if (name === 'search_atlas') return { results: searchAll(store.getDoc(), v.query).map((r) => ({ kind: r.kind, title: r.title, ref: r.route })) };
  return { error: 'Unknown tool.' };
}

/* ---------- Asking ---------- */
function context() {
  const doc = store.getDoc();
  const n = new Date();
  const cals = source('calendars');
  return boardContext(doc, {
    today: ymd(n), now: `${n.toLocaleDateString('en-GB', { weekday: 'long' })} ${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`,
    ext: (doc.settings.calendars || []).length && cals.payload ? cals.payload.events || [] : [],
    sources: { trackr: source('trackr').payload, racine: source('racine').payload },
    hideAmounts: !!doc.settings.hideAmounts,
  });
}

let drawTimer = 0;
const drawSoon = () => { if (!drawTimer) drawTimer = setTimeout(() => { drawTimer = 0; redraw(); }, 60); };

async function ask(text) {
  const q = String(text || '').trim();
  if (!q || ui.busy) return;
  const key = apiKey();
  if (!key) { ui.changeKey = true; redraw(); return; }
  ui.busy = true; ui.error = '';
  const base = chat.api.length;
  chat.shown.push({ role: 'user', text: q });
  chat.api.push({ role: 'user', content: q });
  const turn = { role: 'assistant', text: '', done: [] };
  chat.shown.push(turn);
  saveChat(); redraw();
  const done = [];
  try {
    const Anthropic = await loadSdk();
    const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 2 });
    for (let step = 0; step < 8; step++) {
      const stream = client.beta.messages.stream({
        model: MODEL, max_tokens: 8000, thinking: { type: 'adaptive' },
        system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }, { type: 'text', text: context() }],
        tools: CLAUDE_TOOLS.map((t) => ({ ...t, eager_input_streaming: true })),
        messages: trimHistory(chat.api, 40),
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      });
      stream.on('text', (d) => { turn.text += d; drawSoon(); });
      const msg = await stream.finalMessage();
      chat.api.push({ role: 'assistant', content: msg.content });
      if (msg.stop_reason === 'refusal') { turn.text += `${turn.text ? '\n\n' : ''}Claude can't help with that one.`; break; }
      if (msg.stop_reason === 'max_tokens') { turn.text += '\n\n(The answer was cut short.)'; if (msg.content.some((b) => b.type === 'tool_use')) chat.api.pop(); break; }
      if (msg.stop_reason !== 'tool_use') break;
      const results = [];
      for (const b of msg.content) {
        if (b.type !== 'tool_use') continue;
        let out;
        try { out = runTool(b.name, b.input, done); } catch (e) { out = { error: String(e.message || e) }; }
        results.push({ type: 'tool_result', tool_use_id: b.id, content: JSON.stringify(out), ...(out.error ? { is_error: true } : {}) });
      }
      chat.api.push({ role: 'user', content: results });
      if (turn.text && !/\n$/.test(turn.text)) turn.text += '\n\n';
    }
  } catch (e) {
    const A = window.Anthropic;
    ui.error = A && e instanceof A.AuthenticationError ? 'Your Claude API key was refused. Change it below.'
      : A && e instanceof A.APIConnectionError ? 'No connection to Claude. Are you online?'
        : A && e instanceof A.RateLimitError ? 'Claude is busy right now. Try again in a moment.'
          : A && e instanceof A.APIError ? `Claude returned an error (${e.status || '?'}). ${String(e.message || '').slice(0, 160)}`
            : (e && e.message) || 'Something went wrong.';
    // The failed turn is taken back out of what is sent next time, so the next question starts clean.
    chat.api.length = base;
  }
  turn.text = turn.text.trim();
  turn.done = done.map((d) => d.label);
  turn.hrefs = done.map((d) => d.href);
  undos.set(turn, done.map((d) => d.undo));
  if (!turn.text && !done.length) chat.shown.pop();
  ui.busy = false;
  saveChat(); redraw();
  requestAnimationFrame(() => { const b = document.querySelector('.claude-log'); if (b) b.scrollTop = b.scrollHeight; document.querySelector('[data-claude-input]')?.focus({ preventScroll: true }); });
}
const undos = new WeakMap();

/* ---------- Actions ---------- */
act('form-claude', (f, v, input) => { if (!v) return; input.value = ''; ask(v); });
act('claude-suggest', (el) => ask(el.dataset.value));
act('claude-key-save', (el) => {
  const v = (el.closest('.claude-key')?.querySelector('[name="claude-key"]')?.value || '').trim();
  if (!v) return;
  write(KEY, { apiKey: v }); ui.changeKey = false; ui.error = '';
  toast('Claude key saved on this device');
});
act('claude-key-change', () => { ui.changeKey = true; });
act('claude-key-forget', () => { try { localStorage.removeItem(KEY); } catch { /* nothing */ } ui.changeKey = false; toast('Claude key removed from this device'); });
act('claude-clear', () => {
  const before = chat;
  chat = { api: [], shown: [] }; saveChat();
  toast('Conversation cleared', { undo: () => { chat = before; saveChat(); redraw(); } });
});
act('claude-undo', (el) => {
  const turn = chat.shown[Number(el.dataset.i)];
  const fns = turn && undos.get(turn);
  if (!fns || !fns.length) return;
  fns.forEach((f) => { try { f(); } catch { /* already gone */ } });
  undos.delete(turn);
  turn.done = turn.done.map((l) => `${l} (undone)`); turn.undone = true; saveChat();
  toast('Taken back out of Atlas');
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target.matches('[data-claude-input]')) {
    e.preventDefault();
    e.target.closest('form')?.requestSubmit();
  }
});

/* ---------- The panel ---------- */
const SUGGEST = ['What does my week look like?', 'What should I do first today?', 'Remind me to call the dentist tomorrow at 10', 'Plan a reading habit and a countdown to New Year'];

function keyBox(first) {
  return html`<div class="claude-key block">
    ${first ? html`<p>Claude answers with your own Claude API key (from console.anthropic.com → API keys; each question is billed to it, usually a cent or two). The key stays on this device: it is never synced or backed up.</p>` : ''}
    <label class="field"><span>Claude API key</span><input class="input mono" type="password" name="claude-key" placeholder="sk-ant-…" autocomplete="off" spellcheck="false"></label>
    <div class="row"><button type="button" class="btn btn-primary" data-act="claude-key-save">${icon('key-round')} Save the key</button>
      ${!first ? html`<button type="button" class="btn" data-act="claude-key-forget">Remove it</button>` : ''}</div>
  </div>`;
}

export function claudePanel() {
  const has = !!apiKey();
  const msgs = chat.shown;
  const body = html`
    ${!has || ui.changeKey ? keyBox(!has) : ''}
    <div class="claude-log" aria-live="polite">
      ${msgs.length ? msgs.map((m, i) => html`<div class="bubble ${m.role}">
        ${m.role === 'assistant' ? html`<span class="bubble-ico">${icon('sparkles')}</span>` : ''}
        <div class="bubble-txt">${m.text ? raw(mdLite(m.text)) : ui.busy && i === msgs.length - 1 ? html`<span class="dots" aria-label="Claude is thinking"><i></i><i></i><i></i></span>` : ''}
          ${(m.done || []).length ? html`<ul class="claude-done">${m.done.map((l, j) => html`<li><a href="${(m.hrefs || [])[j] || '#/home'}">${icon('check')} ${l}</a></li>`)}</ul>
            ${!m.undone && undos.has(m) ? html`<button type="button" class="btn small" data-act="claude-undo" data-i="${i}">${icon('undo-2')} Undo</button>` : ''}` : ''}
        </div></div>`)
    : html`<div class="claude-empty"><span class="claude-mark">${icon('sparkles')}</span><p>Ask about your board, or tell Claude what to add.</p>
        <div class="chips">${SUGGEST.map((s) => html`<button type="button" class="chip" data-act="claude-suggest" data-value="${s}">${s}</button>`)}</div></div>`}
    </div>
    ${ui.error ? html`<p class="warn">${ui.error}</p>` : ''}
    <form class="claude-ask" data-form="claude">
      <textarea class="input" name="q" data-claude-input="1" rows="2" placeholder="${has ? 'Ask Claude… (Enter to send, Shift Enter for a new line)' : 'Add your key above first'}" aria-label="Ask Claude" ${ui.busy ? 'disabled' : ''}></textarea>
      <button type="submit" class="btn btn-primary" aria-label="Send" ${ui.busy || !has ? 'disabled' : ''}>${icon('send')}</button>
    </form>
    <p class="muted tiny">Sent to Claude when you ask: your question, this conversation and a short summary of your board${store.getDoc().settings.hideAmounts ? ' (no amounts while they are hidden)' : ''}. What Claude adds shows here with Undo.</p>`;
  const actionsHtml = html`${has ? html`<button type="button" class="icon-btn" data-act="claude-key-change" title="Change the Claude key" aria-label="Change the Claude key">${icon('key-round')}</button>` : ''}
    ${msgs.length ? html`<button type="button" class="icon-btn" data-act="claude-clear" title="New conversation" aria-label="New conversation">${icon('trash-2')}</button>` : ''}`;
  return panelShell({ title: 'Claude', sub: 'Your board, with an assistant', body, actionsHtml });
}
