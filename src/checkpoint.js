import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { ensureIgnored, validate } from './notes.js';

const limit = 8 * 1024 * 1024;
const format = 'contextport/1';
const filename = 'checkpoint.json';

// Compare only paths that pass today's ignore rules. A saved path may now be private.
function snapshot(root, files) {
  return files.map(file => {
    const info = fs.lstatSync(path.join(root, file));
    if (!info.isFile()) throw Error('Project changed during scan. Try again.');
    return [file, info.size, info.mtimeMs];
  });
}

function directory(root, create) {
  const dir = path.join(root, '.contextport');
  const info = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (!info && create) fs.mkdirSync(dir, { mode: 0o700 });
  if (info && !info.isDirectory()) throw Error('Unsafe checkpoint directory.');
  return dir;
}

export function load(root) {
  const file = path.join(directory(root, false), filename);
  const info = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!info) throw Error('No checkpoint yet. Run contextport save first.');
  if (!info.isFile() || info.nlink !== 1 || info.size > limit) throw Error('Unsafe checkpoint file.');
  let saved;
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { throw Error('Cannot read checkpoint JSON.'); }
  if (saved?.format !== format || typeof saved.savedAt !== 'string' ||
      !Number.isFinite(Date.parse(saved.savedAt)) || !Array.isArray(saved.files) ||
      !saved.files.every(row => Array.isArray(row) && row.length === 3 &&
        typeof row[0] === 'string' && Number.isSafeInteger(row[1]) && Number.isFinite(row[2]))) {
    throw Error('Invalid or unsupported checkpoint.');
  }
  validate(saved.notes);
  return saved;
}

export function save(root, files, notes) {
  validate(notes);
  const tracked = spawnSync('git', ['ls-files', '-z', '--', '.contextport/checkpoint.json'],
    { cwd: root, encoding: 'utf8', timeout: 5000 });
  if (tracked.stdout || (tracked.status !== 0 && fs.existsSync(path.join(root, '.git')))) {
    throw Error('Cannot safely save. Verify that Git is available and the checkpoint is untracked.');
  }
  const data = { format, savedAt: new Date().toISOString(), notes, files: snapshot(root, files) };
  const json = JSON.stringify(data) + '\n';
  if (Buffer.byteLength(json) > limit) throw Error('Checkpoint exceeds 8 MiB. Exclude more files.');
  const dir = directory(root, true);
  const file = path.join(dir, filename);
  if (fs.lstatSync(file, { throwIfNoEntry: false })) load(root);
  ensureIgnored(dir);
  const tmp = path.join(dir, randomUUID() + '.tmp');
  fs.writeFileSync(tmp, json, { flag: 'wx', mode: 0o600 });
  try { fs.renameSync(tmp, file); }
  finally { fs.rmSync(tmp, { force: true }); }
}

export function compare(root, files, saved) {
  const before = new Map(saved.files.map(([name, size, time]) => [name, { size, time }]));
  const delta = [];
  for (const [name, size, time] of snapshot(root, files)) {
    const old = before.get(name);
    if (!old) delta.push('New: ' + name);
    else if (size !== old.size || time !== old.time) delta.push('Updated: ' + name);
  }
  return { at: new Date(saved.savedAt).toISOString(), delta };
}
