import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { openProject } from 'contextport';

const cli = fileURLToPath(new URL('../bin/contextport.js',import.meta.url));
function project(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(),'contextport checks '));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const run = (...args) => spawnSync(process.execPath,[cli,...args],{cwd,encoding:'utf8'});
  const check = (script,...args) => run('verify','--label','unit','--',process.execPath,'-e',script,...args);
  const write = (file,value) => fs.writeFileSync(path.join(cwd,file),value);
  const read = () => JSON.parse(run('verify','--json').stdout);
  const save = () => {
    const s = run('save','--task','Test a cache','--next','Review expiration');
    assert.equal(s.status,0,s.stderr);
  };
  write('cache.js','one');
  write('.contextportignore','temporary.txt\n');
  return {cwd,run,check,save,read,write,file:path.join(cwd,'.contextport/verification.json')};
}

test('a fresh check crosses tools without copying terminal output, commands or arguments', t => {
  const {cwd,run,check,save,read,write,file} = project(t);
  assert.deepEqual(read(),{status:'missing'});
  save();
  const result = check('console.log("terminal-only",process.argv.slice(1).join(" "))','--','--help','private-arg');
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stdout,/terminal-only --help private-arg/);
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/terminal-only|console|private-arg|--help|cache\.js/);
  write('temporary.txt','ignored');
  const record = read();
  assert.equal(record.status,'passed');
  assert.equal(record.exitCode,0);
  assert.equal(record.label,'unit');
  const report = run('switch','codex','--require-pass','unit','--max-tokens','128','--redact');
  assert.equal(report.status,0,report.stderr);
  assert.match(report.stdout,/unit exited 0/);
  const projectApi = openProject(cwd);
  assert.match(projectApi.resume({requirePass:'unit'}),/unit exited 0/);
  assert.throws(()=>projectApi.resume({requirePass:'integration'}),/No matching/);
  const src = path.join(cwd,'cache.js');
  const before = fs.statSync(src);
  write('cache.js','two');
  fs.utimesSync(src,before.atime,before.mtime);
  assert.equal(read().status,'stale');
  assert.throws(()=>projectApi.resume({requirePass:'unit'}),/No matching/);
  const stale = run('resume','--require-pass','unit');
  assert.equal(stale.status,1);
  assert.equal(stale.stdout,'');
  write('cache.js','one');
  assert.equal(read().status,'passed');
  save();
  assert.equal(read().status,'stale');
  assert.equal(check('process.exit(0)').status,0);
  assert.throws(()=>projectApi.resume({id:record.id,requirePass:'unit'}),/No matching/);
});

test('failed, interrupted and file-changing checks cannot reuse a pass', t => {
  const {run,check,save,read,write,file} = project(t);
  save();
  assert.equal(check('process.exit(0)').status,0);
  assert.equal(check('process.exit(7)').status,1);
  assert.equal(read().status,'failed');
  assert.equal(read().exitCode,7);
  assert.equal(run('verify').status,1);
  assert.equal(run('resume','--require-pass','unit').status,1);
  const changed = check('require("node:fs").writeFileSync("cache.js","new")');
  assert.equal(changed.status,1);
  assert.match(changed.stderr,/changed/);
  write('cache.js','one');
  assert.equal(read().status,'changed');
  const row = JSON.parse(fs.readFileSync(file,'utf8'));
  fs.writeFileSync(file,JSON.stringify({...row,outcome:'running',exitCode:null}));
  assert.equal(read().status,'running');
  assert.equal(run('resume','--require-pass','unit').status,1);
  const missing = run('verify','--label','unit','--',path.join(path.dirname(file),'no-executable'));
  assert.match(missing.stderr,/could not start/);
  assert.equal(read().status,'failed');
});

test('verification requires an explicit command and an unlinked private file', t => {
  const {cwd,run,check,save,file} = project(t);
  const script = 'require("node:fs").writeFileSync("ran.txt","ran")';
  assert.match(check(script).stderr,/No checkpoint/);
  save();
  assert.equal(run('--require-pass','unit').status,1);
  assert.equal(run('verify','--label','unit').status,1);
  assert.equal(run('verify','--label','unit','--json','--',process.execPath,'-e',script).status,1);
  assert.equal(run('verify','--label','bad\nlabel','--',process.execPath,'-e',script).status,1);
  fs.writeFileSync(file,'{}');
  assert.match(check(script).stderr,/Invalid verification/);
  fs.linkSync(file,path.join(cwd,'temporary.txt'));
  assert.match(check(script).stderr,/Unsafe verification/);
  assert.equal(fs.readFileSync(file,'utf8'),'{}');
  assert.equal(fs.existsSync(path.join(cwd,'ran.txt')),false);
});

test('a slow check cannot overwrite the result of a newer run', t => {
  const {save,check,read} = project(t);
  save();
  const args = [cli,'verify','--label','newer','--',process.execPath,'-e','process.exit(9)'];
  const result = check('require("node:child_process").spawnSync(process.execPath,' + JSON.stringify(args) + ')');
  assert.equal(result.status,1);
  assert.match(result.stderr,/Discarded older result/);
  assert.equal(read().label,'newer');
  assert.equal(read().status,'failed');
});
