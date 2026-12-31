import { checkpoints, load } from './checkpoint.js';
import { maskLine } from './redact.js';

function cutoff(value) {
  if (value === undefined) return Infinity;
  if (typeof value === 'string' && /^\d{4}-\d\d-\d\d(?:T\d\d:\d\d:\d\d(?:\.\d{3})?Z)?$/.test(value)) {
    const iso = value.length === 10 ? value + 'T23:59:59.999Z' : value.replace(/(T\d\d:\d\d:\d\d)Z$/, '$1.000Z');
    const date = Date.parse(iso);
    if (Number.isFinite(date) && new Date(date).toISOString() === iso) return date;
  }
  throw Error('Use a UTC date or timestamp like 2026-01-31 or 2026-01-31T15:00:00Z.');
}

export function matching({branch, commit, goal, asOf, redact}) {
  const end = cutoff(asOf);
  if (commit !== undefined && (typeof commit !== 'string' || !/^[a-f0-9]{7,64}$/i.test(commit))) {
    throw Error('Expected a commit hash or prefix of at least 7 hex digits.');
  }
  if (goal !== undefined && (typeof goal !== 'string' || !goal.trim() || goal.length > 200)) {
    throw Error('Expected a goal of 1 to 200 characters.');
  }
  if (branch !== undefined && (typeof branch !== 'string' || !branch)) throw Error('Expected a branch.');
  const display = text => redact ? maskLine(text ?? '') : text;
  return item => Date.parse(item.savedAt) <= end &&
    (branch === undefined || display(item.branch) === branch) &&
    (goal === undefined || display(item.notes.task) === goal) &&
    (commit === undefined || item.commit?.startsWith(commit.toLowerCase()));
}

export function select(root, flags) {
  if ([flags.branch, flags.commit, flags.goal, flags.asOf].every(value => value === undefined)) {
    return load(root, flags.at);
  }
  if (flags.at !== undefined) throw Error('Use either --at or history filters.');
  const matches = matching(flags);
  let selected;
  for (const item of checkpoints(root)) {
    if (!matches(item)) continue;
    if (flags.commit && selected && item.commit !== selected.commit) {
      throw Error('Ambiguous commit. Use a longer hash or a specific checkpoint ID.');
    }
    if (!selected || Date.parse(item.savedAt) > Date.parse(selected.savedAt)) selected = item;
  }
  if (!selected) throw Error('No checkpoint matches those filters.');
  return selected;
}

export function timeline(root, {id, radius = 2, sameGoal = false}) {
  if (typeof id !== 'string' || !/^[a-f0-9]{12}$/.test(id)) throw Error('Expected a checkpoint ID.');
  if (!Number.isInteger(radius) || radius < 1 || radius > 10) throw Error('Radius must be 1 to 10.');
  if (typeof sameGoal !== 'boolean') throw Error('Expected a boolean for sameGoal.');
  const anchor = load(root,id);
  const rows = [];
  // Keep summaries only. A single file inventory can be several MiB.
  for (const item of checkpoints(root)) {
    if (item.branch !== anchor.branch || (sameGoal && item.notes.task !== anchor.notes.task)) continue;
    const {task, failed, decision, next, issue} = item.notes;
    const first = items => items?.length ? maskLine(items[0]) : undefined;
    rows.push({id:item.id, savedAt:new Date(item.savedAt).toISOString(), branch:maskLine(item.branch ?? ''),
      commit:item.commit, task:maskLine(task ?? ''), failed:first(failed), issue:first(issue),
      decision:first(decision), next:first(next)});
  }
  rows.sort((a,b) => a.savedAt.localeCompare(b.savedAt));
  const center = rows.findIndex(row => row.id === id);
  if (center < 0) throw Error('History changed. Refresh and try again.');
  const start = Math.max(0,center-radius);
  return rows.slice(start,center+radius+1).map((row,i) => ({offset:start+i-center,...row}));
}

export function formatTimeline(rows) {
  return rows.map(row => {
    const label = row.offset === 0 ? '>' : ' ';
    const title = [label, row.savedAt, row.id, row.branch, row.commit?.slice(0,10), row.task].filter(Boolean).join(' ');
    return [title, ...['failed','issue','decision','next'].filter(key => row[key])
      .map(key => '  ' + key + '  ' + row[key])].join('\n');
  }).join('\n');
}
