---
name: project-takeover
description: Takes over an existing project at the start of a session for Eng. Mishel - reads the whole repository for real (enforced by hooks), understands it, separates done from remaining, tests, fixes, organizes safely, writes the completion and closing plan, reviews it all as a hostile expert, then reports. Use when the session-start message says FIRST TAKEOVER or RETURNING SESSION, or when he opens an existing project you do not know. Do NOT use for a plain question about the code, for a one-line edit in a project already taken over, or in a session with several repositories (hooks do not run there).
---

# Project takeover

The owner rejects claims of reading. In this repository hooks record every file you open with the Read tool and refuse to let you finish while a required file is unread, partly read, or changed since you read it. Work with that, not around it.

## 1. Read everything, for real
- Start with `.claude/state/repo-map.md` (files by folder, line counts, main symbols) and the CLAUDE.md files.
- Open every file in `.claude/state/required.json` with the **Read** tool. Long files: read in consecutive parts until every line is covered. Never use cat, type, Get-Content or a script to "read" a file: those are not recorded and do not count.
- Check progress any time: `node .claude/scripts/takeover.js status`.
- Large files (over 1 MB) and generated, binary or vendor files are listed but not required. Open them only if the work needs them, and say so.
- **Capped first read:** in a large repository the first read covers only the most important files, up to the limits in `.claude/takeover.json` (default 150 files / 20,000 lines): records, guides, manifests, entry points, shallow paths first. The rest is listed under `notRead` in `required.json`. List those folders in PROJECT_STATE.md under "Not read yet", and open a file from them before you change or judge it. Raise the limits only on the owner's word.

## 2. Understand the project
Write down what it does, for whom, how it is split (modules, layers, data), how it runs and is deployed, and the conventions the code actually follows (not what old documents claim).

## 3. Done and remaining, from the code
For each feature or module: built and working / built but broken / partly built / not started. The evidence is the code and the tests you run, never a status file that says "done". Where a record and the code disagree, the code wins; list the disagreement.

## 4. Test what exists
- Find how the project is checked: tests, build, typecheck, lint, running the app. Run them and keep the command and the last lines of output.
- Write the command that best proves the project works into `.claude/check.json` as `{"command": "...", "timeoutSeconds": 600}`. From then on a Stop hook runs it after every turn in which files were edited, and blocks finishing while it fails.
- No tests at all: say so, and add the smallest real check you can (a build, a smoke run).

## 5. Fix on your own
Fix clear defects at the root: failing tests, crashes, broken imports, security holes, missing validation. One change at a time, run the check after each. Never edit or delete a test to make it pass; if a test is wrong, say so. Anything that changes behaviour the owner approved, adds a feature, or changes scope goes to the plan as «اقتراح».

## 6. Organize the contents
Organize directly (folders, names, duplicates, stray files) using the **safe-reorganize** skill: copy to the new place, prove the copy with `verify-copy.js`, show the old tree, the new tree and the match report, and only then ask «أمسح القديم؟». A hook asks the owner before any delete or move command runs.

## 7. Completion and closing plan, and the feature list
- Stages from now to handover. Each stage: what is built, its done-condition as a check that can fail, what the owner must do or decide, and the order. Include the organization still pending and every «اقتراح».
- Write `.claude/state/features.json`: every requirement or stage of the project, one item each, `{"items":[{"id":"F1","title":"...","status":"failing","evidence":"","review":""}]}`. An item becomes `passing` only after its test passes, with the command and result in `evidence` (the Stop hook refuses `passing` without evidence). Progress is `node .claude/scripts/takeover.js progress`, computed, never estimated. Work on one item at a time.
- An item is final only after three steps, in order: (1) `passing` with evidence; (2) an independent review: the `hostile-reviewer` agent (after the owner agrees to its cost) or a reviewer the owner names, with the result path or summary in `review`; (3) the owner's approval: run `node .claude/scripts/takeover.js approve <ID>`; it refuses without (1) and (2), and a permission prompt asks the owner, whose Yes is the approval. Never write approvals.json, never add an approval field or a "final" status to features.json, and never call an item final, closed or «معتمد» before step 3.
- When the plan adds new work (a new feature, stage or project), create the empty file `.claude/state/PLAN_PENDING` after writing it. While it exists, hooks ask the owner before any edit to project files. When he approves the plan in the chat, delete it (the delete prompt is his confirmation).
- If the owner named things that must not change (approved design, texts, data, structure), list them in `.claude/locked.txt`, one path or glob per line. Hooks ask him before any edit to them.

## 8. Hostile review before reporting
Review everything above as an expert whose aim is to reject it: anything claimed without evidence, any file not really understood, any test not run, any fix not re-tested, any requirement missed. Fix what fails. A separate read-only reviewer (`hostile-reviewer` agent) gives a fresh view but costs extra usage: offer it in one line with its rough cost, and use it only after the owner agrees.

## 9. Write the state file and close the read
Write `.claude/state/PROJECT_STATE.md` with these sections:
1. What the project is (2-5 lines)
2. How to run and check it (exact commands)
3. Modules: status table with evidence
4. Defects found: fixed (with test) / open
5. Organization done and pending
6. Decisions and open questions for the owner
7. Completion and closing plan (stages with done-conditions)
8. Not read yet: folders left out by the capped first read (or "none")
9. Last update: date, commit, what changed this session

Then append the first entry to `.claude/state/LOG.md` and run `node .claude/scripts/takeover.js complete`. It refuses while anything is unread. On later sessions the hooks require only the files changed since this point; you update PROJECT_STATE.md and append to LOG.md before finishing.

## The daily log and the handoff (every session)
`.claude/state/LOG.md` is the project's memory across sessions, append-only. After work that edits project files, add at the end (a hook refuses to finish without it, and refuses rewrites of old entries):
- the day heading `## YYYY-MM-DD`, once per day, if it is not there yet;
- one entry: `### HH:MM - <one line>` then done / tested (command and result) / evidence (paths) / decisions with the reason / mistakes and the rule that now prevents them / next step.
Each mistake that happens twice also becomes one line under Gotchas in CLAUDE.md.
Before the session ends: update PROJECT_STATE.md, then run `node .claude/scripts/takeover.js handoff`. It writes `.claude/state/HANDOFF.md` from the records only (state, the last day of the log, open requirements, git). The next session starts from it.

## 10. Report to the owner
Simple Egyptian Arabic, one screen, result first:
- قريت كام ملف من كام (from `takeover.js status`)
- المشروع ده إيه في سطرين
- اللي خلص / اللي لسه، ومن اللي خلص: اتراجع كام، واعتمدته كام (from `takeover.js progress`)
- الأخطاء اللي صلّحتها، وإزاي اتأكدت (الأمر والنتيجة)
- التنظيم اللي اتعمل، واللي مستني موافقته على المسح
- اللي محتاج قراره
- الخطة في سطور
- اتأكدت من / ما اتأكدتش من

## Example
Session-start says: `FIRST TAKEOVER ... 120 files`.
1. Read `repo-map.md`, then the 120 files with Read; `takeover.js status` -> `fully read: 120`.
2. Run `npm test` -> 14 passed, 2 failed; write `{"command": "npm test", "timeoutSeconds": 600}` to `.claude/check.json`.
3. Fix the 2 failures at the root; rerun -> 16 passed.
4. Write `features.json` (9 items), `PROJECT_STATE.md`, the first LOG entry under `## 2026-12-20`, then `takeover.js complete` and `takeover.js handoff`.
5. Report: «قريت 120 من 120 ... صلّحت عيبين (npm test: 16 passed) ...».

## Troubleshooting
- **The Stop hook keeps blocking with "Read coverage":** a listed file was read only in part or changed after reading. Open exactly the files it lists, in consecutive parts to the last line.
- **"LOG.md has no heading for today":** add `## YYYY-MM-DD` (today's date from the session-start message) at the end of LOG.md, then the entry under it.
- **The check in `check.json` fails for a reason outside the code** (no network, missing service): say so to the owner, record it in PROJECT_STATE.md, and ask him before changing the check. After 3 blocks in a row the turn ends; report what is open.
- **No "PROJECT KIT" text at session start:** the hooks are not running (several repositories, a claude.ai project thread, or Node missing). Tell the owner and do not claim the takeover rules are enforced.
