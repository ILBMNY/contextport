import path from 'node:path';

// Match path components, including common camelCase and snake_case filenames.
function words(value) {
  return new Set(value.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
    .match(/[\p{L}\p{N}]{3,}/gu) ?? []);
}

export function prioritize(files, changes, task = '', focus = []) {
  const terms = words(task);
  const changed = new Set((changes ?? []).map(entry => entry.slice(3)));
  const pinned = new Set();
  for (const input of focus) {
    const target = input.replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/, '');
    const matches = files.filter(file => file === target || file.startsWith(target + '/'));
    if (!matches.length) throw Error('--focus must match a visible project-relative file or directory.');
    for (const file of matches) pinned.add(file);
  }

  const ranked = files.map(file => {
    let score = 0;
    if (terms.size) {
      for (const word of words(file.slice(0, file.length - path.posix.extname(file).length))) {
        if (terms.has(word)) score++;
      }
    }
    return { file, score, pinned: pinned.has(file), changed: changed.has(file) };
  });
  ranked.sort((a, b) => b.pinned - a.pinned || b.changed - a.changed || b.score - a.score);
  return {
    files: ranked.map(item => item.file),
    focusFiles: pinned.size ? ranked.filter(item => item.pinned).map(item => item.file) : [],
    related: ranked.filter(item => item.score && !item.pinned).slice(0, 8).map(item => item.file)
  };
}
