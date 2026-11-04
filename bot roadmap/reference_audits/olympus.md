# Reference Source Audit — Olympus

**Source location:** `olympus-bot-main/olympus-bot-main/` (inside BAAZ workspace)  
**Audit date:** 2026-11-03  
**Audited by:** Documentation foundation batch

---

## 1. Actual Technology Stack & Versions

| Layer | Technology | Version |
|-------|-----------|---------|
| Language | Python | 3.10+ |
| Discord library | discord.py | v2.4.0 |
| Lavalink client | Wavelink | v3.4.1 |
| Database | aiosqlite | SQLite (async) |
| Entry point | `main.py` | — |
| Config | `utils/config.py`, `config.yml` | — |

---

## 2. Architecture & Design Patterns

- **Cog-based architecture** — discord.py `ext.commands.Cog` pattern; features grouped into cog files under `cogs/commands/` (music.py, automod.py, moderation.py, welcome.py, etc.) and `cogs/events/` (on_guild.py, greet2.py, etc.)
- **Owner-only prefix** — `$` prefix; owner IDs in `utils/config.py`
- **No centralized emoji/color setup** — emojis and embed colors are manually updated in each file (documented as a weakness)
- **Command logging via webhook** — command logs sent to a webhook URL in `main.py`
- **Guild join/leave logging** — channel IDs configured in `cogs/events/on_guild.py`
- **SQLite databases** — one `.db` file per feature (afk.db, automod.db, welcome.db, etc.) under `cogs/db/`
- **Lavalink v4 recommended** for music, public Lavalink listed as fallback

---

## 3. Relevant Folder/File Locations

```
olympus-bot-main/
├── cogs/
│   ├── commands/
│   │   ├── welcome.py      # Welcome/greet commands
│   │   ├── music.py        # Music system (Lavalink)
│   │   ├── automod.py      # AutoMod
│   │   ├── map.py          # Map command (geocode)
│   │   ├── moderation.py   # Moderation commands
│   │   ├── general.py      # Utility commands
│   │   ├── fun.py          # Fun commands
│   │   └── ... (15 categories, 400+ commands)
│   ├── events/
│   │   ├── on_guild.py     # Guild join/leave events
│   │   ├── greet2.py       # Greet events
│   │   └── ...
│   ├── moderation/
│   │   ├── ban.py, kick.py, lock.py, etc.
│   └── ...
├── core/
│   ├── Olympus.py          # Bot client class
│   ├── Cog.py              # Base cog
│   └── Context.py          # Custom context
├── db/                     # SQLite databases (one per feature)
├── utils/
│   ├── config.py           # Configuration
│   ├── Tools.py            # Prefix and shared tools
│   └── config_loader.py
├── main.py                 # Entry point
├── config.yml              # Config file
└── README.md
```

---

## 4. Feature Implementations Worth Studying

| Feature | Relevance to BAAZ |
|---------|-------------------|
| Welcome system (`welcome.py`) | Welcome messages with embeds — similar to BAAZ P4 goals |
| Greet events (`greet2.py`) | Member join greeting — similar to BAAZ greet/automations |
| Map command (`map.py`) | Geocode + static map — similar to BAAZ map command |
| AutoMod (`automod.py`) | Moderation automation — similar to BAAZ P3 AutoMod |
| Moderation commands | Ban, kick, mute, lock, warn, snipe — similar to BAAZ |
| Music system (`music.py`) | Lavalink-based music — similar to BAAZ P0-P2 |
| Command logging | Webhook-based command logging — similar to BAAZ slashManager |
| Guild join/leave events | Webhook notifications — similar to BAAZ Join logs/left log |

---

## 5. Reusable Concepts for BAAZ

- **Welcome embed customization** — Olympus welcome.py shows a pattern for configurable welcome messages (relevant to P4)
- **Map command implementation** — Olympus map.py shows geocode + static map approach (relevant to P4.5 map audit)
- **Cog-based feature organization** — grouping commands by feature area (BAAZ already uses folder categories)
- **Webhook-based command logging** — BAAZ already does this via slashManager
- **Guild join/leave webhooks** — BAAZ already has Join logs.js and left log.js

---

## 6. Compatibility Concerns

| Concern | Detail |
|---------|--------|
| Language mismatch | Olympus is Python (discord.py); BAAZ is Node.js (discord.js) — patterns are conceptually reusable but code cannot be ported directly |
| Database mismatch | Olympus uses SQLite (aiosqlite); BAAZ uses MongoDB (Mongoose) — schema patterns differ |
| License restriction | Olympus uses a **custom license**: no commercial use, no redistribution, no modification without paid license — concepts may be studied but **code must not be copied** |
| No centralized UI | Olympus lacks centralized emoji/embed color setup (documented weakness) — BAAZ has `config.js` with centralized color and emoji |

---

## 7. Dependencies & Security Concerns

- Custom license restricts use — do not copy code
- Public Lavalink fallback — security implications for music traffic
- SQLite file-per-feature — not applicable to BAAZ's MongoDB

---

## 8. What Should NOT Be Copied

- Source code (license restriction + language mismatch)
- SQLite database pattern (BAAZ uses MongoDB)
- discord.py-specific patterns (Cog base class, decorators)

---

## 9. Possible BAAZ Integration Opportunities

| Opportunity | Relevance |
|-------------|-----------|
| Welcome embed customization pattern | Study Olympus welcome.py for embed customization ideas (P4) |
| Map command geocode approach | Study Olympus map.py for failure-point identification (P4.5) |
| Webhook command logging pattern | BAAZ already implements this — no action needed |

---

## 10. Suggested Roadmap Candidates

- P4 welcome embed customization — study Olympus welcome.py for embed customization patterns
- P4.5 map command audit — study Olympus map.py for failure points

---

## 11. Priority & Complexity

| Aspect | Rating |
|--------|--------|
| Priority for BAAZ | Low-Medium (conceptual reference only) |
| Complexity to adapt | Medium (language + database mismatch) |

---

## 12. Evidence

- README.md reviewed (127 lines)
- File tree extracted from `file_tree.txt` (2122 lines) showing full Olympus structure
- License: Custom (no commercial use, no redistribution, no modification without paid license)
