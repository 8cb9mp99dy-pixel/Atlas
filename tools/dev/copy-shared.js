#!/usr/bin/env node
// Files used both by the app and by an Edge Function, which needs its own copy:
// js/modules/ics.js → atlas-ics, js/modules/icsread.js → atlas-sources.
// node tools/dev/copy-shared.js copies them; tests/sql/shared.test.js fails if a copy is out of date.
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
fs.copyFileSync(path.join(ROOT, 'js/modules/ics.js'), path.join(ROOT, 'supabase/functions/atlas-ics/ics.js'));
fs.copyFileSync(path.join(ROOT, 'js/modules/icsread.js'), path.join(ROOT, 'supabase/functions/atlas-sources/icsread.js'));
console.log('copied ics.js and icsread.js to the functions');
