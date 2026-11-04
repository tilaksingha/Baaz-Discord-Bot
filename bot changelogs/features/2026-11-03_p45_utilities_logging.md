# Changelog — 2026-11-03 P4.5 Utilities & Logging Upgrades

**Date:** 2026-11-03  
**Batch / phase:** P4.5 — Utility / Interaction / Logging Upgrades  
**Type of change:** feature  
**Objective:** Implement slash commands for map, truth, and dare; audit bot logging system including the 12-channel discrepancy.

## Files modified

**Modified:**
- `src/commands/Info/map.js` — Added slash command `/map <place>` with `SlashCommandBuilder` data and `slashRun` handler. Changed `renderEmbed(client, message, ...)` to `renderEmbed(client, user, ...)` to support both prefix and slash contexts.
- `src/commands/Fun And Games/truth.js` — Added slash command `/truth` with `SlashCommandBuilder` data and `slashRun` handler.
- `src/commands/Fun And Games/dare.js` — Added slash command `/dare` with `SlashCommandBuilder` data and `slashRun` handler.

**Created:**
- `tests/p45.test.js` — 15 focused offline tests

## Changes made

### Map command
- Added slash version `/map <place>` following BAAZ's dual-command pattern (prefix `run` + slash `data`/`slashRun`)
- `renderEmbed` now accepts a `user` parameter instead of `message`, supporting both `message.author` (prefix) and `interaction.user` (slash)
- All existing prefix behavior preserved

### Truth/Dare commands
- Added slash versions `/truth` and `/dare` following BAAZ's dual-command pattern
- Both use existing `truthDare()` utility from `src/utils/funapi.js`
- All existing prefix behavior preserved

### Slash command capacity
- 3 new slash commands added (88 → 91, well within Discord's 100-command cap)

### Bot logging audit
- Verified 7 DB log types (message, member, voice, server, role, channel, mod) with auto-created channels
- Verified 12 webhook-only log URLs (startup, shard, noprefix, cmd, error, blacklist, join, leave, premium, config, dm, trial)
- Documented the "12 logging channels" discrepancy: the roadmap's "12" refers to webhook-only URLs, not DB channel types
- No code changes needed for logging — all existing behavior preserved

## Existing behavior preserved

- All existing prefix commands unchanged
- All existing logging event handlers unchanged
- All existing database schemas unchanged
- Prefix/slash command routing unchanged
- Component routing unchanged

## Tests executed

- `node --test tests/p45.test.js` — 15 passing, 0 failures
- `npm test` (full suite) — 410 passing, 0 failures (395 original + 15 new)

## Exact test results

**tests/p45.test.js:** 15 passing, 0 failures
**Full npm test:** 410 passing, 0 failures, 0 cancelled, 0 skipped

## Known limitations

- Map command relies on external geocoding (Nominatim) and MapQuest static map services; no static preview if map key is missing (OSM/Google links still work as fallback)
- Truth/dare rely on external truthordarebot API; service downtime returns error message
- Bot logging webhook-only URLs rely on manually configured webhook URLs in `.env`; no auto-created channels for webhook-only types

## Live testing required

No — all tests are offline with mocked discord.js and Mongoose. Live Discord testing would require bot token.

## Next steps

- Begin P4.6 (Playlist / PMIX Enhancements) — already implemented, verify status
- Begin P5 (Components V2 / Container Builder) when authorized
