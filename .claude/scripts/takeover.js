// Takeover status and completion. Usage:
//   node .claude/scripts/takeover.js status    -> coverage numbers and unread files
//   node .claude/scripts/takeover.js complete  -> records the read point; refuses while anything is unread
//   node .claude/scripts/takeover.js progress  -> features.json: passing / reviewed / approved by the owner, computed
//   node .claude/scripts/takeover.js approve ID [ID...] -> the OWNER approves items (a permission prompt asks him)
//   node .claude/scripts/takeover.js handoff   -> writes .claude/state/HANDOFF.md from the records (state, today's log, progress, git)
'use strict';
const L = require('../hooks/lib.js');
const { fs, FILES } = L;

const cmd = process.argv[2] || 'status';
const isPassing = (i) => String(i.status || '').toLowerCase() === 'passing';
const hasReview = (i) => !!String(i.review || '').trim();
const cov = L.unreadRequired();

if (cmd === 'status') {
  console.log(`Mode: ${cov.mode || 'none'} | required: ${cov.total} | fully read: ${cov.total - cov.unread.length} | unread or partial: ${cov.unread.length}`);
  for (const f of cov.unread) console.log('UNREAD ' + f);
  process.exit(0);
}

if (cmd === 'complete') {
  if (cov.unread.length) {
    console.error(`REFUSED: ${cov.unread.length} required files are unread or partly read. Run "status" for the list.`);
    process.exit(1);
  }
  if (!fs.existsSync(FILES.projectState)) {
    console.error('REFUSED: .claude/state/PROJECT_STATE.md does not exist yet.');
    process.exit(1);
  }
  const commit = L.headCommit();
  const record = { commit, at: new Date().toISOString(), filesRead: cov.total, mode: cov.mode };
  L.writeJson(FILES.lastRead, record);
  const req = L.readJson(FILES.required, { files: [] });
  req.active = false;
  L.writeJson(FILES.required, req);
  console.log('Recorded: ' + JSON.stringify(record));
  if (!commit) console.log('Note: not a git repository or no commit yet, so the next session will read everything again.');
  process.exit(0);
}
if (cmd === 'progress') {
  const feats = L.readJson(FILES.features, null);
  if (!feats) { console.error('No .claude/state/features.json yet.'); process.exit(1); }
  const items = Array.isArray(feats) ? feats : (feats.items || []);
  const appr = L.readJson(FILES.approvals, {});
  const pct = (n) => items.length ? Math.round(n * 100 / items.length) : 0;
  const pass = items.filter(isPassing), rev = items.filter(i => isPassing(i) && hasReview(i)), ok = items.filter(i => isPassing(i) && appr[i.id]);
  console.log(`Passing: ${pass.length} of ${items.length} (${pct(pass.length)}%) | reviewed: ${rev.length} | approved by the owner: ${ok.length} (${pct(ok.length)}%)`);
  for (const i of items) {
    const a = appr[i.id] ? 'APPROVED ' + String(appr[i.id].at || '').slice(0, 10) : (isPassing(i) ? 'NOT APPROVED' : '-');
    console.log(`${String(i.status || 'failing').toUpperCase().padEnd(8)} | review: ${hasReview(i) ? 'yes' : 'no '} | ${a.padEnd(19)} | ${i.id || ''} ${i.title || i.name || ''}`);
  }
  process.exit(0);
}
if (cmd === 'approve') {
  const ids = process.argv.slice(3);
  const feats = L.readJson(FILES.features, null);
  const items = feats ? (Array.isArray(feats) ? feats : (feats.items || [])) : [];
  if (!ids.length) { console.error('Usage: node .claude/scripts/takeover.js approve ID [ID...]'); process.exit(2); }
  const appr = L.readJson(FILES.approvals, {});
  const refused = [];
  for (const id of ids) {
    const it = items.find(i => String(i.id) === id);
    if (!it) refused.push(`${id}: not in features.json`);
    else if (!isPassing(it) || !String(it.evidence || '').trim()) refused.push(`${id}: not passing with evidence yet`);
    else if (!hasReview(it)) refused.push(`${id}: no independent review recorded in its "review" field`);
  }
  if (refused.length) { console.error('REFUSED, nothing recorded:\n' + refused.join('\n')); process.exit(1); }
  for (const id of ids) appr[id] = { at: new Date().toISOString(), commit: L.headCommit(), by: 'owner (permission prompt)' };
  L.writeJson(FILES.approvals, appr);
  console.log('Approved by the owner: ' + ids.join(', '));
  process.exit(0);
}
if (cmd === 'handoff') {
  // Built only from the files, never from the chat: PROJECT_STATE.md, the last day of LOG.md, features.json, git.
  const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
  const state = read(FILES.projectState), logText = read(FILES.log);
  const days = logText.split(/^(?=## \d{4}-\d{2}-\d{2}\s*$)/m).filter(s => /^## \d{4}-\d{2}-\d{2}/.test(s));
  const lastDay = days.length ? days[days.length - 1].trim() : '(LOG.md has no day heading yet)';
  const feats = L.readJson(FILES.features, null);
  const items = feats ? (Array.isArray(feats) ? feats : (feats.items || [])) : [];
  const appr = L.readJson(FILES.approvals, {});
  const open = items.filter(i => !isPassing(i)).map(i => `- ${i.id || ''} ${i.title || i.name || ''}`);
  const branch = (L.git(['rev-parse', '--abbrev-ref', 'HEAD']) || '').trim();
  const commits = (L.git(['log', '--oneline', '-n', '5']) || '').trim();
  const dirtyNow = (L.git(['status', '--short']) || '').trim();
  const out = [
    `# HANDOFF (generated ${new Date().toISOString()} by takeover.js handoff from the project records; do not edit by hand)`,
    '', `Branch: ${branch || 'unknown'} | last commit: ${(L.headCommit() || 'none').slice(0, 10)}`,
    `Uncommitted changes: ${dirtyNow ? dirtyNow.split(/\r?\n/).length + ' files' : 'none'}`,
    `Requirements: ${items.filter(isPassing).length} of ${items.length} passing, ${items.filter(i => isPassing(i) && appr[i.id]).length} approved by the owner`,
    '', '## Open requirements', open.length ? open.slice(0, 40).join('\n') : '- none recorded',
    '', '## Last day of work (from LOG.md)', lastDay,
    '', '## Last commits', commits || '- none',
    '', '## Project state (PROJECT_STATE.md)', state.trim() || '(missing: write .claude/state/PROJECT_STATE.md)',
    '', '## Resume message for the next session',
    'Read .claude/state/HANDOFF.md, then PROJECT_STATE.md and the last day of LOG.md, and continue from the "next step" of the last log entry.',
  ];
  L.ensureState();
  fs.writeFileSync(FILES.handoff, out.join('\n') + '\n');
  console.log('Written: .claude/state/HANDOFF.md (' + out.join('\n').length + ' chars)');
  if (!state) console.log('WARNING: PROJECT_STATE.md is missing, so the handoff is incomplete.');
  if (!days.length) console.log('WARNING: LOG.md has no "## YYYY-MM-DD" day heading.');
  process.exit(0);
}
console.error('Unknown command. Use: status | complete | progress | approve | handoff');
process.exit(2);
