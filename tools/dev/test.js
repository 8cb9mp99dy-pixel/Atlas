#!/usr/bin/env node
// Runs tests/index.html in headless Chromium and the app's pages at computer and phone sizes.
// node tools/dev/test.js            → tests + a smoke check of every page (no console errors)
// node tools/dev/test.js --shots    → also saves screenshots to tools/dev/shots/
const http = require('http');
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { serve } = require('./serve.js');

const PAGES = ['', 'money', 'reminders', 'goals', 'projects', 'places', 'calendar', 'settings'];
const shots = process.argv.includes('--shots');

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
    for (const r of results) {
      console.log(`${r.ok ? '✓' : '✗'} ${r.name}${r.ok ? '' : `\n    ${r.error}`}`);
      if (!r.ok) failed++;
    }
    console.log(`${results.length - failed}/${results.length} unit tests passed`);

    // 2. Every page opens without an error, at computer and phone size, light and dark.
    const sizes = [['desktop', { width: 1280, height: 800 }], ['iphone', { width: 375, height: 667 }]];
    if (shots) fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
    for (const [label, viewport] of sizes) {
      for (const scheme of ['light', 'dark']) {
        const ctx = await browser.newContext({ viewport, colorScheme: scheme });
        const p = await ctx.newPage();
        const errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
        p.on('requestfailed', (r) => errors.push(`failed: ${r.url()}`));
        for (const name of PAGES) {
          await p.goto(`${base}#/${name}`);
          await p.waitForSelector('#main h1');
          if (shots) await p.screenshot({ path: path.join(__dirname, 'shots', `${label}-${scheme}-${name || 'home'}.png`) });
        }
        if (errors.length) { failed++; console.log(`✗ ${label} ${scheme}: ${errors.join(' | ')}`); }
        else console.log(`✓ ${label} ${scheme}: ${PAGES.length} pages, no errors`);
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
  process.exit(failed ? 1 : 0);
})();
