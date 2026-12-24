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

test('apple write: payload checks title, keeps accents and emoji, local ISO date with offset', async () => {
  const { reminderPayload, localIso } = await import('../js/modules/applewrite.js');
  let threw = ''; try { reminderPayload({ title: '   ' }); } catch (e) { threw = e.message; }
  ok(/needs a title/.test(threw));
  const p = reminderPayload({ title: '  Appeler   Zoé 🎉 & #1 "x"\n', notes: 'ligne 1\r\nligne 2', due: '2026-07-01', time: '18:30', priority: 'high', url: 'javascript:alert(1)' });
  equal(p.title, 'Appeler Zoé 🎉 & #1 "x"');
  equal(p.notes, 'ligne 1\nligne 2');
  ok(/^2026-07-01T18:30:00[+-]\d{2}:\d{2}$/.test(p.due), p.due);
  const off = -new Date(2026, 6, 1, 18, 30).getTimezoneOffset();
  equal(p.due.slice(-6), `${off >= 0 ? '+' : '-'}${String(Math.floor(Math.abs(off) / 60)).padStart(2, '0')}:${String(Math.abs(off) % 60).padStart(2, '0')}`);
  equal(p.priority, 'High'); equal(p.url, ''); equal(p.list, '');
  ok(localIso('2026-12-20', '').startsWith('2026-12-20T09:00:00'));
  for (const [d, t] of [['2026-02-30', ''], ['2026-13-01', ''], ['nope', ''], ['2026-12-20', '25:00']]) {
    let bad = false; try { localIso(d, t); } catch { bad = true; } ok(bad, `${d} ${t}`);
  }
  equal(reminderPayload({ title: 'x', priority: 'normal' }).priority, '');
  const long = reminderPayload({ title: '😀'.repeat(400) });
  equal(Array.from(long.title).length, 250);
  ok(!long.title.includes('\uFFFD'));
});

test('apple write: one JSON text in the link, keys as the shortcut reads them, callbacks back to Atlas', async () => {
  const { reminderPayload, shortcutUrl, KEYS, shortcutError, SHORTCUT_NAME } = await import('../js/modules/applewrite.js');
  const p = reminderPayload({ title: 'Café & co #2 ?=%', notes: 'a\nb', list: 'Perso', url: 'https://example.org/#/reminders/abc' });
  const u = shortcutUrl(p, { returnTo: 'https://example.org/Atlas/#/reminders/abc' });
  ok(u.startsWith('shortcuts://x-callback-url/run-shortcut?name=Add%20Reminder&input=text&text='));
  const q = new URLSearchParams(u.split('?').slice(1).join('?'));
  equal(q.get('name'), SHORTCUT_NAME);
  const back = JSON.parse(q.get('text'));
  equal(JSON.stringify(Object.keys(back)), JSON.stringify(KEYS));
  equal(back.title, 'Café & co #2 ?=%'); equal(back.notes, 'a\nb'); equal(back.list, 'Perso');
  equal(q.get('x-success'), 'https://example.org/Atlas/#/reminders/abc?apple=added');
  equal(q.get('x-error'), 'https://example.org/Atlas/#/reminders/abc?apple=error');
  ok(!/[ \n"&#]/.test(u.slice(u.indexOf('text=') + 5, u.indexOf('&x-success'))));
  ok(shortcutUrl(p).startsWith('shortcuts://run-shortcut?'));
  ok(/isn't on this device/.test(shortcutError("Couldn't find shortcut")));
  ok(/may not use Reminders/.test(shortcutError('Shortcuts does not have permission to access Reminders')));
});

test('apple read-back: a reminder sent from Atlas is not listed twice', async () => {
  const { notSentFromAtlas } = await import('../js/modules/applerem.js');
  const rows = [{ title: 'Call  Tom' }, { title: 'Buy milk' }];
  const atlas = [{ title: 'call tom', appleSentAt: '2026-12-19T10:00:00Z', status: 'open' }, { title: 'Buy milk', status: 'open' }];
  equal(notSentFromAtlas(rows, atlas).map((r) => r.title).join(','), 'Buy milk');
});

test('routes: a Komoot embed code or link keeps only the tour, share code and options', async () => {
  const { parseKomoot, komootEmbedUrl } = await import('../js/modules/routes.js');
  const code = '<iframe src="https://www.komoot.com/tour/1234567890/embed?share_token=abcDEF123ghiJKL456&amp;hl=fr&amp;layout=classic&amp;profile=1&amp;line=4f6814" width="100%" height="700" frameborder="0" scrolling="no" allow="fullscreen" allowfullscreen></iframe>';
  const k = parseKomoot(code);
  equal(k.tour, '1234567890'); equal(k.token, 'abcDEF123ghiJKL456'); equal(k.hl, 'fr'); equal(k.line, '4f6814'); equal(k.height, 700);
  equal(komootEmbedUrl(k), 'https://www.komoot.com/tour/1234567890/embed?share_token=abcDEF123ghiJKL456&hl=fr&layout=classic&profile=1&line=4f6814');
  equal(parseKomoot('https://www.komoot.com/fr-fr/tour/42').tour, '42');
  equal(parseKomoot('https://www.komoot.com/fr-fr/tour/42').token, '');
  ok(parseKomoot('<iframe src="https://evil.example/tour/1/embed"></iframe>') === null);
  ok(parseKomoot('https://www.komoot.com.evil.example/tour/1') === null);
  equal(parseKomoot('https://komoot.com/tour/9?line=x"onload=1').line, '');
});

test('routes: GPX → points, km, climb with a dead band, profile; bad files say why', async () => {
  const { parseGpx, simplify, profilePath, routeHours } = await import('../js/modules/routes.js');
  const pts = Array.from({ length: 101 }, (_, i) => `<trkpt lat="${(50 + i * 0.001).toFixed(4)}" lon="5.7000"><ele>${100 + i + (i % 2)}</ele></trkpt>`).join('');
  const g = parseGpx(`<?xml version="1.0"?><gpx version="1.1"><trk><name>Test &amp; loop</name><trkseg>${pts}</trkseg></trk></gpx>`);
  equal(g.name, 'Test & loop'); equal(g.pts.length, 101);
  ok(Math.abs(g.km - 11.1) < 0.2, g.km);
  ok(g.up >= 96 && g.up <= 101, g.up); ok(g.down <= 3, g.down);
  const p = profilePath(g.pts); ok(p.area.startsWith('M0.0') && p.lo === 100);
  equal(simplify(Array.from({ length: 5000 }, (_, i) => [50 + i * 1e-4, 5, null]), 1500).length, 1500);
  ok(routeHours(9, 600) > routeHours(9, 0));
  let msg = ''; try { parseGpx('<html></html>'); } catch (e) { msg = e.message; } ok(/not a GPX/.test(msg));
  msg = ''; try { parseGpx('<gpx></gpx>'); } catch (e) { msg = e.message; } ok(/No track/.test(msg));
  equal(parseGpx('<gpx><rte><rtept lat="1" lon="2"/><rtept lat="1.01" lon="2"/></rte></gpx>').pts.length, 2);
});
