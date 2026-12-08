// Settings: look, pins, devices (pairing link), connections, calendar feed, exam weeks, event
// colours, data (export, import, Trash), about.
import { html, raw, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { COLLECTIONS } from '../modules/merge.js';
import { panelShell, field, select, chip, act, toast, confirmBox, colourPick } from '../modules/ui.js';
import { setThemePref, getThemePref } from '../modules/theme.js';
import { pairingLink, state as syncState, syncNow, rpc, getSecret, makeSecret, boardCode, joinWithLink } from '../modules/sync.js';
import { SOURCES, source, refreshSources, ago, loading } from '../modules/sources.js';
import { SUPABASE_URL, APPS } from '../modules/config.js';
import { fmtDate } from '../modules/dates.js';
import { KINDS } from './calendar.js';
import { PINS } from '../pins/pins.js';
import { deleteImageForGood } from '../modules/images.js';
import { deleteVideo } from '../modules/media.js';
import { VERSION } from '../modules/version.js';
import { calendarUrl } from '../modules/icsread.js';

const SECTIONS = [['look', 'Look'], ['board', 'Pins'], ['devices', 'Devices'], ['connections', 'Connections'], ['calendars', 'Apple Calendar'], ['feed', 'Calendar feed'], ['claude', 'Claude'], ['hybrid', 'Hybrid'], ['blocked', 'Exam weeks'], ['data', 'Data & Trash'], ['about', 'About']];
const ui = { section: 'look', showSecret: false };
const NAMES = { reminders: 'Reminder', goals: 'Goal', milestones: 'Milestone', projects: 'Project', items: 'Card', places: 'Place', events: 'Event', blocked: 'Blocked period', income: 'Income', notes: 'Note', images: 'Photo' };

act('set-section', (el) => { ui.section = el.dataset.value; history.replaceState(null, '', `#/settings/${ui.section}`); });
act('set-bigscreen', (el) => store.setSettings({ bigScreen: el.dataset.value }));
act('set-theme', (el) => { setThemePref(el.dataset.value); store.setSettings({ theme: el.dataset.value }); });
act('pin-toggle', (el) => {
  const hidden = new Set(store.getDoc().layout.hidden || []);
  hidden.has(el.dataset.value) ? hidden.delete(el.dataset.value) : hidden.add(el.dataset.value);
  store.setLayout({ hidden: [...hidden] });
});
act('layout-reset', async () => {
  const before = store.getDoc().layout.pins;
  store.setLayout({ pins: {} });
  toast('Board layout reset', { undo: () => store.setLayout({ pins: before }) });
});
act('form-pair-paste', (f, v, input) => {
  if (!joinWithLink(v)) { toast(v ? 'That link is not a pairing link, or this board already uses it.' : 'Paste the link first.'); return; }
  input.value = ''; ui.code = '';
  toast('Joined. Merging this screen into that board…');
  syncNow().finally(() => location.reload());
});
act('copy-pair', async () => {
  try { await navigator.clipboard.writeText(pairingLink()); toast('Link copied. Open it on your other device (AirDrop it to yourself).'); } catch { ui.showSecret = true; }
});
act('show-pair', () => { ui.showSecret = !ui.showSecret; });
act('test-sources', () => refreshSources());
act('sync-now', () => syncNow());
async function sha256hex(t) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export const mcpUrl = (k) => `${SUPABASE_URL}/functions/v1/atlas-mcp/${k}`;
async function makeLinkKey(kind, setting) {
  const key = makeSecret();
  await syncNow();
  const ok = await rpc('atlas_set_key', { secret: getSecret(), kind, key_hash: await sha256hex(key) });
  if (ok === false) throw new Error('the cloud refused it');
  store.setSettings({ [setting]: key });
  return key;
}
async function dropLinkKey(kind, setting) {
  await rpc('atlas_set_key', { secret: getSecret(), kind, key_hash: '' });
  store.setSettings({ [setting]: '' });
}
act('mcp-make', async () => { try { await makeLinkKey('mcp', 'mcpKey'); toast('Connector link ready. Copy it below.'); } catch (e) { toast(`Could not make the link: ${e.message}`); } });
act('mcp-copy', async () => { try { await navigator.clipboard.writeText(mcpUrl(store.getDoc().settings.mcpKey)); toast('Link copied. Paste it in Claude → Settings → Connectors.'); } catch { toast('Select the link and copy it.'); } });
act('mcp-off', async () => { try { await dropLinkKey('mcp', 'mcpKey'); toast('Claude is disconnected from Atlas.'); } catch (e) { toast(e.message); } });
act('hybrid-make', async () => { try { await makeLinkKey('hybrid', 'hybridToken'); toast('Hybrid key ready.'); } catch (e) { toast(`Could not make the key: ${e.message}`); } });
act('hybrid-copy', async () => { try { await navigator.clipboard.writeText(store.getDoc().settings.hybridToken); toast('Key copied.'); } catch { toast('Select the key and copy it.'); } });
act('hybrid-off', async () => { try { await dropLinkKey('hybrid', 'hybridToken'); toast('Hybrid can no longer send to Atlas.'); } catch (e) { toast(e.message); } });

act('feed-make', async () => {
  const token = makeSecret();
  try {
    await syncNow();
    await rpc('atlas_set_ics_token', { secret: getSecret(), token });
    store.setSettings({ icsToken: token });
    toast('Calendar feed ready. Copy the link below.');
  } catch (e) { toast(`Could not make the feed: ${e.message}`); }
});
act('feed-off', async () => {
  if (!(await confirmBox('Turn the calendar feed off? Calendars subscribed to it stop updating.', 'Turn off'))) return;
  try { await rpc('atlas_set_ics_token', { secret: getSecret(), token: null }); store.setSettings({ icsToken: null }); } catch (e) { toast(e.message); }
});
act('feed-copy', async () => {
  try { await navigator.clipboard.writeText(feedUrl()); toast('Feed link copied'); } catch { toast('Select the link and copy it'); }
});
act('blocked-add', () => {
  store.add('blocked', { label: 'Exam week', start: new Date().toISOString().slice(0, 10), end: new Date().toISOString().slice(0, 10) });
});
act('blocked-delete', (el) => { store.remove('blocked', el.dataset.id); toast('Removed', { undo: () => store.restore('blocked', el.dataset.id) }); });
// Colours offered to a newly linked calendar, one each (Apple Calendar's own set); change it with the picker.
const CAL_COLOURS = ['#FF3B30', '#FF9500', '#FFCC00', '#34C759', '#007AFF', '#AF52DE', '#A2845E', '#FF2D55'];
act('cal-add', async (el) => {
  const f = el.closest('[data-cal-form]');
  const name = f.querySelector('[name="cal-name"]').value.trim() || 'Calendar';
  const url = f.querySelector('[name="cal-url"]').value.trim();
  if (!calendarUrl(url)) { toast('Paste a webcal:// or https:// link from iCloud, Google or Outlook.'); return; }
  const had = store.getDoc().settings.calendars || [];
  const color = CAL_COLOURS.find((c) => !had.some((x) => x.color === c)) || CAL_COLOURS[had.length % CAL_COLOURS.length];
  const cals = [...had, { id: Math.random().toString(36).slice(2, 10), name, url, color }];
  store.setSettings({ calendars: cals });
  f.querySelectorAll('input').forEach((i) => { i.value = ''; });
  toast(`${name} linked. Reading it…`);
  try { await syncNow(); } catch { /* sent later */ }
  await refreshSources('calendars');
});
act('cal-remove', (el) => {
  const before = store.getDoc().settings.calendars || [];
  store.setSettings({ calendars: before.filter((c) => c.id !== el.dataset.id) });
  toast('Calendar unlinked', { undo: () => store.setSettings({ calendars: before }) });
});
act('cal-refresh', () => refreshSources('calendars'));
act('cal-colour', (el) => store.setSettings({ calendars: (store.getDoc().settings.calendars || []).map((c) => (c.id === el.dataset.id ? { ...c, color: el.value } : c)) }));
act('event-colour', (el) => store.setSettings({ eventColors: { ...store.getDoc().settings.eventColors, [el.dataset.kind]: el.value } }));
act('export-json', () => {
  const blob = new Blob([JSON.stringify(store.getDoc(), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `atlas-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
act('import-json', () => {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'application/json,.json';
  input.addEventListener('change', async () => {
    const f = input.files[0]; if (!f) return;
    try {
      const incoming = JSON.parse(await f.text());
      if (!incoming || typeof incoming !== 'object' || !Array.isArray(incoming.reminders)) throw new Error('This is not an Atlas backup.');
      if (!(await confirmBox('Import this backup? Records in it are added; newer versions of the same record win.', 'Import'))) return;
      const { mergeDocs } = await import('../modules/merge.js');
      const before = JSON.parse(JSON.stringify(store.getDoc()));
      store.replaceDoc(mergeDocs(store.getDoc(), incoming), 'import');
      toast('Backup imported', { undo: () => store.replaceDoc(before, 'import') });
    } catch (e) { toast(`Import failed: ${e.message}`); }
  });
  input.click();
});
act('trash-restore', (el) => store.restore(el.dataset.coll, el.dataset.id));
act('trash-purge', async (el) => {
  const rec = store.get(el.dataset.coll, el.dataset.id);
  store.purge(el.dataset.coll, el.dataset.id);
  if (el.dataset.coll === 'images') { deleteImageForGood(el.dataset.id); if (rec && rec.kind === 'video') deleteVideo(rec.path); }
});
act('trash-empty', async () => {
  const all = trashRows();
  if (!all.length) return;
  if (!(await confirmBox(`Delete ${all.length} item${all.length > 1 ? 's' : ''} for good? This can't be undone.`, 'Empty Trash'))) return;
  for (const r of all) { store.purge(r.coll, r.rec.id); if (r.coll === 'images') { deleteImageForGood(r.rec.id); if (r.rec.kind === 'video') deleteVideo(r.rec.path); } }
});

const feedUrl = () => `${SUPABASE_URL}/functions/v1/atlas-ics?token=${store.getDoc().settings.icsToken}`;
function trashRows() {
  const out = [];
  for (const c of COLLECTIONS) for (const r of store.list(c, { withDeleted: true })) if (r.deletedAt) out.push({ coll: c, rec: r });
  return out.sort((a, b) => b.rec.deletedAt.localeCompare(a.rec.deletedAt));
}

export function settingsPanel(ctx, params) {
  if (params[0] && SECTIONS.some(([k]) => k === params[0])) { ui.section = params[0]; params.length = 0; }
  const s = ctx.settings;
  const sec = ui.section;
  let body;
  if (sec === 'look') {
    const pref = getThemePref();
    body = html`<section class="block"><h4>Theme</h4><div class="segmented" role="group" aria-label="Theme">${[['system', 'Auto', 'monitor'], ['light', 'Light', 'sun'], ['dark', 'Dark', 'moon']].map(([k, t, i]) => html`<button type="button" data-act="set-theme" data-value="${k}" aria-pressed="${pref === k}">${icon(i)} ${t}</button>`)}</div></section>
      <section class="block"><h4>Big screens</h4><div class="segmented" role="group" aria-label="Big screens">${[['scale', 'Grow with the screen', 'monitor'], ['off', 'Keep the same size', 'eye']].map(([k, t, i]) => html`<button type="button" data-act="set-bigscreen" data-value="${k}" aria-pressed="${(s.bigScreen || 'scale') === k}">${icon(i)} ${t}</button>`)}</div>
        <p class="muted small">On a wide or 4K display the whole board grows so it fills the screen like on a laptop.</p></section>
      <section class="block"><h4>Text size</h4><label>Size <input type="range" class="range" min="14" max="19" step="1" data-edit="settings::fontSize" data-type="number" value="${s.fontSize || 16}" aria-label="Text size"> <b class="num">${s.fontSize || 16} px</b></label></section>
      <section class="block"><h4>Amounts</h4><label class="check-label"><input type="checkbox" data-edit="settings::hideAmounts" ${s.hideAmounts ? raw('checked') : ''}> Hide every amount (the eye in the top bar does the same)</label></section>
      <section class="block"><h4>Dates</h4><p class="muted small">Weeks start on Monday · dates dd/mm/yyyy · 24-hour times · euros.</p></section>`;
  } else if (sec === 'board') {
    const hidden = new Set(ctx.doc.layout.hidden || []);
    body = html`<section class="block"><h4>Pins on the board</h4><ul class="toggle-list">${PINS.map((p) => html`<li><label class="check-label"><input type="checkbox" data-act="pin-toggle" data-value="${p.id}" ${hidden.has(p.id) ? '' : raw('checked')}> ${p.title}</label></li>`)}</ul>
      <p class="muted small">Notes are pins too: add one with + → Note, remove it with its bin.</p></section>
      <section class="block"><h4>Layout</h4><p class="muted small">Drag a pin by its top to move it, by its bottom-right corner to resize it. With the keyboard: focus the grip, arrows move, Shift + arrows resize.</p>
      <button type="button" class="btn" data-act="layout-reset">${icon('undo-2')} Reset the layout</button></section>
      <section class="block"><h4>Follow-ups and projects</h4><div class="form-grid">
        <label>Follow up with people after (days, when Racine has no rhythm) <input class="ghost w-s" type="number" min="7" max="365" data-edit="settings::followUpDays" data-type="number" value="${s.followUpDays}"></label>
        <label>A project is stale after (days untouched) <input class="ghost w-s" type="number" min="3" max="90" data-edit="settings::staleDays" data-type="number" value="${s.staleDays}"></label>
        <label>Refresh other apps every (minutes) <input class="ghost w-s" type="number" min="5" max="240" data-edit="settings::refreshMinutes" data-type="number" value="${s.refreshMinutes}"></label>
      </div></section>`;
  } else if (sec === 'devices') {
    if (!ui.code) boardCode().then((c) => { ui.code = c; document.dispatchEvent(new CustomEvent('atlas:redraw')); }).catch(() => {});
    body = html`<section class="block"><h4>Your devices</h4>
      <p>Atlas has no login. Your Mac, iPhone and iPad share one long secret code that only they know; the cloud keeps only a fingerprint of it.</p>
      <ol class="steps"><li>On this device, copy the link below.</li><li>Send it to yourself (AirDrop, Notes, a message to yourself).</li><li>Open it on the other device: it joins this Atlas, and anything it had is merged in.</li></ol>
      <div class="row"><button type="button" class="btn btn-primary" data-act="copy-pair">${icon('copy')} Copy the link for another device</button>
        <button type="button" class="btn" data-act="show-pair">${ui.showSecret ? 'Hide' : 'Show'} the link</button></div>
      ${ui.showSecret ? html`<input class="input mono" readonly value="${pairingLink()}" aria-label="Pairing link" onclick="this.select()">` : ''}
      <p class="warn small">Anyone with this link can see and change your Atlas. Send it only to yourself.</p></section>
      <section class="block"><h4>This board</h4>
        <p>Board code: <b class="mono" data-board-code>${ui.code || '…'}</b></p>
        <p class="muted small">Every screen that shows the same code shows the same Atlas. Safari, an app in the Dock and a home-screen icon each keep their own copy: if two of them show different things, they are two boards. Paste the link from the board you want to keep:</p>
        <form class="row" data-form="pair-paste"><input name="q" class="input" placeholder="Paste a pairing link" aria-label="Pairing link from another device" autocomplete="off"><button class="btn" type="submit">Join</button></form>
      </section>
      <section class="block"><h4>Sync</h4><p>Status: <b>${syncState.status}</b>${syncState.lastSyncAt ? ` · last ${ago(syncState.lastSyncAt)}` : ''}${syncState.error ? html` · <span class="warn">${syncState.error}</span>` : ''}</p>
        <button type="button" class="btn" data-act="sync-now">${icon('refresh-cw')} Sync now</button></section>`;
  } else if (sec === 'connections') {
    body = html`<p class="muted small">Atlas reads Trackr, Racine and Hybrid from the server, never from this browser: their secret codes live only in Supabase, as function secrets you set once. Atlas never changes them.</p>
      <ul class="conn-list">${SOURCES.map((x) => { const st = source(x.id); const label = { ok: 'Connected', stale: 'Last numbers kept', error: 'Error', 'not-configured': 'Not set up', 'not-connected': 'Not connected', never: 'Not tried yet' }[st.status] || st.status;
        return html`<li class="conn"><div><b>${x.name}</b> <span class="badge ${st.status === 'ok' ? 'ok' : st.status === 'error' ? 'err' : ''}">${label}</span>
          <p class="muted small">${x.what}${st.fetchedAt ? ` · last good ${ago(st.fetchedAt)}` : ''}</p>${st.error ? html`<p class="warn small">${st.error}</p>` : ''}</div>
          ${APPS[x.id] ? html`<a class="btn small" href="${APPS[x.id]}" target="_blank" rel="noopener">Open ${x.name}</a>` : ''}</li>`; })}</ul>
      <button type="button" class="btn btn-primary" data-act="test-sources" ${loading.now ? raw('disabled') : ''}>${icon('refresh-cw')} ${loading.now ? 'Testing…' : 'Test connections'}</button>
      <details class="block"><summary>How to connect (once, 2 minutes)</summary>
        <ol class="steps"><li>Open supabase.com → your Trackr project → Edge Functions → Secrets.</li>
        <li>Add <code>TRACKR_SECRET</code> = the sync code you typed in Trackr's Settings → Supabase Sync.</li>
        <li>Add <code>RACINE_SECRET</code> = the sync code from Racine's settings.</li>
        <li>Come back here and press Test connections.</li></ol>
        <p class="muted small">Hybrid: once its data is in the cloud, its reader is one new file in the function.</p></details>`;
  } else if (sec === 'calendars') {
    const cals = s.calendars || [];
    const st = ctx.src('calendars');
    body = html`<p>Atlas can show your Apple Calendar events on the board and in its calendar (read-only). Apple has no way for a web app to sign in to iCloud, so you share each calendar as a private link, once.</p>
      <details class="block" open><summary>Get the link (1 minute per calendar)</summary>
        <p><b>Mac</b>: Calendar → right-click the calendar in the list → Share Calendar… → tick <b>Public Calendar</b> → Done. Right-click again → Share Calendar… → copy the webcal:// link.</p>
        <p><b>iPhone</b>: Calendar → Calendars → ⓘ next to the calendar → turn on <b>Public Calendar</b> → Share Link… → Copy.</p>
        <p class="muted small">Only someone with the link can read it. Atlas reads it on its server when you open it, and never changes it. Google and Outlook calendars work the same way (their "secret address in iCal format").</p></details>
      <section class="block"><h4>Linked calendars</h4>
        ${cals.length ? html`<ul class="toggle-list">${cals.map((c) => html`<li class="row-between"><span>${colourPick(c.color || '#636366', { act: 'cal-colour', label: `${c.name} colour`, data: { id: c.id } })} <b>${c.name}</b> <span class="muted tiny">${String(c.url).replace(/^[a-z]+:\/\/([^/]+).*$/, '$1')}</span></span>
          <button type="button" class="btn small btn-danger" data-act="cal-remove" data-id="${c.id}">Unlink</button></li>`)}</ul>
          <p class="muted small">${st.status === 'ok' ? `${(st.payload.events || []).length} events read ${ago(st.fetchedAt)}.${(st.payload.errors || []).length ? ` ${st.payload.errors.join(' ')}` : ''}` : st.error || 'Not read yet.'} <button type="button" class="link-btn" data-act="cal-refresh" aria-label="Read again">${icon('refresh-cw')}</button></p>`
          : html`<p class="muted small">None yet.</p>`}
      </section>
      <section class="block" data-cal-form><h4>Link a calendar</h4>
        <div class="form-grid"><label>Name <input class="input" name="cal-name" placeholder="Personal" autocomplete="off"></label>
        <label class="full">Link <input class="input mono" name="cal-url" placeholder="webcal://p…-caldav.icloud.com/published/2/…" autocomplete="off"></label></div>
        <div class="row"><button type="button" class="btn btn-primary" data-act="cal-add">${icon('calendar-sync')} Link this calendar</button></div>
      </section>
      <p class="muted small">Each calendar keeps its colour on the board and in Atlas's calendar. Tap the colour to change it, or the pipette to pick one from the screen.</p>
      <section class="block"><h4>Reminders</h4><p class="muted small">Apple Reminders has no link to share, so Atlas can't read it. Atlas has its own reminders (top bar, ⌘K, the Reminders card); they stay out of every calendar.</p></section>`;
  } else if (sec === 'claude') {
    const k = s.mcpKey;
    body = html`<section class="block"><h4>${icon('plug')} Connect your Claude chat (free with your Claude plan)</h4>
        <p>Add Atlas to Claude (claude.ai, the Mac app or the iPhone app) as a connector. Then just ask in any chat: "what's on this week?", "add a reminder to call mum Friday 18h", "log my run in Hybrid goal", "I want to learn Spanish". Claude reads your board and adds things to it; nothing to pay on top of your Claude plan.</p>
        ${k ? html`<input class="input mono" readonly value="${mcpUrl(k)}" aria-label="Connector link" onclick="this.select()">
          <div class="row"><button type="button" class="btn btn-primary" data-act="mcp-copy">${icon('copy')} Copy the link</button>
          <button type="button" class="btn" data-act="mcp-make">${icon('refresh-cw')} New link (the old one stops)</button>
          <button type="button" class="btn btn-danger" data-act="mcp-off">Disconnect</button></div>`
        : html`<div class="row"><button type="button" class="btn btn-primary" data-act="mcp-make">${icon('plug')} Make my connector link</button></div>`}
        <ol class="steps"><li>Make the link and copy it.</li><li>In Claude: Settings → Connectors → Add custom connector. Name it Atlas, paste the link, Add.</li><li>In a chat, turn Atlas on in the tools menu and ask away. Changes show here within seconds.</li></ol>
        <p class="warn small">The link is the key: anyone with it can read and change your Atlas. Keep it to yourself; make a new one if it leaks.</p></section>`;
  } else if (sec === 'hybrid') {
    const t = s.hybridToken;
    const h = source('hybrid');
    body = html`<p>Hybrid keeps your training on your Mac. Give it this key and it sends Atlas a small summary (this week's sessions, km, hours, the next session) each time it changes; the Training card shows it.</p>
      <p>Status: <b>${h.status === 'ok' ? 'Connected' : 'Waiting for Hybrid'}</b>${h.payload?.updatedAt ? ` · last sent ${ago(h.payload.updatedAt)}` : ''}</p>
      ${t ? html`<input class="input mono" readonly value="${t}" aria-label="Hybrid key" onclick="this.select()">
        <div class="row"><button type="button" class="btn btn-primary" data-act="hybrid-copy">${icon('copy')} Copy the key</button>
        <button type="button" class="btn" data-act="hybrid-make">${icon('refresh-cw')} New key</button>
        <button type="button" class="btn btn-danger" data-act="hybrid-off">Turn off</button></div>`
      : html`<div class="row"><button type="button" class="btn btn-primary" data-act="hybrid-make">${icon('key-round')} Make a key for Hybrid</button></div>`}
      <p class="muted small">The key can only send Hybrid's summary: it cannot read or change anything else in Atlas. Hybrid's setup is in the email "Connect Hybrid to Atlas" (the prompt to give Hybrid's Claude Code).</p>`;
  } else if (sec === 'feed') {
    const t = s.icsToken;
    body = html`<p>Subscribe once and your Atlas events, trips, deadlines and exam weeks show in Apple Calendar on your Mac, iPhone and iPad (read-only, refreshed every 15 minutes or so).</p>
      ${t ? html`<input class="input mono" readonly value="${feedUrl().replace(/^https:/, 'webcal:')}" aria-label="Calendar feed link" onclick="this.select()">
        <div class="row"><button type="button" class="btn btn-primary" data-act="feed-copy">${icon('copy')} Copy the link</button>
        <button type="button" class="btn" data-act="feed-make">${icon('refresh-cw')} New link (the old one stops)</button>
        <button type="button" class="btn btn-danger" data-act="feed-off">Turn off</button></div>
        <details class="block" open><summary>Add it to Apple Calendar</summary>
          <p><b>Mac</b>: Calendar → File → New Calendar Subscription → paste the link → Subscribe → set "Auto-refresh" to every 15 minutes → OK.</p>
          <p><b>iPhone / iPad</b>: Settings → Apps → Calendar → Calendar Accounts → Add Account → Other → Add Subscribed Calendar → paste the link → Next → Save. (Or tap the webcal link in Safari.)</p></details>`
      : html`<button type="button" class="btn btn-primary" data-act="feed-make">${icon('calendar')} Make my calendar feed</button>`}
      <p class="muted small">The link is private: whoever has it can read your calendar (not change it). Make a new one any time.</p>`;
  } else if (sec === 'blocked') {
    const rows = store.list('blocked').sort((a, b) => a.start.localeCompare(b.start));
    body = html`<p class="muted small">Exam weeks and other times you can't travel. "When could I go?" never suggests these, and the calendar shades them. Pre-filled with your 2026-27 exam and resit weeks: check them against your own timetable.</p>
      <ul class="blocked-list">${rows.map((b) => html`<li>${field('blocked', b, 'label', { cls: 'grow', label: 'Label' })}${field('blocked', b, 'start', { type: 'date', label: 'From' })}<span>→</span>${field('blocked', b, 'end', { type: 'date', label: 'To' })}
        <button type="button" class="icon-btn small" data-act="blocked-delete" data-id="${b.id}" aria-label="Remove">${icon('trash-2')}</button></li>`)}</ul>
      <button type="button" class="btn" data-act="blocked-add">${icon('plus')} Add a period</button>
      <section class="block"><h4>Event colours</h4><ul class="colour-list">${KINDS.map(([k, t]) => html`<li><label>${colourPick((s.eventColors || {})[k], { act: 'event-colour', label: `${t} colour`, data: { kind: k } })} ${t}</label></li>`)}</ul></section>`;
  } else if (sec === 'data') {
    const trash = trashRows();
    body = html`<section class="block"><h4>Backup</h4><p class="muted small">Everything you typed in Atlas in one file (pictures stay in the cloud).</p>
      <div class="row"><button type="button" class="btn" data-act="export-json">${icon('download')} Export everything (JSON)</button>
      <button type="button" class="btn" data-act="import-json">${icon('upload')} Import a backup</button></div></section>
      <section class="block"><div class="block-head"><h4>Trash <span class="muted">${trash.length}</span></h4>${trash.length ? html`<button type="button" class="btn small btn-danger" data-act="trash-empty">Empty Trash</button>` : ''}</div>
        ${trash.length ? html`<ul class="trash-list">${trash.map(({ coll, rec }) => html`<li><span class="grow"><span class="muted small">${NAMES[coll]}</span> ${rec.title || rec.name || rec.label || rec.text?.slice(0, 50) || rec.description || rec.caption || '(untitled)'}</span>
          <span class="muted small">deleted ${fmtDate(rec.deletedAt.slice(0, 10))}</span>
          <button type="button" class="btn small" data-act="trash-restore" data-coll="${coll}" data-id="${rec.id}">Restore</button>
          <button type="button" class="btn small btn-danger" data-act="trash-purge" data-coll="${coll}" data-id="${rec.id}">Delete for good</button></li>`)}</ul>` : html`<p class="muted small">The Trash is empty.</p>`}</section>`;
  } else {
    body = html`<p><b>Atlas</b> ${VERSION}</p><p class="muted small">Sync: ${syncState.status}${syncState.lastSyncAt ? ` · ${ago(syncState.lastSyncAt)}` : ''}</p>
      <p class="muted small">Keyboard: ⌘K or / to search and create · n new reminder · g then h/m/r/o/p/l/c/n/s to jump · Esc to close.</p>
      <p class="muted small">Maps © OpenStreetMap contributors. Icons: Lucide.</p>`;
  }
  const nav = html`<nav class="set-nav" aria-label="Settings sections">${SECTIONS.map(([k, t]) => html`<button type="button" class="${sec === k ? 'on' : ''}" aria-current="${sec === k ? 'page' : 'false'}" data-act="set-section" data-value="${k}">${t}</button>`)}</nav>`;
  return panelShell({ title: 'Settings', body: html`<div class="settings">${nav}<div class="set-body">${body}</div></div>`, wide: true });
}
