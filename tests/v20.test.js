// 2.0 (Phase 1): lists that continue, the note page, search first, invested this month.
import { test, equal, ok } from './harness.js';
import { listEnter, bindListKeys } from '../js/modules/listkeys.js';

const run = (text, at) => { const e = listEnter(text, at); return e && { text: text.slice(0, e.from) + e.insert + text.slice(e.to), caret: e.caret }; };

test('lists: Enter after a marker starts the next line with the same marker', () => {
  for (const m of ['- ', '– ', '— ', '* ', '• ']) {
    const t = `Shopping\n${m}milk`;
    equal(run(t, t.length), { text: `${t}\n${m}`, caret: t.length + 1 + m.length }, m);
  }
  equal(run('[x] done', 8).text, '[x] done\n[ ] ', 'a new box is unticked');
  equal(run('9. nine', 7).text, '9. nine\n10. ', 'numbers count on');
  equal(run('  - indented', 12).text, '  - indented\n  - ', 'indent kept');
});
test('lists: an empty item ends the list; Enter mid-line splits; no marker = default', () => {
  equal(run('- a\n- ', 6), { text: '- a\n', caret: 4 });
  equal(run('- milk bread', 6).text, '- milk\n-  bread');
  equal(listEnter('plain line', 5), null);
  equal(listEnter('- a', 1), null, 'caret inside the marker');
  equal(listEnter('-no space', 9), null);
});
test('lists: a real textarea gets the marker on Enter, Shift+Enter is plain', () => {
  const ta = document.createElement('textarea'); document.body.append(ta);
  bindListKeys(document);
  ta.value = '- one'; ta.focus(); ta.setSelectionRange(5, 5);
  ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  equal(ta.value, '- one\n- ');
  const ev = new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true });
  ta.dispatchEvent(ev);
  ok(!ev.defaultPrevented, 'Shift+Enter left alone');
  ta.remove();
});

import { searchAll, highlightParts, fold } from '../js/modules/select.js';
const DOC = {
  reminders: [{ id: 'r1', title: 'Réparer le vélo', tags: [] }],
  goals: [{ id: 'g1', title: 'Trail du Mont', why: 'courir', plan: 'trois sorties par semaine', needs: [{ t: 'Lampe frontale' }], links: [{ title: 'Inscription', url: 'https://example.org' }], sections: [{ title: 'Nutrition', text: 'gels' }] }],
  milestones: [{ id: 'm1', goalId: 'g1', title: 'Premier 20 km' }],
  habits: [{ id: 'h1', title: 'Lire 20 min' }], learning: [{ id: 'l1', title: 'Espagnol', notes: '' }],
  journal: [{ id: 'journal-2026-12-01', date: '2026-12-01', text: 'Belle balade au lac' }], countdowns: [{ id: 'c1', title: 'Vacances', date: '2027-02-01' }],
  notes: [{ id: 'n1', text: 'Courses\nacheter du pain' }], places: [{ id: 'p1', name: 'Lisbonne', needs: [{ t: 'Passeport' }] }],
};
test('search: accents and capitals ignored, words in any order, titles first', () => {
  equal(fold('  Vélo  ÉTÉ '), 'velo ete');
  equal(searchAll(DOC, 'velo')[0].route, 'reminders/r1');
  equal(searchAll(DOC, 'pain courses')[0].route, 'note/n1');
  const r = searchAll(DOC, 'trail');
  equal(r[0].kind, 'Goal', 'the title match first');
});
test('search: habits, learning, journal, countdowns and goal details are found, with where to look', () => {
  const kinds = (q) => searchAll(DOC, q).map((x) => x.kind);
  ok(kinds('lire').includes('Habit')); ok(kinds('espagnol').includes('Learning')); ok(kinds('balade').includes('Journal'));
  ok(kinds('vacances').includes('Countdown')); ok(kinds('frontale').includes('Goal · need')); ok(kinds('sorties').includes('Goal'));
  ok(kinds('inscription').includes('Goal · link')); ok(kinds('gels').includes('Goal · section')); ok(kinds('premier').includes('Milestone'));
  ok(kinds('passeport').includes('Trip · requirement'));
  equal(searchAll(DOC, 'frontale')[0].hl, '[data-lst^="goals:g1:needs:0:"]');
});
test('search: highlight marks the matching words of the original text', () => {
  equal(highlightParts('Réparer le vélo', 'VELO'), [{ t: 'Réparer le ', m: false }, { t: 'vélo', m: true }]);
  equal(highlightParts('abc', ''), [{ t: 'abc', m: false }]);
});
test('search box: a result is the default; with nothing found or "+", adding is', async () => {
  const { searchItems } = await import('../js/views/capture-pop.js');
  const store = await import('../js/modules/store.js');
  const before = store.getDoc();
  store.replaceDoc({ ...before, ...DOC }, 'import');
  try {
    const a = searchItems('velo', 'reminder');
    ok(a[0].main && !a[0].add, 'first result is the default');
    ok(a.some((x) => x.add), 'adding is still offered');
    const b = searchItems('zzzz nothing', 'reminder');
    ok(b.find((x) => x.main).add, 'nothing found: Enter adds');
    const c = searchItems('+velo', 'reminder');
    ok(c[0].main && c[0].add && !c.some((x) => x.group === 'Reminder'), '+ means add');
  } finally { store.replaceDoc(before, 'import'); }
});

import { mergeDocs, sameDocs, COLLECTIONS } from '../js/modules/merge.js';
test('sync: a collection this version does not know is merged record by record, never copied whole', () => {
  // An old device holds a stale copy of a collection it doesn't know (here "futurething").
  const old = { reminders: [], futurething: [{ id: 'a', name: 'old', updatedAt: '2026-12-01T00:00:00Z' }] };
  const cloud = { reminders: [], futurething: [{ id: 'a', name: 'new', updatedAt: '2026-12-20T00:00:00Z' }, { id: 'b', name: 'added', updatedAt: '2026-12-20T00:00:00Z' }] };
  const m = mergeDocs(old, cloud);
  equal(m.futurething.map((r) => r.name).sort(), ['added', 'new']);
  ok(!sameDocs(old, cloud), 'a change in an unknown collection is still a change');
});
test('sync: wishes is a registered collection; an old and a new device keep each other\'s items', () => {
  ok(COLLECTIONS.includes('wishes'));
  const newer = { wishes: [{ id: 'w1', name: 'Tent', updatedAt: '2026-12-24T10:00:00Z' }], notes: [] };
  const older = { notes: [{ id: 'n1', text: 'x', updatedAt: '2026-12-24T09:00:00Z' }] }; // never saw wishes
  const a = mergeDocs(older, newer); const b = mergeDocs(newer, older);
  equal(a.wishes.length, 1); equal(b.wishes.length, 1); equal(a.notes.length, 1); equal(b.notes.length, 1);
});
