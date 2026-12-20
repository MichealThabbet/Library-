// Stop hook (command, deterministic). Claude cannot end its turn while:
// 1. a required file is unread or only partly read (takeover or changed files), or
// 2. the first takeover is read but PROJECT_STATE.md was not written, or
// 3. features.json marks an item "passing" without evidence, or records an approval itself (only the owner approves),
// 4. project files were edited but no entry was appended to .claude/state/LOG.md after the first edit,
// 5. files were edited and the project's check command (.claude/check.json) fails.
'use strict';
const L = require('./lib.js');
const { fs, ROOT, FILES } = L;
const { execSync } = require('child_process');

const input = L.readStdin() || {};
// Loop guard: after 3 blocks in a row the turn is allowed to end, and Claude must tell the owner what is still open.
const SBF = L.path.join(ROOT, '.claude', 'state', 'stop-blocks.json');
const saveSB = (n) => { try { if (fs.existsSync(L.path.dirname(SBF))) fs.writeFileSync(SBF, JSON.stringify({ n })); } catch {} };
let sbN = 0;
if (input.stop_hook_active) { try { sbN = JSON.parse(fs.readFileSync(SBF, 'utf8')).n || 0; } catch {} } else saveSB(0);
if (sbN >= 3) {
  saveSB(0);
  process.stdout.write(JSON.stringify({ systemMessage: 'mishel-kit: the stop check blocked 3 times in a row, so the turn ends here. Tell the owner exactly what is still open.' }));
  process.exit(0);
}
const block = (reason) => { saveSB(sbN + 1); process.stdout.write(JSON.stringify({ decision: 'block', reason })); process.exit(0); };

const cov = L.unreadRequired();
if (cov.active && cov.unread.length) {
  const list = cov.unread.slice(0, 40).map(f => '- ' + f).join('\n');
  block(`Read coverage: ${cov.total - cov.unread.length} of ${cov.total} required files are fully read. ` +
    `${cov.unread.length} are unread, partly read, or changed since you read them. Open each one with the Read tool ` +
    `(in parts for long files, covering every line) before you finish:\n${list}` +
    (cov.unread.length > 40 ? `\n... and ${cov.unread.length - 40} more (node .claude/scripts/takeover.js status)` : ''));
}

const last = L.readJson(FILES.lastRead, null);
if (cov.active && cov.mode === 'full' && !last && !fs.existsSync(FILES.projectState)) {
  block('All files are read. Now write .claude/state/PROJECT_STATE.md (the project-takeover skill lists its sections), ' +
    'then run `node .claude/scripts/takeover.js complete`.');
}

const feats = fs.existsSync(FILES.features) ? L.readJson(FILES.features, 'BAD') : null;
if (feats === 'BAD') block('.claude/state/features.json is not valid JSON. Fix it before finishing.');
if (feats) {
  const items = Array.isArray(feats) ? feats : (feats.items || []);
  const bad = items.filter(i => String(i.status || '').toLowerCase() === 'passing' && !String(i.evidence || '').trim());
  if (bad.length) block('features.json marks these items passing without evidence (the command and its result, or the file that proves it). ' +
    'Add the evidence or set them back to failing:\n' + bad.slice(0, 30).map(i => '- ' + (i.id || '') + ' ' + (i.title || i.name || '')).join('\n'));
  const selfApproved = items.filter(i => Object.keys(i).some(k => /approv|اعتم/i.test(k)) || /approv|اعتم|final|نهائي/i.test(String(i.status || '')));
  if (selfApproved.length) block('features.json records an approval or a final status inside the items (' + selfApproved.slice(0, 10).map(i => i.id).join(', ') + '). ' +
    'Only the owner approves, through `node .claude/scripts/takeover.js approve <ID>` (it asks him). Remove those fields; status is only failing or passing.');
}

const dirty = L.readJson(FILES.dirty, null);
const projectEdits = dirty && dirty.files ? dirty.files.filter(f => !f.startsWith('.claude/') && f !== 'claude_template.md') : [];
if (projectEdits.length && dirty.since) {
  let logTime = 0;
  try { logTime = fs.statSync(FILES.log).mtimeMs; } catch {}
  const day = L.today();
  let logText = '';
  try { logText = fs.readFileSync(FILES.log, 'utf8'); } catch {}
  const hasDay = new RegExp('^## ' + day + '\\s*$', 'm').test(logText);
  if (logTime < Date.parse(dirty.since) || !hasDay) {
    block(`You edited ${projectEdits.length} project file(s) (${projectEdits.slice(0, 8).join(', ')}) and ` +
      (hasDay ? 'did not append an entry for this work' : `.claude/state/LOG.md has no heading for today ("## ${day}")`) + '. ' +
      `Append at the end of LOG.md (never rewrite old entries): the line "## ${day}" if it is not there yet, then "### HH:MM - <one line>" with: done / tested (command and result) / evidence (paths) / decisions with the reason / mistakes and the rule that now prevents them / next step.`);
  }
}

const check = L.readJson(FILES.checkConfig, null);
if (dirty && dirty.files && dirty.files.length && check && check.command) {
  try {
    execSync(check.command, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], timeout: (check.timeoutSeconds || 600) * 1000, encoding: 'utf8' });
    fs.unlinkSync(FILES.dirty);
  } catch (e) {
    const outText = String((e.stdout || '') + (e.stderr || '')).slice(-3000);
    block(`The project check failed after your edits (${check.command}). Fix the cause, then finish. Last output:\n${outText}`);
  }
}
// Everything passed: this round of edits is closed, so the next edit starts a new round (and needs its own LOG entry).
try { fs.unlinkSync(FILES.dirty); } catch {}
process.exit(0);
