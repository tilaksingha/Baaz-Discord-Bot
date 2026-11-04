# BAAZ Development Rules

Permanent rulebook. Every future coding agent working on BAAZ must follow these rules.

---

## Mandatory Pre-Implementation Steps

1. **Read `bot changelogs/started_from_here.md`** — understand project identity, stack, state, and constraints.
2. **Read `bot roadmap/README.md`** — understand the roadmap system.
3. **Read `bot roadmap/CURRENT_STATE.md`** — understand what is already implemented.
4. **Read the relevant roadmap phase** under `bot roadmap/phases/` — understand the specific objectives.
5. **Inspect the current source before implementation** — never assume behavior; read the actual files.
6. **Preserve existing working functionality** — do not break completed batches (P0–P3).

## Implementation Rules

7. **Work in the smallest safe batch** — one logical change set at a time.
8. **Do not modify `package.json`, `package-lock.json`, `.env`, database models, or configurations** unless explicitly authorized.
9. **Do not deploy, restart, or connect to production.**
10. **Do not perform live Discord actions.**
11. **Do not execute destructive operations.**
12. **Clearly distinguish** implemented, verified, pending, planned, and proposed features.
13. **Never claim unverified work as completed.**
14. **Never begin the next phase without authorization.**

## Testing Rules

15. **Run relevant focused tests** for the area being modified.
16. **Run `npm test` after modifications when feasible.**
17. **Record exact test results** (pass/fail counts) in the changelog entry.
18. Tests must never connect to Discord or MongoDB (use stubs/mocks following existing test conventions).

## Documentation Rules

19. **Create a new changelog entry** for every batch in `bot changelogs/<category>/YYYY-MM-DD_<phase>_<slug>.md`.
20. **Update `bot changelogs/CHANGELOG_INDEX.md`** to link to the new entry.
21. **Update `CURRENT_STATE.md` and the phase document** when implementation status changes.
22. **Record new discoveries** in the appropriate reference or suggestion document.
23. **Do not overwrite historical changelog entries.**
24. **Documentation must remain consistent with the actual project** — no unsupported claims.

## Safety Rules

25. Work exclusively within the BAAZ workspace and the two documentation directories (`bot changelogs`, `bot roadmap`).
26. Do not modify or delete existing documentation without inspecting it first.
27. Do not fabricate implementation details, test results, reference findings, or project states.
28. Do not assume a feature exists merely because it is in the roadmap.
