# BAAZ Changelog System

This directory is the permanent changelog archive for BAAZ (v2.0+). Every future coding batch must produce a new Markdown changelog entry here.

## Directory Structure

| Folder | Purpose |
|--------|---------|
| `features/` | New user-facing or developer-facing features added |
| `fixes/` | Bug fixes and defect corrections |
| `upgrades/` | Dependency upgrades, performance improvements, reliability hardening |
| `removals/` | Features, commands, or code paths removed |
| `refactors/` | Internal restructure with no behavior change |
| `tests/` | Test additions, coverage expansions, test infrastructure |
| `compatibility/` | Breaking changes, dependency version changes, API compatibility notes |
| `reference_audits/` | Findings from auditing external reference sources |

## Changelog Entry Format

Each entry file must include:

- **Date** — YYYY-MM-DD
- **Batch / phase** — e.g. P4, P4.4, P4.5, documentation foundation
- **Type of change** — feature | fix | upgrade | removal | refactor | test | compatibility | reference_audit
- **Objective** — what the change set out to do
- **Files modified** — relative paths from workspace root
- **Changes made** — description of what changed
- **Existing behavior preserved** — what was intentionally left unchanged
- **Tests executed** — which test files were run
- **Exact test results** — pass/fail counts, e.g. "335 passing, 0 failures"
- **Known limitations** — what is not yet verified or not covered
- **Live testing required** — yes/no + notes, if applicable
- **Next steps** — follow-up work

## Filename Convention

`YYYY-MM-DD_<phase>_<descriptive-slug>.md`

Example: `2026-11-03_p4_welcome-embed-foundation.md`

Do not overwrite historical entries. Update `CHANGELOG_INDEX.md` to link to each new entry.

## Documents in this directory

- `started_from_here.md` — Permanent starting-point document for coding agents (project state at documentation commencement)
- `CHANGELOG_INDEX.md` — Index of all changelog entries, newest first
- `2026-11-03_doc_foundation.md` — Initial entry: documentation foundation batch
