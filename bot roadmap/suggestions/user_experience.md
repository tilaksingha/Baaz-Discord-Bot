# Suggestion — User Experience

## 1. Join DM Embed Customization

**Name:** Join DM Embed Customization  
**Problem or opportunity:** Member join DMs use a hardcoded EmbedBuilder in `src/events/memberjoin.js` with no per-guild customization.  
**Proposed behavior:** Allow guilds to customize the join DM embed (title, description, buttons) via MemberJoinDM schema or GreetSchema extension.  
**Why it benefits BAAZ:** Personalized onboarding, server-specific welcome experience.  
**Reference source:** Zyrox CV2 (`joindm.py`).  
**Relevant files/architecture:** `src/models/MemberJoinDM.js`, `src/events/memberjoin.js`.  
**Dependencies:** None (Mongoose schema changes).  
**Compatibility risks:** Low — optional customization, defaults preserve existing DM behavior.  
**Priority:** Medium  
**Estimated complexity:** Medium  
**Status:** Proposed (part of P4)

---

## 2. Boost Embed (Dedicated)

**Name:** Dedicated Boost Embed  
**Problem or opportunity:** Boost add/remove notifications go through generic server-logs embeds; no dedicated boost embed with boost-specific styling.  
**Proposed behavior:** Create a dedicated boost notification embed with boost count, tier info, and celebratory styling.  
**Why it benefits BAAZ:** Recognizes boosters, improves server engagement.  
**Reference source:** Zyrox CV2 (`booster.py` — booster perks).  
**Relevant files/architecture:** `src/events/logging.js` (guildMemberUpdate boost handling), `src/utils/loggingEngine.js` (server log type).  
**Dependencies:** None.  
**Compatibility risks:** Low — additive, existing boost logging preserved.  
**Priority:** Medium (part of P4)  
**Estimated complexity:** Low  
**Status:** Proposed (part of P4)

---

## 3. Leave Embed Customization

**Name:** Leave Embed Customization  
**Problem or opportunity:** Member leave notifications use generic member-logs embeds; no dedicated leave embed with per-guild customization.  
**Proposed behavior:** Add leave embed configuration (channel, message, embed customization) similar to greet.  
**Why it benefits BAAZ:** Consistent welcome/leave experience, server-specific goodbye messages.  
**Reference source:** Olympus (`welcome.py`), Zyrox CV2 (`welcome.py`).  
**Relevant files/architecture:** `src/events/left log.js`, `src/events/logging.js` (member-logs), `src/models/GreetSchema.js` (could extend or new LeaveSchema).  
**Dependencies:** None.  
**Compatibility risks:** Low — additive.  
**Priority:** Medium  
**Estimated complexity:** Medium  
**Status:** Proposed (part of P4)
