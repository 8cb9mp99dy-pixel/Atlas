import { test, equal, ok } from './harness.js';
import { isDraftGoal, realGoals } from '../js/modules/select.js';
import { normUrl, hostOf } from '../js/modules/blocks.js';
import { nextCard } from '../js/views/projects.js';
import { PINS } from '../js/pins/pins.js';
import { DEFAULT_LAYOUT } from '../js/modules/board.js';

test('goals: an empty "New goal" is a draft and stays out of the lists', () => {
  const doc = { goals: [
    { id: 'a', title: 'New goal' },
    { id: 'b', title: '' },
    { id: 'c', title: 'New goal', why: 'because' },
    { id: 'd', title: 'Run a 50 km' },
    { id: 'e', title: 'New goal' },
    { id: 'f', title: 'Gone', deletedAt: '2026-12-01' },
    { id: 'g', title: 'New goal', links: [{ url: 'https://x.org', label: '' }] },
  ], milestones: [{ id: 'm', goalId: 'e', title: 'Step' }] };
  ok(isDraftGoal(doc, doc.goals[0]) && isDraftGoal(doc, doc.goals[1]));
  ok(!isDraftGoal(doc, doc.goals[2]) && !isDraftGoal(doc, doc.goals[3]) && !isDraftGoal(doc, doc.goals[4]) && !isDraftGoal(doc, doc.goals[6]));
  equal(realGoals(doc).map((g) => g.id).join(','), 'c,d,e,g');
});

test('links: addresses are made safe and named after their site', () => {
  equal(normUrl('utmb.world/kodiak'), 'https://utmb.world/kodiak');
  equal(normUrl('  https://a.b/c '), 'https://a.b/c');
  equal(normUrl('javascript:alert(1)'), '');
  equal(normUrl('data:text/html,x'), '');
  equal(normUrl(''), '');
  equal(hostOf('https://www.ultramarin.fr/inscription'), 'ultramarin.fr');
  equal(hostOf('nonsense with spaces'), '');
});

test('To finish: the next card is the first in Doing, else the first idea', () => {
  const doc = { items: [
    { id: '1', projectId: 'p', column: 'idea', order: 1, title: 'Idea one' },
    { id: '2', projectId: 'p', column: 'doing', order: 3, title: 'Doing' },
    { id: '3', projectId: 'p', column: 'done', order: 0, title: 'Done' },
    { id: '4', projectId: 'q', column: 'done', order: 0, title: 'All done' },
  ] };
  equal(nextCard(doc, 'p').id, '2');
  doc.items[1].column = 'done';
  equal(nextCard(doc, 'p').id, '1');
  equal(nextCard(doc, 'q'), null);
});

test('board: Countdowns and Water & sleep are off the board', () => {
  ok(!PINS.some((p) => p.id === 'countdowns' || p.id === 'wellness'));
  ok(!DEFAULT_LAYOUT.countdowns && !DEFAULT_LAYOUT.wellness);
});

test('expected income: one line per client, late first, totals added up', async () => {
  const { expectedByPayer } = await import('../js/modules/money.js');
  const g = expectedByPayer([
    { id: 'a', source: 'Studio Nord', amount: 400, date: '2026-12-20', status: 'expected' },
    { id: 'b', source: ' studio  nord ', amount: 600, date: '2026-12-28', status: 'expected' },
    { id: 'c', source: 'Demo Corp', amount: 100, date: '2026-12-01', status: 'expected' },
    { id: 'd', source: 'Demo Corp', amount: 50, status: 'received' },
    { id: 'e', source: 'Gone Ltd', amount: 70, status: 'expected', deletedAt: '2026-12-02' },
  ], '2026-12-17');
  ok(g.length === 2);
  ok(g[0].name === 'Demo Corp' && g[0].late === 1 && g[0].total === 100);
  ok(g[1].n === 2 && g[1].total === 1000 && g[1].next === '2026-12-20' && g[1].late === 0);
});
