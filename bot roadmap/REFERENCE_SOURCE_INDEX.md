# BAAZ Reference Source Index

Index of audited reference sources. Full audits live in `bot roadmap/reference_audits/`.

---

## Located Reference Sources

| # | Source | Location | Stack | License | Audit Document |
|---|--------|----------|-------|---------|----------------|
| 1 | **Olympus** | `olympus-bot-main/olympus-bot-main/` | Python, discord.py v2.4.0, Wavelink v3.4.1, aiosqlite | Custom (no commercial use, no redistribution, no modification without paid license) | `reference_audits/olympus.md` |
| 2 | **Payment OG** | `Payment Og/` | Node.js, discord.js v14.26.2, mongoose v9.4.1, express v5, winston | ISC | `reference_audits/payment_og.md` |
| 3 | **Zyrox CV2** | `Reference another bot ZyroX-CV2-AIO-With-Dashboard/ZyroX-CV2-AIO-With-Dashboard-main/` | Python discord.py v2, FastAPI, Next.js 14, Tailwind CSS | MIT | `reference_audits/zyrox_cv2.md` |
| 4 | **Beat** | `Reference Beat MusicBotJS/` | Node.js, discord.js 14.22.1, kazagumo, shoukaku, mongoose | Not specified in README | `reference_audits/beat.md` |

---

## Reference Sources Not Located

None — all four known reference sources are present in the workspace.

---

## How to Use Reference Audits

- Read the audit for concepts worth studying (architecture, patterns, reusable ideas).
- **Do not copy source code into BAAZ.**
- **Do not blindly recommend entire systems.**
- Determine which patterns are: directly reusable conceptually, adaptable with significant changes, incompatible, or not useful.
- Record integration opportunities in `bot roadmap/suggestions/`.
