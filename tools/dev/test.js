#!/usr/bin/env node
// Runs tests/index.html in headless Chromium, then opens the board and every panel at computer
// and phone sizes, light and dark, and fails on any console error.
// Nothing leaves this machine: jsDelivr files come from node_modules, Supabase answers with
// invented demo numbers (tests/fixtures/sources.json), map tiles are blank.
// node tools/dev/test.js            → tests + smoke check
// node tools/dev/test.js --shots    → also saves screenshots to tools/dev/shots/
const http = require('http');
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { serve } = require('./serve.js');

const ROOT = path.resolve(__dirname, '..', '..');
const PANELS = ['', 'money', 'reminders', 'goals', 'projects', 'places', 'calendar', 'settings', 'settings/connections', 'settings/feed', 'settings/data', 'settings/calendars', 'settings/claude', 'settings/hybrid', 'news', 'claude'];
const shots = process.argv.includes('--shots');
const DEMO = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/sources.json'), 'utf8'));
const NEWS = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/news.json'), 'utf8'));
const WEATHER = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/weather.json'), 'utf8'));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

// Claude, answered here: first it adds a reminder (a tool), then it says so.
const sse = (events) => events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
function claudeAnswer(n) {
  const start = { type: 'message_start', message: { id: `msg_${n}`, type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } };
  const end = (reason) => [{ type: 'message_delta', delta: { stop_reason: reason, stop_sequence: null }, usage: { output_tokens: 5 } }, { type: 'message_stop' }];
  if (n === 1) return sse([start, { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'toolu_1', name: 'add_reminder', input: {} } },
    { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"title":"Water the plants",' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '"due":"2026-12-06"}' } },
    { type: 'content_block_stop', index: 0 }, ...end('tool_use')]);
  return sse([start, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Added **Water the plants** for tomorrow.' } },
    { type: 'content_block_stop', index: 0 }, ...end('end_turn')]);
}

async function offline(context) {
  let claudeCalls = 0;
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, async (route) => {
    const url = route.request().url();
    const cdn = /cdn\.jsdelivr\.net\/npm\/([^@/]+)@[^/]+\/(.+)$/.exec(url);
    if (cdn) {
      const file = path.join(ROOT, 'node_modules', cdn[1], cdn[2]);
      if (fs.existsSync(file)) return route.fulfill({ path: file, headers: { 'Content-Type': file.endsWith('.css') ? 'text/css' : 'text/javascript', 'Access-Control-Allow-Origin': '*' } });
      return route.fulfill({ status: 404, body: '' });
    }
    if (/api\.anthropic\.com\/v1\/messages/.test(url)) {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST' } });
      claudeCalls++;
      return route.fulfill({ body: claudeAnswer(claudeCalls), headers: { 'Content-Type': 'text/event-stream', 'Access-Control-Allow-Origin': '*' } });
    }
    if (/api\.open-meteo\.com/.test(url)) return route.fulfill({ json: WEATHER, headers: { 'Access-Control-Allow-Origin': '*' } });
    if (/api\.rss2json\.com/.test(url)) return route.fulfill({ json: NEWS, headers: { 'Access-Control-Allow-Origin': '*' } });
    if (/example\.org\/img\//.test(url)) return route.fulfill({ body: PNG, headers: { 'Content-Type': 'image/png' } });
    if (/tile\.openstreetmap\.org/.test(url)) return route.fulfill({ body: PNG, headers: { 'Content-Type': 'image/png' } });
    if (/supabase\.co\/functions\/v1\/atlas-sources/.test(url)) return route.fulfill({ json: DEMO, headers: { 'Access-Control-Allow-Origin': '*' } });
    const rpc = /supabase\.co\/rest\/v1\/rpc\/(\w+)/.exec(url);
    if (rpc) {
      const answers = { atlas_version: null, atlas_get: null, atlas_set: { ok: true, updated_at: new Date().toISOString() }, atlas_list_images: {}, atlas_get_images: {} };
      return route.fulfill({ json: answers[rpc[1]] ?? null, headers: { 'Access-Control-Allow-Origin': '*' } });
    }
    return route.fulfill({ status: 204, body: '' });
  });
}

(async () => {
  const server = http.createServer(serve).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}/Atlas/`;
  const browser = await chromium.launch();
  let failed = 0;
  try {
    // 1. Unit tests in the browser.
    const page = await browser.newPage();
    await page.goto(`${base}tests/`);
    await page.waitForFunction(() => window.__testResults, null, { timeout: 15000 });
    const results = await page.evaluate(() => window.__testResults);
    for (const r of results) if (!r.ok) { console.log(`✗ ${r.name}\n    ${r.error}`); failed++; }
    console.log(`${results.length - failed}/${results.length} unit tests passed`);

    // 2. The board and every panel open without an error, computer and phone, light and dark.
    const sizes = [['mac', { width: 1440, height: 900 }], ['iphone', { width: 390, height: 844 }], ['4k', { width: 3840, height: 2160 }]];
    if (shots) fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
    for (const [label, viewport] of sizes) {
      for (const scheme of ['light', 'dark']) {
        const context = await browser.newContext({ viewport, colorScheme: scheme, deviceScaleFactor: shots ? 2 : 1 });
        await offline(context);
        const p = await context.newPage();
        await p.clock.setFixedTime(new Date('2026-12-05T10:30:00'));
        const errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
        await p.goto(base);
        await p.waitForSelector('#board [data-pin="today"]');
        await p.evaluate(() => fetch('tests/fixtures/demo-doc.json').then((r) => r.json()).then((d) => window.__atlas.store.replaceDoc(d, 'import')));
        await p.waitForTimeout(400);
        for (const name of PANELS) {
          await p.evaluate((h) => { location.hash = `#/${h}`; }, name);
          await p.waitForTimeout(name === 'calendar' || name === 'places' ? 900 : 250);
          if (name && !(await p.$('.panel'))) errors.push(`no panel for ${name}`);
          if (shots) await p.screenshot({ path: path.join(__dirname, 'shots', `${label}-${scheme}-${(name || 'board').replace('/', '-')}.png`), fullPage: !name && label !== 'iphone' });
        }
        // Quick add, palette, a note, Escape.
        await p.evaluate(() => { location.hash = '#/'; });
        await p.fill('[data-capture]', 'Call Tom tomorrow 18h');
        await p.press('[data-capture]', 'Enter');
        await p.waitForTimeout(200);
        const added = await p.evaluate(() => window.__atlas.store.list('reminders').some((r) => r.title === 'Call Tom'));
        if (!added) errors.push('quick add did not make the reminder');
        await p.keyboard.press('Escape');
        await p.click('#board', { position: { x: 5, y: 5 } });
        await p.keyboard.press('Meta+k');
        await p.waitForSelector('.pal');
        await p.keyboard.type('trip');
        await p.keyboard.press('Escape');
        if (label === 'mac') {
          // Claude: save a key, ask, the reminder is added, the answer shows, Undo takes it out.
          await p.evaluate(() => { location.hash = '#/claude'; });
          await p.fill('[name="claude-key"]', 'test-key-for-the-offline-check');
          await p.click('[data-act="claude-key-save"]');
          await p.fill('[data-claude-input]', 'Remind me to water the plants tomorrow');
          await p.press('[data-claude-input]', 'Enter');
          await p.waitForSelector('.claude-done', { timeout: 10000 }).catch(() => errors.push('Claude did not answer'));
          const ok = await p.evaluate(() => window.__atlas.store.list('reminders').some((r) => r.title === 'Water the plants' && r.due === '2026-12-06'));
          if (!ok) errors.push('Claude did not add the reminder');
          if (!(await p.textContent('.claude-log')).includes('Added Water the plants')) errors.push('Claude\'s answer is missing');
          if (shots) await p.screenshot({ path: path.join(__dirname, 'shots', `${label}-${scheme}-claude-chat.png`) });
          await p.click('[data-act="claude-undo"]');
          await p.waitForTimeout(200);
          if (await p.evaluate(() => window.__atlas.store.list('reminders').some((r) => r.title === 'Water the plants'))) errors.push('Undo left Claude\'s reminder');
          await p.evaluate(() => { localStorage.removeItem('atlas-claude'); localStorage.removeItem('atlas-claude-chat'); });
        }
        if (errors.length) { failed++; console.log(`✗ ${label} ${scheme}: ${[...new Set(errors)].join(' | ')}`); }
        else console.log(`✓ ${label} ${scheme}: board + ${PANELS.length - 1} panels, quick add, palette`);
        await context.close();
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
  process.exit(failed ? 1 : 0);
})();
