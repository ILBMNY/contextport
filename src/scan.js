import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import ignore from 'ignore';
import { manifestNames, summarize } from './manifests.js';
import { prioritize } from './prioritize.js';
import { buildMap } from './map.js';
import { patches, removedPaths } from './git-excerpts.js';
import { restrict } from './scope.js';

const skip = /^(?:\.git|\.svn|\.hg|node_modules|dist|build|target|coverage|\.next|\.venv|__pycache__|\.ssh|\.aws|\.env.*|\.npmrc|\.netrc|id_rsa.*|id_ed25519.*|.*(?:secret|credential).*|.*\.(?:pem|key|p12|pfx)|CONTEXT\.md)$/i;
const sources = /\.(?:[cm]?[jt]sx?|py|go|rs|rb|java|cs|cpp|php|swift|kt)$/i;

function read(file, rules = false) {
  try {
    const info = fs.lstatSync(file);
    if (info.isFile() && info.size <= 512000) return fs.readFileSync(file, 'utf8');
    if (rules) throw Error('Cannot safely read ' + path.basename(file) + '. Expected a regular file up to 512000 bytes.');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  return '';
}

function git(root, ...args) {
  try {
    return execFileSync('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', ...args],
      { cwd: root, encoding: 'utf8', stdio: ['ignore','pipe','ignore'], timeout: 5000 }).trimEnd();
  } catch { return null; }
}

export function scan(root, task, focus, withMap = false, options = {}) {
  const files = [], tasks = [], manifests = [];
  const rules = ignore().add(read(path.join(root, '.contextportignore'), true));
  const repo = git(root, 'rev-parse', '--show-prefix') === '';
  const directories = new Map();
  if ((options.patch || options['git-changes']) && !repo) {
    throw Error('Use a Git repository root for --patch or --git-changes.');
  }
  const listed = repo ? git(root, 'ls-files', '-co', '--exclude-standard', '-z') : null;
  if (repo && listed === null) throw Error('Git could not list included files. Stopping to protect ignored paths.');
  const allowed = listed === null ? null : new Set(listed.split('\0'));

  function walk(dir, prefix, parents) {
    const local = ignore().add(read(path.join(dir, '.gitignore'), true));
    const filters = [...parents, { prefix, local }];
    if (options['git-changes']) directories.set(prefix, filters);
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.toLowerCase() === '.contextport' || skip.test(entry.name) || entry.isSymbolicLink()) continue;
      const rel = prefix + entry.name + (entry.isDirectory() ? '/' : '');
      if (rules.ignores(rel) || filters.some(f => f.local.ignores(rel.slice(f.prefix.length)))) continue;
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!fs.existsSync(path.join(file, '.git'))) walk(file, rel, filters);
      } else if (entry.isFile() && (!allowed || allowed.has(rel))) {
        files.push(rel);
      }
    }
  }
  walk(root, '', []);
  const status = repo ? git(root, 'status','--porcelain=v1','--no-renames','-z','-uall') : null;
  const scoped = restrict(files, options.only, options['omit-rule']);
  const visible = new Set(scoped);
  const changes = status === null ? null : status.split('\0').filter(s => visible.has(s.slice(3)));
  const selection = prioritize(scoped, changes, task, focus);
  if (options.patch) selection.patches = patches(root, visible, options.patch);
  if (options['git-changes']) {
    selection.removed = removedPaths(root, visible, rel => {
      // A missing parent may have contained its own ignore rules.
      const end = rel.lastIndexOf('/') + 1;
      const filters = directories.get(rel.slice(0, end));
      const name = rel.slice(end);
      return filters && name.toLowerCase() !== '.contextport' && !skip.test(name) &&
        !rules.ignores(rel) && !filters.some(f => f.local.ignores(rel.slice(f.prefix.length)));
    });
  }
  if (withMap || options.signatures || options.symbol !== undefined || options.near !== undefined) {
    const map = buildMap(selection, changes, rel => read(path.join(root, rel)), options);
    if (withMap) selection.map = map;
    if (map.graph) selection.graph = {...map.graph,skipped:map.skipped};
    if (map.signatures) selection.signatures = {lines:map.signatures, skipped:map.skipped};
  }
  for (const rel of selection.files) {
    const name = path.basename(rel);
    const file = path.join(root, rel);
    if (manifestNames.has(name) && manifests.length < 10) {
      manifests.push({ rel, pkg: summarize(name, read(file)) });
    }
    if (sources.test(rel) && tasks.length < 30) {
      for (const [i,line] of read(file).split(/\r?\n/).entries()) {
        const tag = line.match(/^\s*(?:\/\/|#|\/\*+|\*)\s*(TODO|FIXME|BUG)\b/i);
        if (tag) tasks.push(tag[1].toUpperCase() + ' ' + rel + ':' + (i+1));
        if (tasks.length === 30) break;
      }
    }
  }
  return { ...selection, tasks, manifests, changes,
    branch: repo && git(root,'branch','--show-current'),
    history: repo && git(root,'log','-5','--format=%h %as') };
}
