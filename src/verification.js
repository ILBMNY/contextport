import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { atomicWrite, checkUntracked, directory, load, revision, withLock } from './checkpoint.js';
import { ensureIgnored } from './notes.js';
import { scan } from './scan.js';
import { maskLine } from './redact.js';

const format = 'contextport-check/1';
const fileName = 'verification.json';
const validLabel = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._ -]{0,59}$/.test(value) &&
  value === value.trim() && maskLine(value) === value;

// Record only a digest of the visible checkout, including path names and file
// boundaries. A matching timestamp or a clean Git status alone isn't enough.
function snapshot(root) {
  const saved = load(root);
  if (!saved.id) throw Error('Save a checkpoint with an ID before verification.');
  const {files,branch} = scan(root);
  if ((branch || null) !== (saved.branch ?? null)) throw Error('Save on the current branch before verification.');
  const hash = createHash('sha256').update(JSON.stringify([saved,branch || null,revision(root)]));
  let remaining = 32 * 1024 * 1024;
  if (files.length > 10000) throw Error('Verification exceeds 10000 visible files.');
  for (const rel of files.sort()) {
    const file = path.join(root,rel);
    const info = fs.lstatSync(file);
    if (!info.isFile() || info.nlink !== 1 || info.size > remaining) {
      throw Error('Verification requires unlinked files totalling at most 32 MiB.');
    }
    const fd = fs.openSync(file,'r');
    try {
      const opened = fs.fstatSync(fd);
      if (opened.dev !== info.dev || opened.ino !== info.ino || opened.nlink !== 1 ||
          opened.size !== info.size || !opened.isFile()) throw Error('Project changed during verification.');
      hash.update(JSON.stringify([rel,info.size,info.mode & 0o111]));
      const bytes = Buffer.allocUnsafe(Math.min(65536,info.size));
      for (let left = info.size; left > 0;) {
        const n = fs.readSync(fd,bytes,0,Math.min(left,bytes.length));
        if (!n) throw Error('Project changed during verification.');
        hash.update(bytes.subarray(0,n));
        left -= n;
      }
      const after = fs.fstatSync(fd);
      if (after.size !== opened.size || after.ctimeMs !== opened.ctimeMs) throw Error('Project changed during verification.');
      remaining -= opened.size;
    } finally { fs.closeSync(fd); }
  }
  return {id:saved.id,digest:hash.digest('hex')};
}

function read(root) {
  const file = path.join(directory(root,false),fileName);
  const info = fs.lstatSync(file,{throwIfNoEntry:false});
  if (!info) return;
  if (!info.isFile() || info.nlink !== 1 || info.size > 4096) throw Error('Unsafe verification file.');
  let row;
  try { row = JSON.parse(fs.readFileSync(file,'utf8')); }
  catch { throw Error('Invalid verification JSON.'); }
  if (row?.format !== format || !validLabel(row.label) || typeof row.id !== 'string' || !/^[0-9a-f]{12}$/.test(row.id) ||
      typeof row.digest !== 'string' || !/^[0-9a-f]{64}$/.test(row.digest) || typeof row.run !== 'string' ||
      !['running','passed','failed','changed'].includes(row.outcome) ||
      !Number.isSafeInteger(row.time) || row.time < 0 || row.time > 8640000000000000 ||
      !(row.exitCode === null || Number.isInteger(row.exitCode)) ||
      (row.outcome === 'passed' && row.exitCode !== 0)) throw Error('Invalid verification record.');
  return row;
}

function store(root, row, finishing = false) {
  const dir = directory(root,false);
  withLock(dir, () => {
    const current = read(root);
    if (finishing && current?.run !== row.run) throw Error('Another verification started. Discarded older result.');
    checkUntracked(root);
    ensureIgnored(dir);
    atomicWrite(path.join(dir,fileName),JSON.stringify(row)+'\n');
  });
}

export function verification(root) {
  const row = read(root);
  if (!row) return {status:'missing'};
  checkUntracked(root);
  const current = snapshot(root);
  const status = row.digest === current.digest && row.id === current.id ? row.outcome : 'stale';
  return {status,label:row.label,id:row.id,at:new Date(row.time).toISOString(),exitCode:row.exitCode};
}

export function requirePass(root, label, id) {
  if (!validLabel(label)) throw Error('Expected a short check label.');
  const result = verification(root);
  if (result.status !== 'passed' || result.label !== label || result.id !== id) {
    throw Error('No matching successful check for this checkpoint and checkout. Run verify again.');
  }
  return result.label + ' exited 0 at ' + result.at + ' on matching visible files.';
}

// Only the CLI can call this path, and only with an explicit argument vector.
// Never run strings from saved notes, Git metadata, MCP or a project config.
export function runCheck(root, label, argv) {
  if (!validLabel(label) || !argv[0]) throw Error('Use verify --label unit -- node --test or another explicit command.');
  const row = {format,run:randomUUID(),label,...snapshot(root),outcome:'running',time:Date.now(),exitCode:null};
  store(root,row);
  const child = spawnSync(argv[0],argv.slice(1),{cwd:root,stdio:'inherit',shell:false});
  row.time = Date.now();
  row.exitCode = child.status;
  row.outcome = 'failed';
  if (!child.error && child.status === 0) {
    try { row.outcome = snapshot(root).digest === row.digest ? 'passed' : 'changed'; }
    catch { row.outcome = 'changed'; }
  }
  store(root,row,true);
  if (child.error) throw Error('Check could not start. Supply an executable directly.');
  return row.outcome;
}
