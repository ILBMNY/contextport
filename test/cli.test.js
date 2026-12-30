import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

function fixture(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'contextport test-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const file = name => path.join(cwd, name);
  const write = (name, value) => {
    fs.mkdirSync(path.dirname(file(name)), { recursive: true });
    fs.writeFileSync(file(name), value);
  };
  const run = (...args) => spawnSync(process.execPath,
    [fileURLToPath(new URL('../bin/contextport.js', import.meta.url)), ...args], { cwd, encoding: 'utf8' });
  const git = (...args) => execFileSync('git', args, {cwd});
  return { write, file, run, git };
}

test('previews notes, dependencies and markers without source or script bodies', t => {
  const {write, run, file} = fixture(t);
  write('src/main.js','// TODO: private text');
  write('package.json',JSON.stringify({ scripts:{test:'private command'},dependencies:{foo:'private URL'} }));
  const result = run('--stdout','--task','Ship','--next','Check','--next','Review');
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stdout,/Ship.*Check.*Review.*foo.*TODO src\/main.js:1/s);
  assert.doesNotMatch(result.stdout,/private/);
  assert.ok(!fs.existsSync(file('CONTEXT.md')));
});

test('applies nested exclusions and common sensitive file defaults', t => {
  const {write, run} = fixture(t);
  write('.contextportignore','local/');
  write('src/.gitignore','*.log\n!keep.log');
  for (const name of ['src/keep.log','src/private.log','local/private.js','.env.prod','private.pem','node_modules/private.js']) write(name,'');
  const result = run('--stdout');
  assert.match(result.stdout,/keep.log/);
  assert.doesNotMatch(result.stdout,/private|\.env/);
});

test('only replaces generated output with explicit force', t => {
  const {write, run, file} = fixture(t);
  write('package.json','{');
  assert.equal(run().status,0);
  assert.equal(run().status,1);
  assert.equal(run('--force','--task','Updated').status,0);
  assert.match(fs.readFileSync(file('CONTEXT.md'),'utf8'),/Updated/);
  write('CONTEXT.md','personal notes');
  assert.equal(run('--force').status,1);
  assert.equal(fs.readFileSync(file('CONTEXT.md'),'utf8'),'personal notes');
});

test('limits Git status to included paths and excludes commit messages', t => {
  const {git, write, run} = fixture(t);
  git('init','-q','-b','main');
  write('first file.js','one');
  git('add','first file.js');
  git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','private subject');
  write('first file.js','two');
  write('.env','private');
  const result = run('--stdout');
  assert.match(result.stdout,/Recent commits.*M first file.js/s);
  assert.doesNotMatch(result.stdout,/private|\.env/);
});
