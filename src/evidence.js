import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

function fingerprint(root, file) {
  const absolute = path.join(root, file);
  const info = fs.lstatSync(absolute);
  if (!info.isFile() || info.nlink !== 1 || info.size > 512000) {
    throw Error('Evidence requires a single-link regular file up to 512000 bytes.');
  }
  return createHash('sha256').update(fs.readFileSync(absolute)).digest('hex');
}

function note(notes, ref) {
  if (ref === 'task') return notes.task;
  const match = /^(decision|issue|failed|next):([1-9]|[12]\d|30)$/.exec(ref);
  return match && notes[match[1]]?.[Number(match[2])-1];
}

export function validateEvidence(notes, links) {
  if (links === undefined) return;
  if (!Array.isArray(links) || links.length > 20 || links.some(link =>
    typeof link?.ref !== 'string' || !note(notes, link.ref)?.trim() ||
    typeof link.file !== 'string' || typeof link.digest !== 'string' ||
    !/^[a-f0-9]{64}$/.test(link.digest))) throw Error('Invalid checkpoint evidence.');
}

export function linkEvidence(root, files, notes, requests) {
  if (!requests) return;
  if (requests.length > 20) throw Error('Use at most 20 evidence links.');
  const visible = new Set(files);
  return [...new Set(requests)].map(request => {
    const split = request.indexOf('=');
    const ref = request.slice(0,split), file = request.slice(split+1);
    if (split < 1 || !note(notes,ref)?.trim() || !visible.has(file)) {
      throw Error('Link an existing note to a visible file, e.g. --evidence decision:1=src/main.js.');
    }
    return {ref,file,digest:fingerprint(root,file)};
  });
}

export function carryEvidence(previous, notes, files) {
  if (!previous.evidence?.length) return;
  const visible = new Set(files);
  return previous.evidence.filter(({ref,file}) =>
    visible.has(file) && note(previous.notes,ref) === note(notes,ref));
}

export function reviewEvidence(root, files, links) {
  if (!links?.length) return [];
  const visible = new Set(files);
  const review = [];
  for (const {ref,file,digest} of links) {
    // Never open or print a stored path unless this scan still admits it.
    if (visible.has(file)) {
      try {
        if (fingerprint(root,file) !== digest) review.push(ref + ' changed evidence: ' + file);
        continue;
      } catch { /* unavailable since the scan */ }
    }
    review.push(ref + ' evidence unavailable');
  }
  return review;
}
