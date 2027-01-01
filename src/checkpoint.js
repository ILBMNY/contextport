import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { ensureIgnored, validate } from './notes.js';
import { carryEvidence, reviewEvidence, validateEvidence } from './evidence.js';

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

export function directory(root, create) {
  const dir = path.join(root, '.contextport');
  const info = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (!info && create) fs.mkdirSync(dir, { mode: 0o700 });
  if (info && !info.isDirectory()) throw Error('Unsafe checkpoint directory.');
  return dir;
}

const validId = /^[0-9a-f]{12}$/;

function archive(root, create = false) {
  const dir = path.join(directory(root, false), 'history');
  const info = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (info && !info.isDirectory()) throw Error('Unsafe history directory.');
  if (!info && create) fs.mkdirSync(dir, { mode: 0o700 });
  return info || create ? dir : null;
}

export function load(root, id) {
  if (id !== undefined && !validId.test(id)) throw Error('Expected a 12-character checkpoint ID.');
  const file = path.join(directory(root, false), filename);
  if (id) {
    const dir = archive(root);
    if (dir) {
      const older = path.join(dir, id + '.json');
      if (fs.lstatSync(older, { throwIfNoEntry: false })) return read(older, id);
    }
  }
  const latest = read(file);
  if (id && id !== latest.id) throw Error('Unknown checkpoint ID.');
  return latest;
}

export function read(file, id) {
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
  validateEvidence(saved.notes, saved.evidence);
  validateRevisions(saved);
  if ((id && saved.id !== id) ||
      (saved.id !== undefined && (typeof saved.id !== 'string' || !validId.test(saved.id))) ||
      (saved.branch != null && typeof saved.branch !== 'string') ||
      (saved.commit != null && (typeof saved.commit !== 'string' || !/^[a-f0-9]{40,64}$/.test(saved.commit)))) {
    throw Error('Invalid checkpoint metadata.');
  }
  return saved;
}

export function* checkpoints(root) {
  const latest = load(root);
  yield latest;
  const dir = archive(root);
  if (!dir) return;
  const entries = fs.readdirSync(dir);
  if (entries.length > 100) throw Error('Too many history entries. Inspect .contextport/history.');
  for (const name of entries) {
    if (!/^[0-9a-f]{12}\.json$/.test(name)) continue;
    const id = name.slice(0, 12);
    if (id !== latest.id) yield read(path.join(dir, name), id);
  }
}

export function revision(root) {
  const result = spawnSync('git', ['rev-parse', '--verify', 'HEAD'],
    { cwd: root, encoding: 'utf8', timeout: 5000 });
  return result.status === 0 ? result.stdout.trim() : null;
}

export function checkUntracked(root) {
  const tracked = spawnSync('git', ['ls-files', '-z', '--', '.contextport/checkpoint.json', '.contextport/history', '.contextport/retired', '.contextport/verification.json'],
    { cwd: root, encoding: 'utf8', timeout: 5000 });
  if (tracked.stdout || (tracked.status !== 0 && fs.existsSync(path.join(root, '.git')))) {
    throw Error('Cannot safely save. Verify that Git is available and the checkpoint is untracked.');
  }
}

export function withLock(dir, run) {
  const lock = path.join(dir, 'saving.lock');
  fs.writeFileSync(lock, String(process.pid), { flag: 'wx', mode: 0o600 });
  try { return run(); }
  finally { fs.unlinkSync(lock); }
}

function validateRevisions({notes,revisions}) {
  if (revisions === undefined) return;
  const slots = new Set();
  if (!Array.isArray(revisions) || revisions.length > 30) throw Error('Invalid decision history.');
  for (const row of revisions) {
    if (!Number.isInteger(row?.slot) || row.slot < 1 || !notes.decision?.[row.slot-1] ||
        slots.has(row.slot) || typeof row.from !== 'string' || !validId.test(row.from) ||
        typeof row.reason !== 'string' || !row.reason.trim() || row.reason.length > 200) {
      throw Error('Invalid decision history.');
    }
    slots.add(row.slot);
  }
}

export function save(root, files, notes, branch, automatic = false, evidence, revisionNote) {
  validate(notes);
  checkUntracked(root);
  const data = { format, id: randomUUID().slice(-12), savedAt: new Date().toISOString(),
    branch: branch || null, commit: revision(root), notes, files: snapshot(root, [...files].sort()) };
  const dir = directory(root, true);
  const file = path.join(dir, filename);
  return withLock(dir, () => {
    const previous = fs.lstatSync(file, { throwIfNoEntry: false }) && load(root);
    if (revisionNote && (!previous || previous.id !== revisionNote.from || previous.branch !== data.branch)) {
      throw Error('The latest checkpoint changed. Review it before revising.');
    }
    if ((automatic || revisionNote) && previous && previous.branch === data.branch) {
      if (automatic && previous.notes.task === notes.task && previous.revisions?.some(({slot}) =>
          previous.notes.decision[slot-1] !== notes.decision?.[slot-1])) {
        throw Error('Automatic notes conflict with a revised decision. Review notes and save manually.');
      }
      const revisions = (previous.revisions ?? []).filter(({slot}) =>
        previous.notes.decision[slot-1] === notes.decision?.[slot-1] && slot !== revisionNote?.slot);
      if (revisionNote) revisions.push(revisionNote);
      if (revisions.length) data.revisions = revisions;
      validateRevisions(data);
    }
    if (automatic && previous && previous.branch === data.branch) evidence = carryEvidence(previous, notes, files);
    if (evidence?.length) data.evidence = evidence;
    const json = JSON.stringify(data) + '\n';
    if (Buffer.byteLength(json) > limit) throw Error('Checkpoint exceeds 8 MiB. Exclude more files.');
    ensureIgnored(dir);
    if (previous) {
      if (automatic && previous.branch === data.branch && previous.commit === data.commit &&
          JSON.stringify(previous.notes) === JSON.stringify(notes) &&
          JSON.stringify(previous.files) === JSON.stringify(data.files)) return null;
      const history = archive(root, true);
      const id = previous.id ?? randomUUID().slice(-12);
      const dest = path.join(history, id + '.json');
      const content = JSON.stringify({ ...previous, id }) + '\n';
      if (Buffer.byteLength(content) > limit) throw Error('Previous checkpoint too large to archive.');
      if (fs.lstatSync(dest, { throwIfNoEntry: false })) {
        if (JSON.stringify(read(dest, id)) !== content.trim()) throw Error('Archive ID collision.');
      } else {
        if (fs.readdirSync(history).length >= 100) throw Error('History full. Preview older saves with contextport retention --keep 80.');
        atomicWrite(dest, content);
      }
    }
    atomicWrite(file, json);
    return data.id;
  });
}

export function atomicWrite(file, content) {
  const tmp = file + '.' + randomUUID() + '.tmp';
  fs.writeFileSync(tmp, content, { flag: 'wx', mode: 0o600 });
  try { fs.renameSync(tmp, file); }
  finally { fs.rmSync(tmp, { force: true }); }
}

export function compare(root, files, saved, includeNotes = true) {
  const before = new Map(saved.files.map(([name, size, time]) => [name, { size, time }]));
  const delta = [];
  for (const [name, size, time] of snapshot(root, files)) {
    const old = before.get(name);
    if (!old) delta.push('New: ' + name);
    else if (size !== old.size || time !== old.time) delta.push('Updated: ' + name);
  }
  const review = includeNotes ? reviewEvidence(root, files, saved.evidence) : [];
  if (includeNotes && saved.id && saved.notes.decision?.length) {
    const latest = load(root);
    for (const change of latest.revisions ?? []) {
      if (change.from === saved.id) review.push('decision:' + change.slot + ' superseded in ' + latest.id);
    }
  }
  return { at: new Date(saved.savedAt).toISOString(), delta, review,
    revisions: includeNotes ? saved.revisions : undefined };
}
