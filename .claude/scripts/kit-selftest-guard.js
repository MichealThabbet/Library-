// Tests the kit's guard.js by feeding it tool calls, the way Claude Code does.
// Usage: node .claude/scripts/kit-selftest-guard.js   (from the repository root)
// Builds a throwaway repo in the OS temp folder, installs the kit's .claude there, runs every case, prints PASS/FAIL.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const { spawnSync, execFileSync } = require('child_process');

const KIT = path.resolve(process.argv[2] || process.env.CLAUDE_PROJECT_DIR || '.');
if (!fs.existsSync(path.join(KIT, '.claude', 'hooks', 'guard.js'))) { console.error('Run from the repository root: node .claude/scripts/kit-selftest-guard.js'); process.exit(2); }
const REPO = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-guard-'));
fs.cpSync(path.join(KIT, '.claude'), path.join(REPO, '.claude'), { recursive: true });
for (const f of ['a.txt', 'b.txt', 'src/app.js', 'tests/app.test.js', 'docs/approved.md', '.claude/state/LOG.md']) {
  fs.mkdirSync(path.dirname(path.join(REPO, f)), { recursive: true }); fs.writeFileSync(path.join(REPO, f), 'x\n');
}
fs.writeFileSync(path.join(REPO, '.claude', 'locked.txt'), 'docs/approved.md\n');
try { execFileSync('git', ['init', '-q'], { cwd: REPO, stdio: 'ignore' }); } catch {}

function run(tool, input) {
  const r = spawnSync(process.execPath, [path.join(REPO, '.claude', 'hooks', 'guard.js')], {
    input: JSON.stringify({ tool_name: tool, tool_input: input, hook_event_name: 'PreToolUse' }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: REPO }, encoding: 'utf8', cwd: REPO,
  });
  if (r.status !== 0) return 'error(' + r.status + ')';
  if (!r.stdout.trim()) return 'none';
  try { return JSON.parse(r.stdout).hookSpecificOutput.permissionDecision; } catch { return 'bad-output'; }
}
const B = (c) => ['Bash', { command: c }], P = (c) => ['PowerShell', { command: c }];
const CASES = [
  // [expected, tool, input, label]
  ['ask', ...B('rm a.txt')], ['ask', ...B('rmdir src')], ['ask', ...B('mv a.txt c.txt')],
  ['ask', ...B('git rm a.txt')], ['ask', ...B('git clean -fd')], ['ask', ...B('git reset --hard HEAD~1')],
  ['ask', ...B('git restore a.txt')], ['ask', ...B('git checkout -- a.txt')], ['ask', ...B('git checkout -f main')],
  ['ask', ...B('git checkout a.txt')], ['ask', ...B('git switch --discard-changes main')], ['ask', ...B('git rebase main')],
  ['ask', ...B('git stash drop')], ['ask', ...B('git branch -D old')], ['ask', ...B('git push origin main')],
  ['ask', ...B('git -C . push')], ['ask', ...B('git.exe push origin')], ['ask', ...B('"git" push')],
  ['ask', ...B('git -c user.name=x push')], ['ask', ...B('git push --force')], ['ask', ...B('npm publish')],
  ['ask', ...B('vercel --prod')], ['ask', ...B('gh pr merge 3')], ['ask', ...B('find . -name "*.tmp" -delete')],
  ['ask', ...B('python -c "import shutil; shutil.rmtree(\'src\')"')], ['ask', ...B('cat .env')],
  ['ask', ...B('node .claude/scripts/takeover.js approve F1')], ['ask', ...B('echo x > tests/app.test.js')],
  ['ask', ...B('echo x > docs/approved.md')], ['ask', ...B('echo x > .claude/state/LOG.md')],
  ['ask', ...B('git commit --amend -m x')],
  ['ask', ...P('Remove-Item a.txt')], ['ask', ...P('Move-Item a.txt c.txt')], ['ask', ...P('Rename-Item a.txt c.txt')],
  ['ask', ...P('del a.txt')], ['ask', ...P('[IO.File]::Delete("a.txt")')], ['ask', ...P('robocopy a b /MIR')],
  ['ask', ...P('git push')], ['ask', ...P('Set-Content docs/approved.md x')],
  ['deny', ...B('echo {} > .claude/state/read-log.json')], ['deny', ...B('echo {} > .claude/state/approvals.json')],
  ['deny', 'Write', { file_path: '.claude/state/read-log.json', content: '{}' }],
  ['deny', 'Write', { file_path: '.claude/state/approvals.json', content: '{}' }],
  ['deny', 'Write', { file_path: '.claude/state/LOG.md', content: 'new' }],
  ['ask', 'Edit', { file_path: 'tests/app.test.js', old_string: 'x', new_string: 'y' }],
  ['ask', 'Edit', { file_path: 'docs/approved.md', old_string: 'x', new_string: 'y' }],
  ['ask', 'Edit', { file_path: '.claude/state/LOG.md', old_string: 'x', new_string: 'y' }],
  ['ask', 'Edit', { file_path: '.claude/hooks/guard.js', old_string: 'a', new_string: 'b' }],
  ['none', 'Edit', { file_path: '.claude/state/LOG.md', old_string: 'x', new_string: 'x\nmore' }],
  ['none', 'Write', { file_path: 'src/new.js', content: '1' }],
  ['none', 'Edit', { file_path: 'src/app.js', old_string: 'x', new_string: 'y' }],
  ['none', ...B('git status')], ['none', ...B('git log --oneline -5')], ['none', ...B('git commit -m "move and rename files"')],
  ['none', ...B('echo del')], ['none', ...B('ls -la')], ['none', ...B('git restore --staged a.txt')],
  ['none', ...B('node .claude/scripts/takeover.js status')], ['none', ...B('cat .env.example')], ['none', ...B('npm test')],
  ['none', ...B('git add -A && git commit -m "x"')], ['none', ...B('cp a.txt backup/a.txt')],
  ['none', ...P('Get-ChildItem')], ['none', ...P('Copy-Item a.txt b2.txt')],
  ['none', ...B('node .claude/scripts/takeover.js handoff')],
];
let pass = 0; const fails = [];
for (const [want, tool, input] of CASES) {
  const got = run(tool, input);
  const label = `${tool}: ${input.command || input.file_path}`;
  if (got === want) pass++; else fails.push(`FAIL want=${want} got=${got} | ${label}`);
}
for (const f of fails) console.log(f);
console.log(`guard.js: ${pass} of ${CASES.length} cases pass`);
fs.rmSync(REPO, { recursive: true, force: true });
process.exit(fails.length ? 1 : 0);
