// Projects: the list, and one project's page with its board of cards (Idea · Doing · Blocked ·
// Done) you drag between columns. A card becomes a reminder in one click.
import { html, raw, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { emojiBtn } from '../modules/style.js';
import { projectProgress, isStale, projectTouched } from '../modules/select.js';
import { fmtDate, fmtRelDay, ymd } from '../modules/dates.js';
import { panelShell, field, textarea, select, chip, empty, act, toast, removeWithUndo, ring, colourPick } from '../modules/ui.js';
import { addImage, pickImages, imagesOf, thumbUrl, fullUrl } from '../modules/images.js';
import { go } from '../modules/router.js';
import { ago } from '../modules/sources.js';

export const COLUMNS = [['idea', 'Idea'], ['doing', 'Doing'], ['blocked', 'Blocked'], ['done', 'Done']];
const COLOURS = ['#E8590C', '#2F6FDE', '#2B8A3E', '#7048E8', '#C2255C', '#0C8599', '#868E96'];
const ui = { show: 'open' };

export function newProject(title = 'New project') {
  const p = store.add('projects', { title, description: '', colour: COLOURS[store.list('projects').length % COLOURS.length], deadline: null, links: [], goalId: '', status: 'active', coverId: null });
  go('project', [p.id]);
  requestAnimationFrame(() => { const el = document.querySelector('.panel .title-input'); el?.focus(); el?.select(); });
  return p;
}
act('new-project', () => newProject());
act('projects-show', (el) => { ui.show = el.dataset.value; });
act('project-delete', (el) => { removeWithUndo('projects', el.dataset.id, 'Project deleted'); go('projects'); });
act('project-cover', async (el) => {
  const [file] = await pickImages();
  if (!file) return;
  try { const img = await addImage(file, 'project', el.dataset.id, { role: 'cover' }); store.update('projects', el.dataset.id, { coverId: img.id }); } catch (e) { toast(e.message); }
});
act('project-colour', (el) => store.update('projects', el.dataset.id, { colour: el.dataset.value || el.value }));
act('link-add', (el) => {
  const p = store.get('projects', el.dataset.id);
  store.update('projects', p.id, { links: [...(p.links || []), { url: '', label: '' }] });
  requestAnimationFrame(() => [...document.querySelectorAll('.links-list input[data-link-url]')].pop()?.focus());
});
act('link-delete', (el) => {
  const p = store.get('projects', el.dataset.id);
  const links = [...(p.links || [])]; links.splice(+el.dataset.i, 1);
  store.update('projects', p.id, { links });
});
act('card-delete', (el) => removeWithUndo('items', el.dataset.id, 'Card deleted'));
act('card-to-reminder', (el) => {
  const c = store.get('items', el.dataset.id);
  const r = store.add('reminders', { title: c.title, due: c.due || null, status: 'open', priority: 'normal', projectId: c.projectId, recurrence: { freq: 'none', interval: 1 }, tags: [], notes: '', allDay: true });
  toast(`Reminder made: ${c.title}`, { undo: () => store.purge('reminders', r.id) });
});
act('card-move', (el) => {
  // Keyboard way to move a card: the select under each card.
  store.update('items', el.dataset.id, { column: el.value });
});

/** Called by the drag-and-drop code: card dropped in a column, before another card. */
export function dropCard(cardId, column, beforeId) {
  const card = store.get('items', cardId);
  if (!card) return;
  const cards = store.list('items').filter((i) => i.projectId === card.projectId && i.column === column && i.id !== cardId)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const at = beforeId ? cards.findIndex((c) => c.id === beforeId) : cards.length;
  cards.splice(at < 0 ? cards.length : at, 0, card);
  card.column = column;
  store.reorder('items', cards.map((c) => c.id));
  store.update('items', cardId, { column });
}

export function projectsPanel(ctx) {
  const all = store.list('projects');
  const shown = all.filter((p) => (ui.show === 'open' ? p.status !== 'done' && p.status !== 'dropped' : p.status === 'done' || p.status === 'dropped'));
  const body = html`
    <div class="row-between"><div class="chips">${chip('Open', { on: ui.show === 'open', act: 'projects-show', value: 'open' })}${chip('Finished', { on: ui.show === 'done', act: 'projects-show', value: 'done' })}</div>
      <button type="button" class="btn btn-primary" data-act="new-project">${icon('plus')} New project</button></div>
    ${shown.length ? html`<ul class="proj-cards">${shown.map((p) => {
      const prog = projectProgress(ctx.doc, p.id); const stale = isStale(ctx.doc, p, ctx.now, ctx.settings.staleDays || 14);
      const t = thumbUrl(p.coverId);
      return html`<li><a class="proj-card" href="#/project/${p.id}" style="--pc:${p.colour || 'var(--muted)'}">
        <span class="proj-card-cover" style="${t ? `background-image:url('${t}')` : ''}"></span>
        ${ring(prog.p, 44)}
        <span class="grow"><b>${p.title}</b><span class="muted small">${prog.done}/${prog.total} done${p.deadline ? ` · due ${fmtDate(p.deadline)}` : ''} · touched ${ago(projectTouched(ctx.doc, p))}</span></span>
        ${stale ? html`<span class="badge warn">stale</span>` : ''}</a></li>`;
    })}</ul>` : empty(ui.show === 'open' ? 'No open project.' : 'Nothing finished yet.', ui.show === 'open' ? 'New project' : null, 'new-project')}`;
  return panelShell({ title: 'Projects', sub: `Stale = untouched for ${ctx.settings.staleDays || 14} days`, body, wide: true });
}

export function projectPanel(ctx, id) {
  const p = store.get('projects', id);
  if (!p || p.deletedAt) return panelShell({ title: 'Project', body: empty('This project was deleted.', 'All projects', 'nav', 'projects') });
  const prog = projectProgress(ctx.doc, p.id);
  const cards = store.list('items').filter((i) => i.projectId === p.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const cover = p.coverId ? fullUrl(p.coverId) : '';
  const goals = store.list('goals');
  const stale = isStale(ctx.doc, p, ctx.now, ctx.settings.staleDays || 14);
  const gallery = imagesOf('project', p.id).filter((i) => i.id !== p.coverId);
  const body = html`
    ${cover ? html`<div class="cover slim" style="background-image:url('${cover}')"></div>` : ''}
    <div class="goal-head">${ring(prog.p, 56)}
      <div class="grow"><div class="row title-row">${emojiBtn('projects', p)}${field('projects', p, 'title', { cls: 'title-input grow', label: 'Project' })}</div>
        ${field('projects', p, 'description', { placeholder: 'What is it?', cls: 'why', label: 'Description' })}</div>
      ${stale ? html`<span class="badge warn">stale</span>` : ''}</div>
    <div class="form-grid">
      <label>Deadline ${field('projects', p, 'deadline', { type: 'date' })}</label>
      <label>Status ${select('projects', p, 'status', [['active', 'Active'], ['paused', 'Paused'], ['done', 'Done'], ['dropped', 'Dropped']])}</label>
      <label>Goal ${select('projects', p, 'goalId', [['', '—'], ...goals.map((g) => [g.id, g.title])])}</label>
      <div class="colours" role="group" aria-label="Colour">${COLOURS.map((c) => html`<button type="button" class="swatch ${p.colour === c ? 'on' : ''}" style="background:${c}" data-act="project-colour" data-id="${p.id}" data-value="${c}" aria-label="Colour ${c}" aria-pressed="${p.colour === c}"></button>`)}${colourPick(p.colour, { act: 'project-colour', label: 'Your own colour', data: { id: p.id } })}</div>
    </div>
    <div class="kanban" data-kanban="${p.id}">${COLUMNS.map(([col, label]) => {
      const list = cards.filter((c) => (c.column || 'idea') === col);
      return html`<section class="kcol" data-col="${col}" aria-label="${label}">
        <h4>${label} <span class="count">${list.length}</span></h4>
        <ul class="kcards">${list.map((c) => html`<li class="kcard ${c.due && c.due < ctx.td && col !== 'done' ? 'late' : ''}" draggable="true" data-card="${c.id}">
          ${field('items', c, 'title', { cls: 'grow', label: 'Card' })}
          <div class="kcard-foot">
            ${field('items', c, 'due', { type: 'date', cls: 'date', label: 'Due' })}
            <select class="ghost sel tiny" data-act="card-move" data-id="${c.id}" aria-label="Column">${COLUMNS.map(([v, t]) => html`<option value="${v}" ${(c.column || 'idea') === v ? raw('selected') : ''}>${t}</option>`)}</select>
            <button type="button" class="icon-btn small" data-act="card-to-reminder" data-id="${c.id}" title="Make it a reminder" aria-label="Make it a reminder">${icon('bell')}</button>
            <button type="button" class="icon-btn small" data-act="card-delete" data-id="${c.id}" aria-label="Delete card">${icon('trash-2')}</button>
          </div></li>`)}</ul>
        <form class="add-card" data-form="card" data-id="${p.id}" data-col="${col}"><input class="ghost" name="q" placeholder="+ Add a card" aria-label="New card in ${label}"></form>
      </section>`;
    })}</div>
    <section class="block"><div class="block-head"><h4>Links</h4><button type="button" class="btn small" data-act="link-add" data-id="${p.id}">${icon('plus')} Link</button></div>
      <ul class="links-list">${(p.links || []).map((l, i) => html`<li>
        <input class="ghost" data-link-url data-link="${p.id}:${i}:url" value="${l.url}" placeholder="https://…" aria-label="Address">
        <input class="ghost" data-link="${p.id}:${i}:label" value="${l.label}" placeholder="Label" aria-label="Label">
        ${l.url ? html`<a class="icon-btn small" href="${/^https?:\/\//.test(l.url) ? l.url : `https://${l.url}`}" target="_blank" rel="noopener" aria-label="Open">${icon('link')}</a>` : ''}
        <button type="button" class="icon-btn small" data-act="link-delete" data-id="${p.id}" data-i="${i}" aria-label="Remove link">${icon('trash-2')}</button></li>`)}</ul>
    </section>
    <section class="block"><div class="block-head"><h4>Photos</h4><div>
      <button type="button" class="btn small" data-act="project-cover" data-id="${p.id}">${icon('image')} ${cover ? 'Change cover' : 'Cover'}</button>
      <button type="button" class="btn small" data-act="gallery-add" data-entity="project" data-id="${p.id}">${icon('upload')} Add photos</button></div></div>
      ${gallery.length ? html`<div class="gallery">${gallery.map((i) => html`<figure><img src="${thumbUrl(i.id) || ''}" alt="${i.caption || 'Photo'}" loading="lazy">
        <figcaption>${field('images', i, 'caption', { placeholder: 'Caption' })}<button type="button" class="icon-btn small" data-act="gallery-delete" data-id="${i.id}" aria-label="Remove photo">${icon('trash-2')}</button></figcaption></figure>`)}</div>` : ''}
    </section>`;
  const actionsHtml = html`<button type="button" class="icon-btn" data-act="project-delete" data-id="${p.id}" aria-label="Delete project">${icon('trash-2')}</button>`;
  return panelShell({ title: p.title || 'Project', sub: `${prog.done}/${prog.total} done${p.deadline ? ` · due ${fmtRelDay(p.deadline)}` : ''}`, body, actionsHtml, wide: true });
}
export { ymd };
