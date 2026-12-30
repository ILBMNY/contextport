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
  assert.match(result.stdout,/M first file.js.*Recent commits/s);
  assert.doesNotMatch(result.stdout,/private|\.env/);
});

test('prioritizes edited paths even beyond the 80-file cutoff', t => {
  const {git, write, run} = fixture(t);
  git('init','-q','-b','main');
  for (let i = 0; i < 90; i++) write('file-' + i + '.js','');
  write('z last.js','one');
  git('add','.');
  git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','baseline');
  write('z last.js','changed');
  assert.match(run('--stdout').stdout, /## Files\n\n- `z last.js`/);
  const short = run('--stdout','--max-chars','512','--task','Fix search');
  assert.equal(short.status, 0, short.stderr);
  assert.ok(short.stdout.length <= 512);
  assert.match(short.stdout, /Fix search.*M z last.js.*Trimmed/s);
});

test('respects exact limits and writes the same bounded Markdown as preview', t => {
  const {file, write, run} = fixture(t);
  for (let i = 0; i < 50; i++) write('sample-' + i + '.js','');
  const full = run('--stdout').stdout;
  assert.ok(full.length > 512);
  assert.equal(run('--stdout','--max-chars',String(full.length)).stdout, full);
  const preview = run('--stdout','--max-chars','512').stdout;
  assert.equal(run('--max-chars','512').status, 0);
  assert.equal(fs.readFileSync(file('CONTEXT.md'),'utf8'), preview);
  assert.ok(preview.length <= 512);
  assert.match(preview, /\n\n_Trimmed to fit --max-chars\._\n$/);
});

test('rejects invalid limits before creating output', t => {
  const {file, run} = fixture(t);
  for (const value of ['511','512.5','1e3','large']) {
    const result = run('--max-chars',value);
    assert.equal(result.status, 1);
    assert.match(result.stderr,/--max-chars/);
  }
  assert.ok(!fs.existsSync(file('CONTEXT.md')));
});

test('notes persist across edits and temporary overrides stay local to a run', t => {
  const {git, run, file, write} = fixture(t);
  git('init', '-q');
  assert.equal(run('--init','--task','Ship','--next','Review','--next','Test').status, 0);
  assert.ok(!fs.existsSync(file('CONTEXT.md')));
  assert.equal(git('status','--porcelain').length, 0);
  assert.equal(run('--init','--task','Overwrite').status, 1);
  const preview = run('--stdout','--task','Temporary');
  assert.match(preview.stdout,/Temporary.*Review.*Test/s);
  assert.doesNotMatch(preview.stdout,/Ship|\.contextport/);
  assert.doesNotMatch(run('--stdout','--no-notes').stdout,/Ship|Review/);
  assert.equal(run().status, 0);
  write('server.py','# FIXME: avoid including this comment');
  assert.equal(run('--force').status, 0);
  assert.match(fs.readFileSync(file('CONTEXT.md'),'utf8'),/Ship.*Review.*FIXME server.py:1/s);
});

test('bad notes fail safely and previews never initialize files', t => {
  const {run, write, file} = fixture(t);
  assert.equal(run('--init','--stdout').status, 1);
  assert.ok(!fs.existsSync(file('.contextport')));
  for (const bad of ['{ private', '{"next":"private"}', '{"private":[]}']) {
    write('.contextport/notes.json', bad);
    const result = run();
    assert.equal(result.status, 1);
    assert.doesNotMatch(result.stderr,/private/);
    assert.ok(!fs.existsSync(file('CONTEXT.md')));
    assert.equal(run('--no-notes','--stdout').status, 0);
  }
});

test('summarizes Python and Rust dependencies without urls, versions or scripts', t => {
  const {run, write} = fixture(t);
  write('pyproject.toml','[project]\nname="shop"\nrequires-python=">=3.10"\ndependencies=["httpx[http2]>=1","local @ https://private"]\n[project.scripts]\nshop="private:main"');
  write('rust/Cargo.toml','[package]\nname="parser"\n[dependencies]\nserde={git="https://private"}\n[dev-dependencies]\ncriterion="0.5"');
  write('worker/requirements.txt','--index-url https://private\nrequests==2.0\n./private\n# private');
  write('broken/Cargo.toml','[private');
  const result = run('--stdout');
  assert.equal(result.status, 0, result.stderr);
  for (const item of ['Python','>=3.10','shop','httpx','local','Rust','parser','serde','criterion','requests','Manifest unreadable']) {
    assert.ok(result.stdout.includes(item), item);
  }
  assert.doesNotMatch(result.stdout,/private|http2|==2.0|0\.5/);
});
