# Reference Source Audit — Beat

**Source location:** `Reference Beat MusicBotJS/` (inside BAAZ workspace)  
**Audit date:** 2026-11-03  
**Audited by:** Documentation foundation batch

---

## 1. Actual Technology Stack & Versions

| Layer | Technology | Version |
|-------|-----------|---------|
| Language | Node.js | v18+ |
| Discord library | discord.js | 14.22.1 |
| Lavalink client | kazagumo | ^3.3.0 |
| Lavalink client | shoukaku | ^4.1.1 |
| Spotify | kazagumo-spotify | ^2.1.1 |
| Database | mongoose | ^9.9.4 |
| Sharding | discord-hybrid-sharding | ^2.2.6 |
| Voice | @discordjs/voice | ^0.17.0 |
| Canvas | @napi-rs/canvas | ^0.1.77 |
| Canvas | canvas | ^3.1.2 |
| HTTP client | axios | ^1.13.4 |
| Undici | undici | latest |
| Entry point | `Shard.js` / `index.js` | — |
| Components V2 | ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, SectionBuilder, MediaGalleryBuilder | Used extensively |

---

## 2. Architecture & Design Patterns

```
Reference Beat MusicBotJS/
├── Shard.js              # Shard entry point
├── index.js              # Bot entry (MusicClient, Dokdo, cleanup, error handling)
├── package.json
├── package-lock.json
├── README.md
├── archive-2026-10-22T080457Z Beat.tar.gz
└── src/
    ├── config.js           # config.json loader
    ├── config.json         # Runtime configuration
    ├── emojis.js           # Emoji constants
    ├── structures/
    │   ├── MusicClient.js  # Extended discord.js Client
    │   └── Database.js     # MongoDB connection
    ├── commands/
    │   ├── Config/         # setprefix, ignore, 247, source
    │   ├── Customization/  # (customization commands)
    │   ├── Favourite/      # like/unlike, showliked, playliked
    │   ├── Filters/        # audio filters
    │   ├── General/        # help, ping, stats, etc.
    │   ├── Giveaway/       # gstart, greroll, gend
    │   ├── Music/          # play, skip, stop, queue, etc.
    │   ├── Owner/          # blacklist, nopaccess, serverlist, etc.
    │   ├── Playlists/      # createplaylist, add2playlist, loadplaylist, etc.
    │   └── Spotify/        # spotifylink, spotifyplaylists, etc.
    ├── custom/
    │   ├── button.js       # Extended ButtonBuilder (p, s, d, fail, link helpers)
    │   ├── embed.js        # Extended EmbedBuilder (t, d, thumb, img, a, f helpers)
    │   └── numformat.js    # Number formatting
    ├── events/
    │   ├── Client/         # PremiumChecks
    │   ├── Node/           # Lavalink node events
    │   └── Players/        # playerStart, playerEmpty, playerError (Components V2 now-playing)
    ├── loaders/
    │   ├── loadClients.js
    │   ├── loadCommands.js
    │   ├── loadNodes.js
    │   ├── loadPlayerManager.js
    │   └── loadPlayers.js
    └── utils/
        ├── convert.js
        ├── emojiParser.js
        ├── errorLogger.js   # Components V2 error logging with EmbedBuilder fallback
        ├── FilterPresets.js
        ├── giveawayManager.js  # Components V2 giveaway end
        ├── lastfm.js
        ├── logger.js
        ├── nodeUtils.js
        ├── permissionCheck.js
        ├── playerUtils.js
        ├── progressbar.js
        ├── security.js
        ├── sendNoPrefixEmbed.js # Components V2 no-prefix claim with MediaGallery
        ├── SpotifyManager.js
        └── voiceConnect.js    # Components V2 voice connection errors
```

**Patterns:**
- **Extended builder classes** — `button.js` extends `ButtonBuilder`, `embed.js` extends `EmbedBuilder` with fluent helper methods
- **Components V2 everywhere** — now-playing, queue, error logs, giveaway end, no-prefix claim, voice errors all use `ContainerBuilder` + `TextDisplayBuilder` + `SeparatorBuilder` + `SectionBuilder` + `MediaGalleryBuilder`
- **Graceful fallback** — `errorLogger.js` catches Components V2 send failure and falls back to `EmbedBuilder`
- **Duplicate-message prevention** — `sendNoPrefixEmbed.js` checks recent messages before sending to avoid spam
- **Hybrid sharding** — `discord-hybrid-sharding` with ClusterClient
- **Prefix commands only** — no slash commands (prefix-based with Dokdo owner eval)
- **Kazagumo + Shoukaku** — dual Lavalink clients

---

## 3. Components V2 Patterns (Detailed)

### Now-Playing Container (`src/events/Players/playerStart.js`)
```js
const container = new ContainerBuilder();
container.addTextDisplayComponents(grandHeader);        // # Header
container.addSeparatorComponents(new SeparatorBuilder());
container.addSectionComponents(section);                 // Section with thumbnail accessory
container.addSeparatorComponents(new SeparatorBuilder());
buttonRows.forEach(row => container.addActionRowComponents(row));
// Send with:
channel.send({ components: [container], flags: MessageFlags.IsComponentsV2 });
```

### Error Logging Container (`src/utils/errorLogger.js`)
- Header + details + error message + stack trace as TextDisplayBuilder sections
- SeparatorBuilder between sections
- Fallback to EmbedBuilder if Components V2 send fails
- 10-second debounce cooldown to prevent flooding

### No-Prefix Claim (`src/utils/sendNoPrefixEmbed.js`)
- Container with header, separator, info, media gallery, separator, button row
- Duplicate detection: fetches last 15 messages, checks for existing claim message with same customId
- Updates existing message instead of sending new one

---

## 4. Reusable Concepts for BAAZ

| Concept | BAAZ Relevance |
|---------|----------------|
| Components V2 containers | P5 Container Builder — directly applicable (discord.js v14.26.4 supports it) |
| Extended ButtonBuilder/EmbedBuilder | BAAZ could benefit from centralized UI helpers |
| Graceful fallback to EmbedBuilder | Important for production stability |
| Duplicate-message prevention | Useful for persistent panels (welcome, verification) |
| Now-playing container pattern | BAAZ music now-playing could use Components V2 |
| Error logging container | BAAZ error webhook could use Components V2 |

---

## 5. Compatibility Concerns

| Concern | Detail |
|---------|--------|
| discord.js version | Beat uses 14.22.1; BAAZ uses ^14.12.1 (installed 14.26.4). Components V2 builders available in v14.15+ — **compatible** |
| No slash commands in Beat | Beat is prefix-only; BAAZ uses dual prefix + slash — patterns need adaptation |
| Kazagumo vs Riffy | Beat uses kazagumo; BAAZ uses Riffy — music client differs, but UI patterns are client-agnostic |
| MessageFlags.IsComponentsV2 | Available in discord.js v14.26.4 — compatible |
| Node.js version | Beat requires v18+; BAAZ does not lock Node version |

---

## 6. Dependencies & Security Concerns

- `dokdo` — owner eval (Jishaku-like) — security risk if exposed
- `@napi-rs/canvas` — native module, requires build tools
- Hardcoded emoji IDs in source — maintenance concern
- Components V2 requires Discord client support (all modern clients support it)

---

## 7. What Should NOT Be Copied

- Source code (study patterns only)
- `dokdo` owner eval — security risk
- Kazagumo/Shoukaku music client (BAAZ uses Riffy)
- Hardcoded emoji IDs — BAAZ already has its own emoji system

---

## 8. Possible BAAZ Integration Opportunities

| Opportunity | Relevance |
|-------------|-----------|
| P5 Container Builder | Beat's Components V2 patterns are directly applicable to BAAZ's discord.js v14.26.4 |
| Centralized UI helpers | Beat's button.js/embed.js pattern could inform BAAZ UI helpers |
| Now-playing container | BAAZ music now-playing embed could become a Components V2 container |
| Error logging with fallback | BAAZ error webhook could use Components V2 with EmbedBuilder fallback |
| Duplicate-message prevention | Useful for persistent welcome/verification panels |

---

## 9. Suggested Roadmap Candidates

- **P5 Components V2 Container Builder** — Beat is the primary reference for this phase
- UI helper centralization — Beat's button.js/embed.js pattern

---

## 10. Priority & Complexity

| Aspect | Rating |
|--------|--------|
| Priority for BAAZ | Medium (P5 is planned) |
| Complexity to adapt | Medium (UI patterns are client-agnostic, but need BAAZ-specific integration) |

---

## 11. Evidence

- README.md reviewed (198 lines)
- package.json reviewed (38 lines)
- Components V2 usage confirmed via grep (100+ matches across 10+ files)
- Key files reviewed: playerStart.js (626 lines), sendNoPrefixEmbed.js (135 lines), errorLogger.js (122 lines), voiceConnect.js (90 lines), button.js (41 lines), embed.js (36 lines)
