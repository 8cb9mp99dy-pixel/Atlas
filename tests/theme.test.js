import { test, equal } from './harness.js';
import { resolveTheme } from '../js/modules/theme.js';

test('theme: explicit choice wins over the system', () => {
  equal(resolveTheme('light', true), 'light');
  equal(resolveTheme('dark', false), 'dark');
});

test('theme: system follows the device', () => {
  equal(resolveTheme('system', true), 'dark');
  equal(resolveTheme('system', false), 'light');
  equal(resolveTheme(undefined, true), 'dark');
});
