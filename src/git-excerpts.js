import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { maskLine } from './redact.js';

function run(root, args, input) {
  const result = spawnSync('git', ['--no-optional-locks','-c','core.fsmonitor=false', ...args],
    {cwd:root, encoding:'utf8', input, timeout:5000, maxBuffer:1024 * 1024});
  if (result.error || (result.status !== 0 && !(args[0] === 'check-ignore' && result.status === 1))) {
    throw Error('Could not read Git changes. Check HEAD, ignore rules and diff size.');
  }
  return result.stdout;
}

function ignored(root, names) {
  if (!names.length) return new Set();
  const result = run(root, ['check-ignore','--no-index','--stdin','-z'], names.join('\0') + '\0');
  return new Set(result.split('\0').filter(Boolean));
}

const diff = ['--literal-pathspecs','diff','--no-ext-diff','--no-textconv','--no-color'];

export function removedPaths(root, visible, permitted) {
  const fields = run(root, [...diff,'--name-status','-z','--find-renames','--diff-filter=DR','HEAD','--']).split('\0');
  const entries = [];
  for (let i = 0; fields[i];) {
    const status = fields[i++], before = fields[i++];
    const after = status.startsWith('R') ? fields[i++] : null;
    if (!before || !permitted(before) || (after !== null && !visible.has(after))) continue;
    entries.push({before,after});
  }
  const excluded = ignored(root, entries.flatMap(({before,after}) => after ? [before,after] : [before]));
  return entries.filter(({before,after}) => !excluded.has(before) && !excluded.has(after))
    .map(({before,after}) => maskLine(after ? 'Renamed: ' + before + ' -> ' + after : 'Deleted: ' + before));
}

export function patches(root, visible, requests) {
  const names = [...new Set(requests)];
  if (names.length > 5 || names.some(name => !visible.has(name)) || ignored(root, names).size) {
    throw Error('Choose up to five visible tracked files for --patch.');
  }
  return names.map(name => {
    const stat = fs.lstatSync(path.join(root, name));
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 512000) {
      throw Error('Patch requires an unlinked regular file up to 512000 bytes.');
    }
    const output = run(root, [...diff,'--no-renames','--unified=0','HEAD','--',name]);
    const lines = [];
    let oldLine, newLine;
    for (const line of output.split('\n')) {
      const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
      if (hunk) {
        oldLine = Number(hunk[1]);
        newLine = Number(hunk[2]);
      } else if (newLine !== undefined) {
        if (line.startsWith('+')) lines.push('+L' + newLine++ + ' ' + maskLine(line.slice(1)));
        else if (line.startsWith('-')) lines.push('-L' + oldLine++ + ' ' + maskLine(line.slice(1)));
        else if (line.startsWith(' ')) { oldLine++; newLine++; }
      }
      if (lines.length === 41) break;
    }
    if (!lines.length) throw Error('No text changes against HEAD for a selected --patch file.');
    if (lines.length === 41) lines[40] = '… more changes omitted';
    return {name:maskLine(name), lines};
  });
}
