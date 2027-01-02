import fs from 'node:fs';
import path from 'node:path';
import { checkpoints, directory, load, revision, save } from './checkpoint.js';
import { redact } from './redact.js';
import { projectNotes } from './notes.js';
import { scan } from './scan.js';
import { rankRelated } from './rank.js';
import { maskedNotes } from './exchange.js';
import { linkEvidence } from './evidence.js';
import { matching } from './navigation.js';
import { searchDocs } from './doc-search.js';

const clean = value => String(value ?? '').replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, ' ');

export function listRecords(root, query, flags) {
  const limit = flags.limit ?? '10';
  if (!/^([1-9]\d?|10[01])$/.test(limit)) throw Error('--limit must be 1 to 101.');
  const terms = [...new Set(query.trim().toLowerCase().split(/\s+/).filter(Boolean))];
  let rows = [];
  const candidates = [];
  const matches = matching(flags);
  const distances = flags.near === undefined ? null :
    scan(root, '', undefined, false, {near:flags.near}).graph.distances;
  if (flags.allowEmpty && !fs.lstatSync(path.join(directory(root,false),'checkpoint.json'),{throwIfNoEntry:false})) return [];
  for (const item of checkpoints(root)) {
    if (!matches(item)) continue;
    const { id, savedAt, branch, commit, notes } = item;
    const display = value => flags.redact ? redact(clean(value)) : clean(value);
    const title = display(notes.task).toLowerCase();
    const fields = Object.values(notes).flat().map(display);
    for (const revision of item.revisions ?? []) fields.push(display(revision.reason));
    const row = { id, savedAt: new Date(savedAt).toISOString(), branch: display(branch), commit,
      task: display(notes.task) };
    if (distances && item.evidence?.length) {
      const hops = Math.min(...item.evidence.map(link=>distances.get(link.file) ?? Infinity));
      if (Number.isFinite(hops)) row.distance = hops;
    }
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
  rows.sort((a,b) => (a.distance ?? 4) - (b.distance ?? 4) ||
    b.score - a.score || b.savedAt.localeCompare(a.savedAt));
  return rows.slice(0, Number(limit)).map(({score, ...row}) => row);
}

export function searchWithDocs(root, query, documents, flags) {
  const limit = flags.limit ?? '10';
  if (!/^([1-9]|1\d|20)$/.test(limit)) throw Error('Choose a limit from 1 to 20 for combined search.');
  const matches = searchDocs(root,query,documents,Number(limit));
  const records = listRecords(root,query,{...flags,allowEmpty:true,redact:true});
  return {checkpoints:records,documents:matches};
}

function formatRecords(results) {
  return results.map(r => [r.id ?? 'latest', r.savedAt, r.branch, r.commit?.slice(0,10),
    r.task, r.distance !== undefined && '[distance ' + r.distance + ']',
    r.match !== r.task && r.match, r.reason && '[' + r.reason + ': ' + r.matchedTerms.join(', ') + ']']
    .filter(Boolean).join('  ')).join('\n') || 'No matching checkpoints.';
}

export function history(root, query, flags) {
  if (flags['in-doc']) {
    const result = searchWithDocs(root,query,flags['in-doc'],flags);
    if (flags.json) return JSON.stringify(result,null,2);
    const lines = result.documents.map(hit=>hit.path + '#L' + hit.line + '  ' + hit.text);
    return 'Saved checkpoints\n' + formatRecords(result.checkpoints) +
      '\n\nCurrent documents\n' + (lines.join('\n') || 'No matching lines.');
  }
  const results = listRecords(root,query,flags);
  return flags.json ? JSON.stringify(results,null,2) : formatRecords(results);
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
