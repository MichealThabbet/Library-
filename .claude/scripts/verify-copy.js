// Proves that a reorganization lost nothing, before the old files are deleted.
// Usage: node .claude/scripts/verify-copy.js <old path> [more old paths] --to <new path> [more new paths]
// Prints the old tree, the new tree, and whether every old file exists in the new place with identical content.
// Exit code 0 = everything matched, 1 = something is missing or different.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const args = process.argv.slice(2);
const sep = args.indexOf('--to');
if (sep < 1 || sep === args.length - 1) {
  console.error('Usage: node .claude/scripts/verify-copy.js <old...> --to <new...>');
  process.exit(2);
}
const oldRoots = args.slice(0, sep), newRoots = args.slice(sep + 1);

function collect(root) {
  const out = [];
  const abs = path.resolve(root);
  if (!fs.existsSync(abs)) return out;
  const st = fs.statSync(abs);
  if (st.isFile()) { out.push({ root: abs, rel: path.basename(abs), abs }); return out; }
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== '.git') walk(p); }
      else if (e.isFile()) out.push({ root: abs, rel: path.relative(abs, p).split(path.sep).join('/'), abs: p });
    }
  })(abs);
  return out;
}
const hash = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
function tree(list, title) {
  console.log(`\n== ${title} (${list.length} files) ==`);
  const shown = list.slice(0, 300);
  for (const f of shown) console.log(`  ${path.relative(process.cwd(), f.abs).split(path.sep).join('/')}  (${fs.statSync(f.abs).size} bytes)`);
  if (list.length > shown.length) console.log(`  ... ${list.length - shown.length} more`);
}

const oldFiles = oldRoots.flatMap(collect);
const newFiles = newRoots.flatMap(collect);
for (const r of oldRoots) if (!fs.existsSync(r)) console.log(`WARNING: old path not found: ${r}`);
for (const r of newRoots) if (!fs.existsSync(r)) console.log(`WARNING: new path not found: ${r}`);

tree(oldFiles, 'OLD tree');
tree(newFiles, 'NEW tree');

const newByHash = new Map();
for (const f of newFiles) { const h = hash(f.abs); (newByHash.get(h) || newByHash.set(h, []).get(h)).push(f); }
const missing = [];
let matched = 0;
for (const f of oldFiles) {
  const h = hash(f.abs);
  if (newByHash.has(h)) matched++; else missing.push(f);
}
const oldBytes = oldFiles.reduce((s, f) => s + fs.statSync(f.abs).size, 0);
const newBytes = newFiles.reduce((s, f) => s + fs.statSync(f.abs).size, 0);

console.log('\n== MATCH REPORT ==');
console.log(`Old files: ${oldFiles.length} (${oldBytes} bytes) | New files: ${newFiles.length} (${newBytes} bytes)`);
console.log(`Old files found in the new place with identical content (SHA-256): ${matched} of ${oldFiles.length}`);
if (missing.length) {
  console.log(`NOT FOUND in the new place (${missing.length}):`);
  for (const f of missing) console.log('  - ' + path.relative(process.cwd(), f.abs).split(path.sep).join('/'));
  console.log('RESULT: DO NOT DELETE. Something is missing or changed.');
  process.exit(1);
}
if (oldFiles.length === 0) { console.log('RESULT: nothing found at the old path. Check the path.'); process.exit(1); }
console.log('RESULT: IDENTICAL. Every old file exists in the new place. Safe to ask the owner for deletion.');
process.exit(0);
