# Roadmap Phase P5 — Components V2 / Container Builder

**Status:** Planned (not implemented)  
**Last updated:** 2026-11-03  
**Related:** `bot changelogs/started_from_here.md`, `bot roadmap/CURRENT_STATE.md`

---

## Objective

Develop a Components V2 Container Builder using Discord.js-compatible Components V2 structures, informed by Beat (a Node.js music bot with built-in Components V2). Build reusable component templates, embed/container previews, and centralized UI helpers for BAAZ's moderation, music, tickets, giveaways, verification, and utility systems — with a compatibility and migration strategy.

---

## Critical Compatibility Finding (Verified)

| Item | Beat | BAAZ |
|------|------|------|
| discord.js version | 14.22.1 | ^14.12.1 (installed: 14.26.4) |
| Components V2 builders | ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, SectionBuilder, MediaGalleryBuilder | Available in v14.15+, so **available in v14.26.4** |
| MessageFlags.IsComponentsV2 | Used extensively | Available in v14.26.4 |
| Node.js requirement | v18+ | Not locked |

**Conclusion:** Beat's Components V2 implementation is **conceptually compatible** with BAAZ's discord.js v14.26.4. Both are discord.js v14. Components V2 builders are available. However, Beat's implementation must be inspected for actual compatibility before integration — do not assume automatic compatibility.

---

## Beat's Components V2 Patterns (Observed in Source)

| Pattern | File | Description |
|---------|------|-------------|
| Now-playing container | `src/events/Players/playerStart.js` | ContainerBuilder with TextDisplayBuilder (header, title, info), SeparatorBuilder, SectionBuilder (with thumbnail accessory), ActionRowBuilder buttons, MessageFlags.IsComponentsV2 |
| Button interaction responses | `src/events/Players/playerStart.js` | Ephemeral Components V2 containers for like, loop, shuffle, queue, autoplay responses |
| Error logging container | `src/utils/errorLogger.js` | ContainerBuilder with TextDisplayBuilder sections, separator, fallback to EmbedBuilder on failure |
| No-prefix claim embed | `src/utils/sendNoPrefixEmbed.js` | ContainerBuilder with header, separator, info, media gallery, button row, duplicate-message detection |
| Voice connection errors | `src/utils/voiceConnect.js` | ContainerBuilder with TextDisplayBuilder for connection error messages |
| Giveaway end container | `src/utils/giveawayManager.js` | ContainerBuilder with TextDisplayBuilder, SeparatorBuilder |
| Custom button class | `src/custom/button.js` | Extended ButtonBuilder with helper methods (p, s, d, fail, link) |
| Custom embed class | `src/custom/embed.js` | Extended EmbedBuilder with helper methods (t, d, thumb, img, a, f) |
| Error handling pattern | Multiple files | Try/catch with fallback embed when Components V2 fails |

**Key architectural insight:** Beat uses Components V2 for rich interactive messages (now-playing, queue, error logs) with a fallback to EmbedBuilder when Components V2 sending fails. BAAZ should adopt the same graceful degradation pattern.

---

## Potential Scope for BAAZ P5

1. **Container-based message construction** — reusable `buildContainer()` helper
2. **Reusable component templates** — now-playing, queue, error, verification panel, welcome embed
3. **Embed/container previews** — test command to preview containers before deploying
4. **Component layouts** — Button, Section, TextDisplay, Separator, MediaGallery, ActionRow
5. **System-specific patterns** — moderation, music, tickets, giveaways, verification, utility
6. **Centralized UI helpers** — `src/utils/uiHelpers.js` or similar
7. **Compatibility and migration strategy** — fallback to EmbedBuilder, version requirements, slash slot planning

---

## Slash Command Capacity Consideration

- 88/100 slash commands currently used
- 12 slots remaining
- Components V2 previews (if slash-based) would consume slots — prefer prefix-only or consolidate under existing commands

---

## Suggested Approach (Not Yet Approved)

1. Create `src/utils/containerBuilder.js` — centralized Components V2 container construction
2. Create reusable templates for now-playing, queue, error, and verification panels
3. Implement graceful fallback to EmbedBuilder when Components V2 is unavailable or fails
4. Add component interaction handling in `src/handlers/buttonHandler.js` or `src/events/interactionCreate.js`
5. Document migration path from EmbedBuilder-based messages to ContainerBuilder

---

## What Must NOT Be Assumed

- Beat's code can be copied into BAAZ (do not copy source code)
- Beat's implementation is automatically compatible (verify version and API surface)
- All of Beat's Components V2 features are needed for BAAZ (selectively adopt)
