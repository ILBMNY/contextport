import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { directory, load, read, checkUntracked, withLock } from './checkpoint.js';
import { ensureIgnored } from './notes.js';

function names(dir) {
  const info = fs.lstatSync(dir, { throwIfNoEntry:false });
  if (!info) return [];
  if (!info.isDirectory()) throw Error('Unsafe history or retired directory.');
  const entries = fs.readdirSync(dir);
  if (entries.some(entry => !/^[0-9a-f]{12}\.json$/.test(entry))) {
    throw Error('Unexpected entries in history or retired storage. Inspect the directory.');
  }
  return entries.sort();
}

export function retention(root, {keep, restore, apply}) {
  const restoring = restore !== undefined;
  if (restoring && (keep !== undefined || !/^[0-9a-f]{12}$/.test(restore))) {
    throw Error('Use --restore with one checkpoint ID and no --keep.');
  }
  if (keep !== undefined && !/^(0|[1-9]\d?|100)$/.test(keep)) throw Error('--keep must be 0 to 100.');
  const dir = directory(root, false);
  const history = path.join(dir,'history');
  const retired = path.join(dir,'retired');
  if (!restoring && keep === undefined) {
    if (apply !== undefined) throw Error('Select --keep or --restore before applying.');
    return names(retired).map(file => file.slice(0,12)).join('\n') || 'No retired checkpoints.';
  }

  function plan() {
    const latest = load(root);
    const active = names(history);
    const parked = new Set(names(retired));
    if (active.length > 100 || (restoring && active.length === 100)) throw Error('History full.');
    const source = restoring ? retired : history;
    const target = restoring ? history : retired;
    const candidates = restoring ? [restore + '.json'] : active;
    const digest = createHash('sha256').update(JSON.stringify([root, latest.id, keep, restore, active]));
    const rows = candidates.map(file => {
      const id = file.slice(0,12);
      if (id === latest.id || (restoring ? active.includes(file) : parked.has(file))) {
        throw Error('Checkpoint collision. Nothing moved.');
      }
      const saved = read(path.join(source,file), id);
      digest.update(JSON.stringify(saved));
      return { file, id, time: Date.parse(saved.savedAt) };
    }).sort((a,b) => b.time - a.time || a.id.localeCompare(b.id));
    const selected = restoring ? rows : rows.slice(Number(keep));
    const action = restoring ? 'Restore' : 'Retire';
    if (!selected.length && apply === undefined) return 'Nothing to retire.';
    const code = digest.digest('hex').slice(0,24);
    if (apply === undefined) {
      return [action + ' ' + selected.length + ' checkpoint(s). Latest save stays in place.',
        ...selected.map(row => row.id + '  ' + new Date(row.time).toISOString()),
        'To move these local files, repeat with --apply ' + code].join('\n');
    }
    if (apply !== code || !selected.length) throw Error('History changed or code mismatched. Preview again.');
    checkUntracked(root);
    ensureIgnored(dir);
    if (!fs.existsSync(target)) fs.mkdirSync(target, {mode:0o700});
    for (const {file} of selected) {
      const dest = path.join(target,file);
      if (fs.lstatSync(dest, {throwIfNoEntry:false})) throw Error('Destination already exists.');
      fs.renameSync(path.join(source,file),dest);
    }
    return action + 'd ' + selected.length + ' checkpoint(s).';
  }
  return apply === undefined ? plan() : withLock(dir,plan);
}
