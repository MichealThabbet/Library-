# CLAUDE.md

# Commands
- Install: `cd toolkit-verification && npm install --no-audit --no-fund && npx playwright install --with-deps chromium` (from .github/workflows/verify-monastery-toolkit.yml)
- Run the app: ناقص
- Run all tests: `cd toolkit-verification && npm test` (CI runs `xvfb-run -a npm test`)
- Run one test file: ناقص
- Build / typecheck / lint: ناقص
- Archive extraction: GitHub Actions workflows `extract-app-archives.yml`, `extract-incoming-archives.yml`, `process.yml` (run from the Actions tab)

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
