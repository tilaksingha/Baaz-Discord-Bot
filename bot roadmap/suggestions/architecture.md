# Suggestion — Architecture

## 1. Application Emoji Auto-Sync

**Name:** Application Emoji Auto-Sync  
**Problem or opportunity:** BAAZ uses hardcoded emoji IDs throughout source code (e.g., `<:icons_cross:1466118143301652584>`, `<:check:1466333427304497153>`). If emojis are deleted or re-uploaded, the bot displays broken emoji references.  
**Proposed behavior:** On startup, scan a central emoji definition file, upload any missing emojis to the Discord application, and update the definition file with current IDs.  
**Why it benefits BAAZ:** Reduces broken emoji references, centralizes emoji management, eliminates hardcoded IDs scattered across 50+ files.  
**Reference source:** Zyrox CV2 (`bot/utils/sync_emojis.py`, `bot/utils/emoji.py`) — uploads 144 emojis on startup and patches `emoji.py` in-place.  
**Relevant files/architecture:** `src/config/emoji.js` (existing emoji constants), all command/event files that use hardcoded emoji strings.  
**Dependencies:** discord.js application emoji API (`guild.emojis.create` or REST `POST /applications/{application.id}/emojis`).  
**Compatibility risks:** Requires `Manage Emojis and Stickers` permission or application ownership; emoji names must be unique within the application.  
**Priority:** Medium  
**Estimated complexity:** Medium  
**Status:** Proposed

---

## 2. Centralized UI Helper Module

**Name:** Centralized UI Helper Module  
**Problem or opportunity:** EmbedBuilder and ButtonBuilder patterns are repeated across 50+ command files with no shared helpers.  
**Proposed behavior:** Create `src/utils/uiHelpers.js` with shared functions for common embed patterns (success, error, warning, info embeds; button rows; action rows).  
**Why it benefits BAAZ:** Consistent UI, reduced duplication, easier branding changes.  
**Reference source:** Beat (`src/custom/button.js`, `src/custom/embed.js`) — extended builder classes with fluent helper methods.  
**Relevant files/architecture:** All command files under `src/commands/`, `src/events/`.  
**Dependencies:** None (discord.js built-in).  
**Compatibility risks:** Low — additive only, no existing behavior changes.  
**Priority:** Medium  
**Estimated complexity:** Low  
**Status:** Proposed

---

## 3. Components V2 Migration for Now-Playing

**Name:** Components V2 Migration for Now-Playing  
**Problem or opportunity:** BAAZ's music now-playing uses EmbedBuilder + ActionRowBuilder (Components V1). Components V2 containers offer sections, text displays, separators, and media galleries for richer layouts.  
**Proposed behavior:** Migrate music now-playing to Components V2 ContainerBuilder with graceful EmbedBuilder fallback.  
**Why it benefits BAAZ:** Richer music UI, consistent with modern Discord UI patterns.  
**Reference source:** Beat (`src/events/Players/playerStart.js`) — Components V2 now-playing container with section thumbnail accessory and button rows.  
**Relevant files/architecture:** `src/commands/Music/now.js`, `src/events/playerStart.js`, `src/utils/lavalink.js`.  
**Dependencies:** discord.js v14.15+ (installed 14.26.4 — compatible).  
**Compatibility risks:** Older Discord clients may not render Components V2; fallback to EmbedBuilder required.  
**Priority:** Medium  
**Estimated complexity:** Medium  
**Status:** Proposed (part of P5)

---

## 4. Dashboard / Web UI for Guild Settings

**Name:** Web Dashboard for Guild Settings  
**Problem or opportunity:** All BAAZ configuration is prefix/slash-command based. A web UI would make configuration more accessible for non-technical server admins.  
**Proposed behavior:** Add a lightweight web dashboard (Express + frontend) for per-guild settings (logging, automod, greet, verification).  
**Why it benefits BAAZ:** Easier configuration, premium feature potential, modern admin experience.  
**Reference source:** Zyrox CV2 (Next.js 14 dashboard + FastAPI backend + Discord OAuth2).  
**Relevant files/architecture:** Would require new web server; BAAZ currently has Express in dependencies but unused.  
**Dependencies:** Express, OAuth2, session management, database read/write from web process.  
**Compatibility risks:** High — new infrastructure, hosting, security considerations.  
**Priority:** Low  
**Estimated complexity:** High  
**Status:** Proposed
