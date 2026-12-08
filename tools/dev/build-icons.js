#!/usr/bin/env node
// Builds assets/icons.svg, a sprite of the Lucide icons Atlas uses (ISC licence).
// Usage: node tools/dev/build-icons.js <path to lucide-static/icons>
// Get the icons with: npm pack lucide-static@1.88.0 && tar xzf lucide-static-1.88.0.tgz
const fs = require('fs');
const path = require('path');

const ICONS = [
  'house', 'calendar', 'plus', 'map-pin', 'ellipsis', 'wallet', 'bell', 'target',
  'folder-kanban', 'settings', 'sun', 'moon', 'monitor', 'x', 'chevron-left',
  'chevron-right', 'search', 'check', 'eye', 'eye-off', 'refresh-cw', 'trash-2',
  'undo-2', 'cloud', 'cloud-off', 'circle-alert', 'users', 'activity', 'map',
  'image', 'link', 'pencil', 'copy', 'download', 'upload', 'grip-vertical', 'clock',
  'newspaper', 'external-link', 'sticky-note', 'trending-up', 'plane', 'cake', 'dumbbell',
  'list-checks', 'globe', 'landmark', 'cpu', 'cloud-sun', 'cloud-rain', 'cloud-snow', 'cloud-lightning',
  'cloud-fog', 'cloud-drizzle', 'wind', 'droplets', 'timer', 'play', 'pause', 'square', 'flame', 'hourglass',
  'sparkles', 'send', 'key-round', 'rotate-ccw', 'locate', 'arrow-up', 'circle-check', 'calendar-sync',
  'graduation-cap', 'book-open', 'smile', 'frown', 'meh', 'laugh', 'annoyed', 'notebook-pen', 'mountain', 'route', 'zap',
  'coins', 'footprints', 'plug', 'bot', 'command', 'arrow-right', 'corner-down-left', 'map-pinned', 'trophy',
  'laptop', 'video', 'camera', 'chart-pie', 'briefcase', 'building-2', 'receipt', 'file-text', 'printer', 'award', 'store', 'banknote', 'chevron-up', 'chevron-down', 'circle-play', 'film', 'pipette', 'palette',
  'arrow-left', 'smile-plus', 'droplet', 'bed', 'quote', 'calendar-days', 'repeat', 'flag', 'star', 'list', 'calendar-range', 'heart', 'notebook', 'calendar-check', 'layout-grid',
];

const dir = process.argv[2];
if (!dir) { console.error('Give the lucide-static/icons folder.'); process.exit(1); }
const symbols = ICONS.map((name) => {
  const svg = fs.readFileSync(path.join(dir, `${name}.svg`), 'utf8');
  const inner = svg.replace(/<!--[\s\S]*?-->/g, '').replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').trim();
  return `<symbol id="i-${name}" viewBox="0 0 24 24">${inner.replace(/\s*\n\s*/g, '')}</symbol>`;
});
const out = `<svg xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><!-- Lucide icons, ISC licence, lucide.dev -->\n${symbols.join('\n')}\n</svg>\n`;
fs.writeFileSync(path.join(__dirname, '..', '..', 'assets', 'icons.svg'), out);
console.log(`assets/icons.svg: ${ICONS.length} icons`);
