# BAAZ Roadmap System

This directory is the permanent development roadmap for BAAZ (v2.0+). It represents the staged plan from P0 (completed) through P5 (planned).

## Directory Structure

| File / Folder | Purpose |
|---------------|---------|
| `MASTER_ROADMAP.md` | Full staged plan P0→P5 with objectives and status |
| `CURRENT_STATE.md` | Verified snapshot of what exists in code right now |
| `DEVELOPMENT_RULES.md` | Permanent rulebook every future coding agent must follow |
| `REFERENCE_SOURCE_INDEX.md` | Index of audited reference sources |
| `phases/` | One document per phase (P4, P4.4, P4.5, P4.6, P5) |
| `reference_audits/` | One document per reference source (Olympus, Payment OG, Zyrox CV2, Beat) |
| `suggestions/` | Permanent idea bank (architecture, features, UX, reliability, scalability, premium) |

## How to Use This Roadmap

1. Read `CURRENT_STATE.md` to understand what is already implemented.
2. Read `MASTER_ROADMAP.md` to understand the full plan.
3. Read `DEVELOPMENT_RULES.md` before writing any code.
4. Read the relevant phase document under `phases/` before starting work.
5. Check `reference_audits/` for evidence-based findings on external sources.
6. Check `suggestions/` for ideas, but do not automatically promote them into the roadmap.

## Status Legend

| Status | Meaning |
|--------|---------|
| Completed | Implemented, tested, and verified |
| Planned | Approved in the roadmap, not yet implemented |
| Proposed | Idea under consideration, not yet approved |
| Deferred | Postponed, may be revisited later |

## Relationship to Changelog

Every completed batch produces a changelog entry in `bot changelogs/`. Roadmap status documents are updated when a phase transitions from Planned → Completed.
