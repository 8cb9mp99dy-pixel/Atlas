# Atlas — notes for Claude

Atlas is my personal life dashboard as **one page: a board of rounded cards** you move and resize (notes, money, a photo card) with money, reminders, the week, goals, projects, places to visit and when I could go, plus summaries from my other apps (Trackr, Racine, Hybrid). Mainly used on a **Mac** (works on iPhone/iPad: pins stack in one column). One user (me), EUR, weeks start Monday, dates dd/mm/yyyy, 24 h. Interface in **English**. Live at `https://8cb9mp99dy-pixel.github.io/Atlas/` (GitHub Pages serves `main`, root folder). The original brief is `docs/brief.md` (the board replaced its bento grid and pages, 5 Dec 2026).

## Non-negotiable rules

1. **Plain HTML/CSS/JavaScript, no framework, no build step.** Native ES modules. Libraries from jsDelivr with **pinned versions**, loaded only when needed (`js/modules/config.js` → `LIBS`): Leaflet 1.9.4. (FullCalendar was dropped on 6 Dec 2026: the calendar draws itself.) `package.json` is dev-only (tests).
2. **Secrets never reach the browser.** The browser holds the publishable key and its own Atlas secret. Trackr/Racine secrets live only as Edge Function secrets (`TRACKR_SECRET`, `RACINE_SECRET`), set by me in the Supabase dashboard. Never read, print or commit a secret: run `bash tools/dev/secret-check.sh` before every commit.
3. **No login** (my choice). The first device makes a 32-byte secret (localStorage `atlas-secret`); another device joins with the pairing link `#pair=…` (Settings → Devices). The cloud row id is `sha256(secret)`. Atlas tables: RLS on, no policies, no grants to anon; everything goes through `security definer` functions that take the secret (`supabase/migrations/001_atlas.sql`).
4. **Soft delete only** (`deletedAt`) with an Undo toast; Settings → Data & Trash restores or deletes for good (a tombstone in `doc.purged`).
5. **Optimistic**: every change is saved on the device at once (`store.js`) and sent a moment later (`sync.js`). Merge: per record, newest `updatedAt` wins; `settings` and `layout` win as a whole.
6. **Everything is clickable and editable** in place (`data-edit="coll:id:key"`), no dead ends.
7. **No new dependency without asking.**
8. **Accessibility**: keyboard reachable (pins move with arrows on their grip, Shift + arrows resize), visible focus, AA contrast, inputs ≥ 16 px, `prefers-reduced-motion` (every animation has a still version).
9. **Tests must pass**: `npm test` = `node tools/dev/test.js` (browser unit tests, then the board and every panel at Mac and iPhone size, light and dark, no console error; everything offline: CDN from `node_modules`, Supabase answered with `tests/fixtures/sources.json`) + `node --test tests/sql/*.test.js` (SQL in PGlite, the functions' summaries, the ics copy).
10. **Never modify Trackr, Racine or Hybrid** — not their code, tables or RPCs. Atlas only reads them, server-side (`get_trackr_data`, `get_racine_data`, `get_racine_photos`). The Supabase connector is for `atlas_*` objects only.
11. **Hide amounts**: the eye hides every amount. Format money with `fmtMoney()` (`money.js`).
12. **Repo is public**: no real data (fixtures are invented), no secrets, no personal details (job, school, project names).
13. Push to `main` once tests and the secret check pass. Never force-push. Bump `VERSION` (`js/modules/version.js`) and `CACHE` in `sw.js` together when app files change.

## Decisions (my answers, 5 Dec 2026)

- Atlas tables live in the Trackr Supabase project (`atlas_data`, `atlas_images`).
- Hybrid lives on my Mac: its pin says "not connected" until it syncs to the cloud (then: one adapter in `atlas-sources`).
- Racine follow-ups: each contact's rhythm (`frequency_days`, else circle/energy defaults), 6 weeks otherwise; dormant imports out; photos shown.
- Spent = Trackr Budget **Out** for the month; Earned = Trackr **income**; Atlas keeps only **expected** income. Net worth = Trackr **financial** net worth (history `netWorth` minus `b:` things owned; the loan is never in it). Goals can follow any open Trackr pocket.
- **Look (5 Dec 2026, the user's choice: "no cardboard")**: clean black and white. Grey ground, white rounded cards ("bubbles", radius 22 px), pill buttons and tabs, one Lucide line icon per card title, very few emojis. Dark is the same inverted. Colour only for gains/losses and the logo. No cork, tape, tilt, post-it tints or handwriting font: don't bring them back. Notes are light or dark cards. Places use greys (lighter = further away, black = visited). Theme follows the system; system font. Logo: the white light bulb on brick red `#BD3F28` (`assets/icons/`), don't change it.
- **News** (`js/modules/news.js`, `js/views/news.js`, route `#/news`, card on the board, `g n`): BBC feeds (World, Europe, Business, Tech) through rss2json.com (only the feed address is sent), kept 30 min in localStorage `atlas-news`. Pure `newsParse` / `newsMerge` tested in `tests/sql/news.test.js`.
- **More cards (5 Dec 2026)**: Weather (Open-Meteo, place searched with Nominatim or "Use my location", `settings.weatherPlace`, cache `atlas-weather` 30 min, `js/modules/weather.js`), Habits (`doc.habits`, `done` map by day, streaks in pure `js/modules/habits.js`), Focus timer (25 / 50 / break 5, device only `atlas-focus`), Countdowns (`doc.countdowns` + blocked periods). All in `js/pins/more.js`. Every row opens its page.
- **Big screens**: CSS sizes are in rem; `main.js` `screenScale` sets the root size to `fontSize × min(2.4, width / 1680)` above 1680 px (Settings → Look → Big screens: grow / off). Board rows follow (`rowPx()`). Tested at 3840 × 2160.
- **Apple Calendar in** (read-only): Apple has no API for web apps, so each calendar is shared as a public link (`webcal://…icloud.com/published/…`; Google / Outlook secret iCal links work too). Settings → Apple Calendar keeps `settings.calendars` (`{ id, name, url, off }`, synced); the `calendars` adapter of `atlas-sources` reads them server-side (only iCloud / Google / Outlook hosts, `calendarUrl`; 12 s, 5 MB; today −14 to +180 days) with pure `js/modules/icsread.js` (copy in the function, `tests/sql/icsread.test.js`). Events reach `ctx.ext` → `datedItems` as `kind 'linked'` (grey, read-only). **Apple Reminders cannot be read** (no link, no API); Atlas's own reminders go to Apple Calendar through the feed.
- **Claude** (`js/views/claude.js`, pure `js/modules/claude.js`, route `#/claude`, top-bar sparkles, `g a`, ⌘K → Ask Claude): the official SDK `assets/vendor/anthropic-sdk.min.js` (copied from Trackr, loaded on first ask), model `claude-opus-5-5`, adaptive thinking, streaming, server-side fallback beta, manual tool loop (≤ 8 steps). Tools: add_reminder, complete_reminder, add_event, add_note, add_goal, add_habit, add_countdown, search_atlas, inputs checked by `checkToolInput`; each answer lists what it added with Undo. The user's own API key in localStorage `atlas-claude` and the chat in `atlas-claude-chat` (device only, never synced or backed up). System prompt = `SYSTEM_PROMPT` + `boardContext` (no money figures while the eye hides amounts). `tools/dev/test.js` answers it with a recorded stream.
- Exam and resit weeks 2026-27 are seeded as blocked periods (`seed.js`, fixed ids; labels without the school's name).
- No push notifications. Reviews and OKs in the chat.
- **1.3 (6 Dec 2026, the user's asks)**: the calendar (`views/calendar.js`) is drawn by Atlas, no library: Month (rounded day cells, today = ink circle, multi-day as ink bars, Apple Calendar outlined grey), Week (7 columns), Agenda (default on a phone); click a day → side panel with its items and a quick add ("18:00 Dinner"); drag an event onto a day to move it (Undo). Goals and Next trips are **carousels** you swipe (`carousel()` in `ui.js`, scroll-snap, arrows on hover) with big photos; trips = `upcomingTrips` (trip events, then booked/planned places without dates, then 3 wishlist places). Notes are **one wall** (pin `notes`, light/dark cards, pictures per note via `images` with `entity: 'note'`), no longer one pin per note. News: Top stories, Europe, World from BBC, The Guardian and DW; the card shows the lead story with its text then the next ones (`newsTop`: each feed's own order first, sources take turns, the same story once). Map tiles: OpenStreetMap in greys by CSS (CARTO now needs a key). Settings → Devices shows a **board code** and can join a board from a pasted link: Safari, a Dock app and a home-screen icon each have their own storage, so each starts its own board until paired (the user had two on 6 Dec; merged by hand in SQL, backup table `atlas_backup_20261206`).
- **Racine's "Open in web app" banner on Atlas**: Racine has no manifest, so its Dock web app claims the whole `8cb9mp99dy-pixel.github.io` host. Only Racine can fix it (a manifest with `scope: /Racine/`); Atlas must not change Racine.

## Layout

- `index.html` — theme before the first frame, `#topbar`, `#board`, `#panel-root`, `#palette-root`, `#modal-root`, `#toasts`.
- `js/main.js` — everything wired: redraw (`render`: top bar, pins diffed one by one, panel; keeps the field you type in, its cursor and scroll; waits for a click in progress), routes, actions (`data-act` → `ui.js` `actions`), forms (`data-form`), drag to reorder (`data-sortable`) and kanban, keyboard (⌘K or /, n, Shift N, g + h/m/r/o/p/l/c/s/n/a, Esc), sources refresh, service worker.
- `js/modules/board.js` — 24-column grid, 20 px rows, `DEFAULT_LAYOUT`, `pinFrame`, drag/resize/keyboard. Positions in `doc.layout.pins`, hidden pins in `doc.layout.hidden`.
- `js/pins/pins.js` — every pin (`today`, `money`, `networth`, `reminders`, `week`, `tofinish`, `goals`, `trips`, `map`, `people`, `training`) and notes (`notePin`).
- `js/views/*.js` — panels that slide over the board: money, reminders, goals/goal, projects/project (kanban), places/place ("When could I go?"), calendar (FullCalendar), settings, palette (⌘K).
- `js/modules/` — `store` (document), `sync`, `merge`, `sources` (asks `atlas-sources`), `images` (WebP in `atlas_images`), `map` (Leaflet, Nominatim ≤ 1/s), `select` (pure queries), `dates` (incl. `parseCapture` FR/EN), `money`, `freewindows`, `ics`, `seed`, `ui`, `dom`, `router`, `theme`.
- `supabase/migrations/001_atlas.sql` — applied as `atlas_001`. `supabase/functions/atlas-sources` (summaries in `summaries.js`, pure), `supabase/functions/atlas-ics` (feed; its `ics.js` is a copy: `node tools/dev/copy-shared.js`). Both deployed with JWT check off; the secret/token is the key.
- `sw.js` — offline (network first), "new version" toast.

## How to test

```
npm ci
node tools/dev/serve.js          # http://127.0.0.1:8092/Atlas/ (served under /Atlas/ like Pages)
npm test
node tools/dev/test.js --shots   # screenshots in tools/dev/shots/
```
