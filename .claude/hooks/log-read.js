// PostToolUse hook for Read / Write / Edit.
// Read: records which lines of which file were actually opened, with the file's hash.
// Write/Edit: marks the project "dirty" so the Stop hook runs the project's check.
'use strict';
const L = require('./lib.js');
const { fs, path, ROOT, FILES } = L;

const input = L.readStdin();
if (!input) process.exit(0);
const tool = input.tool_name;
const ti = input.tool_input || {};
const file = ti.file_path || ti.notebook_path;
if (!file || !L.isInside(file)) process.exit(0);
const abs = path.resolve(ROOT, file);

if (tool !== 'Read') {
  const d = L.readJson(FILES.dirty, { files: [] });
  const r = L.rel(file);
  if (!d.files.includes(r)) d.files.push(r);
  d.at = new Date().toISOString();
  if (!d.since) d.since = d.at; // first edit of this round; the Stop hook wants a LOG.md entry after it
  L.writeJson(FILES.dirty, d);
  process.exit(0);
}

// Work out which lines this Read returned. Prefer what the tool reports; fall back to the request.
const total = L.countLines(abs);
const resp = input.tool_response || {};
const f = resp.file || resp;
let start = Number(f.startLine || ti.offset || 1);
let count = Number(f.numLines || 0);
// Without a reported line count, assume no more than 2000 lines came back, so a long file
// read in one call is not counted as fully read unless the tool said so.
if (!count) count = ti.limit ? Number(ti.limit) : Math.min(total, 2000);
if (!(start >= 1)) start = 1;
const end = Math.min(total, start + count - 1);

const log = L.readLog();
const key = L.rel(file);
const hash = L.sha1File(abs);
let entry = log.files[key];
if (!entry || entry.hash !== hash) entry = { hash, ranges: [] };
entry.ranges.push([start, Math.max(start, end)]);
// merge ranges and decide whether every line has been seen
entry.ranges.sort((a, b) => a[0] - b[0]);
const merged = [];
for (const [s, e] of entry.ranges) {
  const last = merged[merged.length - 1];
  if (last && s <= last[1] + 1) last[1] = Math.max(last[1], e); else merged.push([s, e]);
}
entry.ranges = merged;
entry.total = total;
entry.full = total === 0 || (merged.length === 1 && merged[0][0] <= 1 && merged[0][1] >= total);
entry.at = new Date().toISOString();
log.files[key] = entry;
L.writeJson(FILES.readLog, log);
