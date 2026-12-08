import { test, equal, ok } from './harness.js';
import { morph, morphChildren } from '../js/modules/dom.js';
import { noteParse, noteToggleLine } from '../js/pins/pins.js';
import { sharpImage } from '../js/modules/news.js';
import { quoteOfDay, QUOTES } from '../js/pins/extra.js';
import { parseCapture } from '../js/modules/dates.js';

const el = (h) => { const d = document.createElement('div'); d.innerHTML = h; return d; };

test('morph: only what changed moves; pictures, canvases and fields stay', () => {
  const live = el('<div class="a"><img src="x.png"><b class="num">24:59</b><canvas data-keep="c" width="300"></canvas><input value="old"></div>');
  document.body.append(live);
  const img = live.querySelector('img'); const b = live.querySelector('b'); const canvas = live.querySelector('canvas'); const input = live.querySelector('input');
  input.focus(); input.value = 'typing';
  morphChildren(live, el('<div class="a b"><img src="x.png"><b class="num">24:58</b><canvas data-keep="c" class="z"></canvas><input value="new"></div>'));
  ok(live.querySelector('img') === img && live.querySelector('b') === b && live.querySelector('canvas') === canvas);
  equal(b.textContent, '24:58');
  equal(live.firstElementChild.className, 'a b');
  equal(canvas.getAttribute('width'), '300');
  equal(canvas.className, 'z');
  equal(input.value, 'typing');
  input.blur();
  morphChildren(live, el('<div class="a b"><img src="x.png"><b class="num">24:58</b><canvas data-keep="c"></canvas><input value="new"></div>'));
  equal(live.querySelector('input').value, 'new');
  live.remove();
});
test('morph: keyed rows keep their nodes when the order changes', () => {
  const live = el('<ul><li data-key="a">A</li><li data-key="b">B</li><li data-key="c">C</li></ul>');
  const [a, b, c] = live.querySelectorAll('li');
  morph(live.firstElementChild, el('<ul><li data-key="c">C</li><li data-key="a">A!</li><li data-key="d">D</li></ul>').firstElementChild);
  const now = [...live.querySelectorAll('li')];
  equal(now.map((x) => x.textContent), ['C', 'A!', 'D']);
  ok(now[0] === c && now[1] === a && !now.includes(b));
});
test('notes: title, boxes, bullets, tags; a box ticks in the text', () => {
  const p = noteParse('Trip to Lisbon\n[ ] book flights #travel\n[x] passport\n- pack light\n\nsee https://example.org/x');
  equal(p.title, 'Trip to Lisbon');
  equal([p.todo, p.done], [2, 1]);
  equal(p.lines.map((l) => l.kind), ['todo', 'todo', 'bullet', 'gap', 'text']);
  equal(p.tags, ['travel']);
  equal(noteToggleLine('A\n[ ] b\n- [x] c', 1), 'A\n[x] b\n- [x] c');
  equal(noteToggleLine('A\n[ ] b\n- [x] c', 2), 'A\n[ ] b\n- [ ] c');
  equal(noteParse('[ ] only a box').title, '');
});
test('news pictures: the larger copy of the feed\'s thumbnail', () => {
  equal(sharpImage('https://ichef.bbci.co.uk/ace/standard/240/cpsprodpb/23b4/live/a.jpg'), 'https://ichef.bbci.co.uk/ace/standard/800/cpsprodpb/23b4/live/a.jpg');
  equal(sharpImage('https://i.guim.co.uk/img/media/94761141/446_0_4463_3570/master/4463.jpg?width=140&quality=85&s=2c'), 'https://media.guim.co.uk/94761141/446_0_4463_3570/1000.jpg');
  equal(sharpImage('https://example.org/wp-content/uploads/2026/12/photo-300x200.jpg'), 'https://example.org/wp-content/uploads/2026/12/photo.jpg');
  equal(sharpImage('https://other.org/a.jpg'), 'https://other.org/a.jpg');
});
test('quote of the day: changes every day, none again before all were shown', () => {
  const days = []; const d = new Date(Date.UTC(2026, 0, 1));
  for (let i = 0; i < QUOTES.length; i++) { days.push(quoteOfDay(d.toISOString().slice(0, 10))[0]); d.setUTCDate(d.getUTCDate() + 1); }
  equal(new Set(days).size, QUOTES.length);
  ok(quoteOfDay('2026-12-08')[0] !== quoteOfDay('2026-12-09')[0]);
  ok(quoteOfDay('2026-12-08', 1)[0] === quoteOfDay('2026-12-09')[0]);
});
test('changing when: "demain 18h" read the same as the top bar', () => {
  const p = parseCapture('x demain 18h', new Date(2026, 11, 8, 10));
  equal([p.date, p.time], ['2026-12-09', '18:00']);
});
