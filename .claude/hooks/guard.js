// PreToolUse hook for Bash, PowerShell, Write, Edit, MultiEdit, NotebookEdit.
// 1. Anything that deletes, moves or empties files -> the owner is asked first (permission prompt).
// 2. The read log and the last-read record can be written only by the kit's own scripts.
// 3. LOG.md is append-only; existing test/check files and the owner's locked files need the owner's yes.
// 4. Owner approval: approvals.json is written only by `takeover.js approve`, and that command asks the owner.
'use strict';
const L = require('./lib.js');

function reply(decision, reason) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision, permissionDecisionReason: reason },
  }));
  process.exit(0);
}

const input = L.readStdin();
if (!input) reply('ask', 'Hook could not read the tool call. Check it yourself before allowing.');
const tool = input.tool_name;
const ti = input.tool_input || {};
const PROTECTED = /(^|[\\/])\.claude[\\/]state[\\/](read-log|last-read|required)\.json/i;
const APPROVALS = /(^|[\\/])\.claude[\\/]state[\\/]approvals\.json/i;
const KIT_CODE = /^\.claude\/(hooks\/|scripts\/|settings\.json$)/i;

// File tools
if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(tool)) {
  const p = String(ti.file_path || ti.notebook_path || '');
  if (!p) process.exit(0);
  const abs = L.path.resolve(L.ROOT, p);
  const exists = L.fs.existsSync(abs);
  if (PROTECTED.test(p)) reply('deny', 'This log is written only by the kit hooks. Read files with the Read tool instead.');
  if (APPROVALS.test(p)) reply('deny', 'Only the owner approves. Approvals are recorded by `node .claude/scripts/takeover.js approve <ID>`, which asks him first. Never write approvals.json.');
  if (KIT_CODE.test(L.rel(p)) && exists) reply('ask', `This changes the kit itself (${L.rel(p)}), which enforces the owner's rules. Allow only if the owner asked for this change in the chat.`);

  // LOG.md is append-only: new entries go at the end, old entries are never rewritten
  if (/(^|[\\/])\.claude[\\/]state[\\/]LOG\.md$/i.test(p) && exists) {
    if (tool === 'Write') reply('deny', 'LOG.md is append-only. Add the new entry at the end with Edit (keep every old line); do not rewrite the file.');
    const edits = tool === 'MultiEdit' ? (ti.edits || []) : [ti];
    if (edits.some(e => !String(e.new_string || '').includes(String(e.old_string || '')))) {
      reply('ask', 'This edit removes or changes existing text in LOG.md, which is append-only. Allow only if the owner asked to correct an entry.');
    }
  }

  // A plan written for a new project or stage waits for the owner's approval: no project edits until he approves
  if (L.fs.existsSync(L.path.join(L.STATE, 'PLAN_PENDING')) && !/^\.claude\//.test(L.rel(p))) {
    reply('ask', 'The plan is waiting for the owner\'s approval (.claude/state/PLAN_PENDING exists). Building starts only after he approves it in the chat. Allow only if he did.');
  }

  // The owner's locked list
  const lock = L.lockedMatch(p);
  if (lock && exists) {
    reply('ask', `This file is on the owner's locked list (.claude/locked.txt: "${lock}"). Allow only if the owner asked for this exact change in the chat.`);
  }

  // Existing tests and the check command: never changed to make a failure pass
  if (exists && L.isTestFile(p)) {
    reply('ask', `This edits an existing test or check file (${L.rel(p)}). Rule: a test is never changed to make a failing result pass. ` +
      'Allow only if Claude explained in the chat why the test itself is wrong (or the owner asked for the change).');
  }
  process.exit(0);
}
if (tool !== 'Bash' && tool !== 'PowerShell') process.exit(0);

// "git", git.exe and global options before the subcommand (git -C dir, -c key=value, --git-dir=...) are read as plain `git <subcommand>`
const cmd = String(ti.command || '').replace(/["']?\bgit(?:\.exe)?["']?((?:\s+(?:-C|-c|--git-dir|--work-tree|--namespace)(?:\s+|=)(?:"[^"]*"|'[^']*'|\S+)|\s+--?[\w-]+)*)(?=\s+[a-z])/gi, 'git');
const OWN_SCRIPT = /node(\.exe)?["']?\s+["']?[^\s"']*\.claude[\\/]scripts[\\/](takeover|repo-map|verify-copy)\.js/i;

// Protected logs through the shell
if (/read-log\.json|last-read\.json|required\.json/i.test(cmd) && !OWN_SCRIPT.test(cmd)) {
  if (!/^\s*(cat|type|Get-Content|gc|more|less|head|tail)\b/i.test(cmd)) {
    reply('deny', 'The read log is written only by the kit hooks and .claude/scripts/takeover.js.');
  }
}

// Owner approval: nothing but takeover.js approve may write approvals.json, and that command asks the owner
if (/approvals\.json/i.test(cmd) && !/^\s*(cat|type|Get-Content|gc|more|less|head|tail)\b/i.test(cmd)) {
  reply('deny', 'approvals.json records the owner\'s approvals and is written only by `node .claude/scripts/takeover.js approve <ID>`.');
}
const appr = cmd.match(/takeover\.js["']?\s+approve\s+([^;&|]*)/i);
if (appr) {
  reply('ask', `OWNER APPROVAL: this records that Eng. Mishel approves ${appr[1].trim() || '(no id)'} as final. ` +
    'Choose Yes only if you are the owner and you reviewed it yourself. Claude must never approve on his behalf.');
}

// Shell writes into test/check files, LOG.md, locked files or the kit itself.
// Targets: redirect targets (> file, >> file), every path after an in-place editor or writer
// (sed -i, perl -i, Set-Content, Out-File, Add-Content, tee, a script writing a file), and the last path of cp/copy.
function writeTargets(c) {
  const out = [];
  for (const m of c.matchAll(/(\d?>>?)\s*["']?([^\s"'|;&<>()]+)/g)) if (!m[2].startsWith('&')) out.push({ path: m[2], append: m[1].endsWith('>>') });
  for (const seg of c.split(/[;&|]+/)) {
    const toks = seg.match(/[^\s"'<>()]+/g) || [];
    if (/(sed\s+-i|perl\s+-p?i|Set-Content|Out-File|Add-Content|\btee\b|writeFile|write_text|open\([^)]*['"][wa])/i.test(seg)) {
      for (const tk of toks) out.push({ path: tk, append: /Add-Content|tee\s+-a/i.test(seg) });
    } else if (/^\s*(cp|copy|Copy-Item|xcopy)\b/i.test(seg) && toks.length > 1) {
      out.push({ path: toks[toks.length - 1], append: false });
    }
  }
  return out.filter(x => /[\\/.]/.test(x.path));
}
const isFile = (p) => { try { return L.fs.statSync(L.path.resolve(L.ROOT, p)).isFile(); } catch { return false; } };
for (const tgt of writeTargets(cmd)) {
  if (/(^|[\\/])\.claude[\\/]state[\\/]LOG\.md$/i.test(tgt.path) && !tgt.append) {
    reply('ask', 'This shell command may overwrite LOG.md, which is append-only. Allow only if it only appends.');
  }
  if (KIT_CODE.test(L.rel(tgt.path))) reply('ask', `This shell command may change the kit itself (${tgt.path}). Allow only if the owner asked for it.`);
  const lock = L.lockedMatch(tgt.path);
  if (lock) reply('ask', `This shell command may write to a locked file (${tgt.path}, rule "${lock}"). Allow only if the owner asked for it.`);
  if (L.isTestFile(tgt.path) && isFile(tgt.path)) {
    reply('ask', `This shell command may change an existing test or check file (${tgt.path}). A test is never changed to make a failure pass.`);
  }
}

// Rewriting the last commit
if (/\bgit\s+commit\b[^;&|]*--amend\b/i.test(cmd)) {
  reply('ask', `[git commit --amend] This rewrites the last commit:\n${cmd.slice(0, 400)}\n\nAllow only if the owner asked for it. A new commit is the safe default.`);
}

// Deleting, moving, emptying or overwriting-by-reset commands
const RULES = [
  [/(^|[;&|(\s])(sudo\s+)?rm(\s|$)/i, 'rm'],
  [/(^|[;&|(\s])rmdir(\s|$)/i, 'rmdir'],
  [/(^|[;&|(\s])(unlink|shred|truncate)(\s|$)/i, 'unlink/shred/truncate'],
  [/\bfind\b[^;&|]*\s-delete\b/i, 'find -delete'],
  [/(^|[;&|(\s])mv(\s|$)/i, 'mv (moves the original away)'],
  [/\bgit\s+(rm|clean)\b/i, 'git rm / git clean'],
  [/\bgit\s+reset\b[^;&|]*--hard/i, 'git reset --hard'],
  [/\bgit\s+restore\b(?!\s+--staged\b(?![^;&|]*(--worktree|\s-W\b)))/i, 'git restore discards changes'],
  [/\bgit\s+checkout\b[^;&|]*(\s--\s|\s\.(\s|$)|\s(-f|--force)(\s|$))/i, 'git checkout discards changes'],
  [/\bgit\s+switch\b[^;&|]*(\s-f(\s|$)|--force|--discard-changes)/i, 'git switch discards changes'],
  [/\bgit\s+(rebase|filter-branch|filter-repo)\b/i, 'git rebase/filter rewrites history'],
  [/\bgit\s+stash\s+(drop|clear)\b/i, 'git stash drop/clear'],
  [/\bgit\s+branch\s+-D\b/, 'git branch -D'],
  [/\bgit\s+push\b[^;&|]*(--force|\s-f(\s|$)|\s\+)/i, 'git push --force'],
  [/\b(Remove-Item|Clear-Content|Clear-RecycleBin|Move-Item|Rename-Item|Clear-Item|Remove-ItemProperty)\b/i, 'PowerShell delete/move/rename'],
  [/(^\s*|[;&|({]\s*)(ri|del|erase|rd|move|ren|rename|mi|rni)(\s|$)/i, 'cmd/PowerShell delete/move alias'],
  [/\bcmd(\.exe)?\s+\/c\s+["']?(del|erase|rd|rmdir|move|ren|rename)\b/i, 'cmd /c delete/move'],
  [/\brobocopy\b[^;&|]*\/(MIR|MOV|MOVE|PURGE)\b/i, 'robocopy /MIR /MOV /PURGE'],
  [/\[(System\.)?IO\.(File|Directory)\]::(Delete|Move)/i, '.NET delete/move'],
  [/\b(rmtree|os\.remove|os\.unlink|os\.rmdir|Path\([^)]*\)\.unlink|\.unlink\(|unlinkSync|rmSync|rmdirSync|fs\.rm\(|renameSync|shutil\.move)\b/i, 'delete/move inside a script'],
  [/\b(Format-Volume|Clear-Disk|diskpart|format\s+[a-z]:)/i, 'disk format'],
];
for (const [re, label] of RULES) {
  if (re.test(cmd)) {
    reply('ask',
      `[${label}] This command can delete, move or discard files:\n${cmd.slice(0, 400)}\n\n` +
      'Rule of the owner: before anything leaves its place, Claude must have shown in the chat the OLD tree, the NEW tree and the ' +
      'verify-copy.js report saying every old file exists in the new place with identical content, then asked "أمسح؟". ' +
      'If you did not see that report, choose No.');
  }
}

// git checkout <path> throws away the uncommitted changes in that path
const co = cmd.match(/\bgit\s+checkout\s+([^;&|]*)/i);
if (co) {
  for (const tk of (co[1].match(/[^\s"']+/g) || [])) {
    if (tk.startsWith('-')) continue;
    let there = false; try { there = L.fs.existsSync(L.path.resolve(L.ROOT, tk)); } catch {}
    if (there) reply('ask', `[git checkout of a path] This command throws away uncommitted changes in ${tk}:\n${cmd.slice(0, 400)}\n\nAllow only if the owner asked to discard them.`);
  }
}

// Secrets through the shell: a real .env file is named in the command (examples and templates are fine)
for (const m of cmd.matchAll(/(?:^|[\s"'=\\/])(\.env(?:\.[\w-]+)*)(?=$|[\s"';|&)])/gi)) {
  if (!/example|sample|template/i.test(m[1])) {
    reply('ask', `[secrets] This command names a secrets file (${m[1]}):\n${cmd.slice(0, 400)}\n\nRule of the owner: secrets are never printed, copied or sent. Allow only if you asked for this exact command.`);
  }
}

// Publishing: nothing leaves this PC without the owner
const PUBLISH = [
  [/\bgit\s+push\b/i, 'git push'],
  [/\b(npm|pnpm|yarn)\s+publish\b/i, 'package publish'],
  [/\bgh\s+(release\s+create|pr\s+merge|repo\s+delete)\b/i, 'GitHub release / merge / delete'],
  [/\b(vercel|netlify|firebase|wrangler)\b[^;&|]*(\bdeploy\b|--prod\b)/i, 'deploy'],
  [/\bdocker\s+push\b/i, 'docker push'],
];
for (const [re, label] of PUBLISH) {
  if (re.test(cmd)) {
    reply('ask', `[${label}] This command publishes, uploads or deploys outside this PC:\n${cmd.slice(0, 400)}\n\n` +
      'Rule of the owner: nothing is pushed, published or deployed without his yes. Choose Yes only if you asked for it.');
  }
}
process.exit(0);
