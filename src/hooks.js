import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { checkpoints } from './checkpoint.js';
import { reviewEvidence } from './evidence.js';
import { freshness } from './memory.js';
import { projectNotes } from './notes.js';
import { scan } from './scan.js';

function quote(file) {
  const value = process.platform === 'win32' ? file.replaceAll('\\','/') : file;
  if (/[\r\n]/.test(value)) throw Error('Unsupported executable path.');
  return "'" + value.replaceAll("'", "'\\''") + "'";
}

function script() {
  const cli = fileURLToPath(new URL('../bin/contextport.js', import.meta.url));
  return '#!/bin/sh\n# ContextPort local checkpoint\n' +
    quote(process.execPath) + ' ' + quote(cli) + ' watch . --once --mask-notes ||\n' +
    '  echo "ContextPort could not save. Run contextport doctor." >&2\n';
}

function inspect(root) {
  const git = path.join(root,'.git');
  const stat = file => fs.lstatSync(file,{throwIfNoEntry:false});
  if (!stat(git)?.isDirectory()) return {state:'no ordinary Git root'};
  const config = spawnSync('git',['config','--get','core.hooksPath'],{cwd:root,timeout:5000});
  if (config.status === 0) return {state:'custom hooks path'};
  if (config.status !== 1) return {state:'Git configuration unavailable'};
  const actual = spawnSync('git',['rev-parse','--absolute-git-dir'],{cwd:root,encoding:'utf8',timeout:5000});
  // Git for Windows can report an 8.3 alias for a directory that Node
  // resolved to a long name. Check the directory object, not its spelling.
  const reported = actual.stdout?.replace(/\r?\n$/, '');
  if (actual.status !== 0 || !reported || !path.isAbsolute(reported)) {
    return {state:'unexpected Git directory'};
  }
  const expected = fs.lstatSync(git,{bigint:true});
  const resolved = fs.statSync(reported,{bigint:true,throwIfNoEntry:false});
  if (!resolved?.isDirectory() || !expected.isDirectory() ||
      resolved.dev !== expected.dev || resolved.ino !== expected.ino ||
      (expected.ino === 0n && path.relative(fs.realpathSync.native(git),fs.realpathSync.native(reported)))) {
    return {state:'unexpected Git directory'};
  }
  const dir = path.join(git,'hooks');
  const folder = stat(dir);
  if (folder && !folder.isDirectory()) return {state:'unsafe hooks directory'};
  const file = path.join(dir,'post-commit');
  const info = stat(file);
  if (!info) return {state:'absent',file,dir};
  if (!info.isFile() || info.nlink !== 1 || info.size > 32768 ||
      fs.readFileSync(file,'utf8') !== script()) return {state:'other hook present'};
  const disabled = process.platform !== 'win32' && !(info.mode & 0o111);
  return {state:disabled ? 'not executable' : 'installed',file,dir};
}

function storageWarnings(root, dir) {
  const warnings = [];
  const file = path.join(dir,'.gitignore');
  const info = fs.lstatSync(file,{throwIfNoEntry:false});
  if (!info?.isFile() || info.nlink !== 1 || info.size > 3 ||
      !/^\*\r?\n?$/.test(fs.readFileSync(file,'utf8'))) {
    warnings.push('Check the private storage ignore file before committing.');
  }
  if (fs.existsSync(path.join(root,'.git'))) {
    const tracked = spawnSync('git',['--no-optional-locks','-c','core.fsmonitor=false','ls-files','-z','--','.contextport'],
      {cwd:root,timeout:5000});
    if (tracked.status !== 0) warnings.push('Could not check whether private storage is tracked.');
    else if (tracked.stdout.length) warnings.push('Git tracks files inside private storage. Review before sharing.');
  }
  return warnings;
}

export function hook(root, flags) {
  if (flags.install && flags.remove) throw Error('Choose --install or --remove.');
  const {state,file,dir} = inspect(root);
  if (!flags.install && !flags.remove) return 'Git post-commit hook: ' + state;
  if (!file) throw Error('Leaving Git hooks unchanged: ' + state + '.');
  if (flags.install) {
    if (state === 'installed') return 'ContextPort hook already installed.';
    if (state !== 'absent') throw Error('Existing hook left unchanged.');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir,{mode:0o700});
    fs.writeFileSync(file,script(),{flag:'wx',mode:0o700});
    return 'Installed a local post-commit hook. New commits trigger one masked checkpoint check.';
  }
  if (state === 'absent') return 'No post-commit hook installed.';
  fs.unlinkSync(file);
  return 'Removed the ContextPort post-commit hook.';
}

// Keep diagnostics shareable: no error text from Git, paths, or user notes.
export function diagnose(root) {
  const report = {hook:'unavailable', checkpoints:0, warnings:[], errors:[]};
  try {
    report.hook = inspect(root).state;
    if (report.hook === 'not executable') report.warnings.push('The ContextPort hook cannot run.');
  } catch { report.errors.push('Could not inspect hooks.'); }
  try { projectNotes(root,{}); }
  catch { report.errors.push('Check the notes file and directory.'); }
  let data;
  try { data = scan(root); }
  catch { report.errors.push('Scan failed. Check Git status and ignore files.'); }
  const dir = path.join(root,'.contextport');
  try {
    const info = fs.lstatSync(dir,{throwIfNoEntry:false});
    if (info && !info.isDirectory()) throw Error();
    if (info) report.warnings.push(...storageWarnings(root,dir));
    if (fs.lstatSync(path.join(dir,'saving.lock'),{throwIfNoEntry:false})) {
      report.warnings.push('Save lock present. Check for an active writer.');
    }
    if (!fs.lstatSync(path.join(dir,'checkpoint.json'),{throwIfNoEntry:false})) {
      report.warnings.push('No checkpoint yet.');
    } else {
      for (const item of checkpoints(root)) {
        if (++report.checkpoints !== 1 || !data) continue;
        const warning = freshness(root,item,data.branch);
        if (warning) report.warnings.push(warning);
        const stale = reviewEvidence(root,data.files,item.evidence).length;
        if (stale) report.warnings.push('Evidence links to recheck: ' + stale);
      }
      if (report.checkpoints >= 101) report.warnings.push('History full. Preview retention options.');
    }
  } catch { report.errors.push('Check checkpoint and history integrity.'); }
  return report;
}
