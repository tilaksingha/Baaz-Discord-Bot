# Changelog — 2026-11-04 P4.8 NoPrefix Distribution, Multi-Webhook Logs, Map & Translate Fixes

**Date:** 2026-11-04  
**Batch / phase:** P4.8 — NoPrefix Distribution, Multi-Webhook Logs, Map & Translate Fixes  
**Type of change:** feature  
**Objective:** Implement multi-channel NoPrefix trial distribution, multi-webhook destinations for four public owner log categories, map image preview repair, and translation command repair — without touching private logs or unrelated systems.

## Files modified

**Created:**
- `src/models/NoPrefixDestSchema.js` — Singleton registry of NoPrefix announcement destinations (`{ channelId, lastMessageId }`)
- `src/utils/noPrefixDest.js` — Registry CRUD, resolve, previous-announcement delete, `distributePanel()`
- `src/commands/Owner/noprefixsend.js` — `.noprefixsend <add|remove|list> [channelId]` (owner-only)
- `src/models/LogWebhookSchema.js` — One document per public log category (`webhooks: [String]`)
- `src/utils/logWebhooks.js` — URL validation, redaction, legacy ∪ DB union with dedup, per-webhook failure isolation
- `src/utils/webhookCmd.js` — Shared owner-only management command factory
- `src/commands/Owner/shardl.js`, `errorl.js`, `joinl.js`, `leavel.js` — `.shardl/.errorl/.joinl/.leavel <add|remove|list>` management commands (owner-only)
- `src/utils/staticMap.js` — Local OpenStreetMap tile-rendered static map (no API key): `map`, `topographic`, `cyclosm` styles, teardrop marker, OSM attribution
- `tests/p48.test.js` — 21 focused offline tests

**Modified:**
- `src/commands/Owner/free np.js` — `.sendnoprefix` now distributes to all registered destinations and replaces only the bot's own previous announcement
- `src/commands/Info/map.js` — Uses locally rendered OSM image via `AttachmentBuilder` (tile providers are keyless); replaced dead MapQuest static-map URL; styles/links preserved
- `src/utils/funapi.js` — `translateText()` now chunks input at paragraph/sentence boundaries (≤4000 chars), translates each chunk, re-joins; provider failure fails honestly
- `src/commands/Info/translate.js` — Input no longer truncated to 1000 chars; replied-to messages translated in full; output in embed description; aliases preserved
- `src/handlers/shardLogger.js`, `src/structure/client.js`, `src/events/Join logs.js`, `src/events/left log.js` — shard/error/join/leave logs now deliver to every registered webhook (legacy ∪ DB, deduplicated), failures isolated per URL

## Changes made

### Workstream 1 — Multi-channel NoPrefix distribution
- `.noprefixsend add <channelId>` — validates channel exists + text-based; duplicates rejected; clear success/failure report
- `.noprefixsend remove <channelId>` — removes destination; graceful if missing
- `.noprefixsend list` — shows channel mentions, handles deleted/inaccessible channels
- `.sendnoprefix` — replaces **only the bot's own previous announcement** in each destination (never unrelated messages); isolates failures per destination; persists destinations and lastMessageId across restarts; legacy `.env` channel becomes tracked destination on first use

### Workstream 2 — Multi-webhook logging (four public categories)
- `.shardl`, `.errorl`, `.joinl`, `.leavel` — `add|remove|list` subcommands (owner-only via `ownerIDS`)
- Webhook URL must match Discord webhook format (`https://(canary.|ptb.)?discord(app)?.com/api/webhooks/<15-25 digits>/<token>`); invalid URLs rejected
- List output redacts tokens (`/api/webhooks/123456…/****`), never prints credentials
- Legacy `.env` webhook ∪ DB-registered webhooks, deduplicated — never double-delivers
- One webhook failure does not block the others; no retries beyond existing behavior
- **The eight private owner logs** (startup, cmd, payment, noprefix, blacklist, premium, config, invite) are NOT exposed — privateGlobals() guard; unchanged behavior
- The seven DB logging channel types untouched

### Workstream 3 — Map image preview repair
- **Root cause:** the MapQuest static-map URL used a hardcoded public demo key that MapQuest rejected, so Discord rendered no image (buttons/links still worked)
- **Fix:** locally rendered OpenStreetMap tiles stitched to an 800×600 canvas with teardrop marker and OSM attribution; no API key
- Image updates on zoom in/out, pan, and style changes (Standard, Topographic, Cyclosm)
- Tile fetch failure → graceful text + links fallback

### Workstream 4 — Translation repair
- **Root cause:** `.translate`/`.tr` truncated input to 1000 chars (long messages cut in half) and replied-to messages had the same cap
- **Fix:** `translateText()` chunks at paragraph/sentence/whitespace boundaries and re-joins, translating the full text; provider failure reported honestly as unavailable
- Aliases (`.tr`, `.translate`, `.tl`) and explicit target languages preserved; default target English

## Existing behavior preserved
- All prefix/slash routing, aliases, permissions, cooldowns, component routing
- NoPrefix trial functionality (legacy channel still works as a destination)
- Single-webhook behavior for the four public logs (legacy still delivery target)
- The eight private owner logs and seven DB log channel types — completely unchanged
- `.map`/`/map`, `.where` aliases, buttons, author-only collector, geocode, OSM/Google links

## Tests executed

- `node --test tests/p48.test.js` — 21 passing, 0 failures
- `npm test` (full suite) — 431 passing, 0 failures (410 original + 21 new)

## Exact test results

**tests/p48.test.js:** 21 passing, 0 failures
**Full npm test:** 431 passing, 0 failures, 0 cancelled, 0 skipped

## Known limitations
- Map depends on OpenStreetMap tile servers (public infrastructure, may rate-limit heavy zoom/seed usage); tile failure degrades to text + links
- Translation depends on the free Google `gtx` endpoint (no API key, unofficial); provider outage returns an honest "service unavailable" error
- NoPrefix destination registry is a global singleton (shared announcement across all destinations) — per-server announcements are not supported

## Live testing required
No — all tests are offline with mocked discord.js, HTTP, and Mongoose.

## Next steps
- P5 (Components V2 / Container Builder) is the next phase and requires separate authorization.
