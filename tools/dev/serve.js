#!/usr/bin/env node
// Local static server: node tools/dev/serve.js [port] → http://127.0.0.1:8092/Atlas/
// Serves the repo under /Atlas/ like GitHub Pages does, so relative paths are tested for real.
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const PORT = Number(process.argv[2]) || 8092;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.pdf': 'application/pdf',
};

function serve(req, res) {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(302, { Location: '/Atlas/' }); return res.end(); }
  if (!url.pathname.startsWith('/Atlas/')) { res.writeHead(404); return res.end('Not found'); }
  let file = path.join(ROOT, decodeURIComponent(url.pathname.slice('/Atlas'.length)));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  if (file.endsWith(path.sep)) file = path.join(file, 'index.html');
  fs.readFile(file, (err, body) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  });
}

if (require.main === module) {
  http.createServer(serve).listen(PORT, '127.0.0.1', () => console.log(`Atlas on http://127.0.0.1:${PORT}/Atlas/`));
}
module.exports = { serve };
