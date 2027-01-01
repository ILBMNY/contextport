import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';

const cli = fileURLToPath(new URL('../bin/contextport.js', import.meta.url));

function repo(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(),"contextport user's test "));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const file = name => path.join(cwd,name);
  const env = {...process.env,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:file('empty-config')};
  const git = (...args) => execFileSync('git',args,{cwd,env,encoding:'utf8',stdio:'pipe'});
  const run = (...args) => spawnSync(process.execPath,[cli,...args],{cwd,env,encoding:'utf8'});
  git('init','-q','-b','main');
  const commit = () => git('-c','user.name=Test','-c','user.email=test@example.invalid',
    'commit','-qm','fixture','--allow-empty');
  return {run,git,file,commit,hook:file('.git/hooks/post-commit')};
}

test('only an explicit hook install triggers masked checkpoints on real commits', t => {
  const {run,git,file,commit,hook} = repo(t);
  assert.match(run('hook').stdout,/absent/);
  assert.equal(fs.existsSync(hook),false);
  assert.equal(run('--init','--task','password=privatevalue').status,0);
  const installed = run('hook','--install');
  assert.equal(installed.status,0,installed.stderr);
  const script = fs.readFileSync(hook);
  assert.equal(run('hook','--install').status,0);
  assert.deepEqual(fs.readFileSync(hook),script);
  fs.writeFileSync(file('index.js'),'first');
  git('add','index.js');
  commit();
  const current = file('.contextport/checkpoint.json');
  const saved = JSON.parse(fs.readFileSync(current,'utf8'));
  assert.equal(saved.commit,git('rev-parse','HEAD').trim());
  assert.equal(saved.notes.task,'password=[REDACTED]');
  assert.equal(run('hook','--remove').status,0);
  assert.equal(fs.existsSync(hook),false);
  commit();
  const diagnostic = run('doctor','--json');
  assert.match(diagnostic.stdout,/HEAD changed/);
  assert.doesNotMatch(diagnostic.stdout,/privatevalue|index\.js/);
  assert.equal(JSON.parse(fs.readFileSync(current,'utf8')).id,saved.id);
  assert.equal(git('status','--porcelain'),'');
});

test('foreign hooks and custom hooks paths are never overwritten or removed', t => {
  const {run,git,hook} = repo(t);
  fs.mkdirSync(path.dirname(hook),{recursive:true});
  fs.writeFileSync(hook,'existing script');
  for (const flag of ['--install','--remove']) {
    assert.equal(run('hook',flag).status,1);
    assert.equal(fs.readFileSync(hook,'utf8'),'existing script');
  }
  git('config','core.hooksPath','other-hooks');
  assert.equal(run('hook','--install').status,1);
  assert.match(run('doctor').stdout,/custom hooks path/);
  assert.equal(fs.readFileSync(hook,'utf8'),'existing script');
  assert.equal(run('--install').status,1);
});

test('a Git directory override cannot redirect installation to a different repository', t => {
  const first = repo(t);
  const other = repo(t);
  const result = spawnSync(process.execPath,[cli,'hook',first.file('.'),'--install'],{
    encoding:'utf8',env:{...process.env,GIT_DIR:other.file('.git'),GIT_CONFIG_NOSYSTEM:'1',
      GIT_CONFIG_GLOBAL:first.file('empty-config')}
  });
  assert.equal(result.status,1);
  assert.match(result.stderr,/unexpected Git directory/);
  assert.ok(!fs.existsSync(first.hook));
  assert.ok(!fs.existsSync(other.hook));
});

test('doctor checks stale file evidence and damaged history without changing the project', t => {
  const {run,file,git} = repo(t);
  assert.match(run('doctor').stdout,/No checkpoint yet/);
  assert.equal(fs.existsSync(file('.contextport')),false);
  fs.writeFileSync(file('private.js'),'abc');
  assert.equal(run('save','--task','fix login','--evidence','task=private.js').status,0);
  fs.writeFileSync(file('private.js'),'def');
  const check = run('doctor','--json');
  assert.equal(JSON.parse(check.stdout).checkpoints,1);
  assert.match(check.stdout,/Evidence links to recheck: 1/);
  assert.doesNotMatch(check.stdout,/fix login|private\.js/);
  git('add','-f','.contextport/checkpoint.json');
  fs.writeFileSync(file('.contextport/.gitignore'),'wrong');
  const tracked = run('doctor','--json');
  assert.match(tracked.stdout,/Git tracks files/);
  assert.match(tracked.stdout,/ignore file/);
  assert.doesNotMatch(tracked.stdout,/fix login|private\.js/);
  assert.equal(fs.readFileSync(file('.contextport/.gitignore'),'utf8'),'wrong');
  const latest = file('.contextport/checkpoint.json');
  const damaged = 'invalid JSON doctor-canary-72f4';
  fs.writeFileSync(latest,damaged);
  const broken = run('doctor','--json');
  assert.equal(broken.status,1);
  assert.match(broken.stdout,/integrity/);
  assert.doesNotMatch(broken.stdout,/doctor-canary|fix login|private\.js/);
  assert.equal(fs.readFileSync(latest,'utf8'),damaged);
});
