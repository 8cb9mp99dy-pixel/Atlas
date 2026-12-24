// Loads every test file, runs them, shows the result. tools/dev/test.js reads window.__testResults.
import { runAll } from './harness.js';
import './router.test.js';
import './theme.test.js';
import './dom.test.js';
import './dates.test.js';
import './logic.test.js';
import './v16.test.js';
import './v17.test.js';
import './v18.test.js';
import './v19.test.js';
import './v20.test.js';
import './v30.test.js';

const results = await runAll();
const failed = results.filter((r) => !r.ok);
const list = document.getElementById('results');
for (const r of results) {
  const li = document.createElement('li');
  li.className = r.ok ? 'pass' : 'fail';
  li.textContent = `${r.ok ? '✓' : '✗'} ${r.name}`;
  list.append(li);
  if (!r.ok) { const pre = document.createElement('pre'); pre.textContent = r.error; list.append(pre); }
}
document.getElementById('summary').textContent = failed.length
  ? `${failed.length} of ${results.length} failed`
  : `All ${results.length} passed`;
document.getElementById('summary').className = failed.length ? 'fail' : 'pass';
window.__testResults = results;
