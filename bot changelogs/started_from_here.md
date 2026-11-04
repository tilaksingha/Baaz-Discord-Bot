# BAAZ — started_from_here.md

Permanent starting-point document for coding agents working on BAAZ.

**Documentation commencement date:** 2026-11-03  
**Project state represented:** As of 2026-11-03  
**This document is NOT an exhaustive source-code audit.** It summarizes verified project state based on inspection of accessible source files, configuration, tests, and reference sources present in the workspace.

---

## 1. Project Identity & Location

- **Project:** BAAZ (Baaz ™) — multipurpose Discord bot (music + more), rebranded from Elyxa Music
- **Workspace:** `C:\Users\tilak\OneDrive\Desktop\RAFF\Bots\My Bots\Elyxa Music Src\BAAZ - v2.0`
- **Entry point:** `src/Baaz.js` (cluster manager), `src/index.js` (cluster-process boot)
- **Package:** `baaz`, version `2.0.0`, license ISC
- **npm scripts:** `start` (`node --no-deprecation src/Baaz.js`), `deploy-slash` (`node --no-deprecation src/deploySlash.js`), `test` (`node --test`)

---

## 2. Technology Stack (verified from package.json and node_modules)

| Layer | Technology | Version |
|-------|-----------|---------|
| Runtime | Node.js | Not locked (package.json has no `engines` field) |
| Discord library | discord.js | `^14.12.1` (installed: `14.26.4`) — **discord.js v14** |
| Sharding | discord-hybrid-sharding | `^2.1.4` |
| Lavalink client | Riffy | `^1.0.11` |
| ODM | Mongoose | `^8.2.1` |
| Database | MongoDB | Connection URI in `.env` / `src/config/config.js` |
| Test runner | Node.js built-in `node:test` | `npm test` = `node --test` |
| Web framework | Express | `^5.1.0` (present but not confirmed used by bot core) |
| Canvas | canvas | `^3.1.2` (used for verification CAPTCHA images) |
| Music search | play-dl, genius-lyrics, @flytri/lyrics-finder, lyrics-finder | various |

**Important compatibility note:** BAAZ runs discord.js v14 (installed 14.26.4). Components V2 classes (`ContainerBuilder`, `TextDisplayBuilder`, `SeparatorBuilder`, `SectionBuilder`, `MediaGalleryBuilder`) ARE available in discord.js v14.15+, so they ARE available in v14.26.4. This is relevant for P5.

---

## 3. Current Verified Project State

### Test results (as of 2026-11-03)

`npm test` → **335 passing, 0 failures, 0 cancelled, 0 skipped.**

Test files (17): `automod.commands.test.js`, `automod.logging.test.js`, `automod.native.test.js`, `boost.test.js`, `embed.resolve.test.js`, `forceplay.test.js`, `greet.test.js`, `logging.reliability.test.js`, `memberjoin.dm.test.js`, `memberjoin.queue.test.js`, `memberleave.test.js`, `music.recovery.test.js`, `music.voice-recovery.test.js`, `payment.interaction.test.js`, `shardlogger.rate-limit.test.js`, `slash.dispatch.test.js`, `tictactoe.test.js`.

### Completed batches (P0–P3)

| Batch | Focus | Status |
|-------|-------|--------|
| P0 | Music reliability — player recovery, connection verification, playback failover, self-healing, queue/playback guard fixes | Completed |
| P1 | Embed Builder — target-channel resolution, improved embed sending and failure handling | Completed |
| P2 | Music commands — rejoin, forcejoin, forceplay, prefix/slash/no-prefix compatibility | Completed |
| P3 | AutoMod usability redesign — automod command family, custom blword family, /automod enable/disable/config, backward-compatible alias routing, focused tests, full npm test verification (149→335 tests) | Completed |

**Do not reimplement or redesign completed features.**

### Source code layout (verified)

```
src/
  Baaz.js              # Cluster manager entry
  index.js             # Cluster-process boot (ConnectMongo, loadEvents, connect)
  Elyxa.js             # Legacy alias / alternate entry
  deploySlash.js       # Slash command deployment
  config/
    config.js          # Central config (branding, links, webhooks, Lavalink nodes, presence)
    emoji.js           # Emoji constants
  console/
    designerConsole.js # Branded console output
  structure/
    client.js          # MainClient extends discord.js Client (Riffy, Mongoose, sharding)
    formatDuration.js
    util.js
  commands/            # 20 category folders, prefix + slash dual-path commands
    Antinuke, Automations, Automod, Config, Filters, Fun And Games, Giveaways,
    Info, Logging, Moderation, Music, Owner, Payments, Playlist, Premium,
    Purge, Server, Spotify, Tickets, Verification
  events/              # 18 event files (guildMemberAdd, guildMemberRemove, logging,
                       # verification, interactionCreate, ready, playerEvents, etc.)
  handlers/            # command, player, node, shardLogger, slashManager, etc.
  Interactions/
    musicButtons.js
  models/              # 38 Mongoose schemas (playlist, VerificationConfig, VerificationLog,
                       # GreetSchema, MemberJoinDM, LoggingSchema, etc.)
  utils/               # loggingEngine, playlistManager, verification, automod, etc.
```

### Slash command capacity

- Discord caps global slash commands at 100.
- BAAZ currently runs at **88** slash commands (per `docs/dual-command-guide.md`).
- Only add new top-level slash commands when slots are available; prefer subcommands under existing commands.

### Dual command pattern

Every command can serve both prefix (`run`) and slash (`data` + `slashRun`) paths. Prefix/noprefix keeps working untouched; slash is an extra path managed globally by `src/handlers/slashManager.js`. See `docs/dual-command-guide.md`.

---

## 4. Current Roadmap (P4 → P5)

| Phase | Focus | Status |
|-------|-------|--------|
| P4 | Welcome / Greet / Leave / Boost Embeds | Planned |
| P4.4 | Verification Embed Customization | Planned |
| P4.5 | Utility / Interaction / Logging Upgrades (map, truth/dare, bot logs) | Planned |
| P4.6 | Playlist / PMIX Enhancements (addqueue, addplaylist, addcurrent) | Planned |
| P5 | Components V2 / Container Builder | Planned (not implemented) |

**P5 is planned, not implemented.** Do not assume Beat's implementation is automatically compatible — inspect and determine compatibility before recommending integration.

---

## 5. Architecture & Compatibility Constraints

1. **discord.js v14 (14.26.4 installed).** Components V2 builders are available. Do not assume discord.js v16/v2 features.
2. **88 / 100 slash commands used.** New top-level slash commands consume scarce slots. Consolidate under subcommands where possible.
3. **Hybrid sharding** via `discord-hybrid-sharding` (ClusterManager, 2 clusters × 2 shards). Cluster-side shard lifecycle embeds are posted by `src/handlers/shardLogger.js`; the manager process never receives discord.js shard events.
4. **Riffy + Lavalink** for music. Multiple fallback nodes configured in `src/config/config.js`.
5. **MongoDB via Mongoose.** 38 schemas. Logging uses webhook delivery only (bot never posts directly to log channels).
6. **Prefix is `.`**. Slash commands are global and auto-deployed on boot.
7. **No payment features are implemented in BAAZ core.** Payment-related code exists (`src/commands/Payments/`, `src/models/UserPayment.js`, `src/utils/paymentLog.js`) but is limited to UPI QR display. Do not introduce Razorpay/PayPal/NOWPayments without a separate future decision.
8. **Verification is prefix-only** (protects slash budget). Methods: button, captcha, both.

---

## 6. Reference Sources Located

| Source | Location | Stack | Key Relevance |
|--------|----------|-------|---------------|
| Olympus | `olympus-bot-main/olympus-bot-main/` | Python, discord.py v2.4.0, Wavelink v3.4.1, aiosqlite | Multipurpose command architecture, welcome/greet events, map command, automod |
| Payment OG | `Payment Og/` | Node.js, discord.js v14.26.2, mongoose v9.4.1, express v5 | Payment handling, transaction state, webhook security, Winston logging |
| Zyrox CV2 | `Reference another bot ZyroX-CV2-AIO-With-Dashboard/ZyroX-CV2-AIO-With-Dashboard-main/` | Python discord.py v2, FastAPI, Next.js 14 dashboard | Dashboard architecture, emoji sync, verification, welcome, logging, ticket systems |
| Beat | `Reference Beat MusicBotJS/` | Node.js, discord.js 14.22.1, kazagumo, shoukaku | **Components V2** (ContainerBuilder, TextDisplayBuilder, etc.), music interaction patterns, error handling, reusable UI helpers |

**Reference source NOT located:** None — all four known references are present in the workspace.

**Known limitation:** Olympus is under a custom license (no commercial use, no redistribution, no modification without paid license) — concepts may be studied but code must not be copied.

---

## 7. Testing Conventions

- Test runner: Node.js built-in `node:test` (`npm test`).
- Tests are **focused offline tests** — they stub `discord.js` and `Mongoose` via `Module._load` overrides.
- Each test file covers one concern (e.g., `greet.test.js`, `boost.test.js`, `memberleave.test.js`).
- Tests never connect to Discord or MongoDB.
- Run `npm test` after modifications when feasible. Record exact results in changelog entries.

---

## 8. Important Safety Rules

1. Read `started_from_here.md`, `bot roadmap/README.md`, `bot roadmap/CURRENT_STATE.md`, and the relevant roadmap phase before implementation.
2. Inspect current source before implementation — do not assume behavior.
3. Preserve existing working functionality.
4. Work in the smallest safe batch.
5. Run relevant focused tests, then `npm test` when feasible.
6. Record exact test results.
7. Create a new changelog entry for every batch.
8. Update current state and roadmap status when necessary.
9. Record new discoveries in the appropriate reference or suggestion document.
10. Never claim unverified work as completed.
11. Never begin the next phase without authorization.
12. Do not modify application source code outside your assigned batch scope.
13. Do not modify `package.json`, `package-lock.json`, `.env`, database models, or configurations.
14. Do not deploy, restart, or connect to production.
15. Do not perform live Discord actions.
16. Clearly distinguish implemented, verified, pending, planned, and proposed features.

---

## 9. Documentation Maintenance Instructions

- Changelog entries go in `bot changelogs/<category>/YYYY-MM-DD_<phase>_<slug>.md`.
- Update `bot changelogs/CHANGELOG_INDEX.md` after each entry.
- Roadmap status documents live in `bot roadmap/`.
- Reference audits live in `bot roadmap/reference_audits/`.
- Future suggestions live in `bot roadmap/suggestions/`.
- Do not overwrite historical changelog entries.
- Keep all documents consistent with the actual project state.

---

## 10. How to Continue Development from Current State

1. Read this document (`started_from_here.md`).
2. Read `bot roadmap/README.md` and `bot roadmap/CURRENT_STATE.md`.
3. Select the next authorized phase (currently P4 is the next phase).
4. Read the relevant phase document under `bot roadmap/phases/`.
5. Inspect the current source files related to that phase (see file paths in this document).
6. Implement in the smallest safe batch, preserving existing behavior.
7. Run focused tests and `npm test`.
8. Record exact test results.
9. Create a changelog entry in `bot changelogs/`.
10. Update `CURRENT_STATE.md` and the phase document as needed.
