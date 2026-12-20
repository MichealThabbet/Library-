// SessionStart hook: puts the project facts and the takeover order in front of Claude.
// Runs on startup, resume, /clear and after compaction, so the state is never forgotten.
'use strict';
const L = require('./lib.js');
const { fs, FILES } = L;
const { build } = require('../scripts/repo-map.js');

const input = L.readStdin() || {};
let r;
try { r = build(); } catch (e) { r = null; }

const out = [];
out.push('PROJECT KIT (from .claude/hooks/session-start.js, enforced by hooks)');
if (!r) {
  out.push('The repository map could not be built. Run `node .claude/scripts/repo-map.js` and report the error to the owner before other work.');
} else {
  out.push(`Files: ${r.all} in project, ${r.required} code/doc files, ${r.excluded} skipped (generated, binary, vendor, secrets), ${r.large} large.`);
  out.push(`Language server plugin to suggest to the owner if not installed: ${r.lsp.length ? r.lsp[0] : 'none detected'}.`);
  if (r.mode === 'full') {
    out.push(`FIRST TAKEOVER: this project has no completed read yet. Before any other work, use the project-takeover skill. You must open all ${r.mustRead} files listed in .claude/state/required.json with the Read tool (the map with line counts is .claude/state/repo-map.md). A Stop hook checks the read log and will not let you finish while any file is unread or only partly read.`);
    if (r.notRead) out.push(`The first read is CAPPED (${r.limits.maxFiles} files / ${r.limits.maxLines} lines, from .claude/takeover.json): ${r.notRead} lower-priority files are not required now (list: "notRead" in required.json). Name the folders you did not read in PROJECT_STATE.md under "Not read yet", and open a file from them before you change or judge it. Do not raise the limits without the owner.`);
  } else if (r.mustRead > 0) {
    out.push(`RETURNING SESSION: ${r.mustRead} files ${r.changedNote}. Read .claude/state/PROJECT_STATE.md and those files (list in .claude/state/required.json) with the Read tool before working. The Stop hook enforces it.`);
  } else {
    out.push('RETURNING SESSION: no files changed since the last complete read. Read .claude/state/PROJECT_STATE.md before working.');
  }
}

let stateText = '';
try { stateText = fs.readFileSync(FILES.projectState, 'utf8'); } catch {}
if (stateText) {
  out.push('', '--- PROJECT_STATE.md (first part) ---', stateText.slice(0, 4000));
  if (stateText.length > 4000) out.push('[... truncated: open .claude/state/PROJECT_STATE.md for the rest]');
}
let logText = '';
try { logText = fs.readFileSync(FILES.log, 'utf8'); } catch {}
if (logText) out.push('', '--- LOG.md (last entries) ---', logText.slice(-2500));
const feats = L.readJson(FILES.features, null);
if (feats) {
  const items = Array.isArray(feats) ? feats : (feats.items || []);
  const appr = L.readJson(FILES.approvals, {});
  const passing = items.filter(i => String(i.status || '').toLowerCase() === 'passing');
  const approved = passing.filter(i => appr[i.id]);
  const waiting = passing.filter(i => !appr[i.id]).map(i => i.id);
  out.push('', `--- features.json: ${passing.length} of ${items.length} passing (${items.length ? Math.round(passing.length * 100 / items.length) : 0}%), ` +
    `${passing.filter(i => String(i.review || '').trim()).length} reviewed, ${approved.length} approved by the owner ---`);
  if (waiting.length) out.push('Passing but NOT approved by the owner (never call these final, closed or معتمد): ' + waiting.slice(0, 25).join(', ') + (waiting.length > 25 ? ' ...' : ''));
}
const locks = L.lockedPatterns();
if (locks.length) out.push('', '--- locked (do not touch without the owner): ' + locks.map(x => x.text).join(', '));
const log = L.git(['log', '--oneline', '-n', '8']);
if (log) out.push('', '--- last commits ---', log.trim());

out.push('', `Today is ${L.today()}. Standing rules are in .claude/rules/kit-rules.md. Daily log: entries go under the heading "## ${L.today()}" in .claude/state/LOG.md (add the heading if it is not there yet; never rewrite old entries). Before the session ends: update PROJECT_STATE.md, append to LOG.md, then run \`node .claude/scripts/takeover.js handoff\`. Owner is Eng. Mishel; reply in simple Egyptian Arabic.`);

let text = out.join('\n');
if (text.length > 9500) text = text.slice(0, 9500) + '\n[truncated]';
process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text } }));
