# Claude Code prompt — Atlas (personal life dashboard)

The original brief (personal details removed).

---

You are building **Atlas**, my personal life dashboard: one clickable, minimal, bento-grid web app that gives me a total overview of my life — money, reminders, goals, projects, places I want to visit and when I could go — and that pulls live data from my other apps (Trackr, Racine, Hybrid). It must be fully working, interactive end to end, polished, and synced across my MacBook, iPhone 11 and iPad.

Before writing any code: read this whole prompt, then ask me (one batch) about anything ambiguous. Then work phase by phase. **After each phase: stop, tell me exactly what to test, and wait for my OK.** One git branch per phase, one commit at the end of each phase.

## 0. Context about me and my existing apps

- GitHub user: `8cb9mp99dy-pixel`. Atlas = new repo `Atlas`, deployed on GitHub Pages at `https://8cb9mp99dy-pixel.github.io/Atlas/`.
- **Trackr** (personal finance, budget, investments, net worth, savings pockets): plain HTML/CSS/JS on GitHub Pages, local folder `~/Desktop/Claude Code/Trackr`. Data lives in its Supabase project as one JSON blob in table `trackr_data(id text = SHA-256 of my secret, data jsonb, updated_at)`, read/written through SECURITY DEFINER RPCs `get_trackr_data` / `set_trackr_data`. Other tables there: `trackr_inbox`, `trackr_inbox_keys`, `trackr_inbox_context`, `trackr_backups`, `trackr_images`.
- **Racine** (contacts / networking): same architecture as Trackr; its blob is in table `racine_data` and photos in `racine_photos`, **in the same Supabase project as Trackr**.
- **Hybrid** (my training app: Today/Plan/Log/Trends, Ironman plan, Garmin/Strava, Google Calendar sync): check its repo/folder in `~/Desktop/Claude Code/` to find where its data lives before writing its adapter. If its data is not reachable server-side, the Hybrid card shows a clean "not connected" state with a link to open Hybrid.
- **OneLife** (tasks + habits) stays separate and is NOT connected in v1.
- Currency EUR. Weeks start Monday. European date format (dd/mm/yyyy, 24h).
- **Never modify Trackr, Racine or Hybrid code or their tables.** Atlas only reads them. If an existing RPC is missing something, tell me and propose the change; don't apply it.

## 1. Non-negotiable rules (put these at the top of CLAUDE.md)

1. **Stack: plain HTML/CSS/JavaScript, no framework, no build step.** Native ES modules + an import map. Third-party libraries loaded from jsDelivr with **pinned versions**. Files split into small modules (`/js/modules/*.js`, `/js/sources/*.js`, `/css/*.css`). No single 3000-line file.
2. **Secrets never reach the browser.** The browser only holds Atlas's publishable (anon) key. Trackr/Racine secrets live only as Edge Function secrets.
3. **RLS on every Atlas table**, one ownership policy per operation (`auth.uid() = user_id`).
4. **Soft delete only** (`deleted_at`), with an Undo toast; a Trash view in Settings can restore or purge.
5. **Optimistic UI**: every action updates the screen instantly, writes to a local cache + outbox, then syncs. Conflict rule: last-write-wins on `updated_at`.
6. **Everything is clickable and editable**: every card opens a detail view; every value I see can be edited in place; nothing is a dead end or placeholder. No "coming soon" buttons.
7. No new dependency without asking me first (the ones listed in §4 are pre-approved).
8. Accessibility: keyboard reachable, visible focus, contrast AA, touch targets ≥ 44 px, `prefers-reduced-motion` respected.
9. Write a short test page (`/tests/index.html`) running unit tests in the browser for pure logic (date maths, free-slot finder, money aggregation, .ics generation, sync merge). Tests must pass before each phase ends.

## 2. Architecture

### 2.1 Supabase
- **Create a new Supabase project "Atlas"** (region eu-central-1 Frankfurt or eu-north-1 Stockholm). Atlas's own data lives there.
  ⚠️ The Supabase free plan allows only **2 active projects per owner** (Trackr is already one). Before creating it, confirm with me; the alternative is to put `atlas_*` tables inside the existing Trackr project. Design the code so the project URL/key are a single config change.
- **Auth: Supabase magic-link email login** (ask me which email to use). Session persists on each device. Configure the redirect URL for the GitHub Pages domain and localhost.
- **Realtime**: subscribe to `postgres_changes` on Atlas tables (filtered on `user_id`) so a change on the iPhone appears on the Mac within seconds. Add tables to the `supabase_realtime` publication. Also refetch on `visibilitychange`/focus and on reconnect.
- **Storage**: private bucket `atlas-images`, path `{user_id}/{entity}/{uuid}.webp`, storage RLS limited to the user's folder, 5 MB limit, image MIME types only. Compress client-side before upload with `browser-image-compression` (max 1600 px, WebP, ~0.8 quality) and also generate a 400 px thumbnail. Display via signed URLs, cached in memory. (Supabase image transformations are Pro-only, so don't rely on them.)

### 2.2 Connecting the other apps — "source adapters"
- One Edge Function in the Atlas project: **`sources`**. It verifies the caller's Atlas JWT (reject anyone else), then fetches from the other apps **server-side** using function secrets (`TRACKR_SUPABASE_URL`, `TRACKR_ANON_KEY`, `TRACKR_SECRET`, `RACINE_SECRET`, …) by calling the existing RPCs (`get_trackr_data`, and the Racine equivalent — inspect the Trackr/Racine code to find the exact RPC names and payload shapes).
- It returns **small, normalised summaries**, never the raw blobs:
  - `trackr`: `{ month: { spent, byCategory[], vsLastMonth }, netWorth, netWorthTrend[12], pockets[{name, saved, target, colour}], lastSync }`
  - `racine`: `{ followUps[{name, lastContact, daysSince, photoUrl?}], birthdays[{name, date}] }` (follow-up threshold configurable in Settings, default 6 weeks)
  - `hybrid`: `{ week: { planned, done, km, hours }, nextSession, lastActivity }` or `{ connected:false }`
- Each adapter lives in its own file (`/supabase/functions/sources/adapters/trackr.ts`, etc.) with a common interface, so adding a new app later = one new file + one line in a registry.
- Results are cached in table `atlas_source_snapshots(source, payload, fetched_at)` so the dashboard opens instantly (and offline) with the last known data, then refreshes. Each card shows a discreet "updated 3 min ago" and a refresh button; errors show a clear, human message + retry, never a blank card.
- Settings → Connections: status per source (connected / error / not configured), "Test connection" button, last successful sync time, and a deep link "Open Trackr / Racine / Hybrid".

### 2.3 Calendar export
- Edge Function **`ics`** returns an RFC 5545 feed (`text/calendar; charset=utf-8`) of Atlas events, trips, deadlines and reminders, reached via a secret per-user token URL: `.../functions/v1/ics?token=…` (`verify_jwt = false`, token checked against `atlas_settings.ics_token`). Stable UIDs derived from row ids, proper line folding and escaping, `SEQUENCE` bumped on edits, cancelled/deleted items emitted as `STATUS:CANCELLED`, `Cache-Control: max-age=900`.
- Settings shows the `webcal://` link with "Copy" and "Regenerate token", plus step-by-step text for subscribing in Apple Calendar on Mac and iPhone. Single events also get "Download .ics".

### 2.4 Front end
- PWA: `manifest.webmanifest` (name Atlas, standalone, icons incl. Apple touch icon), service worker caching the app shell (network-first for data, cache-first for static files), "new version available — reload" toast.
- Local cache: IndexedDB (via tiny wrapper or `idb-keyval`) for tables + outbox; works offline, flushes the outbox on reconnect; global sync badge (Synced / Syncing / Offline / Error) with tap → details.
- Router: hash-based (`#/`, `#/money`, `#/reminders`, `#/goals`, `#/projects`, `#/places`, `#/calendar`, `#/settings`), back button works, deep links work.

## 3. Data model (Atlas project)

All tables: `id uuid pk default gen_random_uuid()`, `user_id uuid not null default auth.uid()`, `created_at`, `updated_at` (trigger), `deleted_at`. Index on `(user_id, updated_at)`.

- `atlas_settings` (one row per user): theme (`system|light|dark`), accent colour, density, currency, follow-up threshold, refresh interval, `layout jsonb` (grid positions per breakpoint), `hidden_widgets`, `ics_token`.
- `atlas_reminders`: title, notes, due_at (nullable), all_day, priority (low/normal/high), status (open/done), recurrence (none/daily/weekly/monthly/yearly + interval), `project_id?`, `goal_id?`, tags[], completed_at.
- `atlas_goals`: title, why, area (money/sport/study/career/travel/personal/custom), cover_image, target_date, progress_mode (`manual %` | `milestones` | `numeric` with current/target/unit | `linked` to a Trackr pocket), status (active/paused/done/dropped), pinned.
- `atlas_milestones`: goal_id, title, due_at, done, sort_order.
- `atlas_projects`: title, description, cover_image, colour, deadline, links[] (url + label), `goal_id?`, status.
- `atlas_project_items`: project_id, title, column (idea / doing / blocked / done), sort_order, due_at (kanban cards; converting a card into a reminder is one click).
- `atlas_places`: name, country, city, lat, lng, cover_image, status (wishlist / planned / booked / visited), best_months int[], ideal_length_days, est_budget, priority, notes, links[], visited_on, rating.
- `atlas_events`: title, start, end, all_day, kind (trip / deadline / exam / work / personal / custom), colour, `place_id?`, `goal_id?`, `project_id?`, notes.
- `atlas_blocked_periods`: label (e.g. "Exam prep P2"), start, end — no trips suggested in these.
- `atlas_income`: date, source (free text), description, amount, kind (payslip / invoice / other), status (expected / received), invoice_number?, attachment image?
- `atlas_images`: entity, entity_id, path, thumb_path, width, height, caption, sort_order (galleries for goals, projects, places).
- `atlas_source_snapshots`: source, payload jsonb, fetched_at, error.

Write all of this as SQL migrations in `/supabase/migrations`, including RLS, storage policies, triggers and the realtime publication.

## 4. Pre-approved libraries (pin versions, load from jsDelivr)

- `@supabase/supabase-js` v2 (ESM)
- `gridstack` (bento grid: drag, resize, responsive columns, touch support) — layout saved to `atlas_settings.layout`
- `fullcalendar` v7 vanilla JS (month, week, list, multi-month year views; drag/resize events; date selection)
- `leaflet` + OpenStreetMap or CARTO light/dark tiles (with attribution) for the places map; geocoding through Nominatim, max 1 request/second, debounced, results cached
- `chart.js` (small line/bar/donut charts, themed with CSS variables)
- `browser-image-compression`
- `idb-keyval` (optional)
- Icons: Lucide (SVG sprite, no icon font)

## 5. Screens and features

### 5.1 Home — the overview (bento grid)
Draggable/resizable tiles (gridstack), "Edit layout" toggle, "Reset layout", hide/show tiles. 12 columns desktop, 6 iPad, 2 iPhone (iPhone: tiles stack, reorder by drag handle). Default tiles:
1. **Today** — date, greeting, counts: reminders due today / overdue, next event.
2. **This month: earned vs spent** — big numbers, net result, savings rate, mini bar chart of the last 6 months; earned from `atlas_income` (received), spent from Trackr. Tap → Money.
3. **Net worth** (Trackr) — value + 12-month sparkline.
4. **Savings pockets** (Trackr) — progress bars.
5. **Reminders** — next 5, tick to complete (strike-through animation + undo), quick add.
6. **To finish** — open projects sorted by deadline/staleness, progress ring.
7. **Goals** — pinned goals with cover image and progress.
8. **Next trips / places** — next planned trip countdown + a random wishlist place with photo.
9. **Mini calendar** — this week with event dots.
10. **People to follow up** (Racine).
11. **Training this week** (Hybrid).
12. **Quick capture** — one field: type text, choose type (reminder / goal / project / place / income / event) with chips; natural date parsing in FR/EN ("demain 18h", "next friday", "le 12/01").
Global: `⌘K` / `/` command palette to search everything and jump/create; `n` new reminder; `g h`, `g m`, `g c`… navigation shortcuts.

### 5.2 Money
- Month selector. Earned (income list, add/edit/duplicate, mark received), spent (Trackr summary by category, read-only with "Open in Trackr"), net, savings rate, comparison with previous month and 12-month chart.
- "Expected income" view: unpaid invoices / upcoming payslips with total.
- Clear labels that spending comes from Trackr and income from Atlas.

### 5.3 Reminders & to-finish
- Views: Today, Upcoming, Overdue, No date, Done; filter by tag/project/goal. Inline edit, drag to reorder, swipe on touch (complete / snooze 1 day / delete). Recurrence creates the next occurrence on completion.
- In-app reminders only (no push in v1): badge counts in the nav and an "Overdue" banner on Home. Dated reminders also appear in the calendar and the .ics feed.

### 5.4 Goals
- Grid of goal cards with cover images (upload, set focal point, change, remove). Detail page: why, milestones checklist, progress (by mode), linked reminders/projects/events, image gallery, notes. Completed goals archive with completion date. Option to link a goal to a Trackr pocket so progress updates automatically.

### 5.5 Projects
- List + kanban board per project (drag cards across idea/doing/blocked/done), cover image, deadline, links, progress %. "Stale" flag if untouched for 14 days (shown in the "To finish" tile).

### 5.6 Places to visit
- Split view: map (markers coloured by status) + gallery cards with photos. Add a place by searching a name (Nominatim) or tapping the map. Filters: status, month, budget, length.
- **"When could I go?"**: on a place, pick trip length (default its ideal length) and a horizon (next 3/6/12 months); Atlas computes free windows that avoid existing events and blocked periods (exam weeks), prefer the place's best months, and lists them ranked. One click on a window creates a `trip` event linked to the place and sets its status to `planned`.
- Visited places: date, rating, photos → "Visited" map layer.

### 5.7 Calendar
- FullCalendar with month / week / list / year views, showing `atlas_events` + dated reminders + milestone/project deadlines + trips + blocked periods (background shading). Drag to move/resize, click an empty slot to create, click an event to edit in a side sheet. Colour per kind (editable in Settings).

### 5.8 Settings
Appearance (theme, accent colour picker, density, font size), layout (reset/hide tiles), connections (§2.2), calendar feed (§2.3), blocked periods, event colours, follow-up threshold, currency/date format, data (export everything as JSON, import JSON, Trash with restore/purge), account (email, sign out, sign out of all devices), about (version, last sync).

## 6. Design — minimal bento

- Apple-like bento: soft neutral background (`#F5F5F7` light / `#0B0B0C` dark), cards white / `#161618`, 20 px radius, 1 px hairline border, almost no shadows, generous whitespace, 16 px grid gap. One accent colour (default near-black in light, white in dark; changeable). Colour only where it means something (money in/out, statuses, charts).
- Type: Inter (or the system `-apple-system` stack), tabular numbers for money, big confident numbers on KPI tiles, small grey labels. At most 4 tile sizes (1×1, 2×1, 2×2, 4×2). Small tiles show one number or one action; big tiles hold charts/lists.
- All styles from CSS custom properties (`--bg`, `--card`, `--text`, `--muted`, `--accent`, `--radius`…) so themes switch instantly without reload.
- Micro-interactions: 150–200 ms transitions, skeleton loaders (never a full-page spinner), empty states with one clear action, toasts with Undo, confirmation only for destructive bulk actions.
- Mobile: bottom tab bar (Home, Calendar, +, Places, More), bottom sheets, safe-area insets respected, inputs ≥ 16 px to avoid iOS zoom.
- Before Phase 3, show me a static HTML mock of the Home grid in light and dark so I can validate the look.

## 7. Phases (stop after each one)

- **Phase 0 — Scaffold**: repo, folder structure, CLAUDE.md, import map, GitHub Pages deploy, empty shell with router and theme switch. Test: live URL loads on Mac and iPhone.
- **Phase 1 — Supabase + auth**: project, migrations, RLS, storage bucket + policies, magic-link login/logout. Test: insert/read works; a second test user cannot read my rows.
- **Phase 2 — Data layer + sync**: IndexedDB cache, outbox, realtime subscriptions, sync badge, merge logic + tests. Test: edit on iPhone, see it on Mac in < 5 s; offline edit syncs on reconnect.
- **Phase 3 — Design system + Home grid**: tokens, components (card, sheet, toast, input, chips, command palette), gridstack layout with persistence, quick capture with date parsing (+ tests).
- **Phase 4 — Reminders + Projects**.
- **Phase 5 — Goals + images** (upload, compression, thumbnails, gallery).
- **Phase 6 — Money + income + source adapters** (`sources` Edge Function, Trackr + Racine + Hybrid adapters, snapshots, connections screen). Test with my real data; numbers must match Trackr.
- **Phase 7 — Places + map + "When could I go?"** (+ tests for the free-window finder).
- **Phase 8 — Calendar + .ics feed** (validate the feed with an iCalendar validator and subscribe from Apple Calendar).
- **Phase 9 — Settings, export/import, Trash, PWA polish, accessibility pass, performance** (Home interactive in < 1.5 s on iPhone 11 with cached data).
- **Phase 10 — Final QA**: click every button on every screen at desktop and iPhone widths, list anything broken, fix it, then write a short README (setup, secrets to set, how to add a new source adapter).

## 8. Deliverables at the end
Working app at the GitHub Pages URL; repo with migrations, Edge Functions and tests; README; the list of function secrets I must set (with the exact `supabase secrets set` commands); a short "v2 ideas" list (push notifications, Claude weekly review via Edge Function, MCP server for Atlas, OneLife connection, Google Calendar 2-way sync).

Start by asking me your questions.
