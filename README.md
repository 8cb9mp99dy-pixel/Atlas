# Atlas

My life on one board: a Mac-first set of four boards (Today, Money, Plans, Life) in a calm sage look with one colour per area — today, this month's money, reminders, the week, goals, projects, places to visit (and when I could go), people to follow up, training, news, weather, habits, a focus timer, countdowns, and Claude — with summaries from my other apps (Trackr, Racine, Hybrid). Plain HTML/CSS/JavaScript, no build step, on GitHub Pages.

Live: https://8cb9mp99dy-pixel.github.io/Atlas/

## Using it

- **Search and add** (top bar): type to find anything (accents and capitals ignored, words in any order); Enter opens the best result. To add instead: ⌘Enter, or start with **+**; pick reminder, event, note, goal, project, place or expected income with the icons. Dates in French or English ("demain 18h", "friday 20:00", "le 12/01").
- **⌘K** or **/**: the same search (on a phone it opens as a sheet, with the commands). **Shift N**: a new note. **g** then **c**: calendar (h, m, r, o, p, l, s for the others). **Esc** closes.
- **Tabs**: Today (the River: today and tomorrow in one timeline), Money, Plans, Life.
- **Edit layout** (beside the tabs): drag cards by the top, resize from the corner, or use each card's buttons (earlier / later, S M L, width, tab, hide); “+ Add a card”, Undo, Reset layout. Works by touch on iPhone and iPad.
- **Another device**: Settings → Devices → copy the link, open it on the other device. No account, no password.
- **Apple Calendar → Atlas**: share a calendar as a Public Calendar, paste its link in Settings → Apple Calendar.
- **Atlas → Apple Calendar**: Settings → Calendar feed → make the link → subscribe.
- **Claude**: free, through your own Claude chat and the Atlas connector (Settings → Claude). No chat inside Atlas, no API key.
- **Notes**: a note opens on its own page (or its own window). Lists continue when you press Enter.
- **Big screens**: everything grows with the window (4K included); Settings → Look → Big screens turns it off.

## Connecting Trackr and Racine (once)

Supabase → the project → Edge Functions → Secrets, add:

- `TRACKR_SECRET` — Trackr's sync code (Trackr → Settings → Supabase Sync)
- `RACINE_SECRET` — Racine's sync code

Then Atlas → Settings → Connections → Test connections. Atlas only reads them, on the server.

## Development

```
npm ci
node tools/dev/serve.js     # http://127.0.0.1:8092/Atlas/
npm test                    # browser + SQL + function tests, all offline
```

Adding a source: one adapter in `supabase/functions/atlas-sources/index.ts` (`ADAPTERS`), its pure summary in `summaries.js` with a test, one entry in `js/modules/sources.js` and a pin in `js/pins/pins.js`.

## Ideas for later

- Hybrid adapter once its data is in the cloud.
- Live updates with Supabase Realtime instead of the 5-second check.
- Drop a photo straight onto the board to pin it as a photo card.
- A "week review" card on Sundays.
