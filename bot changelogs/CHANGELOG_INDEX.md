# BAAZ Changelog Index

All changelog entries are listed newest first. Each entry lives in a categorized subfolder under `bot changelogs/`.

## Entries

| Date | Batch / Phase | Type | File | Summary |
|------|--------------|------|------|---------|
| 2026-11-04 | P4.8 NoPrefix, Multi-Webhook Logs, Map & Translate | feature | `features/2026-11-04_p48_noprefix_webhooks_map_translate.md` | Multi-channel NoPrefix distribution, 4 public webhook categories, map preview repair (OSM), full-text translation repair; 21 tests added; 431 total passing |
| 2026-11-03 | P4.5 Utilities & Logging Upgrades | feature | `features/2026-11-03_p45_utilities_logging.md` | Implemented map/truth/dare slash commands; audited bot logging (12-channel discrepancy); 15 tests added; 410 total passing |
| 2026-11-03 | P4.4 Verification Embed Customization | feature | `features/2026-11-03_p44_verification_embed.md` | Implemented verification embed customization (title, description, color, footer); 18 tests added; 395 total passing |
| 2026-11-03 | P4 Welcome Embeds | feature | `features/2026-11-03_p4_welcome_embeds.md` | Implemented welcome/greet/leave/boost embed customization; 17 tests added; 377 total passing |
| 2026-11-03 | P4.6 Playlist Additions | feature | `features/2026-11-03_p46_playlist-additions.md` | Implemented addcurrent, addqueue, addplaylist commands; added addSongs to playlistManager; 25 tests added; 360 total passing |
| 2026-11-03 | Reference feature discovery & gap analysis | reference_audit | `reference_audits/2026-11-03_reference_feature_gap_analysis.md` | Audited Beat and Zyrox CV2 for missing features; identified 12 feature categories; produced ADOPT/DEFER/IGNORE recommendations |
| 2026-11-03 | Documentation Foundation | documentation | `2026-11-03_doc_foundation.md` | Established documentation system: changelog + roadmap directories, started_from_here.md, roadmap documents, reference source audits, future suggestions |

## How to Add a New Entry

1. Create a new Markdown file in the appropriate subfolder (`features/`, `fixes/`, `upgrades/`, `removals/`, `refactors/`, `tests/`, `compatibility/`, `reference_audits/`).
2. Filename: `YYYY-MM-DD_<phase>_<descriptive-slug>.md`
3. Include all required fields (see `README.md`).
4. Add a row to this index table (newest first).
5. Never overwrite or edit historical entries.
