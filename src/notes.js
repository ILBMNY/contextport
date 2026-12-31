import fs from 'node:fs';
import path from 'node:path';

const fields = ['task', 'decision', 'issue', 'next', 'failed'];
const location = '.contextport/notes.json';

export function validate(notes) {
  if (!notes || typeof notes !== 'object' || Array.isArray(notes)) {
    throw Error(location + ' must contain a JSON object.');
  }
  for (const [key, value] of Object.entries(notes)) {
    if (!fields.includes(key)) throw Error('Unknown note field. Use task, decision, issue, failed or next.');
    const items = key === 'task' ? [value] : value;
    if (!Array.isArray(items) || items.length > 30 ||
        items.some(item => typeof item !== 'string' || item.length > 200)) {
      throw Error('Invalid ' + key + ' in notes. Use a task string and lists of up to 30 strings, each at most 200 characters.');
    }
  }
}

export function projectNotes(root, flags) {
  const dir = path.join(root, '.contextport');
  const file = path.join(root, location);
  const supplied = Object.fromEntries(fields.filter(key => flags[key] !== undefined)
    .map(key => [key, flags[key]]));
  if (flags.init) {
    if (Object.keys(flags).some(key => key !== 'init' && !fields.includes(key))) {
      throw Error('--init only accepts a directory and note fields.');
    }
    const initial = { task: '', decision: [], issue: [], next: [], ...supplied };
    validate(initial);
    if (!fs.statSync(root).isDirectory()) throw Error('Expected a project directory.');
    const existing = fs.lstatSync(dir, { throwIfNoEntry: false });
    if (existing && (!existing.isDirectory() || fs.lstatSync(file, { throwIfNoEntry: false }))) {
      throw Error('.contextport already exists. Edit ' + location + ' directly.');
    }
    if (!existing) fs.mkdirSync(dir, { mode: 0o700 });
    const opts = { flag: 'wx', mode: 0o600 };
    ensureIgnored(dir);
    fs.writeFileSync(file, JSON.stringify(initial, null, 2) + '\n', opts);
    return initial;
  }
  if (flags['no-notes']) return supplied;
  const folder = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (!folder) return supplied;
  if (!folder.isDirectory()) throw Error('Unsafe notes directory. Use --no-notes.');
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return supplied;
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > 128000) {
    throw Error('Notes must be a regular, unlinked file under 128 KB. Use --no-notes to skip.');
  }
  let saved;
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
  catch { throw Error('Cannot read ' + location + '. Check JSON syntax or use --no-notes.'); }
  validate(saved);
  return { ...saved, ...supplied };
}

export function ensureIgnored(dir) {
  const file = path.join(dir, '.gitignore');
  const info = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!info) fs.writeFileSync(file, '*\n', { flag: 'wx', mode: 0o600 });
  else if (!info.isFile() || info.nlink !== 1 || info.size > 3 ||
           !/^\*\r?\n?$/.test(fs.readFileSync(file, 'utf8'))) {
    throw Error('Expected .contextport/.gitignore to contain just *');
  }
}
