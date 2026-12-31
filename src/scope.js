import path from 'node:path';

// Accept both one path per line and Git's -z output. Never fall back to the
// whole repository when a command upstream printed nothing or failed.
export async function inputPaths(input) {
  if (input.isTTY) throw Error('Pipe a list of paths into --paths-from-stdin.');
  let size = 0;
  const chunks = [];
  for await (const chunk of input) {
    size += chunk.length;
    if (size > 1048576) throw Error('Path input exceeds 1 MiB.');
    chunks.push(chunk);
  }
  const text = new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
  const paths = text.split(text.includes('\0') ? '\0' : /\r?\n/).filter(Boolean);
  if (!paths.length) throw Error('Empty path list. No report generated.');
  return paths;
}

export function restrict(files, requested) {
  if (requested === undefined) return files;
  const paths = new Set(requested.map(value => {
    const relative = path.sep === '\\' ? value.replaceAll('\\','/') : value;
    return relative.replace(/^\.\//,'').replace(/\/$/,'');
  }));
  if (!paths.size || paths.size > 10000 || paths.has('')) throw Error('Select 1 to 10000 project paths.');
  const unmatched = new Set(paths);
  const selected = files.filter(file => {
    let match = false;
    for (let key = file; key; key = key.slice(0, Math.max(0,key.lastIndexOf('/')))) {
      if (paths.has(key)) {
        unmatched.delete(key);
        match = true;
      }
    }
    return match;
  });
  if (unmatched.size) throw Error('Every selected path must match a visible file or folder.');
  return selected;
}

export function treeLines(files) {
  const rows = [];
  let previous = [];
  for (const file of files.slice(0,80).sort()) {
    const parts = file.split('/');
    let depth = 0;
    while (depth < parts.length-1 && parts[depth] === previous[depth]) depth++;
    for (; depth < parts.length; depth++) {
      if (rows.length === 160) return [...rows, '… tree shortened'];
      const folder = depth < parts.length-1;
      rows.push('  '.repeat(depth) + '- ' + parts[depth] + (folder ? '/' : ''));
    }
    previous = parts;
  }
  if (files.length > 80) rows.push('… ' + (files.length-80) + ' more files');
  return rows;
}
