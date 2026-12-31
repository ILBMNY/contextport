import fs from 'node:fs';
import path from 'node:path';
import { checkpoints, load, revision, save } from './checkpoint.js';
import { redact } from './redact.js';
import { projectNotes } from './notes.js';
import { scan } from './scan.js';
import { rankRelated } from './rank.js';
import { maskedNotes } from './exchange.js';
import { linkEvidence } from './evidence.js';

const clean = value => String(value ?? '').replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, ' ');

export function listRecords(root, query, flags) {
  const limit = flags.limit ?? '10';
  if (!/^([1-9]\d?|10[01])$/.test(limit)) throw Error('--limit must be 1 to 101.');
  const terms = [...new Set(query.trim().toLowerCase().split(/\s+/).filter(Boolean))];
  let rows = [];
  const candidates = [];
  for (const item of checkpoints(root)) {
    if (flags.branch && item.branch !== flags.branch) continue;
    const { id, savedAt, branch, commit, notes } = item;
    const display = value => flags.redact ? redact(clean(value)) : clean(value);
    const title = display(notes.task).toLowerCase();
    const fields = Object.values(notes).flat().map(display);
    const row = { id, savedAt: new Date(savedAt).toISOString(), branch: display(branch), commit,
      task: display(notes.task) };
    if (flags.related && terms.length) {
      candidates.push({ row, fields });
      continue;
    }
    const text = [...fields, row.branch, commit].join(' ').toLowerCase();
    if (!terms.every(term => text.includes(term))) continue;
    const score = terms.filter(term => title.includes(term)).length;
    const match = fields.find(field => terms.some(term => field.toLowerCase().includes(term)));
    rows.push({ ...row, score, match });
  }
  if (candidates.length) rows = rankRelated(candidates, query);
  rows.sort((a,b) => b.score - a.score || b.savedAt.localeCompare(a.savedAt));
  return rows.slice(0, Number(limit)).map(({score, ...row}) => row);
}

export function history(root, query, flags) {
  const results = listRecords(root, query, flags);
  if (flags.json) return JSON.stringify(results, null, 2);
  return results.map(r => [r.id ?? 'latest', r.savedAt, r.branch, r.commit?.slice(0,10),
    r.task, r.match !== r.task && r.match, r.reason && '[' + r.reason + ': ' + r.matchedTerms.join(', ') + ']']
    .filter(Boolean).join('  ')).join('\n') || 'No matching checkpoints.';
}

export function select(root, flags) {
  if (!flags.branch) return load(root, flags.at);
  if (flags.at) throw Error('Choose either --at or --branch.');
  let selected;
  for (const item of checkpoints(root)) {
    if (item.branch === flags.branch && (!selected || Date.parse(item.savedAt) > Date.parse(selected.savedAt))) {
      selected = item;
    }
  }
  if (!selected) throw Error('No checkpoint for that branch.');
  return selected;
}

export function freshness(root, saved, currentBranch) {
  if (saved.branch && saved.branch !== currentBranch) return 'Branch changed. Verify saved notes against this checkout.';
  if (saved.commit && saved.commit !== revision(root)) return 'HEAD changed. Recheck saved assumptions and test results.';
}

export function capture(root, flags, automatic = false) {
  let notes = projectNotes(root, flags);
  const { files, branch } = scan(root, notes.task);
  if (automatic && !flags['no-notes'] && !fs.existsSync(path.join(root, '.contextport/notes.json')) &&
      fs.existsSync(path.join(root, '.contextport/checkpoint.json'))) {
    const last = load(root);
    if (last.branch === (branch || null)) notes = { ...last.notes, ...notes };
  }
  if (flags['mask-notes']) notes = maskedNotes(notes);
  const evidence = linkEvidence(root, files, notes, flags.evidence);
  if (flags.preview) {
    const preview = maskedNotes(notes);
    console.log(JSON.stringify({ notes: preview, fileCount: files.length,
      evidence: evidence?.map(({ref,file}) => ({ref,file:redact(clean(file))})),
      maskOnSave: Boolean(flags['mask-notes']) }, null, 2));
    return;
  }
  const id = save(root, files, notes, branch, automatic, evidence);
  if (id) console.log('Saved .contextport/checkpoint.json [' + id + '] (' + files.length + ' files).');
  return id;
}

export function watch(root, flags) {
  const seconds = flags.interval ?? '60';
  if (!/^\d+$/.test(seconds) || Number(seconds) < 5 || Number(seconds) > 86400) {
    throw Error('--interval must be 5 to 86400 seconds.');
  }
  const tick = () => capture(root, flags, true);
  if (!tick()) console.log('No changes since the latest checkpoint.');
  if (flags.once) return;
  console.error('Watching for changes every ' + seconds + 's. Press Ctrl+C to stop.');
  const timer = setInterval(() => {
    try { tick(); }
    catch (err) {
      clearInterval(timer);
      console.error('contextport: ' + err.message);
      process.exitCode = 1;
    }
  }, Number(seconds) * 1000);
}
