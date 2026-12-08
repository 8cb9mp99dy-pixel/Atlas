// Goals: a wall of cards with covers, and one goal's page: why, progress (by percent, by
// milestones, by a number, or from a Trackr pocket), milestones, what's linked, photos, notes.
import { html, raw, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { goalProgress } from '../modules/select.js';
import { fmtDate, fmtRelDay, ymd } from '../modules/dates.js';
import { fmtMoney } from '../modules/money.js';
import { panelShell, field, textarea, select, chip, empty, act, toast, removeWithUndo, ring } from '../modules/ui.js';
import { addImage, pickImages, imagesOf, thumbUrl, fullUrl } from '../modules/images.js';
import { go } from '../modules/router.js';
import { emo, rc, styleTools } from '../modules/style.js';

const AREAS = [['money', 'Money'], ['sport', 'Sport'], ['study', 'Study'], ['career', 'Career'], ['travel', 'Travel'], ['personal', 'Personal'], ['custom', 'Other']];
const STATUS = [['active', 'Active'], ['paused', 'Paused'], ['done', 'Done'], ['dropped', 'Dropped']];
const ui = { show: 'active' };

export function newGoal(title = 'New goal') {
  const g = store.add('goals', { title, why: '', area: 'personal', status: 'active', mode: 'milestones', percent: 0, pinned: true, targetDate: null, notes: '', coverId: null, focus: [50, 50] });
  go('goal', [g.id]);
  requestAnimationFrame(() => { const el = document.querySelector('.panel .title-input'); el?.focus(); el?.select(); });
  return g;
}
act('new-goal', () => newGoal());
act('goals-show', (el) => { ui.show = el.dataset.value; });
act('goal-pin', (el) => { const g = store.get('goals', el.dataset.id); store.update('goals', g.id, { pinned: !g.pinned }); });
act('goal-status', (el) => {
  const g = store.get('goals', el.dataset.id);
  const v = el.value;
  store.update('goals', g.id, { status: v, doneAt: v === 'done' ? new Date().toISOString() : null });
  if (v === 'done') toast(`Goal reached: ${g.title}`, { undo: () => store.update('goals', g.id, { status: 'active', doneAt: null }) });
});
act('goal-delete', (el) => { removeWithUndo('goals', el.dataset.id, 'Goal deleted'); go('goals'); });
act('goal-cover', async (el) => {
  const [file] = await pickImages();
  if (!file) return;
  try { const img = await addImage(file, 'goal', el.dataset.id, { role: 'cover' }); store.update('goals', el.dataset.id, { coverId: img.id, focus: [50, 50] }); } catch (e) { toast(e.message); }
});
act('goal-cover-remove', (el) => store.update('goals', el.dataset.id, { coverId: null }));
act('goal-focus', (el, e) => {
  // Click on the cover sets the focal point: the part that stays visible on small cards.
  const r = el.getBoundingClientRect();
  const fx = Math.round(((e.clientX - r.left) / r.width) * 100); const fy = Math.round(((e.clientY - r.top) / r.height) * 100);
  store.update('goals', el.dataset.id, { focus: [fx, fy] });
});
act('gallery-add', async (el) => {
  const files = await pickImages({ multiple: true });
  for (const f of files) { try { await addImage(f, el.dataset.entity, el.dataset.id); } catch (e) { toast(e.message); } }
});
act('gallery-delete', (el) => removeWithUndo('images', el.dataset.id, 'Photo removed'));
act('ms-add', (el) => {
  const input = el.closest('form')?.querySelector('input') || document.querySelector(`[data-ms-input="${el.dataset.id}"]`);
  const t = (input?.value || '').trim();
  if (!t) return;
  const n = store.list('milestones').filter((m) => m.goalId === el.dataset.id).length;
  store.add('milestones', { goalId: el.dataset.id, title: t, due: null, done: false, order: n });
  input.value = '';
});
act('ms-toggle', (el) => { const m = store.get('milestones', el.dataset.id); store.update('milestones', m.id, { done: !m.done, doneAt: m.done ? null : new Date().toISOString() }); });
act('ms-delete', (el) => removeWithUndo('milestones', el.dataset.id, 'Milestone deleted'));

/** What a goal needs from here: left to go, per month / per week until its date, on track or not. Pure. */
export function goalNeeds(doc, g, pockets, td) {
  const p = goalProgress(doc, g, pockets);
  const daysLeft = g.targetDate ? Math.round((Date.parse(g.targetDate) - Date.parse(td)) / 86400000) : null;
  const months = daysLeft != null ? Math.max(daysLeft / 30.44, 0) : null;
  let left = null; let unit = ''; let money = false; let have = null; let target = null; let next = '';
  if (g.mode === 'numeric' && +g.target) { target = +g.target; have = +g.current || 0; left = Math.max(0, target - have); unit = g.unit || ''; money = /€|eur/i.test(unit); }
  else if (g.mode === 'linked') {
    const pk = pockets.find((x) => x.id === g.pocketId);
    target = +g.target || +(pk && pk.target) || 0; have = pk ? +pk.saved || 0 : 0; left = target ? Math.max(0, target - have) : null; money = true;
  } else if (g.mode === 'milestones') {
    const ms = (doc.milestones || []).filter((m) => !m.deletedAt && m.goalId === g.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    have = ms.filter((m) => m.done).length; target = ms.length; left = target - have; unit = 'steps';
    next = (ms.find((m) => !m.done) || {}).title || '';
  }
  const perMonth = left != null && months && months > 0.2 ? left / months : null;
  // On track: progress against the time gone since the goal was made.
  let pace = null;
  if (g.targetDate && g.createdAt && p < 1) {
    const total = (Date.parse(g.targetDate) - Date.parse(g.createdAt.slice(0, 10))) / 86400000;
    const gone = (Date.parse(td) - Date.parse(g.createdAt.slice(0, 10))) / 86400000;
    if (total > 0) pace = p >= Math.min(1, gone / total) - 0.05 ? 'on track' : 'behind';
  }
  if (p >= 1) pace = 'reached';
  return { p, daysLeft, left, unit, money, have, target, perMonth, perWeek: perMonth != null ? perMonth / 4.345 : null, next, pace };
}
const fmtQty = (n, unit, money) => (money ? fmtMoney(n, { whole: true }) : `${Math.round(n * 10) / 10}${unit ? ` ${unit}` : ''}`);
act('goal-from-pocket', (el) => {
  const pk = (window.__atlasPockets || []).find((x) => x.id === el.dataset.id);
  const g = store.add('goals', { title: pk ? pk.name : 'New goal', why: '', area: 'money', status: 'active', mode: 'linked', pocketId: el.dataset.id, percent: 0, pinned: true, targetDate: null, notes: '', coverId: null, focus: [50, 50] });
  go('goal', [g.id]);
});

export function goalsPanel(ctx) {
  const pockets = ctx.src('trackr').payload?.pockets || [];
  window.__atlasPockets = pockets;
  const all = store.list('goals');
  const active = all.filter((g) => g.status === 'active' || g.status === 'paused' || !g.status);
  const archived = all.filter((g) => g.status === 'done' || g.status === 'dropped');
  const shown = ui.show === 'active' ? active : archived;
  const needs = new Map(all.map((g) => [g.id, goalNeeds(ctx.doc, g, pockets, ctx.td)]));
  const avg = active.length ? active.reduce((s, g) => s + needs.get(g.id).p, 0) / active.length : 0;
  const yr = ctx.td.slice(0, 4);
  const reached = all.filter((g) => g.status === 'done' && String(g.doneAt || '').startsWith(yr)).length;
  const linked = active.filter((g) => g.mode === 'linked');
  const linkedSaved = linked.reduce((s, g) => s + (needs.get(g.id).have || 0), 0);
  const linkedTarget = linked.reduce((s, g) => s + (needs.get(g.id).target || 0), 0);
  const behind = active.filter((g) => needs.get(g.id).pace === 'behind').length;
  const usedPockets = new Set(all.filter((g) => g.mode === 'linked').map((g) => g.pocketId));
  const card = (g) => {
    const n = needs.get(g.id); const t = thumbUrl(g.coverId);
    const pk = g.mode === 'linked' ? pockets.find((x) => x.id === g.pocketId) : null;
    const rems = store.list('reminders').filter((r) => r.goalId === g.id && r.status !== 'done').length;
    const projs = store.list('projects').filter((x) => x.goalId === g.id).length;
    return html`<a class="gd-card" href="#/goal/${g.id}" style="${rc(g)}">
      <span class="gd-cover" style="${t ? `background-image:url('${t}');background-position:${(g.focus || [50, 50]).join('% ')}%` : ''}">${t ? '' : html`<span class="gd-emoji">${g.emoji || ''}</span>`}${n.pace ? html`<span class="gd-pace ${n.pace.replace(' ', '-')}">${n.pace}</span>` : ''}</span>
      <span class="gd-body">
        <b class="gd-title">${emo(g)}${g.title}</b>
        <span class="gd-prog"><span class="progress"><i style="width:${Math.round(n.p * 100)}%"></i></span><b class="num">${Math.round(n.p * 100)}%</b></span>
        <span class="gd-facts">
          ${n.target != null && n.target !== 0 ? html`<span><span class="muted tiny">Now</span><b class="num">${fmtQty(n.have || 0, n.unit, n.money)}</b><span class="muted tiny">of ${fmtQty(n.target, n.unit, n.money)}</span></span>` : ''}
          ${n.left != null && n.left > 0 ? html`<span><span class="muted tiny">To go</span><b class="num">${fmtQty(n.left, n.unit, n.money)}</b></span>` : ''}
          ${n.perMonth != null && n.left > 0 ? html`<span><span class="muted tiny">It takes</span><b class="num">${fmtQty(n.perMonth, n.unit, n.money)}</b><span class="muted tiny">a month${n.perWeek >= 1 || n.money ? ` · ${fmtQty(n.perWeek, n.unit, n.money)} a week` : ''}</span></span>` : ''}
          ${n.daysLeft != null ? html`<span><span class="muted tiny">${n.daysLeft >= 0 ? 'Days left' : 'Overdue'}</span><b class="num">${Math.abs(n.daysLeft)}</b><span class="muted tiny">${fmtDate(g.targetDate)}</span></span>` : html`<span><span class="muted tiny">Date</span><b>none</b><span class="muted tiny">set one to see the pace</span></span>`}
        </span>
        ${n.next ? html`<span class="small">${icon('arrow-right')} Next step: <b>${n.next}</b></span>` : ''}
        <span class="gd-links">${pk ? html`<span class="badge">${icon('coins')} ${pk.name} · ${fmtMoney(pk.saved, { whole: true })}</span>` : g.mode === 'linked' ? html`<span class="badge warn">No pocket chosen</span>` : ''}
          ${projs ? html`<span class="badge">${icon('folder-kanban')} ${projs}</span>` : ''}${rems ? html`<span class="badge">${icon('bell')} ${rems}</span>` : ''}</span>
      </span>
    </a>`;
  };
  const body = html`
    <div class="gd-kpis">
      <div class="kpi"><span class="lbl">Active goals</span><b class="num big-num">${active.length}</b>${behind ? html`<span class="small loss">${behind} behind</span>` : html`<span class="small muted">all on track</span>`}</div>
      <div class="kpi"><span class="lbl">Average progress</span><b class="num big-num">${Math.round(avg * 100)}%</b></div>
      <div class="kpi"><span class="lbl">Reached in ${yr}</span><b class="num big-num">${reached}</b></div>
      <div class="kpi"><span class="lbl">Saved in linked pockets</span><b class="num big-num">${fmtMoney(linkedSaved, { whole: true })}</b>${linkedTarget ? html`<span class="small muted">of ${fmtMoney(linkedTarget, { whole: true })}</span>` : ''}</div>
    </div>
    <div class="row-between"><div class="chips">${chip(`Active (${active.length})`, { on: ui.show === 'active', act: 'goals-show', value: 'active' })}${chip(`Archive (${archived.length})`, { on: ui.show === 'archive', act: 'goals-show', value: 'archive' })}</div>
      <button type="button" class="btn btn-primary" data-act="new-goal">${icon('plus')} New goal</button></div>
    ${shown.length ? html`<div class="gd-grid">${shown.map(card)}</div>` : empty(ui.show === 'active' ? 'No goal yet.' : 'Nothing archived yet.', ui.show === 'active' ? 'New goal' : null, 'new-goal')}
    <section class="block"><h4>${icon('coins')} Trackr pockets</h4>
      ${pockets.length ? html`<ul class="gd-pockets">${pockets.map((pk) => {
        const g = all.find((x) => x.mode === 'linked' && x.pocketId === pk.id && !x.deletedAt);
        const pct = pk.target ? Math.min(1, pk.saved / pk.target) : null;
        return html`<li><span class="grow"><b>${pk.name}</b><span class="muted tiny"> · ${fmtMoney(pk.saved, { whole: true })}${pk.target ? ` of ${fmtMoney(pk.target, { whole: true })}` : ''}</span>
          ${pct != null ? html`<span class="progress"><i style="width:${Math.round(pct * 100)}%"></i></span>` : ''}</span>
          ${g ? html`<a class="btn small" href="#/goal/${g.id}">${icon('target')} ${g.title}</a>` : html`<button type="button" class="btn small" data-act="goal-from-pocket" data-id="${pk.id}">${icon('plus')} Make it a goal</button>`}</li>`;
      })}</ul>${usedPockets.size ? '' : html`<p class="muted tiny">Link a goal to a pocket and its progress follows Trackr by itself.</p>`}` : html`<p class="muted small">Connect Trackr (Settings → Connections) to follow your pockets here.</p>`}
    </section>`;
  return panelShell({ title: 'Goals', sub: 'Everything you are working towards, and what each one takes', body, wide: true });
}

export function goalPanel(ctx, id) {
  const g = store.get('goals', id);
  if (!g || g.deletedAt) return panelShell({ title: 'Goal', body: empty('This goal was deleted.', 'All goals', 'nav', 'goals') });
  const pockets = ctx.src('trackr').payload?.pockets || [];
  const p = goalProgress(ctx.doc, g, pockets);
  const ms = store.list('milestones').filter((m) => m.goalId === g.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const rems = store.list('reminders').filter((r) => r.goalId === g.id);
  const projs = store.list('projects').filter((x) => x.goalId === g.id);
  const evs = store.list('events').filter((e) => e.goalId === g.id);
  const cover = g.coverId ? fullUrl(g.coverId) : '';
  const gallery = imagesOf('goal', g.id).filter((i) => i.id !== g.coverId);
  const pocket = pockets.find((x) => x.id === g.pocketId);
  const body = html`
    <div class="cover ${cover ? '' : 'none'}" ${cover ? raw(`data-act="goal-focus" data-id="${g.id}" title="Click to set what stays in view"`) : ''} style="${cover ? `background-image:url('${cover}');background-position:${(g.focus || [50, 50]).join('% ')}%` : ''}">
      <div class="cover-tools">
        <button type="button" class="btn small" data-act="goal-cover" data-id="${g.id}">${icon('image')} ${cover ? 'Change cover' : 'Add a cover'}</button>
        ${cover ? html`<button type="button" class="btn small" data-act="goal-cover-remove" data-id="${g.id}">Remove</button>` : ''}
      </div>
    </div>
    <div class="goal-head">
      ${ring(p, 64)}
      <div class="grow">${field('goals', g, 'title', { cls: 'title-input', label: 'Goal' })}
        ${styleTools('goals', g, { label: 'Goal colour' })}
        ${field('goals', g, 'why', { placeholder: 'Why it matters', cls: 'why', label: 'Why' })}</div>
    </div>
    <div class="form-grid">
      <label>Area ${select('goals', g, 'area', AREAS)}</label>
      <label>Target date ${field('goals', g, 'targetDate', { type: 'date' })}</label>
      <label>Status <select class="ghost sel" data-act="goal-status" data-id="${g.id}">${STATUS.map(([v, t]) => html`<option value="${v}" ${(g.status || 'active') === v ? raw('selected') : ''}>${t}</option>`)}</select></label>
      <label class="check-label"><input type="checkbox" data-edit="goals:${g.id}:pinned" ${g.pinned ? raw('checked') : ''}> On the board</label>
    </div>
    <section class="block"><h4>Progress</h4>
      <div class="form-grid">
        <label>Measured by ${select('goals', g, 'mode', [['milestones', 'Milestones ticked'], ['manual', 'A percent I set'], ['numeric', 'A number'], ['linked', 'A Trackr pocket']])}</label>
        ${g.mode === 'manual' ? html`<label>Percent <input type="range" min="0" max="100" step="5" class="range" data-edit="goals:${g.id}:percent" data-type="number" value="${g.percent || 0}" aria-label="Percent"> <b class="num">${g.percent || 0}%</b></label>` : ''}
        ${g.mode === 'numeric' ? html`<label>Now ${field('goals', g, 'current', { type: 'number' })}</label><label>Target ${field('goals', g, 'target', { type: 'number' })}</label><label>Start ${field('goals', g, 'startValue', { type: 'number', placeholder: '0' })}</label><label>Unit ${field('goals', g, 'unit', { placeholder: 'km, pages, €' })}</label>` : ''}
        ${g.mode === 'linked' ? html`<label>Pocket ${select('goals', g, 'pocketId', [['', pockets.length ? 'Choose…' : 'Connect Trackr first'], ...pockets.map((x) => [x.id, x.name])])}</label>
          ${pocket ? html`<p class="small">${fmtMoney(pocket.saved)} of ${fmtMoney(+g.target || pocket.target)} · updates from Trackr</p>` : ''}
          <label>Target (if not the pocket's) ${field('goals', g, 'target', { type: 'money' })}</label>` : ''}
      </div>
    </section>
    <section class="block"><h4>Milestones <span class="muted">${ms.filter((m) => m.done).length}/${ms.length}</span></h4>
      <ul class="ms-list" data-sortable="milestones">${ms.map((m) => html`<li data-id="${m.id}" draggable="true" class="${m.done ? 'is-done' : ''}">
        <span class="drag-handle" aria-hidden="true">${icon('grip-vertical')}</span>
        <label class="check"><input type="checkbox" data-act="ms-toggle" data-id="${m.id}" ${m.done ? raw('checked') : ''} aria-label="Done: ${m.title}"><span class="box"></span></label>
        ${field('milestones', m, 'title', { cls: 'grow', label: 'Milestone' })}
        ${field('milestones', m, 'due', { type: 'date', label: 'Due' })}
        <button type="button" class="icon-btn small" data-act="ms-delete" data-id="${m.id}" aria-label="Delete milestone">${icon('trash-2')}</button></li>`)}</ul>
      <form class="add-row" data-form="milestone" data-id="${g.id}"><input class="input" name="q" data-ms-input="${g.id}" placeholder="Add a milestone" aria-label="New milestone"><button class="btn" type="submit">${icon('plus')} Add</button></form>
    </section>
    <section class="block"><h4>Linked</h4>
      ${rems.length || projs.length || evs.length ? html`<ul class="linked">
        ${projs.map((x) => html`<li><a href="#/project/${x.id}">${icon('folder-kanban')} ${x.title}</a></li>`)}
        ${rems.map((x) => html`<li><a href="#/reminders/${x.id}" class="${x.status === 'done' ? 'done' : ''}">${icon('bell')} ${x.title}${x.due ? ` · ${fmtRelDay(x.due)}` : ''}</a></li>`)}
        ${evs.map((x) => html`<li><a href="#/calendar/${x.start}">${icon('calendar')} ${x.title} · ${fmtDate(x.start)}</a></li>`)}
      </ul>` : html`<p class="muted small">Link a reminder, project or event to this goal from its own page.</p>`}
      <button type="button" class="btn small" data-act="goal-add-reminder" data-id="${g.id}">${icon('plus')} Reminder for this goal</button>
    </section>
    <section class="block"><div class="block-head"><h4>Photos</h4><button type="button" class="btn small" data-act="gallery-add" data-entity="goal" data-id="${g.id}">${icon('upload')} Add photos</button></div>
      ${gallery.length ? html`<div class="gallery">${gallery.map((i) => html`<figure><img src="${thumbUrl(i.id) || ''}" alt="${i.caption || 'Photo'}" loading="lazy">
        <figcaption>${field('images', i, 'caption', { placeholder: 'Caption' })}<button type="button" class="icon-btn small" data-act="gallery-delete" data-id="${i.id}" aria-label="Remove photo">${icon('trash-2')}</button></figcaption></figure>`)}</div>` : html`<p class="muted small">No photos yet.</p>`}
    </section>
    <section class="block"><h4>Notes</h4>${textarea('goals', g, 'notes', { placeholder: 'Anything about this goal', rows: 4 })}</section>`;
  const actionsHtml = html`<button type="button" class="btn small ${g.pinned ? 'on' : ''}" data-act="goal-pin" data-id="${g.id}" aria-pressed="${!!g.pinned}">${g.pinned ? 'On the board' : 'Pin to the board'}</button>
    <button type="button" class="icon-btn" data-act="goal-delete" data-id="${g.id}" aria-label="Delete goal">${icon('trash-2')}</button>`;
  return panelShell({ title: g.title || 'Goal', sub: `${Math.round(p * 100)}% · ${AREAS.find(([v]) => v === g.area)?.[1] || ''}`, body, actionsHtml, wide: true });
}

act('goal-add-reminder', (el) => {
  const r = store.add('reminders', { title: 'New reminder', due: ymd(new Date()), status: 'open', priority: 'normal', goalId: el.dataset.id, recurrence: { freq: 'none', interval: 1 }, tags: [], notes: '', allDay: true });
  go('reminders', [r.id]);
});
