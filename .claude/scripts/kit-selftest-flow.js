// Tests the whole session cycle of the kit: session start (capped first read), read log, stop check,
// complete, daily log heading, handoff, and the stop loop guard.
// Usage: node .claude/scripts/kit-selftest-flow.js   (from the repository root)
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const { spawnSync, execFileSync } = require('child_process');

const KIT = path.resolve(process.argv[2] || process.env.CLAUDE_PROJECT_DIR || '.');
const REPO = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-flow-'));
fs.cpSync(path.join(KIT, '.claude'), path.join(REPO, '.claude'), { recursive: true });
fs.writeFileSync(path.join(REPO, '.claude', 'takeover.json'), '{"maxFiles": 4, "maxLines": 1000}\n');
const files = { 'README.md': '# r\n', 'PLAN.md': 'p\n', 'docs/notes.md': 'n\n', 'docs/deep/old.md': 'o\n',
  'index.js': 'function main() {}\n', 'src/a.js': 'const a = 1;\n', 'src/b.js': 'const b = 2;\n', 'package.json': '{}\n' };
for (const [f, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(REPO, f)), { recursive: true }); fs.writeFileSync(path.join(REPO, f), c); }
const git = (...a) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'init');

const env = { ...process.env, CLAUDE_PROJECT_DIR: REPO };
const hook = (name, input) => spawnSync(process.execPath, [path.join(REPO, '.claude', 'hooks', name)], { input: JSON.stringify(input), env, cwd: REPO, encoding: 'utf8' });
const script = (...a) => spawnSync(process.execPath, [path.join(REPO, '.claude', 'scripts', 'takeover.js'), ...a], { env, cwd: REPO, encoding: 'utf8' });
const stop = (active) => { const r = hook('stop-check.js', { hook_event_name: 'Stop', stop_hook_active: !!active }); return r.stdout.trim() ? JSON.parse(r.stdout) : {}; };
const read = (f) => hook('log-read.js', { tool_name: 'Read', tool_input: { file_path: path.join(REPO, f) },
  tool_response: { type: 'text', file: { filePath: path.join(REPO, f), startLine: 1, numLines: fs.readFileSync(path.join(REPO, f), 'utf8').split('\n').length - 1 } } });
const results = []; const check = (name, ok, detail) => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ' | ' + detail}`);
const today = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();

// 1. Session start: capped first read
const ss = hook('session-start.js', { hook_event_name: 'SessionStart', source: 'startup' });
let ctx = ''; try { ctx = JSON.parse(ss.stdout).hookSpecificOutput.additionalContext; } catch {}
check('session-start gives valid JSON under 10,000 chars', ctx && ctx.length < 10000, ss.stdout.slice(0, 200) + ss.stderr);
check('session-start says FIRST TAKEOVER and CAPPED', /FIRST TAKEOVER/.test(ctx) && /CAPPED/.test(ctx), ctx.slice(0, 300));
check('session-start gives today and the rules file', ctx.includes(today) && ctx.includes('kit-rules.md'), '');
const req = JSON.parse(fs.readFileSync(path.join(REPO, '.claude', 'state', 'required.json'), 'utf8'));
check('capped read takes 4 files, leaves 4', req.files.length === 4 && req.notReadCount === 4, JSON.stringify(req.files));
check('records and manifests come first', ['README.md', 'PLAN.md', 'package.json', 'index.js'].every(f => req.files.includes(f)), JSON.stringify(req.files));

// 2. Stop blocks while unread
check('stop blocks while files are unread', stop().decision === 'block', '');
for (const f of req.files) read(f);
const st = script('status').stdout;
check('status: all required read', /unread or partial: 0/.test(st), st);
// 3. Stop blocks until PROJECT_STATE exists
check('stop blocks without PROJECT_STATE.md', /PROJECT_STATE/.test(stop().reason || ''), '');
fs.writeFileSync(path.join(REPO, '.claude', 'state', 'PROJECT_STATE.md'), '# State\n1. What: test\n8. Not read yet: docs/deep, src\n');
check('stop passes after PROJECT_STATE.md', !stop().decision, '');
const comp = script('complete');
check('complete records the read point', comp.status === 0 && /Recorded/.test(comp.stdout), comp.stdout + comp.stderr);

// 4. Edit without the day's log -> block; with heading and entry -> pass
hook('log-read.js', { tool_name: 'Edit', tool_input: { file_path: path.join(REPO, 'src', 'a.js') } });
check('stop blocks after an edit without a log entry', /LOG\.md/.test(stop().reason || ''), '');
fs.writeFileSync(path.join(REPO, '.claude', 'state', 'LOG.md'), '# Log\n### 10:00 - entry with no day heading\n');
const r4 = stop();
check('stop blocks when today\'s heading is missing', /heading for today/.test(r4.reason || ''), r4.reason || '(passed)');
fs.appendFileSync(path.join(REPO, '.claude', 'state', 'LOG.md'), `## ${today}\n### 10:05 - changed a.js\n- tested: node --check src/a.js -> ok\n- next step: b.js\n`);
const r5 = stop();
check('stop passes with today\'s heading and entry', !r5.decision, r5.reason || '');

// 5. Handoff from the records
const ho = script('handoff');
const hoText = fs.existsSync(path.join(REPO, '.claude', 'state', 'HANDOFF.md')) ? fs.readFileSync(path.join(REPO, '.claude', 'state', 'HANDOFF.md'), 'utf8') : '';
check('handoff written from the records', ho.status === 0 && hoText.includes('## ' + today) && hoText.includes('next step: b.js') && hoText.includes('Not read yet'), ho.stdout + ho.stderr);

// 6. Returning session: only changed files are required
fs.writeFileSync(path.join(REPO, 'src', 'b.js'), 'const b = 3;\n');
const ss2 = hook('session-start.js', { hook_event_name: 'SessionStart', source: 'startup' });
let ctx2 = ''; try { ctx2 = JSON.parse(ss2.stdout).hookSpecificOutput.additionalContext; } catch {}
check('returning session asks only for the changed file', /RETURNING SESSION: 1 files/.test(ctx2), ctx2.slice(0, 300));

// 7. Loop guard: after 3 blocks in a row, the 4th stop is let through
for (let i = 0; i < 3; i++) stop(i > 0);
const g = stop(true);
check('loop guard lets the turn end after 3 blocks', !g.decision && /3 times/.test(g.systemMessage || ''), JSON.stringify(g));

for (const r of results) console.log(r);
const failed = results.filter(r => r.startsWith('FAIL')).length;
console.log(`flow: ${results.length - failed} of ${results.length} checks pass`);
fs.rmSync(REPO, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
