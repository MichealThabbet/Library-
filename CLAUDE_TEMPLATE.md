# CLAUDE.md
<!-- Template from the kit. Rename to CLAUDE.md only if the repository has none; otherwise copy the sections you need into the existing one. Keep it under 200 lines: only what Claude cannot find by reading the code. -->

# Commands (fill in the exact ones)
- Install:
- Run the app:
- Run all tests:
- Run one test file:
- Build / typecheck / lint:

# Project state
- Current state, decisions and plan: .claude/state/PROJECT_STATE.md (update it before finishing any session)
- Daily log, append-only: .claude/state/LOG.md (`## YYYY-MM-DD` once per day, then one `### HH:MM` entry per piece of work)
- Handoff, generated at the end of every session: `node .claude/scripts/takeover.js handoff` -> .claude/state/HANDOFF.md
- Standing rules of the kit: .claude/rules/kit-rules.md (one repository per session, one writer, safety)
- Requirements and progress: .claude/state/features.json (passing only with evidence; `node .claude/scripts/takeover.js progress`)
- Final only after: passing with evidence, an independent review (`review` field), and the owner's approval (`takeover.js approve <ID>`, never by Claude)
- Locked, do not touch without the owner: .claude/locked.txt
- Map of files: .claude/state/repo-map.md (generated; do not edit)

# Skills to use in this project (fill in)
- Code: software-build-standard. Before delivery: delivery-gate. New stage: plan-first-feasibility.
-

# Conventions (only the ones the code does not show)
-

# Gotchas (every mistake that happened twice becomes one line here)
- Read files with the Read tool; other ways are not recorded by the read log.
- Make the smallest change that does the job; no unrequested files, layers or features.
- Never change a test to make it pass; if the test is wrong, say why.
- Reorganize with the safe-reorganize skill. Never delete or move before verify-copy.js reports IDENTICAL and the owner says yes.
-

# Owner
- Eng. Mishel. Reply in simple Egyptian Arabic, result first, end with اتأكدت من / ما اتأكدتش من.
