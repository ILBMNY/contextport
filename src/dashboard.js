import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { checkpoints } from './checkpoint.js';
import { redact } from './redact.js';

function safe(text) {
  return redact(String(text ?? '').replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,' '));
}

// This pure function is also embedded in the standalone viewer.
export function filterRecords(records, query, branch, category) {
  const words = query.trim().toLowerCase().split(/\s+/);
  return records.filter(r => {
    const text = [r.branch,r.commit,r.id,...Object.values(r.notes).flat()].join(' ').toLowerCase();
    return (!branch || (r.branch || '(no branch)') === branch) &&
      (!category || r.notes[category]?.length) && words.every(word => text.includes(word));
  });
}

export function dashboard(root) {
  const records = [];
  for (const {id,savedAt,branch,commit,notes,files} of checkpoints(root)) {
    const fields = {};
    for (const [name, value] of Object.entries(notes)) {
      fields[name] = Array.isArray(value) ? value.map(safe) : safe(value);
    }
    records.push({id, time:new Date(savedAt).toISOString(), branch:safe(branch), commit:commit?.slice(0,10),
      count:files.length, notes:fields});
  }
  records.sort((a,b) => b.time.localeCompare(a.time));
  const html = fs.readFileSync(new URL('./viewer.html',import.meta.url),'utf8');
  return html.replaceAll('NONCE_VALUE', randomBytes(18).toString('hex'))
    .replace('FILTER_FUNCTION', () => filterRecords.toString())
    .replace('RECORDS_VALUE', () => JSON.stringify(records).replaceAll('<','\\u003c'));
}
