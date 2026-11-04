# Suggestion — Features

## 1. Slash Versions of Map, Truth, Dare

**Name:** Slash Versions of Map, Truth, Dare  
**Problem or opportunity:** map, truth, and dare are prefix-only commands. Slash versions would improve discoverability and modernize the command surface.  
**Proposed behavior:** Add `data` (SlashCommandBuilder) and `slashRun` to each command file following the dual-command pattern in `docs/dual-command-guide.md`.  
**Why it benefits BAAZ:** Modern command experience, prefix/slash parity.  
**Reference source:** None (internal BAAZ need).  
**Relevant files/architecture:** `src/commands/Info/map.js`, `src/commands/Fun And Games/truth.js`, `src/commands/Fun And Games/dare.js`, `src/handlers/slashManager.js`.  
**Dependencies:** None (discord.js SlashCommandBuilder).  
**Compatibility risks:** Consumes 3 of 12 remaining slash command slots (88/100 used).  
**Priority:** Low-Medium  
**Estimated complexity:** Low  
**Status:** Proposed (part of P4.5)

---

## 2. Welcome/Leave/Boost Embed Customization Commands

**Name:** Welcome/Leave/Boost Embed Customization  
**Problem or opportunity:** Welcome, greet, leave, and boost embeds are not customizable per guild.  
**Proposed behavior:** Add embed customization fields (title, description, color, thumbnail, image, footer) to relevant schemas and commands.  
**Why it benefits BAAZ:** Server-specific branding, improved user experience.  
**Reference source:** Zyrox CV2 (`welcome.py`, `joindm.py`), Olympus (`welcome.py`).  
**Relevant files/architecture:** `src/models/GreetSchema.js`, `src/models/MemberJoinDM.js`, `src/events/automations.js`, `src/events/memberjoin.js`, `src/events/logging.js`.  
**Dependencies:** None (Mongoose schema changes).  
**Compatibility risks:** Low — optional fields, defaults preserve existing behavior.  
**Priority:** High (part of P4)  
**Estimated complexity:** Medium  
**Status:** Proposed (part of P4)

---

## 3. Verification Embed Customization

**Name:** Verification Embed Customization  
**Problem or opportunity:** Verification embed uses hardcoded title "Server Verification Required" with no per-guild customization.  
**Proposed behavior:** Add optional embed customization fields to `VerificationConfig` schema; use defaults when no custom config exists.  
**Why it benefits BAAZ:** Server-specific verification branding, consistent with P4 customization principles.  
**Reference source:** Zyrox CV2 (`verification.py`).  
**Relevant files/architecture:** `src/models/VerificationConfig.js`, `src/utils/verification.js` (buildVerifyPanel), `src/commands/Verification/verification.js`.  
**Dependencies:** None (Mongoose schema changes).  
**Compatibility risks:** Low — optional, default-preserving. Must not change button customIds (`verify_btn`, `verify_captcha`).  
**Priority:** High (part of P4.4)  
**Estimated complexity:** Medium  
**Status:** Proposed (part of P4.4)

---

## 4. Playlist addqueue / addplaylist / addcurrent

**Name:** Playlist Queue Integration  
**Problem or opportunity:** PMIX plays playlists but cannot add queue/current-track to playlists.  
**Proposed behavior:** Add `addqueue` (add current queue to playlist), `addplaylist` (playlist workflow integration), `addcurrent` (add currently playing track) to playlist manager and commands.  
**Why it benefits BAAZ:** Complete playlist workflow, user convenience.  
**Reference source:** Beat (`add2playlist` command — add currently playing track or search query to playlist).  
**Relevant files/architecture:** `src/models/playlist.js`, `src/utils/playlistManager.js`, `src/commands/Playlist/pmix.js`, `src/commands/Playlist/`.  
**Dependencies:** None (Mongoose + existing playlist infrastructure).  
**Compatibility risks:** Low — must avoid duplicate entries and queue-order regressions.  
**Priority:** Medium (part of P4.6)  
**Estimated complexity:** Medium  
**Status:** Proposed (part of P4.6)

---

## 5. 12th Logging Channel Type (invite-log)

**Name:** Dedicated Invite Log Channel  
**Problem or opportunity:** The roadmap references "12 logging channels covering startup-log through invite-log" but only 7 DB log types exist; invite create/delete goes to server-logs.  
**Proposed behavior:** Evaluate adding `invite` as a distinct log type with its own channel, or document that invite logging via server-logs is sufficient.  
**Why it benefits BAAZ:** Granular logging control, addresses roadmap discrepancy.  
**Reference source:** None (internal BAAZ need).  
**Relevant files/architecture:** `src/models/LoggingSchema.js`, `src/utils/loggingEngine.js` (TYPES, CHANNEL_NAMES), `src/events/logging.js` (inviteCreate, inviteDelete).  
**Dependencies:** None (Mongoose + logging engine changes).  
**Compatibility risks:** Low — additive new type.  
**Priority:** Low  
**Estimated complexity:** Low  
**Status:** Proposed (part of P4.5)
