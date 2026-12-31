import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../bin/contextport.js',import.meta.url));

function repo(t, files) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(),'contextport excerpts '));
  t.after(() => fs.rmSync(cwd,{recursive:true,force:true}));
  const git = (...args) => execFileSync('git',['-c','core.autocrlf=false',...args],{cwd,stdio:'pipe'});
  const write = (file, text) => {
    fs.mkdirSync(path.dirname(path.join(cwd,file)),{recursive:true});
    fs.writeFileSync(path.join(cwd,file),text);
  };
  git('init','-q');
  for (const [file,text] of Object.entries(files)) write(file,text);
  git('add','-f','.');
  git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','initial');
  const run = (...args) => spawnSync(process.execPath,[cli,...args],{cwd,encoding:'utf8'});
  return {cwd,git,write,run};
}

test('patch is literal, opt-in, masked and limited to changed text with source line numbers', t => {
  const {run,write,git} = repo(t,{'test[1].js':'unchanged text\nold code\nkeep\n',
    'test1.js':'unrelated old','other.js':'a','raw.dat':'aa\0bb'});
  write('test[1].js','unchanged text\nnew code\ntoken=privatevalue\nkeep\n');
  write('test1.js','unrelated new');
  write('raw.dat','aa\0cc');
  git('add','test[1].js');
  assert.equal(run('save','--task','fix retries').status,0);
  assert.doesNotMatch(run('resume').stdout,/new code|old code/);
  const out = run('switch','codex','--patch','test[1].js');
  assert.equal(out.status,0,out.stderr);
  assert.match(out.stdout,/-L2 old code.*\+L2 new code.*\+L3 token=\[REDACTED\]/s);
  assert.doesNotMatch(out.stdout,/privatevalue|unchanged text|unrelated new|unrelated old/);
  write('untracked.txt','untracked');
  for (const name of ['raw.dat','other.js','untracked.txt','../outside','*.js']) {
    assert.equal(run('--stdout','--patch',name).status,1);
  }
  write('.git/info/exclude','test1.js\n');
  assert.equal(run('--stdout','--patch','test[1].js','--patch','test1.js').status,1);
  assert.equal(run('resume','--changes-only','--patch','test[1].js').status,1);
});

test('deleted and renamed paths respect current ignore rules, skipped names and missing parents', t => {
  const {cwd,run,write,git} = repo(t,{'old name.js':'move me','gone.js':'deleted',
    'private.js':'hidden','nested/local.js':'local','excluded.js':'exclude','.env':'env',
    'missing/file.js':'removed parent','blocked.js':'rename hidden','second.js':'different'});
  git('mv','old name.js','new name.js');
  git('mv','blocked.js','public.js');
  git('mv','second.js','hidden.js');
  for (const file of ['private.js','nested/local.js','excluded.js','gone.js','.env','missing/file.js']) {
    fs.unlinkSync(path.join(cwd,file));
  }
  fs.rmdirSync(path.join(cwd,'missing'));
  write('nested/.gitignore','local.js\n');
  write('.contextportignore','private.js\nblocked.js\nhidden.js\n');
  write('.git/info/exclude','excluded.js\n');
  const preview = run('--stdout');
  assert.doesNotMatch(preview.stdout,/old name|gone.js/);
  const out = run('--stdout','--git-changes');
  assert.equal(out.status,0,out.stderr);
  assert.match(out.stdout,/Renamed: old name.js -> new name.js/);
  assert.match(out.stdout,/Deleted: gone.js/);
  assert.doesNotMatch(out.stdout,/private\.js|local\.js|excluded\.js|\.env|missing\/file|blocked\.js|hidden\.js|second\.js/);
});
