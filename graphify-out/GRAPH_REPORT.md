# Graph Report - atlas  (2026-12-18)

## Corpus Check
- 104 files · ~113,194 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 4 file(s) not represented in the graph (top: (none) 3, .webmanifest 1)

## Summary
- 1051 nodes · 3227 edges · 57 communities (55 shown, 2 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 75 edges (avg confidence: 0.92)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `a0182a2f`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- places.js
- calendar.js
- $
- views/world.js
- atlas-mcp/index.ts
- views/money.js
- main.js
- life-pages.js
- atlas-sources/index.ts
- pins.js
- more.js
- Claude Code prompt — Atlas (personal life dashboard)
- html
- images.js
- test.js
- journal.js
- store.js
- views/news.js
- atlas-sql.test.js
- settings.js
- package.json
- atlas-ics/ics.js
- board.js
- sync.js
- add
- capture-pop.js
- ref_fs
- atlas-mcp.test.js
- sources.js
- media.js
- modules/news.js
- palette.js
- atlas-links.test.js
- ref_node_assert
- modules/icsread.js
- get
- extra.js
- reminders.js
- life.js
- journal-book.js
- journal.test.js
- weather.js
- atlas-ics.test.js
- atlas-media/index.ts
- merge.js
- atlas-apple.test.js
- icsread.test.js
- Hybrid → Atlas: the weekly training summary
- patch
- theme.js
- Apple Reminders → Atlas
- Atlas
- Connect your Claude chat to Atlas
- router.js
- getDoc
- sw.js
- secret-check.sh

## God Nodes (most connected - your core abstractions)
1. `html()` - 110 edges
2. `icon()` - 88 edges
3. `Decisions (my answers, 5 Dec 2026)` - 50 edges
4. `raw()` - 48 edges
5. `$` - 41 edges
6. `ymd()` - 36 edges
7. `panelShell()` - 35 edges
8. `get()` - 33 edges
9. `getDoc()` - 31 edges
10. `goalPanel()` - 29 edges

## Surprising Connections (you probably didn't know these)
- `Decisions (my answers, 5 Dec 2026)` --references--> `logoColour()`  [INFERRED]
  CLAUDE.md → js/main.js
- `Decisions (my answers, 5 Dec 2026)` --references--> `screenScale()`  [INFERRED]
  CLAUDE.md → js/main.js
- `Layout` --references--> `render()`  [INFERRED]
  CLAUDE.md → js/main.js
- `Layout` --references--> `pinFrame()`  [INFERRED]
  CLAUDE.md → js/modules/board.js
- `Decisions (my answers, 5 Dec 2026)` --references--> `rowPx()`  [INFERRED]
  CLAUDE.md → js/modules/board.js

## Import Cycles
- None detected.

## Communities (57 total, 2 thin omitted)

### Community 0 - "places.js"
Cohesion: 0.09
Nodes (70): Atlas — notes for Claude, Decisions (my answers, 5 Dec 2026), How to test, Layout, Non-negotiable rules, applyListEdit(), checkBlock(), favicon() (+62 more)

### Community 1 - "calendar.js"
Cohesion: 0.10
Nodes (51): addDays(), addMonths(), DOW_SHORT, fmtDay(), MO, monIndex(), MONTH_LONG, MONTH_SHORT (+43 more)

### Community 2 - "$"
Cohesion: 0.09
Nodes (33): appleReminders(), pad(), readDue(), $, ESC, keyOf(), morph(), morphChildren() (+25 more)

### Community 3 - "views/world.js"
Cohesion: 0.09
Nodes (42): renderBoard(), LIBS, COUNTRY_ROWS, cache, drawMap(), loadCss(), loadLeaflet(), loadScript() (+34 more)

### Community 4 - "atlas-mcp/index.ts"
Cohesion: 0.07
Nodes (39): ADD, addDays(), addMonths(), addRecord(), alive(), board(), callTool(), checkInput() (+31 more)

### Community 5 - "views/money.js"
Cohesion: 0.10
Nodes (38): fmtMonth(), AZERTY, azertyDigits(), expectedByPayer(), expectedGroups(), exVat(), fmtPct(), INCOME_SECTIONS (+30 more)

### Community 6 - "main.js"
Cohesion: 0.07
Nodes (37): applyLook(), board, CAPTURE_TYPES, ctx(), displaySize(), GO, greeting(), isoWeek() (+29 more)

### Community 7 - "life-pages.js"
Cohesion: 0.15
Nodes (33): localDay(), escapeHtml(), addDays(), daysUntil(), habitRate(), habitStreak(), lastDays(), weekDays() (+25 more)

### Community 8 - "atlas-sources/index.ts"
Cohesion: 0.10
Nodes (27): addDaysYmd(), calendarUrl(), dayIndex(), DOW, icsEvents(), icsLines(), icsTime(), looksLikeIcs() (+19 more)

### Community 9 - "pins.js"
Cohesion: 0.10
Nodes (22): carousel(), nameHue(), pending, read(), wikiImage(), alive(), appleLine(), body() (+14 more)

### Community 10 - "more.js"
Cohesion: 0.12
Nodes (23): chime(), chimeSamples(), COUNTDOWNS_PIN, DOW1, fEdit(), fLeft(), FOCUS_PIN, fRead() (+15 more)

### Community 11 - "Claude Code prompt — Atlas (personal life dashboard)"
Cohesion: 0.09
Nodes (22): 0. Context about me and my existing apps, 1. Non-negotiable rules (put these at the top of CLAUDE.md), 2.1 Supabase, 2.2 Connecting the other apps — "source adapters", 2.3 Calendar export, 2.4 Front end, 2. Architecture, 3. Data model (Atlas project) (+14 more)

### Community 12 - "html"
Cohesion: 0.26
Nodes (21): pinFrame(), html(), icon(), part(), raw(), field(), todayMedia(), sourceLine() (+13 more)

### Community 13 - "images.js"
Cohesion: 0.16
Nodes (21): addImage(), compress(), deleteImageForGood(), draw(), emit(), fetchFulls(), fulls, listAll() (+13 more)

### Community 14 - "test.js"
Cohesion: 0.10
Nodes (17): fs, http, path, ROOT, serve(), TYPES, { chromium }, DEMO (+9 more)

### Community 15 - "journal.js"
Cohesion: 0.15
Nodes (15): CRC, crc32(), makeZip(), addJournalMedia(), alive(), ensureEntry(), entryOf(), mediaOf() (+7 more)

### Community 16 - "store.js"
Cohesion: 0.21
Nodes (18): BLOCKED, seed(), changed(), defaultDoc(), doc, emit(), listeners, load() (+10 more)

### Community 17 - "views/news.js"
Cohesion: 0.24
Nodes (17): news(), newsLoading(), newsTop(), sharpImage(), ago(), cardTopic(), cardTopics(), chosen() (+9 more)

### Community 18 - "atlas-sql.test.js"
Cohesion: 0.12
Nodes (12): @electric-sql/pglite, assert, fs, path, { test }, assert, db(), fs (+4 more)

### Community 19 - "settings.js"
Cohesion: 0.13
Nodes (13): makeSecret(), state, PINS, KINDS, bk, CAL_COLOURS, makeLinkKey(), mcpUrl() (+5 more)

### Community 20 - "package.json"
Cohesion: 0.15
Nodes (16): description, devDependencies, @electric-sql/pglite@0.5.14, fullcalendar@^7.1.5, leaflet@^1.9.4, temporal-polyfill@^1.0.9, world-atlas@2.0.2, name (+8 more)

### Community 21 - "atlas-ics/ics.js"
Cohesion: 0.21
Nodes (14): buildIcs(), dateVal(), docToIcsItems(), icsEscape(), icsFold(), RFC-5545, local(), nextDay() (+6 more)

### Community 22 - "board.js"
Cohesion: 0.23
Nodes (15): boardHeight(), clampPin(), COLS, colWidth(), DEFAULT_LAYOUT, findSpot(), isDragging(), overlaps() (+7 more)

### Community 23 - "sync.js"
Cohesion: 0.25
Nodes (15): flush(), subscribe(), joinWithLink(), markClean(), markDirty(), onState(), schedulePoll(), schedulePush() (+7 more)

### Community 24 - "add"
Cohesion: 0.23
Nodes (15): addHour(), capture(), dmy(), newNote(), searchPlaces(), go(), add(), uid() (+7 more)

### Community 25 - "capture-pop.js"
Cohesion: 0.22
Nodes (14): build(), close(), configureCapturePop(), draw(), getType(), NAMES, pick(), pop() (+6 more)

### Community 26 - "ref_fs"
Cohesion: 0.14
Nodes (10): fs, ICONS, path, symbols, fs, path, ROOT, fs (+2 more)

### Community 27 - "atlas-mcp.test.js"
Cohesion: 0.13
Nodes (10): assert, backend(), db, crypto, fs, HASH, KEY, path (+2 more)

### Community 28 - "sources.js"
Cohesion: 0.19
Nodes (11): APPS, SUPABASE_KEY, SUPABASE_URL, cache, emit(), listeners, loading, onSources() (+3 more)

### Community 29 - "media.js"
Cohesion: 0.22
Nodes (13): addVideo(), asking, call(), deleteVideo(), emit(), extOf(), links, listeners (+5 more)

### Community 30 - "modules/news.js"
Cohesion: 0.20
Nodes (11): DEFAULT_TOPICS, isSport(), listeners, MAIN_TOPICS, newsMerge(), newsParse(), onNews(), read() (+3 more)

### Community 31 - "palette.js"
Cohesion: 0.23
Nodes (11): searchAll(), closePalette(), COMMANDS, configurePalette(), draw(), openPalette(), paletteOpen(), rows() (+3 more)

### Community 32 - "atlas-links.test.js"
Cohesion: 0.16
Nodes (11): assert, crypto, db(), fs, MIG(), path, S1, S2 (+3 more)

### Community 33 - "ref_node_assert"
Cohesion: 0.17
Nodes (9): assert, path, ROOT, test, assert, fs, path, ROOT (+1 more)

### Community 34 - "modules/icsread.js"
Cohesion: 0.32
Nodes (10): addDaysYmd(), calendarUrl(), dayIndex(), DOW, icsEvents(), icsLines(), icsTime(), pad() (+2 more)

### Community 35 - "get"
Cohesion: 0.27
Nodes (11): addFixed(), get(), update(), closePicker(), COLLS, EMOJIS, setEmoji(), setWell() (+3 more)

### Community 36 - "extra.js"
Cohesion: 0.18
Nodes (10): act(), alive(), EXTRA_PINS, QUOTE_ORDER, QUOTE_PIN, REVIEW_PIN, SLEEP_GOAL, WATER_GOAL (+2 more)

### Community 37 - "reminders.js"
Cohesion: 0.27
Nodes (10): removeWithUndo(), toast(), calm(), completeReminder(), completing, redraw(), tickReminder(), ui (+2 more)

### Community 38 - "life.js"
Cohesion: 0.22
Nodes (10): alive(), ensureEntry(), entryOf(), guessKind(), JOURNAL_PIN, KIND_ICON, KINDS, LEARNING_PIN (+2 more)

### Community 39 - "journal-book.js"
Cohesion: 0.27
Nodes (9): bookEntries(), bookHtml(), bookMarkdown(), DAYS, esc(), longDay(), MONTHS, MOOD (+1 more)

### Community 40 - "journal.test.js"
Cohesion: 0.20
Nodes (7): assert, { execFileSync }, fs, os, path, ROOT, test

### Community 41 - "weather.js"
Cohesion: 0.33
Nodes (8): listeners, onWeather(), read(), refreshWeather(), weather(), weatherKind(), weatherParse(), todayWeather()

### Community 42 - "atlas-ics.test.js"
Cohesion: 0.22
Nodes (5): assert, crypto, fs, path, { test }

### Community 43 - "atlas-media/index.ts"
Cohesion: 0.22
Nodes (4): ANON, CORS, SERVICE, URL_

### Community 44 - "merge.js"
Cohesion: 0.36
Nodes (6): COLLECTIONS, mergeDocs(), mergeRecords(), rollbackTo(), SINGLES, stamp()

### Community 45 - "atlas-apple.test.js"
Cohesion: 0.25
Nodes (5): assert, crypto, fs, path, { test }

### Community 46 - "icsread.test.js"
Cohesion: 0.25
Nodes (5): assert, fs, path, ROOT, test

### Community 47 - "Hybrid → Atlas: the weekly training summary"
Cohesion: 0.29
Nodes (6): How Atlas reads it, Hybrid → Atlas: the weekly training summary, Payload, Test with curl, The push, The token

### Community 48 - "patch"
Cohesion: 0.38
Nodes (7): keyOf(), patch(), remember(), renderPanel(), restore(), safe(), scrollKey()

### Community 49 - "theme.js"
Cohesion: 0.52
Nodes (6): applyTheme(), media(), resolveTheme(), setThemePref(), THEMES, watchSystemTheme()

### Community 50 - "Apple Reminders → Atlas"
Cohesion: 0.33
Nodes (5): Apple Reminders → Atlas, Read side, The key, The push, The Shortcut

### Community 51 - "Atlas"
Cohesion: 0.33
Nodes (5): Atlas, Connecting Trackr and Racine (once), Development, Ideas for later, Using it

### Community 52 - "Connect your Claude chat to Atlas"
Cohesion: 0.40
Nodes (4): Connect your Claude chat to Atlas, How it stays safe and in sync, Setup, What Claude can do

### Community 53 - "router.js"
Cohesion: 0.50
Nodes (4): buildHash(), parseHash(), ROUTES, startRouter()

### Community 54 - "getDoc"
Cohesion: 0.50
Nodes (4): newsTopics(), scheduleSources(), getDoc(), feedUrl()

## Knowledge Gaps
- **2 isolated node(s):** `RFC-5545`, `RFC-5545`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 353 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Decisions (my answers, 5 Dec 2026)` connect `places.js` to `$`, `views/money.js`, `main.js`, `life-pages.js`, `atlas-sources/index.ts`, `pins.js`, `more.js`, `html`, `journal.js`, `views/news.js`, `board.js`, `modules/news.js`, `get`, `reminders.js`, `weather.js`, `merge.js`?**
  _High betweenness centrality (0.051) - this node is a cross-community bridge._
- **Are the 49 inferred relationships involving `Decisions (my answers, 5 Dec 2026)` (e.g. with `logoColour()` and `screenScale()`) actually correct?**
  _`Decisions (my answers, 5 Dec 2026)` has 49 INFERRED edges - model-reasoned connections that need verification._
- **What connects `RFC-5545`, `RFC-5545` to the rest of the system?**
  _2 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `places.js` be split into smaller, more focused modules?**
  _Cohesion score 0.08680792891319207 - nodes in this community are weakly interconnected._
- **Why does `portfolioSummary()` connect `atlas-sources/index.ts` to `places.js`?**
  _High betweenness centrality (0.045) - this node is a cross-community bridge._
- **Should `calendar.js` be split into smaller, more focused modules?**
  _Cohesion score 0.10213032581453634 - nodes in this community are weakly interconnected._
- **Why does `html()` connect `html` to `places.js`, `calendar.js`, `$`, `views/world.js`, `views/money.js`, `main.js`, `life-pages.js`, `pins.js`, `more.js`, `journal.js`, `views/news.js`, `settings.js`, `board.js`, `capture-pop.js`, `palette.js`, `get`, `extra.js`, `reminders.js`, `life.js`, `journal-book.js`, `weather.js`?**
  _High betweenness centrality (0.039) - this node is a cross-community bridge._