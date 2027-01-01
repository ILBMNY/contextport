import { load } from './checkpoint.js';
import { maskedNotes } from './exchange.js';
import { scan } from './scan.js';
import { maskLine } from './redact.js';

function entries(notes, field) {
  const values = field === 'task' ? [notes.task] : notes[field] ?? [];
  return new Set(values.filter(value => value?.trim()));
}

export function diffNotes(root, from, to, files = false) {
  if (typeof files !== 'boolean') throw Error('Expected a boolean for files.');
  if (typeof from !== 'string' || (to !== undefined && typeof to !== 'string')) {
    throw Error('Specify a starting checkpoint ID from history.');
  }
  const left = load(root, from);
  const right = load(root, to);
  // Mask before comparing so secret rotations cannot be inferred from the diff.
  const before = maskedNotes(left.notes);
  const after = maskedNotes(right.notes);
  const changes = [];
  for (const field of ['task', 'decision', 'issue', 'failed', 'next']) {
    const a = entries(before, field), b = entries(after, field);
    const removed = [...a].filter(value => !b.has(value));
    const added = [...b].filter(value => !a.has(value));
    if (removed.length || added.length) changes.push({ field, removed, added });
  }
  const result = { from: left.id, to: right.id ?? null, branchChanged: left.branch !== right.branch,
    commitChanged: left.commit !== right.commit, changes };
  const revisions = (right.revisions ?? []).filter(row => row.from === left.id)
    .map(({slot,reason}) => ({slot,reason:maskLine(reason)}));
  if (revisions.length) result.revisions = revisions;
  if (files) {
    const visible = new Set(scan(root).files);
    const before = new Map(left.files.map(([file,size,time]) => [file,{size,time}]));
    const changed = [];
    for (const [file,size,time] of right.files) {
      if (!visible.has(file)) continue;
      const previous = before.get(file);
      if (previous && previous.size === size && previous.time === time) continue;
      changed.push({path:maskLine(file),kind:previous ? 'updated' : 'new'});
    }
    result.files = changed.slice(0,100);
    result.omitted = changed.length-result.files.length;
  }
  return result;
}

export function formatDiff(result) {
  const lines = [result.from + ' -> ' + (result.to ?? 'latest')];
  if (result.branchChanged) lines.push('Branch changed. Verify which notes apply.');
  if (result.commitChanged) lines.push('HEAD changed between saves.');
  for (const {field, removed, added} of result.changes) {
    lines.push(field, ...removed.map(s => '- ' + s), ...added.map(s => '+ ' + s));
  }
  if (!result.changes.length) lines.push('No changes in masked notes.');
  for (const {slot,reason} of result.revisions ?? []) lines.push('Decision ' + slot + ' replaced because ' + reason);
  if (result.files) {
    lines.push('Visible file changes between saves');
    for (const file of result.files) lines.push(file.kind + '  ' + file.path);
    if (!result.files.length) lines.push('No new or updated visible files.');
    if (result.omitted) lines.push(result.omitted + ' more omitted.');
  }
  return lines.join('\n');
}
