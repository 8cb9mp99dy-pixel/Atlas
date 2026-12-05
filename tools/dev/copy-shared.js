#!/usr/bin/env node
// js/modules/ics.js is also used by the atlas-ics Edge Function, which needs its own copy.
// node tools/dev/copy-shared.js copies it; tests/sql/shared.test.js fails if the copy is out of date.
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const src = path.join(ROOT, 'js/modules/ics.js');
fs.copyFileSync(src, path.join(ROOT, 'supabase/functions/atlas-ics/ics.js'));
console.log('copied ics.js to supabase/functions/atlas-ics/');
