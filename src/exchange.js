import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { validate } from './notes.js';
import { maskLine as mask } from './redact.js';
import { scan } from './scan.js';
import { save } from './checkpoint.js';
import { rulePaths } from './scope.js';

const format = 'contextport-notes/1';
const fields = ['task', 'next', 'decision', 'issue', 'failed'];

export function readText(file, limit) {
  const info = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!info?.isFile() || info.nlink !== 1 || info.size > limit) {
    throw Error('Expected an unlinked regular file of at most ' + limit + ' bytes.');
  }
  const text = new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(file));
  if (text.includes('\0')) throw Error('Expected UTF-8 text.');
  return text;
}

export function maskedNotes(source, selection = fields) {
  validate(source);
  if (selection.some(key => !fields.includes(key))) throw Error('Unknown --field. Choose ' + fields.join(', ') + '.');
  const notes = {};
  for (const key of fields) {
    if (!selection.includes(key) || !source[key]?.length) continue;
    notes[key] = key === 'task' ? mask(source[key]) : source[key].map(mask);
  }
  validate(notes);
  return notes;
}

export function bundle(source, selection = ['task', 'next']) {
  const notes = maskedNotes(source, selection);
  if (!Object.values(notes).flat().some(value => value.trim())) throw Error('No notes in selected fields.');
  return JSON.stringify({ format, notes }, null, 2);
}

export function receive(root, file, approval) {
  if (!file) throw Error('Expected a notes bundle file.');
  const text = readText(file, 160000);
  let input;
  try { input = JSON.parse(text); }
  catch { throw Error('Invalid notes bundle JSON.'); }
  if (input?.format !== format || Object.keys(input).length !== 2 || !Object.hasOwn(input, 'notes')) {
    throw Error('Expected a contextport-notes/1 bundle with only format and notes.');
  }
  const preview = bundle(input.notes, fields);
  const digest = createHash('sha256').update(root).update('\0').update(preview).digest('hex').slice(0, 24);
  if (approval === undefined) {
    return preview + '\nUntrusted notes. Review before saving. To make these the latest checkpoint and archive the previous one, repeat with --apply ' + digest;
  }
  if (approval !== digest) throw Error('Preview mismatch. Review again without --apply.');
  const { notes } = JSON.parse(preview);
  const { files, branch } = scan(root, notes.task);
  return 'Saved reviewed notes as checkpoint [' + save(root, files, notes, branch) + '].';
}

export function guidance(root, files, targets, includeText) {
  const matches = rulePaths(files, targets);
  const rules = matches.map(({target,rules}) => ({
    target:mask(target), paths:rules.map(mask)
  }));
  if (!includeText) return {rules};
  const paths = new Set(matches.flatMap(match => match.rules));
  if (paths.size > 10) throw Error('Too many instruction files. Narrow the scope or omit --rule-text.');
  const guides = [...paths].map(name => {
    const text = readText(path.join(root,name),512000);
    const lines = [];
    for (const [index,line] of text.split(/\r\n?|\n/).entries()) {
      if (!line.trim()) continue;
      if (lines.length === 20) { lines.push('… more instructions omitted'); break; }
      lines.push('L' + (index+1) + ' ' + mask(line));
    }
    return {name:mask(name), lines};
  }).filter(entry => entry.lines.length);
  return {rules,guides};
}

export function excerpts(root, files, requests, source = false) {
  if (requests.length > 5) throw Error('Select up to five excerpts.');
  const visible = new Set(files);
  return requests.map(request => {
    const match = /^(.+)#L([1-9]\d{0,5})(?:-L([1-9]\d{0,5}))?$/.exec(request);
    const extensions = source ? /\.(?:[cm]?[jt]sx?|py|go|rs|rb|java|cs|cpp|c|h|hpp|php|swift|kts?|sh|css|html|sql)$/i : /\.(?:md|txt)$/i;
    if (!match || !extensions.test(match[1]) || !visible.has(match[1])) {
      throw Error(source ? 'Use a visible source range like --source src/main.js#L1-L5.' :
        'Use a visible project document like --doc README.md#L1-L5.');
    }
    const [, name, first, last = first] = match;
    const start = Number(first), end = Number(last);
    if (end < start || end - start >= 20) throw Error('Select 1 to 20 consecutive lines.');
    const lines = readText(path.join(root, name), 512000).split(/\r\n?|\n/);
    if (lines.at(-1) === '') lines.pop();
    if (end > lines.length) throw Error('Document range exceeds line count.');
    return { name:mask(name), lines: lines.slice(start - 1, end).map((line, i) => 'L' + (start + i) + ' ' + mask(line)) };
  });
}
