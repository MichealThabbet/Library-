---
name: safe-reorganize
description: Moves, renames, merges, deduplicates or deletes files and folders in this repository for Eng. Mishel without losing anything - copy first, prove the copy with verify-copy.js, show the old and new trees, then ask before deleting. Use for any reorganization, cleanup, renaming, deduplication or deletion of project files. Do NOT use for editing the content of a file, for git history operations (rebase, reset, branch deletion), or for files outside this repository.
---

# Safe reorganize

The owner allows organizing directly, but nothing may disappear from its old place until he has seen proof and said yes. A hook asks him before any delete, move or rename command runs.

## Steps
1. **Plan the new layout** in a short list: old path -> new path, and why. Keep imports, links and references in mind.
2. **Copy, do not move.** Create the new structure by copying (`Copy-Item -Recurse` or `cp -r`). No `mv`, `Move-Item`, `Rename-Item` or `git mv` before step 6: they remove the original, and the hook will ask the owner about them.
3. **Fix references** to the new paths (imports, config, links, docs). Run the project's check (`.claude/check.json` or the build and tests). It must pass with the new layout.
4. **Prove the copy:**
   `node .claude/scripts/verify-copy.js <old paths...> --to <new paths...>`
   It prints the OLD tree, the NEW tree and a SHA-256 match report. It must end with `RESULT: IDENTICAL`.
5. **Show the owner, in the chat:** the old tree, the new tree, the match report line ("X of X old files found with identical content"), the check result, and then ask one line: «كله متطابق. أمسح القديم؟»
6. **Only after his yes**, delete the old copies. The hook will show him the delete command too.
7. Run the check once more, and append the move to `.claude/state/LOG.md` under today's heading.

## Example
Request: «رتّب صور الموقع في فولدر واحد».
1. Plan: `img/` and `assets/photos/` -> `assets/images/`; 3 HTML files reference `img/`.
2. `cp -r img assets/images` and `cp -r assets/photos/. assets/images/`.
3. Replace `img/` with `assets/images/` in the 3 HTML files; run the check: passes.
4. `node .claude/scripts/verify-copy.js img assets/photos --to assets/images` -> `RESULT: IDENTICAL`, 42 of 42.
5. Show both trees and the line, ask «كله متطابق. أمسح القديم؟».
6. On «امسح»: `git rm -r img assets/photos` (the hook asks him once more).

## Troubleshooting
- **`RESULT: DO NOT DELETE`:** the listed files are missing or changed in the new place. Copy them again and rerun step 4. Never delete part of the old tree.
- **Two old files with the same name and different content:** keep both (rename one with a suffix) and tell the owner; never let one overwrite the other.
- **The check fails after the copy:** a reference still points at the old path. Search for the old path (`grep -rn "img/"`) and fix it before step 4.
- **The owner says no or does not answer:** leave both copies, record it in LOG.md as pending, and do not delete.

## Never
- Never delete or move first and verify after.
- Never delete when the report says DO NOT DELETE; fix what is missing first.
- Never delete outside the project, or anything under `.git`.
