# Apple Reminders → Atlas

Apple gives web apps no way to read Reminders (no API, no public link). A Shortcut on the iPhone or Mac sends the open reminders to Atlas instead. Atlas shows them read-only on the Reminders card and page (orange, "From Apple Reminders"); you tick them in the Reminders app.

## The key

Atlas → Settings → Apple Reminders → "Make a key for the Shortcut". Only its SHA-256 is stored (`atlas_keys`, kind `apple`). The key can only send this list.

## The push

```
POST https://jdwidpnoailjoaorgglk.supabase.co/rest/v1/rpc/atlas_apple_push
apikey: <publishable key>
Authorization: Bearer <publishable key>
Content-Type: application/json

{ "token": "<the key>", "payload": { "text": "Title | 2026-12-09 18:00 | List\nOther | | List" } }
```

`payload.reminders: [{ title, due, list, notes }]` works too. Dates: `yyyy-MM-dd HH:mm`, ISO 8601 or `dd/MM/yyyy HH:mm`; empty = no date. Answer: `{"ok":true}` or `{"ok":false,"error":"..."}`. Each push replaces the last one (`atlas_apple`, one row per Atlas, ≤ 300 kB).

## The Shortcut

1. Find Reminders: Is Not Completed, sort by Due Date.
2. Repeat with Each → Text: `Repeat Item | Due Date (custom format yyyy-MM-dd HH:mm) | List`.
3. Combine Text (Repeat Results, New Lines).
4. Get Contents of URL as above (Request Body JSON: `token`, `payload` = Dictionary { `text`: Combined Text }).
5. Automation: Time of Day, hourly (or when Reminders closes), Run Immediately.

## Read side

The `apple` adapter of `atlas-sources` reads the row with the service role (`atlas_apple_get`); the browser parses it with `js/modules/applerem.js` (tested in `tests/v17.test.js`).
