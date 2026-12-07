# Hybrid → Atlas: the weekly training summary

Hybrid, the training app on the Mac, sends a small summary of the training week to Atlas. The **Training this week** card shows it. Atlas keeps only the latest summary (table `atlas_hybrid`, one row per Atlas). Hybrid does not need the Atlas secret: it uses its own token.

## The token

In Atlas: **Settings → Hybrid → "Make a token"**. Atlas shows the token once and stores only its SHA-256 (table `atlas_keys`, kind `hybrid`). Paste the token into Hybrid. "Disconnect" removes the token and the summary already sent.

## The push

```
POST https://jdwidpnoailjoaorgglk.supabase.co/rest/v1/rpc/atlas_hybrid_push
apikey: sb_publishable_rzKxyr_wTvoA4uohuy6xDQ_XAfy1Ak7
Authorization: Bearer sb_publishable_rzKxyr_wTvoA4uohuy6xDQ_XAfy1Ak7
Content-Type: application/json

{ "token": "<the token from Atlas>", "payload": { ... } }
```

The key above is the project's **publishable** key, which is public. The token is the secret part.

Answer (HTTP 200 in both cases; the function never raises):

- `{"ok":true}`: stored.
- `{"ok":false,"error":"..."}`: an unknown token, a payload that is not a JSON object, or a payload over 200 kB. Nothing was stored.

Send it whenever something changes (after a session, or once a day). Each push replaces the last one.

## Payload

```json
{
  "week": {
    "start": "2026-12-07",
    "done": 3,
    "planned": 5,
    "km": 21.4,
    "hours": 4.5,
    "sessions": [
      { "date": "2026-12-07", "title": "Easy run", "type": "run", "km": 8, "minutes": 45, "done": true }
    ]
  },
  "nextSession": { "title": "Intervals", "date": "2026-12-09", "time": "18:30" },
  "last30": { "km": 92.3, "hours": 17.5, "sessions": 14 },
  "streakDays": 4,
  "updatedAt": "2026-12-07T18:02:00Z"
}
```

- `week.start` is the Monday of the week (`YYYY-MM-DD`). `done` and `planned` are session counts. `km` and `hours` are numbers.
- `nextSession.time` is optional (`HH:MM`, 24 h).
- Unknown extra fields are kept and ignored.

## How Atlas reads it

The `hybrid` source of the Edge Function `atlas-sources` reads the row with the service role (`atlas_hybrid_get`, not callable with the publishable key). It answers `{ status: 'ok', payload: { ...payload, connected: true, updatedAt } }`, where `updatedAt` is when the push arrived. Before the first push it answers `{ status: 'not-connected', error: 'Hybrid has not sent anything yet.' }`. `atlas_key_status(secret)` gives Settings `{ mcp, hybrid, hybridUpdatedAt }`.

## Test with curl

```
curl -s https://jdwidpnoailjoaorgglk.supabase.co/rest/v1/rpc/atlas_hybrid_push \
  -H "apikey: sb_publishable_rzKxyr_wTvoA4uohuy6xDQ_XAfy1Ak7" \
  -H "Authorization: Bearer sb_publishable_rzKxyr_wTvoA4uohuy6xDQ_XAfy1Ak7" \
  -H "Content-Type: application/json" \
  -d '{"token":"<token>","payload":{"week":{"start":"2026-12-07","done":1,"planned":4,"km":8,"hours":0.8,"sessions":[]}}}'
```
