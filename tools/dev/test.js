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
const PANELS = ['', 'money', 'reminders', 'goals', 'projects', 'places', 'calendar', 'settings', 'settings/connections', 'settings/feed', 'settings/data', 'settings/calendars', 'settings/claude', 'settings/hybrid', 'news', 'journal', 'income', 'habits', 'focus', 'countdowns', 'learning', 'notes', 'wellness', 'review', 'exam', 'settings/backups', 'settings/apple-reminders', 'note/n1', 'note/missing', 'note/n1?solo=1', 'goal/g1', 'goal/g2', 'place/pl1', 'place/pl2', 'project/p1', 'wishlist', 'wishlist/w1'];
const shots = process.argv.includes('--shots');
const DEMO = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/sources.json'), 'utf8'));
const NEWS = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/news.json'), 'utf8'));
const WEATHER = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/weather.json'), 'utf8'));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

async function offline(context) {
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, async (route) => {
    const url = route.request().url();
    const cdn = /cdn\.jsdelivr\.net\/npm\/([^@/]+)@[^/]+\/(.+)$/.exec(url);
    if (cdn) {
      const file = path.join(ROOT, 'node_modules', cdn[1], cdn[2]);
      if (fs.existsSync(file)) return route.fulfill({ path: file, headers: { 'Content-Type': file.endsWith('.css') ? 'text/css' : 'text/javascript', 'Access-Control-Allow-Origin': '*' } });
      return route.fulfill({ status: 404, body: '' });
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
        await p.waitForSelector('#board [data-pin="river"]');
        await p.evaluate(() => fetch('tests/fixtures/demo-doc.json').then((r) => r.json()).then((d) => window.__atlas.store.replaceDoc(d, 'import')));
        await p.waitForTimeout(400);
        // 2.0: the four tabs, each with its cards, and Edit layout on and off.
        for (const tab of ['money', 'plans', 'life', 'today']) {
          await p.click(`[data-act="tab"][data-value="${tab}"]`);
          await p.waitForTimeout(250);
          if (!(await p.$$('#board [data-pin]')).length) errors.push(`no cards on the ${tab} tab`);
          if (shots && tab !== 'today') await p.screenshot({ path: path.join(__dirname, 'shots', `${label}-${scheme}-tab-${tab}.png`), fullPage: label !== 'iphone' });
        }
        await p.click('[data-act="layout-edit"]');
        await p.waitForSelector('.pin-edit');
        if (shots) await p.screenshot({ path: path.join(__dirname, 'shots', `${label}-${scheme}-edit.png`), fullPage: label !== 'iphone' });
        await p.click('.tabs-tools [data-act="layout-edit"]');
        for (const name of PANELS) {
          await p.evaluate((h) => { location.hash = `#/${h}`; }, name);
          await p.waitForTimeout(name === 'calendar' || name === 'places' ? 1500 : 250);
          if (name && !(await p.$('.panel'))) errors.push(`no panel for ${name}`);
          if (shots) await p.screenshot({ path: path.join(__dirname, 'shots', `${label}-${scheme}-${(name || 'board').replace(/[/?=]/g, '-')}.png`), fullPage: !name && label !== 'iphone' });
        }
        // 2.0: the note page writes with real boxes: Enter on a box line makes a new box.
        await p.evaluate(() => { location.hash = '#/note/n1'; });
        await p.waitForSelector('.nd-line');
        const lastBox = await p.$$('.nd-row:not(.nd-title) .nd-line');
        const mark = await p.evaluate(() => [...document.querySelectorAll('.nd-row')].at(-1).dataset.marker.replace(/^\[[xX]\]/, '[ ]'));
        if (lastBox.length && mark) {
          const before = await p.evaluate(() => window.__atlas.store.get('notes', 'n1').text);
          await lastBox[lastBox.length - 1].click(); await p.keyboard.press('End'); await p.keyboard.press('Enter'); await p.keyboard.type('new box');
          await p.waitForTimeout(900);
          const after = await p.evaluate(() => window.__atlas.store.get('notes', 'n1').text);
          if (!after.includes(`${mark}new box`)) errors.push(`note page: Enter did not continue the list (${JSON.stringify(after.slice(0, 80))})`);
          await p.evaluate((t) => window.__atlas.store.update('notes', 'n1', { text: t }), before);
        }
        // 2.0: Import from text: a preview first, then one Undo takes it all back.
        await p.evaluate(() => { location.hash = '#/wishlist'; });
        await p.click('[data-act="import-open"][data-kind="wishes"]');
        await p.fill('[data-import-text]', 'Lamp | 35 €\nTent for two | 289 €\n| no name');
        await p.waitForTimeout(600);
        const prev = await p.evaluate(() => [document.querySelectorAll('.imp-rows li').length, document.querySelectorAll('.imp-rows li.is-bad').length]);
        if (prev[0] !== 3 || prev[1] !== 1) errors.push(`import preview: ${prev}`);
        const n0 = await p.evaluate(() => window.__atlas.store.list('wishes').length);
        await p.click('[data-act="import-go"]');
        await p.waitForTimeout(200);
        const n1 = await p.evaluate(() => window.__atlas.store.list('wishes').length);
        if (n1 !== n0 + 1) errors.push(`import added ${n1 - n0} (the tent is already there, so 1)`);
        await p.locator('#toasts [data-act="toast-undo"]').last().click();
        await p.waitForTimeout(200);
        if ((await p.evaluate(() => window.__atlas.store.list('wishes').length)) !== n0) errors.push('import undo did not take it back');
        // Quick add, palette, a note, Escape.
        await p.evaluate(() => { location.hash = '#/'; });
        await p.fill('[data-capture]', 'Call Tom tomorrow 18h');
        await p.press('[data-capture]', 'Enter');
        await p.waitForTimeout(200);
        const added = await p.evaluate(() => window.__atlas.store.list('reminders').some((r) => r.title === 'Call Tom'));
        if (!added) errors.push('quick add did not make the reminder');
        await p.keyboard.press('Escape');
        await p.waitForFunction(() => getComputedStyle(document.querySelector('#board')).transform === 'none');
        await p.click('#board', { position: { x: 5, y: 5 } });
        // 2.0: ⌘K opens the one search (the top bar box, or the sheet when the box is hidden).
        await p.keyboard.press('Meta+k');
        await p.waitForFunction(() => document.activeElement?.matches('[data-capture]') || document.querySelector('.pal'));
        await p.keyboard.type('call tom');
        await p.waitForTimeout(150);
        const first = await p.evaluate(() => document.querySelector('#cap-pop .cap-opt.main, .pal li.on')?.textContent || '');
        if (!/Call Tom/i.test(first)) errors.push(`search: first result was "${first.trim().slice(0, 60)}"`);
        const before = await p.evaluate(() => window.__atlas.store.list('reminders').length);
        await p.keyboard.press('Enter');
        await p.waitForTimeout(300);
        if (!/#\/reminders\//.test(await p.evaluate(() => location.hash))) errors.push('search: Enter did not open the reminder');
        if ((await p.evaluate(() => window.__atlas.store.list('reminders').length)) !== before) errors.push('search: Enter added instead of opening');
        await p.keyboard.press('Escape');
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
