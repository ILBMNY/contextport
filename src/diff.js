import { load } from './checkpoint.js';
import { maskedNotes } from './exchange.js';

function entries(notes, field) {
  const values = field === 'task' ? [notes.task] : notes[field] ?? [];
  return new Set(values.filter(value => value?.trim()));
}

export function diffNotes(root, from, to) {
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
  return { from: left.id, to: right.id ?? null, branchChanged: left.branch !== right.branch,
    commitChanged: left.commit !== right.commit, changes };
}

export function formatDiff(result) {
  const lines = [result.from + ' -> ' + (result.to ?? 'latest')];
  if (result.branchChanged) lines.push('Branch changed. Verify which notes apply.');
  if (result.commitChanged) lines.push('HEAD changed between saves.');
  for (const {field, removed, added} of result.changes) {
    lines.push(field, ...removed.map(s => '- ' + s), ...added.map(s => '+ ' + s));
  }
  if (!result.changes.length) lines.push('No changes in masked notes.');
  return lines.join('\n');
}
