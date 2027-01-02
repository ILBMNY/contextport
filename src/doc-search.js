import path from 'node:path';
import { readText } from './exchange.js';
import { maskLine } from './redact.js';
import { scan } from './scan.js';

// Mask the entire line before matching or shortening it. Splitting first
// could leave the value on screen after its "token=" prefix is gone.
function snippet(text, offset) {
  // Lowercasing a dotted capital I adds a combining mark. Translate back
  // to original character positions before clipping the displayed line.
  if (text.length !== text.toLowerCase().length) {
    let original = 0;
    for (const char of text) {
      if (offset <= 0) break;
      offset -= char.toLowerCase().length;
      original += char.length;
    }
    offset = original;
  }
  const start = Math.max(0,offset-40);
  const end = start+240;
  return (start ? '…' : '') + text.slice(start,end).toWellFormed() + (text.length > end ? '…' : '');
}

export function searchDocs(root, query, documents, limit) {
  if (typeof query !== 'string' || !query.trim() || query.length > 200) {
    throw Error('Use a search query of 1 to 200 characters.');
  }
  if (!Array.isArray(documents) || !documents.length || documents.length > 5) {
    throw Error('Choose one to five documents.');
  }
  const names = [...new Set(documents.map(name => {
    if (typeof name !== 'string' || !/\.(?:md|txt)$/i.test(name)) {
      throw Error('Choose a visible .md or .txt file like README.md.');
    }
    return name.split(path.sep).join('/').replace(/^\.\//,'');
  }))];
  const visible = new Set(scan(root,undefined,undefined,false,{only:names}).files);
  const phrase = query.trim().toLowerCase();
  const terms = [...new Set(phrase.split(/\s+/))];
  const exact = [], other = [];
  for (const name of names) {
    if (!visible.has(name)) throw Error('Choose a visible file, not a directory.');
    const lines = readText(path.join(root,name),512000).split(/\r\n?|\n/);
    for (let i = 0; i < lines.length && exact.length < limit; i++) {
      if (!lines[i]) continue;
      const text = maskLine(lines[i]);
      const lower = text.toLowerCase();
      const at = lower.indexOf(phrase);
      if (at < 0 && (other.length >= limit || !terms.every(t=>lower.includes(t)))) continue;
      const group = at < 0 ? other : exact;
      group.push({path:maskLine(name),line:i+1,text:snippet(text,at < 0 ? lower.indexOf(terms[0]) : at)});
    }
  }
  return exact.concat(other).slice(0,limit);
}
