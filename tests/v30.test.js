// 2.0 Phase 3: four boards made from the old one (never reset), Edit layout, the River.
import { test, equal, ok } from './harness.js';
import { migrateLayout, moveCard, placeCard, hideCard, addCard, resizeCard, cardsToAdd, readingOrder, defaultBoards, tabOf } from '../js/modules/layout.js';
import { riverItems } from '../js/pins/river.js';

const IDS = ['river', 'today', 'money', 'networth', 'reminders', 'week', 'goals', 'tofinish', 'notes', 'news', 'quote', 'weather'];
const OLD = { updatedAt: 'x', hidden: ['news'], pins: {
  today: { x: 0, y: 0, w: 5, h: 14 }, money: { x: 5, y: 0, w: 7, h: 17 }, networth: { x: 0, y: 40, w: 9, h: 15 },
  week: { x: 18, y: 0, w: 6, h: 21 }, weather: { x: 0, y: 60, w: 6, h: 11 },
  goals: { x: 12, y: 17, w: 6, h: 12 }, tofinish: { x: 5, y: 30, w: 7, h: 12 }, notes: { x: 0, y: 74, w: 24, h: 15 } } };
const overl = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const noOverlap = (pins) => { const v = Object.values(pins); for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) if (overl(v[i], v[j])) return false; return true; };

test('layout: the old board becomes four tabs, sizes kept, nothing reset', () => {
  const l = migrateLayout(OLD, IDS);
  equal(l.pins, OLD.pins, 'old pins untouched');
  equal(l.hidden, ['news'], 'old hidden untouched');
  equal(Object.keys(l.boards).sort(), ['life', 'money', 'plans', 'today']);
  equal(l.boards.money.pins.money.h, 17, 'This month keeps its height');
  equal([l.boards.money.pins.networth.w, l.boards.money.pins.money.w], [14, 10], 'Net worth wide beside This month');
  equal(l.boards.money.pins.networth.h, 15);
  equal(l.boards.plans.pins.goals.h, 12, 'heights kept elsewhere'); equal(l.boards.plans.pins.goals.w, 6, 'widths kept');
  ok(l.boards.money.pins.networth.y < 40, 'moves up to close the gap');
  ok(l.boards.today.pins.river && l.boards.today.pins.week, 'River and week on Today');
  ok(l.boards.today.hidden.includes('today') && l.boards.today.hidden.includes('reminders'), 'Today and Reminders live in the River');
  ok(l.boards.life.hidden.includes('news') && l.boards.life.hidden.includes('quote'), 'hidden stays hidden; the quote is under the greeting');
  equal(l.boards.today.pins.week.h, 21, 'height kept');
  ok(readingOrder(l.boards.today.pins).indexOf('week') < readingOrder(l.boards.today.pins).indexOf('weather'), 'order kept');
  for (const t of ['today', 'money', 'plans', 'life']) ok(noOverlap(l.boards[t].pins), `${t}: no overlap`);
  equal(migrateLayout(l, IDS), l, 'a second run changes nothing');
  equal(tabOf('unknown-card'), 'life');
});
test('layout: a card added to Atlas later appears on its tab', () => {
  const l = migrateLayout(OLD, IDS);
  const l2 = migrateLayout(l, [...IDS, 'learning']);
  ok(l2.boards.plans.pins.learning, 'learning on Plans');
  ok(noOverlap(l2.boards.plans.pins));
});
test('layout: move, resize, hide, add, move to another tab', () => {
  let b = migrateLayout(OLD, IDS).boards;
  const order = readingOrder(b.plans.pins);
  b = moveCard(b, 'plans', order[1], -1);
  equal(readingOrder(b.plans.pins)[0], order[1], 'moved earlier');
  b = resizeCard(b, 'plans', 'goals', { w: 24, h: 9 });
  equal([b.plans.pins.goals.w, b.plans.pins.goals.h], [24, 9]);
  ok(noOverlap(b.plans.pins), 'others make room');
  b = hideCard(b, 'plans', 'goals');
  ok(!b.plans.pins.goals && b.plans.hidden.includes('goals'));
  ok(cardsToAdd(b, 'plans', IDS).some((c) => c.id === 'goals'));
  b = addCard(b, 'plans', 'goals');
  ok(b.plans.pins.goals && !b.plans.hidden.includes('goals'), 'back');
  b = addCard(b, 'life', 'goals');
  ok(b.life.pins.goals && !b.plans.pins.goals, 'moved to Life, gone from Plans');
  b = placeCard(b, 'life', 'goals', { x: 0, y: 0, w: 12, h: 10 });
  equal(b.life.pins.goals, { x: 0, y: 0, w: 12, h: 10 });
  ok(noOverlap(b.life.pins));
  ok(defaultBoards(IDS).today.pins.river, 'reset gives the first arrangement');
});
test('river: today and tomorrow, events and reminders together, the next thing', () => {
  const doc = { settings: {}, events: [{ id: 'e1', title: 'Tutorial', start: '2026-12-05', startTime: '09:30', endTime: '11:00' }, { id: 'e2', title: 'Lunch', start: '2026-12-05', startTime: '13:00' }, { id: 'e3', title: 'Trip', start: '2026-12-06', allDay: true }],
    reminders: [{ id: 'r1', title: 'Pay gym', due: '2026-12-05', time: '17:00' }, { id: 'r2', title: 'Passport', due: '2026-12-01' }, { id: 'r3', title: 'Invoice', due: '2026-12-06', time: '09:00' }, { id: 'r4', title: 'Done', due: '2026-12-05', status: 'done' }],
    milestones: [], projects: [], blocked: [] };
  const r = riverItems(doc, [], '2026-12-05', '10:30');
  equal(r.next.title, 'Lunch', 'next timed event after now');
  equal(r.today.map((x) => x.title), ['Tutorial', 'Lunch', 'Pay gym', 'Passport']);
  ok(r.today.at(-1).late, 'late one last, marked');
  equal(r.tomorrow.map((x) => x.title), ['Trip', 'Invoice']);
});

import { axisTicks, tickLabel, weekScore, openBoxes, areaChart } from '../js/pins/look20.js';
import { noteParse } from '../js/pins/pins.js';
test('cards: net worth axis has dates, first and last', () => {
  const dates = Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`);
  const t = axisTicks(dates, 6);
  equal(t[0].d, '2026-11-01'); equal(t.at(-1).d, '2026-11-30'); equal(t.length, 6);
  equal(tickLabel('2026-11-05', 30), '5 Nov'); equal(tickLabel('2026-11-05', 365), 'Nov'); equal(tickLabel('2026-11-05', 2000), '2026');
  ok(/<svg[\s\S]*xlab[\s\S]*Nov/.test(String(areaChart(dates.map((date, i) => ({ date, value: 1000 + i * 10 }))))), 'chart labels the dates');
});
test('cards: the week score, and the open boxes of every note', () => {
  equal(weekScore({}), null);
  equal(weekScore({ ticks: 7, possible: 14 }), 50);
  equal(weekScore({ ticks: 14, possible: 14, done: 3, late: 0, moods: [5] }), 100);
  const boxes = openBoxes([{ id: 'a', text: 'Gifts\n[ ] Book\n[x] Scarf' }, { id: 'b', text: 'Trip\n[ ] Adapter', deletedAt: 'x' }], noteParse);
  equal(boxes.map((b) => [b.title, b.text]), [['Gifts', 'Book']]);
});

import { toLines, toText, enterAt, backspaceAt, autoMarker, toggleBox, kindOf } from '../js/modules/notedoc.js';
test('note page: text ⇄ lines is exact, Enter and Backspace keep lists going', () => {
  const t = 'Gifts\n[ ] Book for Lena\n[x] Scarf\n  - nested point\n3. third\nplain #tag';
  equal(toText(toLines(t)), t, 'round trip');
  equal(toLines(t).map(kindOf), ['text', 'todo', 'todo', 'bullet', 'num', 'text']);
  let r = enterAt(toLines(t), 2, 5);
  equal(toText(r.lines).split('\n').slice(2, 4), ['[x] Scarf', '[ ] ']);
  equal(r.focus, [3, 0]);
  r = enterAt(toLines('a\n3. x'), 1, 1); equal(toText(r.lines), 'a\n3. x\n4. ');
  r = enterAt(toLines('a\n- '), 1, 0); equal(toText(r.lines), 'a\n', 'an empty point ends the list');
  r = backspaceAt(toLines('a\n- b'), 1); equal(toText(r.lines), 'a\nb', 'the marker goes first');
  r = backspaceAt(r.lines, 1); equal([toText(r.lines), r.focus], ['ab', [0, 1]], 'then the line joins');
  equal(autoMarker({ indent: '', marker: '', text: '[ ] milk' }), { indent: '', marker: '[ ] ', text: 'milk' });
  equal(toText(toggleBox(toLines('t\n[ ] a'), 1)), 't\n[x] a');
});

import { claudeChatUrl, visibleParts, shapeOf } from '../js/views/itempage.js';
test('goal and trip pages: only Claude links, empty parts hidden, pictures keep their shape', () => {
  equal(claudeChatUrl('https://claude.ai/chat/0a1b2c3d-1111-2222-3333-444455556666'), 'https://claude.ai/chat/0a1b2c3d-1111-2222-3333-444455556666');
  equal(claudeChatUrl('claude.ai/project/abcdef123/'), 'https://claude.ai/project/abcdef123');
  for (const bad of ['https://evil.com/chat/abcdefgh', 'http://claude.ai/chat/abcdefgh', 'javascript:alert(1)', 'https://claude.ai/settings', 'https://claude.ai.evil.com/chat/abcdefgh', 'https://u:p@claude.ai/chat/abcdefgh']) equal(claudeChatUrl(bad), '', bad);
  const parts = [{ id: 'plan', always: true }, { id: 'needs', has: true }, { id: 'photos', has: false }, { id: 'notes', has: false }];
  equal(visibleParts(parts, ['notes']).on.map((p) => p.id), ['plan', 'needs', 'notes']);
  equal(visibleParts(parts).off.map((p) => p.id), ['photos', 'notes']);
  equal([shapeOf({ w: 1600, h: 900 }), shapeOf({ w: 900, h: 1200 }), shapeOf({ w: 1000, h: 1000 }), shapeOf({ w: 4000, h: 1000 }), shapeOf({})], ['landscape', 'portrait', 'square', 'landscape', 'landscape']);
});
