# Connect your Claude chat to Atlas

Your claude.ai chat (your subscription, no API cost) can read the Atlas board and add things to it through a **custom connector**. It is an MCP server that runs as the Supabase Edge Function `atlas-mcp`.

## Setup

1. In Atlas: **Settings → Claude → "Connect your Claude chat"**. Atlas makes a long random key and shows the connector URL:
   `https://jdwidpnoailjoaorgglk.supabase.co/functions/v1/atlas-mcp/<your-link>`
   The URL is shown once. Atlas stores only the SHA-256 of the key (table `atlas_keys`, kind `mcp`). Treat the URL like a password.
2. In claude.ai: **Settings → Connectors → Add custom connector**. Give it a name ("Atlas"), paste the URL and add it. No OAuth and no client id are needed.
3. In a chat, turn the Atlas connector on and ask, for example, "What's on my board this week?" or "Remind me to call the dentist on Tuesday at 9".

To check the link, open the URL with `?check` at the end in a browser. It answers `{ "ok": true, ... }` when the key is accepted.

To turn it off or change the key, use the same Settings section in Atlas: "Disconnect" removes the key, and "New key" replaces it, so the old URL stops working at once.

## What Claude can do

| Tool | What it does |
|---|---|
| `get_board` | Today, open reminders, events of the next 60 days, goals and their progress, places, habits (done today?), the last 15 notes, learning, recent journal days, countdowns, each with its id. No money figures: a goal counted in euros shows only its percent. |
| `search {query}` | Searches every collection by words. |
| `add_reminder {title, due?, time?, notes?}` / `complete_reminder {id}` | A repeating reminder comes back on its next day. |
| `add_event {title, date, end_date?, start_time?, end_time?, kind?, notes?}` | Atlas calendar only (kind: personal, trip, deadline, exam, work, custom). |
| `add_note {text, tint?}` | A light or dark note on the board. |
| `add_goal {title, why?, target_date?, metric_unit?, metric_target?, metric_current?}` | With `metric_target`: a goal measured by a number (`mode: 'numeric'`), else a percent you set (`mode: 'manual'`). |
| `update_goal {id, current?, percent?, status?}` | `current` for numeric goals, `percent` for percent goals, `status` active / done / dropped. |
| `add_place {name, city?, country?, status?, notes?}` | wishlist, planned, booked or visited. No map position: set it in Atlas. |
| `add_habit {title}` / `log_habit {id, date?}` | Ticks a habit for a day (today by default). |
| `add_learning {title, kind?, link?, progress?, notes?}` | course, book, skill, language or other. |
| `add_journal {date?, mood?, text?}` | One entry per day: mood 1 to 5 is replaced, text is added under the existing text. |

Dates are `YYYY-MM-DD`, times `HH:MM` (24 h), time zone Europe/Amsterdam. Every input is checked by the server; anything unexpected is refused with a one-line reason.

## How it stays safe and in sync

- The key reaches only this Atlas. It never sees the Atlas secret, and it cannot reach Trackr, Racine or Apple Calendar.
- Each change reads the cloud copy and writes it back only if nobody changed it in between (`atlas_server_write`, callable by the service role only). If a device saved at the same moment, it reads again and retries, up to 3 times.
- New records get an id, `createdAt` / `updatedAt` and the same default fields the app uses. The cloud copy's version moves, so every device fetches it and merges it record by record within a few seconds.
- Nothing is ever deleted through the connector.
