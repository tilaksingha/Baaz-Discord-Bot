# BAAZ Master Roadmap

Full staged development plan from P0 (completed) through P5 (planned).

**Last updated:** 2026-11-03  
**Source of truth for roadmap status:** This document + `CURRENT_STATE.md` + individual phase documents.

---

## Completed Batches (P0–P3)

| Batch | Focus | Status | Verified |
|-------|-------|--------|----------|
| P0 | Music reliability — player recovery, connection verification, playback failover, self-healing, queue/playback guard fixes | Completed | 335 tests pass |
| P1 | Embed Builder — target-channel resolution, improved embed sending and failure handling | Completed | 335 tests pass |
| P2 | Music commands — rejoin, forcejoin, forceplay, prefix/slash/no-prefix compatibility | Completed | 335 tests pass |
| P3 | AutoMod usability redesign — command family, blword family, /automod enable/disable/config, alias routing | Completed | 335 tests pass |

---

## Current Roadmap (P4 → P5)

All phases below are **planned, not implemented**. Do not assume a feature exists merely because it is listed here.

### P4 — Welcome / Greet / Leave / Boost Embeds

Implement or improve welcome and greet embeds, join DM messages, member leave embeds, and server boost embeds.

Requirements:
- Customizable embeds
- Consistent configuration and UI patterns
- Appropriate permissions and validation
- Preserve existing functionality and compatibility
- Clear user-facing success and failure messages

**Existing foundation (verified in source):**
- `src/models/GreetSchema.js` — guildId, channelId, message, embed (boolean)
- `src/models/MemberJoinDM.js` — guildId, enabled (opt-in DM)
- `src/commands/Automations/greet.js` — prefix greet setup/message/test/reset/config
- `src/events/automations.js` — guildMemberAdd → greet channel message
- `src/events/memberjoin.js` — guildMemberAdd → welcome DM (queue-based)
- `src/events/Join logs.js` — guildCreate → invite webhook
- `src/events/left log.js` — guildDelete → leave webhook
- `src/utils/loggingEngine.js` — boost add/remove already logged to server-logs (via member update)

**Not yet present:**
- Welcome/leave/boost **embed customization** (no embed title/description/color fields in schemas)
- Join DM **embeds** (currently text content only via MemberJoinDM)
- Boost **embed** (boost notifications go through generic logging, not a dedicated boost embed)

### P4.4 — Verification Embed Customization

Make the existing verification embed customizable using the same design/configuration principles as P4.

Requirements:
- Customization must be optional
- If no custom configuration exists, use the existing/default verification embed
- Preserve current verification behavior, permission checks, DB schema compatibility, and component routing
- Avoid breaking existing verification panels

**Existing foundation (verified in source):**
- `src/models/VerificationConfig.js` — guildId, channelId, roleId, logChannelId, panelMessageId, method, enabled
- `src/models/VerificationLog.js` — guildId, userId, method, verifiedAt
- `src/utils/verification.js` — buildVerifyPanel(), captchaDMEmbed(), verifyLog(), grantVerified()
- `src/events/verification.js` — channel hygiene (delete human chatter in verify channel)
- `src/commands/Verification/verification.js` — prefix verification command
- Verification is prefix-only (no slash version)

**Not yet present:**
- Custom embed fields in VerificationConfig (no title, description, color, footer customization)
- No per-guild verification embed overrides

### P4.5 — Utility / Interaction / Logging Upgrades

Three sub-items:

#### Map command
Audit and fix the existing map command. Identify current failure points before proposing implementation.

**Existing foundation (verified in source):**
- `src/commands/Info/map.js` — prefix-only map command with geocode + MapQuest static image, buttons (zoom/pan/style/delete), author-only 5-minute collector
- Uses `client.config.mapquestKey` (hardcoded fallback key present)
- No slash version exists

**Failure points to investigate before proposing fixes:**
- No slash command version
- Relies on external geocoding service (no key = no static preview, but links still work)
- Button collector timeout (5 min) leaves components unless cleaned up

#### Truth and Dare
Introduce /truth and /dare commands (slash versions). Audit existing command architecture, aliases, permissions, and routing.

**Existing foundation (verified in source):**
- `src/commands/Fun And Games/truth.js` — prefix-only, uses `truthDare("truth")` from `src/utils/funapi.js`
- `src/commands/Fun And Games/dare.js` — prefix-only, uses `truthDare("dare")` from `src/utils/funapi.js`
- Both: cooldown 3, prefix-only, no slash versions

**Not yet present:**
- Slash versions (/truth, /dare)
- Slash command slots: 88/100 currently used — adding 2 new top-level commands would bring to 90

#### Bot Logs
Audit and improve the bot's logging channels.

**Existing foundation (verified in source):**
- `src/models/LoggingSchema.js` — guildId, enabled, types (7 types), autoCreated, categoryId, channels, webhooks
- `src/utils/loggingEngine.js` — TYPES = [message, member, voice, server, role, channel, mod]; 7 channel names; autoSetup creates 1 category + 7 channels + 7 webhooks
- `src/events/logging.js` — 20+ event handlers covering message, member, voice, server, role, channel, mod, audit log events
- Boost add/remove already logged via guildMemberUpdate → server type
- Webhook URLs in config: startupWebhook, shardLogWebhook, noprefixLog, cmd_log, error_log, blacklist_log, join_log, leave_log, premium_log, config_log, dm_log, trialLog

**Roadmap reference to "12 logging channels":** The roadmap mentions "12 logging channels covering startup-log through invite-log." The current implementation has **7 log types** (message, member, voice, server, role, channel, mod) plus webhook-only startup/shard/error/cmd/blacklist/join/leave/premium/config/dm/trial logs. The discrepancy between "12" and the 7 DB types + webhook-only logs should be investigated during P4.5.

---

### P4.6 — Playlist / PMIX Enhancements

The existing PMIX playlist section must support addqueue, addplaylist, and addcurrent.

**Existing foundation (verified in source):**
- `src/models/playlist.js` — guildId, playlists[{name, songs[{title, url}]}]
- `src/utils/playlistManager.js` — createPlaylist, addSong, removeSong, listSongs, deletePlaylist
- `src/commands/Playlist/pmix.js` — prefix + slash, playlist selection and playback
- `src/commands/Playlist/` — addsong, createplaylist, deleteplaylist, listsongs, playlistimport, playlistmove, pmix, removesong
- `src/models/sharedPlaylist.js` — shared playlist schema

**Not yet present:**
- `addqueue` — add current queue to a playlist
- `addplaylist` — add a playlist to the supported playlist workflow
- `addcurrent` — add the currently playing track
- No duplicate-entry prevention across these operations
- No queue-order regression safeguards

---

### P4.8 — NoPrefix Distribution, Multi-Webhook Logs, Map & Translate Fixes

Implemented in batch P4.8 (2026-11-03). Approved scope:

- **NoPrefix multi-channel distribution** — `.noprefixsend <add|remove|list>` manages channel destinations; `.sendnoprefix` replaces the bot's own previous announcement per destination; legacy .env channel becomes a tracked destination on first use.
- **Multi-webhook public owner logs** — `.shardl` / `.errorl` / `.joinl` / `.leavel` manage webhook destinations for shard-log, error-log, join-log, leave-log with URL validation, dedup vs legacy, redacted output, failure isolation.
- **Privacy** — the eight private owner logs (startup, cmd, payment, noprefix, blacklist, premium, config, invite) are untouched and rejected by the new management surface.
- **Map preview repair** — locally-rendered OpenStreetMap canvas image; no API key; styles map/topographic/cyclosm; navigation links preserved.
- **Translation repair** — full text translated with chunking; no 1000-char truncation; provider failure reported honestly.

**Status:** Implemented. See `phases/P4.8_noprefix_webhooks_map_translate.md`.

---

### P5 — Components V2 / Container Builder

Develop a Components V2 Container Builder using Discord.js-compatible Components V2 structures.

**Reference source:** Beat (Node.js music bot with Components V2)

**Potential scope:**
- Container-based message construction
- Reusable component templates
- Embed/container previews
- Button, section, text display, separator, and supported component layouts
- Reusable design patterns for moderation, music, tickets, giveaways, verification, and utility systems
- Centralized UI helpers
- Compatibility and migration strategy

**Critical compatibility finding (verified):**
- Beat uses `discord.js` v14.22.1 with extensive Components V2 usage (ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, SectionBuilder, MediaGalleryBuilder, MessageFlags.IsComponentsV2)
- BAAZ uses `discord.js` ^14.12.1 (installed: 14.26.4)
- Components V2 builders are available in discord.js v14.15+, so **they ARE available in BAAZ's installed v14.26.4**
- P5 is **conceptually compatible** but requires version verification and upgrade consideration

**P5 status:** Planned, not implemented.

---

## Roadmap Status Summary

| Phase | Status | Implemented | Verified |
|-------|--------|-------------|----------|
| P0 | Completed | Yes | Yes (335 tests) |
| P1 | Completed | Yes | Yes (335 tests) |
| P2 | Completed | Yes | Yes (335 tests) |
| P3 | Completed | Yes | Yes (335 tests) |
| P4 | Implemented (welcome/greet/leave/boost embed customization) | Yes | Yes (377 tests) |
| P4.4 | Implemented (verification embed customization) | Yes | Yes (395 tests) |
| P4.5 | Implemented (map slash, truth/dare slash, logging audit) | Yes | Yes (410 tests) |
| P4.6 | Implemented (addcurrent, addqueue, addplaylist) | Yes | Yes (360 tests) |
| P4.8 | Implemented (NoPrefix distribution, multi-webhook logs, map preview, translation) | Yes | Yes (431 tests) |
| P5 | Planned | No | N/A |
