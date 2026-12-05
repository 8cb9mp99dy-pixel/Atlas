# Atlas — notes for Claude

Atlas is my personal life dashboard: one minimal, clickable, bento-grid web app with money, reminders, goals, projects, places to visit and when I could go, plus live summaries from my other apps (Trackr, Racine, Hybrid). One user (me), EUR, weeks start Monday, dates dd/mm/yyyy, 24 h. Interface in **English**. Live at `https://8cb9mp99dy-pixel.github.io/Atlas/` (GitHub Pages serves `main`, root folder). The full brief is `docs/brief.md`.

## Non-negotiable rules

1. **Stack: plain HTML/CSS/JavaScript, no framework, no build step.** Native ES modules + an import map in `index.html`. Third-party libraries from jsDelivr with **pinned versions** (the import map is the one place they are listed). Small modules: `js/modules/*.js`, `js/sources/*.js`, `css/*.css`. No 3000-line file.
2. **Secrets never reach the browser.** The browser only holds a publishable (anon) key. Trackr/Racine secrets live only as Edge Function secrets, set by me in the Supabase dashboard. Never read, print or commit a secret: run `bash tools/dev/secret-check.sh` before every commit.
3. **RLS on every Atlas table**, one ownership policy per operation.
4. **Soft delete only** (`deleted_at`), with an Undo toast; Settings → Trash restores or purges.
5. **Optimistic UI**: the screen changes at once, the write goes to a local cache + outbox, then syncs. Conflicts: last write wins on `updated_at`.
6. **Everything is clickable and editable.** Every card opens a detail view, every value I see can be edited in place, no dead ends, no "coming soon" in a finished phase.
7. **No new dependency without asking.** Pre-approved: `@supabase/supabase-js` 2, `gridstack`, `fullcalendar` 7 (stable), `leaflet` (+ OSM / CARTO tiles with attribution, Nominatim ≤ 1 request/s, cached), `chart.js`, `browser-image-compression`, `idb-keyval`, Lucide icons (SVG sprite `assets/icons.svg`, built by `tools/dev/build-icons.js`).
8. **Accessibility**: keyboard reachable, visible focus, AA contrast, touch targets ≥ 44 px, inputs ≥ 16 px (no iOS zoom), `prefers-reduced-motion` respected (every animation has a still version).
9. **Tests**: `tests/index.html` runs unit tests in the browser for pure logic (date maths, free-slot finder, money aggregation, .ics, sync merge). `node tools/dev/test.js` runs them headless plus every page at computer and phone size, light and dark, and fails on any console error. They must pass before a phase ends.
10. **Never modify Trackr, Racine or Hybrid** — not their code, not their tables, not their RPCs. Atlas only reads them, server-side. If an RPC is missing something, tell me and propose the change.
11. **Hide amounts**: an eye button hides every amount (pages, charts, tooltips, exports). Format money through one function that applies it.
12. **Work in phases** (`docs/brief.md` §7). One branch per phase (`phase-N`), one commit at the end of it. After each phase: stop, tell me exactly what to test, wait for my OK in the chat, then merge into `main` yourself and check the live site serves it. Never force-push.

## Decisions (my answers, 5 Dec 2026)

- Repo **public** (free GitHub Pages). Nothing private in it: no real data, no secrets, no personal details (job, school, project IDs).
- Supabase: **Atlas's tables live in the existing Trackr project** (`atlas_*` tables, eu-north-1), not a new project. Never touch the `trackr_*` / `racine_*` tables. Project URL and key are one config change (`js/modules/config.js`).
- Claude creates tables and functions through the Supabase connector — **for `atlas_*` objects only**.
- Login: **no magic link** (how to sign in is still open, see below).
- Function secrets: I set them myself in the dashboard (Edge Functions → Secrets).
- Hybrid lives only on my Mac for now; I'll put it on GitHub. Until its data is reachable, its tile says "not connected" with a link.
- Racine follow-ups: each contact's own rhythm (`frequency_days`), 6 weeks when it has none. Show contact photos.
- Spent this month = Trackr Budget's **Out** for the month. Net worth = Trackr's **financial** net worth (without things owned; the loan is always out). Pockets: every open pocket.
- Earned: **received from Trackr**; Atlas only keeps **expected** income (invoices not paid yet, payslips to come).
- Look: decided on the Phase 3 mocks (bento from the brief, or Trackr's ink). Theme follows the system by default. System font (`-apple-system`). Logo: my light bulb (white line on brick red `#BD3F28`), in `assets/icons/` and beside "Atlas" in the side bar. Don't change it.
- Home tiles: all of the brief's except **Savings pockets**.
- Blocked periods: prefill my university exam weeks for 2026-27 (programme given in the chat, kept out of this public repo).
- No push notifications in v1. Reviews and OKs in the chat.

## Layout

- `index.html` — theme set before the first frame, import map, CSS, `js/main.js`.
- `js/main.js` — boot: theme, events, router.
- `js/modules/router.js` — hash routes `#/`, `#/money`, … (`parseHash`, `buildHash`, pure).
- `js/modules/theme.js` — `system | light | dark` (`resolveTheme` pure), `data-theme` on `<html>`.
- `js/modules/dom.js` — `html` tagged template (escapes every value; `raw()` only for trusted static markup), `icon(name)`.
- `js/modules/shell.js` — side bar (computer), icon bar (iPad portrait), tab bar Home · Calendar · + · Places · More (phone), sheets.
- `js/modules/pages.js` — each page's render function.
- `css/tokens.css` (all colours, sizes, durations), `css/base.css`, `css/shell.css`.
- `supabase/migrations/` — SQL, numbered. `supabase/functions/` — Edge Functions.
- `tools/dev/serve.js` — `node tools/dev/serve.js` → http://127.0.0.1:8092/Atlas/ (served under `/Atlas/` like Pages: every path stays relative).
- `answers/` — my filled-in question PDFs.

## How to test

```
node tools/dev/test.js           # unit tests + every page, computer and phone, light and dark
node tools/dev/test.js --shots   # also screenshots in tools/dev/shots/
open http://127.0.0.1:8092/Atlas/tests/   # the same unit tests in a browser
```
