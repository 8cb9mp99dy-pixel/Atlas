import { test, equal } from './harness.js';
import { parseHash, buildHash } from '../js/modules/router.js';

test('router: empty hash is home', () => {
  equal(parseHash(''), { name: 'home', params: [], query: {} });
  equal(parseHash('#/'), { name: 'home', params: [], query: {} });
});

test('router: page, params and query', () => {
  equal(parseHash('#/places/abc-1?view=map&m=6'), { name: 'places', params: ['abc-1'], query: { view: 'map', m: '6' } });
});

test('router: unknown page falls back to home without params', () => {
  equal(parseHash('#/nope/1'), { name: 'home', params: [], query: {} });
});

test('router: case and encoded parts', () => {
  equal(parseHash('#/Goals/a%20b').params, ['a b']);
  equal(parseHash('#/Goals').name, 'goals');
});

test('router: buildHash round-trips', () => {
  equal(buildHash('home'), '#/');
  equal(buildHash('places', ['a b'], { view: 'map' }), '#/places/a%20b?view=map');
  const h = buildHash('reminders', ['x'], { f: 'today' });
  equal(parseHash(h), { name: 'reminders', params: ['x'], query: { f: 'today' } });
});
