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

const guidanceNames = new Set(['AGENTS.md','CLAUDE.md','GEMINI.md']);

export function restrict(files, requested, omit = []) {
  if (omit.length) {
    const excluded = new Set(omit);
    const visible = new Set(files);
    for (const name of excluded) {
      if (!visible.has(name) || !guidanceNames.has(path.posix.basename(name))) {
        throw Error('--omit-rule expects a visible AGENTS.md, CLAUDE.md or GEMINI.md path.');
      }
    }
    files = files.filter(file => !excluded.has(file));
  }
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

// List candidates by folder, without assuming how a particular agent
// merges instructions or resolving references inside the documents.
export function rulePaths(files, targets) {
  if (targets.length > 10) throw Error('Use --rules-for with up to ten files.');
  const visible = new Set(files);
  const matches = [];
  for (const target of new Set(targets)) {
    if (!visible.has(target)) throw Error('--rules-for needs an exact visible file path.');
    const folders = target.split('/').slice(0,-1);
    const rules = [];
    let prefix = '';
    for (let depth = 0; depth <= folders.length; depth++) {
      for (const name of guidanceNames) {
        const file = prefix + name;
        if (visible.has(file) && file !== target) rules.push(file);
      }
      if (depth < folders.length) prefix += folders[depth] + '/';
    }
    matches.push({target,rules});
  }
  return matches;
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
