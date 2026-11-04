# BAAZ Current State

Verified snapshot of what exists in the BAAZ codebase as of 2026-11-04.

**This document describes the actual code, not the roadmap.** If a feature is not listed here, it is not implemented — even if the roadmap plans it.

---

## 1. Technology Stack

| Layer | Technology | Version (package.json) | Version (installed) |
|-------|-----------|----------------------|---------------------|
| Discord library | discord.js | ^14.12.1 | 14.26.4 |
| Sharding | discord-hybrid-sharding | ^2.1.4 | — |
| Lavalink client | Riffy | ^1.0.11 | — |
| ODM | Mongoose | ^8.2.1 | — |
| Test runner | node:test (built-in) | — | — |

**Components V2 availability:** discord.js v14.26.4 includes `ContainerBuilder`, `TextDisplayBuilder`, `SeparatorBuilder`, `SectionBuilder`, `MediaGalleryBuilder`, and `MessageFlags.IsComponentsV2`. P5 is technically feasible without a major version upgrade.

---

## 2. Slash Command Capacity

- Discord global cap: **100** commands
- BAAZ current: **91** slash commands (P0–P3 produced 88; P4.5 added /map, /truth, /dare → 91)
- Remaining slots: **9**
- P4.8 added no new top-level slash commands
- Rule: Do not add new top-level slash commands casually; consolidate under subcommands.

---

## 3. Implemented Features by Area

### Music (P0–P2 completed)
- Commands: play, pause, resume, skip, stop, loop, shuffle, queue, now, volume, seek, rewind, forward, remove, clear, replay, search, lyrics, autoplay, join, leave, disconnect, forcejoin, forceplay, rejoin
- Player recovery, connection verification, playback failover, self-healing
- Queue and playback guard fixes
- Lavalink nodes with failover (Riffy)
- 24/7 mode, rejoin247 handler

### Embed Builder (P1 completed)
- Target-channel resolution
- Improved embed sending and failure handling

### AutoMod (P3 completed)
- `/automod enable`, `/automod disable`, `/automod config`
- Custom blword command family
- Backward-compatible alias routing
- Native Discord AutoMod integration (Words, Mention Spam, Profanity)
- 170+ AutoMod test cases

### Verification (Phase 6)
- `VerificationConfig` schema: guildId, channelId, roleId, logChannelId, panelMessageId, method (button|captcha|both), enabled, **embedTitle, embedDescription, embedColor, embedFooter** (P4.4 customization)
- `VerificationLog` schema: append-only audit
- `buildVerifyPanel()` — embed with Verify Now / Verify with CAPTCHA buttons (uses custom embed fields when present)
- CAPTCHA image generation via canvas
- Verification channel hygiene (delete human chatter, DM warning)
- Prefix-only command (no slash version)
- `verification embed <title|description|color|footer|reset>` subcommand

### Greet / Welcome (Automations)
- `GreetSchema`: guildId, channelId, message, embed (boolean), **embedTitle, embedDescription, embedColor** (P4 customization)
- `greet` command: setup, message, test, reset, config, **embed** (prefix-only)
- `renderGreet()` helper with {user}, {username}, {server}, {count} variables
- `automations.js`: guildMemberAdd → greet channel message (uses custom embed fields when present)
- `memberjoin.js`: guildMemberAdd → welcome DM (queue-based with rate limiting, spike protection, circuit breaker)

### Member Join DM
- `MemberJoinDM` schema: guildId, enabled (opt-in, default false), **dmTitle, dmDescription, dmColor** (P4 customization)
- `memberjoindm` command: enable/disable/status, **message** (owner-only)
- Queue with metrics (totalEnqueued, totalSent, totalFailed, totalDropped, rateLimited)

### Logging (Leave & Boost)
- `LoggingSchema`: guildId, enabled, types (7), autoCreated, categoryId, channels, webhooks, **leaveTitle, leaveDescription, leaveColor, boostTitle, boostDescription, boostColor** (P4 customization)
- 7 log types with auto-created channels: message, member, voice, server, role, channel, mod
- Boost add/remove logged via guildMemberUpdate → server type (customizable embed)
- Member leave logged via guildMemberRemove → member type (customizable embed)
- **Logging audit (P4.5):** "12 logging channels" in roadmap refers to the 12 webhook-only URLs in config (startup, shard, noprefix, cmd, error, blacklist, join, leave, premium, config, dm, trial) — not DB types. No dedicated invite-log/startup-log channel types exist; invite create/delete go to server-logs. No code change required — documented as observation, not a defect.

### Playlist / PMIX
- `playlist` model: guildId, playlists[{name, songs[{title, url}]}]
- `playlistManager.js`: createPlaylist, addSong, removeSong, listSongs, deletePlaylist, **addSongs**
- `pmix` command: prefix + slash, playlist selection via dropdown, playback via Lavalink
- Playlist commands: addsong, createplaylist, deleteplaylist, listsongs, playlistimport, playlistmove, pmix, removesong
- **addcurrent**: prefix + slash — add currently playing track to a playlist
- **addqueue**: prefix + slash — add current queue (current + upcoming) to a playlist, live queue unchanged
- **addplaylist**: prefix + slash — add tracks from external playlist URL (YouTube, Spotify) to a playlist
- Duplicate detection: same URL or same URL+title skipped
- Playlist songs stored as {title, url} objects; legacy string entries normalized

### Map
- `src/commands/Info/map.js`: prefix + slash, local OpenStreetMap tile rendering (no API key), buttons (zoom/pan/style/delete), author-only 5-minute collector
- Locally rendered via `src/utils/staticMap.js` — 800×600 canvas, teardrop marker, OSM attribution; styles: map (standard), topographic (OpenTopoMap), cyclosm
- Previous MapQuest static-map URL rejected the demo key → image never rendered; replaced with local OSM render (P4.8)
- `mapquestKey` is no longer referenced by the map renderer — the dead MapQuest static-map URL was removed in P4.8; the key remains in config only as an unused fallback
- Slash command `/map <place>` added (P4.5)

### Multi-Channel NoPrefix Distribution (P4.8)
- `.noprefixsend <add|remove|list> <channelId>` — owner-only management of NoPrefix announcement destinations
- `.sendnoprefix` — distributes embed to all registered destinations, replacing **only the bot's own previous announcement** per destination (never unrelated messages); failure isolation; restart-safe registry (`src/models/NoPrefixDestSchema.js`, `src/utils/noPrefixDest.js`)
- Legacy `.env` channel becomes a tracked destination on first use (preserves old behavior)

### Multi-Webhook Logging (P4.8)
- Public (owner-controllable) categories: `shard-log`, `error-log`, `join-log`, `leave-log`
- Commands: `.shardl`, `.errorl`, `.joinl`, `.leavel` — `add|remove|list` (owner-only)
- URLs validated against Discord webhook format; list output redacts tokens (`/api/webhooks/123456…/****`)
- Delivery = legacy `.env` webhook ∪ DB-registered webhooks, deduplicated; failures isolated per webhook
- The eight private owner logs (startup, cmd, payment, noprefix, blacklist, premium, config, invite) are NOT exposed and remain unchanged
- The seven DB logging channel types untouched

### Translation (P4.8)
- `.tr`, `.translate`, `.tl` — full input translated (chunking at paragraph/sentence boundaries ≤4000 chars), no truncation, default target English
- Explicit target languages preserved; `en` default; replied-to messages translated in full
- Output in embed description; provider outage reports honestly as "service unavailable"

### Truth / Dare
- `src/commands/Fun And Games/truth.js`: prefix + slash, uses truthDare("truth") from funapi.js
- `src/commands/Fun And Games/dare.js`: prefix + slash, uses truthDare("dare") from funapi.js
- Both: cooldown 3, dare has alias "d"
- Slash commands `/truth` and `/dare` added (P4.5)

### Payments (limited)
- `src/commands/Payments/`: payqr, paysetup, payid (UPI QR display only)
- `UserPayment` schema, `paymentLog.js` utility
- **No Razorpay, PayPal, or NOWPayments integration**

### Tickets
- `Ticket`, `TicketCategory`, `TicketConfig` schemas
- `tickets.js` command, `tickets.js` event, `ticketVerifyHandler.js`

---

## 4. Configuration & Webhooks

Config keys in `src/config/config.js` (all from `.env` with fallbacks):
- Branding: botName, brandFooter, color, prefix, ownerIDS
- Links: botInviteUrl, invite, supportServer, websiteUrl, hostingUrl
- Images: bannerImage, thumbnailImage, avatarIconUrl, setupBgLink
- Webhooks: startupWebhook, shardLogWebhook, noprefixLog, cmd_log, error_log, blacklist_log, join_log, leave_log, premium_log, config_log, dm_log, trialLog
- Lavalink nodes: up to 4 slots with host, port, password, secure
- Payment: payUpiId, payUpiName, paymentLog
- API keys: mapquestKey, giphyKey, spotiId, spotiSecret

---

## 5. What Is NOT Implemented (as of 2026-11-04)

- Components V2 **Container Builder** (P5)
- Dashboard (web UI)
- Razorpay/PayPal/NOWPayments integration
- Emoji sync

---

## 6. Project Status (as of 2026-11-04)

- Latest completed phase: **P4.8** — NoPrefix Distribution, Multi-Webhook Logs, Map & Translate Fixes (implemented, tested, audited).
- Latest reported full test suite (`npm test`): **431 passing, 0 failures** (410 pre-existing + 21 new P4.8 tests).
- P5 Components V2 / Container Builder: **planned, not implemented** — no P5 work has begun (see `bot roadmap/phases/P5_components_v2_container_builder.md`).
- Slash-command registration (detailed in Section 2): **91/100** global commands (P0–P3 produced 88; P4.5 added /map, /truth, /dare → 91); **9** top-level slots remaining; P4.8 added no new top-level slash commands.
