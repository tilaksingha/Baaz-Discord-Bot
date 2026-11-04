# Changelog — 2026-11-03 P4 Welcome Embeds

**Date:** 2026-11-03  
**Batch / phase:** P4 — Welcome / Greet / Leave / Boost Embeds  
**Type of change:** feature  
**Objective:** Implement customizable welcome/greet embeds, join DM messages, member leave embeds, and server boost embeds while preserving existing functionality.

## Files modified

**Modified:**
- `src/models/GreetSchema.js` — Added `embedTitle`, `embedDescription`, `embedColor` optional fields
- `src/models/MemberJoinDM.js` — Added `dmTitle`, `dmDescription`, `dmColor` optional fields
- `src/models/LoggingSchema.js` — Added `leaveTitle`, `leaveDescription`, `leaveColor`, `boostTitle`, `boostDescription`, `boostColor` optional fields
- `src/commands/Automations/greet.js` — Added `embed` subcommand; config displays embed fields; test preview uses custom embed
- `src/events/automations.js` — Greet handler uses custom embed title/description/color when present
- `src/events/memberjoin.js` — Added `message` subcommand to `memberjoindm`; DM handler uses custom dmTitle/dmDescription/dmColor with placeholder replacement
- `src/events/logging.js` — Leave handler uses custom leaveTitle/leaveDescription/leaveColor; boost handler uses custom boostTitle/boostDescription/boostColor

**Created:**
- `tests/p4.test.js` — 17 focused offline tests

## Changes made

- **Feature A — Welcome/Greet Embeds:** Extended GreetSchema with optional embed customization fields. Added `greet embed <title|description|color> <value>` subcommand. Updated automations.js greet handler to use custom embed fields when present, falling back to default renderGreet + EmbedBuilder when not.
- **Feature B — Join DM:** Extended MemberJoinDM with optional dmTitle, dmDescription, dmColor fields. Added `memberjoindm message <text>` subcommand (owner-only). Updated memberjoin.js DM handler to use custom DM fields with placeholder replacement ({user}, {username}, {server}, {count}).
- **Feature C — Leave Embeds:** Extended LoggingSchema with optional leaveTitle, leaveDescription, leaveColor fields. Updated logging.js guildMemberRemove handler to use custom leave embed when present.
- **Feature D — Boost Embeds:** Extended LoggingSchema with optional boostTitle, boostDescription, boostColor fields. Updated logging.js guildMemberUpdate boost handlers to use custom boost embed when present.
- No new slash commands added (88/100 slots unchanged).
- All customization is optional; servers without config continue to receive existing default behavior.

## Existing behavior preserved

- All existing greet command subcommands (setup, message, test, reset, config) unchanged
- All existing memberjoindm command subcommands (enable, disable, status) unchanged
- All existing automations event handlers unchanged (autorole, autoresponder, autoreact, AFK, media, VC roles, streamer alerts)
- All existing logging event handlers unchanged (message, member, voice, server, role, channel, mod)
- Database schema backward-compatible (new fields default to null/undefined)
- Prefix/slash command routing unchanged
- Component routing unchanged

## Tests executed

- `node --test tests/p4.test.js` — 17 passing, 0 failures
- `npm test` (full suite) — 377 passing, 0 failures (360 original + 17 new)

## Exact test results

**tests/p4.test.js:** 17 passing, 0 failures
**Full npm test:** 377 passing, 0 failures, 0 cancelled, 0 skipped

## Known limitations

- Greet embed customization supports title, description, and color only (not thumbnail/image/footer)
- Join DM customization supports title, description, and color only (not buttons/components)
- Leave/boost embed customization supports title, description, and color only
- No slash command versions added (slash budget preserved at 88/100)
- No per-user join DM customization (guild-scoped only)

## Live testing required

No — all tests are offline with mocked discord.js and Mongoose. Live Discord testing would require bot token.

## Next steps

- Begin P4.4 (Verification Embed Customization) when authorized.
- Consider adding thumbnail/image/footer embed fields in a future batch.
