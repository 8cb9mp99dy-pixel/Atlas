import { test, equal } from './harness.js';
import { html, raw, escapeHtml } from '../js/modules/dom.js';

test('dom: html escapes values', () => {
  equal(String(html`<p>${'<b>"x" & \'y\'</b>'}</p>`), '<p>&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/b&gt;</p>');
});

test('dom: raw and nested html pass through, arrays join, null and false vanish', () => {
  equal(String(html`<i>${raw('<b>ok</b>')}${[html`<u>${1}</u>`, 2]}${null}${false}</i>`), '<i><b>ok</b><u>1</u>2</i>');
});

test('dom: escapeHtml of nothing', () => {
  equal(escapeHtml(undefined), '');
});
