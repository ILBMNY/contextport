import fs from 'node:fs';
import path from 'node:path';
import { listRecords, freshness, searchWithDocs as combinedSearch } from './memory.js';
import { compare } from './checkpoint.js';
import { select, timeline } from './navigation.js';
import { scan } from './scan.js';
import { render } from './render.js';
import { diffNotes } from './diff.js';
import { tokenEncoding } from './budget.js';
import { requirePass as checkPass } from './verification.js';

function bounded(value, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError('Expected an integer between ' + min + ' and ' + max + '.');
  }
}

// Resolve the workspace once. No request takes a path or selects another root.
export function openProject(directory) {
  const root = fs.realpathSync(directory);
  const original = fs.statSync(root, { bigint: true });
  if (!original.isDirectory() || root === path.parse(root).root) {
    throw Error('Choose a project directory, not a filesystem root.');
  }
  function checkRoot() {
    const current = fs.lstatSync(root, { bigint: true });
    if (!current.isDirectory() || current.dev !== original.dev || current.ino !== original.ino ||
        fs.realpathSync(root) !== root) throw Error('Project directory changed. Reopen the project.');
  }
  return Object.freeze({
    diff({ from, to, files } = {}) {
      checkRoot();
      return diffNotes(root, from, to, files);
    },
    timeline(options = {}) {
      checkRoot();
      return timeline(root, options);
    },
    search({ query = '', limit = 5, related = false, branch, goal, commit, asOf, near } = {}) {
      checkRoot();
      bounded(limit, 1, 20);
      if (typeof query !== 'string' || query.length > 200) throw Error('Expected up to 200 characters.');
      if (typeof related !== 'boolean') throw Error('Expected a boolean for related.');
      return listRecords(root, query, { limit: String(limit), redact: true, related, branch, goal, commit, asOf, near });
    },
    searchWithDocs({ query, documents, limit = 5, related = false, branch, goal, commit, asOf, near } = {}) {
      checkRoot();
      bounded(limit,1,20);
      if (typeof related !== 'boolean') throw Error('Expected a boolean for related.');
      return combinedSearch(root,query,documents,{limit:String(limit),related,branch,goal,commit,asOf,near});
    },
    resume({ id, maxTokens = 800, changesOnly = true, map = false, signatures = false,
      symbol, encoding, branch, goal, commit, asOf, near, requirePass } = {}) {
      checkRoot();
      bounded(maxTokens, 128, 4096);
      const selectedEncoding = tokenEncoding(encoding);
      if (id !== undefined && typeof id !== 'string') throw Error('Invalid checkpoint ID.');
      if (typeof changesOnly !== 'boolean') throw Error('Expected a boolean for changesOnly.');
      if (typeof map !== 'boolean' || (map && changesOnly)) throw Error('A code map needs changesOnly: false.');
      if (near !== undefined && changesOnly) throw Error('Nearby files require changesOnly: false.');
      if (typeof signatures !== 'boolean' || ((signatures || symbol !== undefined) && changesOnly)) {
        throw Error('Signatures need changesOnly: false and a boolean signatures option.');
      }
      const saved = select(root, {at:id, branch, goal, commit, asOf, redact:true});
      const data = scan(root, saved.notes.task, undefined, map, {signatures,symbol,near});
      if (requirePass !== undefined) data.verification = checkPass(root, requirePass, saved.id);
      data.checkpoint = compare(root, data.files, saved);
      data.warning = freshness(root, saved, data.branch);
      data.changesOnly = changesOnly;
      data.redact = true;
      data.encoding = selectedEncoding;
      return render(path.basename(root), data, saved.notes, Infinity, maxTokens);
    }
  });
}
