import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const install = fileURLToPath(new URL('../tools/install-handoff.mjs', import.meta.url));
const cli = fileURLToPath(new URL('../bin/contextport.js', import.meta.url));

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'handoff demo-'));
  t.after(() => fs.rmSync(root, {recursive:true,force:true}));
  return {root,run:(...args)=>spawnSync(process.execPath,args,{cwd:root,encoding:'utf8'})};
}

test('project skill installation is explicit, scoped and never replaces a skill', t => {
  const {root,run} = fixture(t);
  assert.notEqual(run(install,'both',root).status,0);
  assert.deepEqual(fs.readdirSync(root),[]);
  for (const [agent,folder] of [['claude','.claude'],['codex','.agents']]) {
    const result = run(install,agent,root);
    assert.equal(result.status,0,result.stderr);
    const dir = path.join(root,folder,'skills','contextport-handoff');
    const file = path.join(dir,'SKILL.md');
    if (agent==='claude') assert.match(fs.readFileSync(file,'utf8'),/disable-model-invocation: true/);
    else assert.match(fs.readFileSync(path.join(dir,'agents/openai.yaml'),'utf8'),/allow_implicit_invocation: false/);
    fs.writeFileSync(file,'customized');
    assert.notEqual(run(install,agent,root).status,0);
    assert.equal(fs.readFileSync(file,'utf8'),'customized');
  }
});

test('installer refuses a redirected agent folder', t => {
  const {root,run} = fixture(t);
  const other = path.join(root,'other');
  fs.mkdirSync(other);
  fs.symlinkSync(other,path.join(root,'.claude'),process.platform==='win32'?'junction':'dir');
  assert.notEqual(run(install,'claude',root).status,0);
  assert.deepEqual(fs.readdirSync(other),[]);
});

test('same-checkout handoff matches preview, skips private notes and stays out of git', t => {
  const {root,run} = fixture(t);
  const git = (...args) => execFileSync('git',args,{cwd:root,encoding:'utf8'});
  git('init','-q','-b','fix/search');
  fs.writeFileSync(path.join(root,'.gitignore'),'CONTEXT.md\n');
  fs.writeFileSync(path.join(root,'search.js'),'// TODO private detail');
  fs.writeFileSync(path.join(root,'.env'),'private value');
  assert.equal(run(cli,'--init','--task','private notes').status,0);
  const args = [cli,'--no-notes','--task','Fix search','--issue','Retry failed','--next','Test page two','--max-tokens','1200'];
  const before = git('status','--porcelain');
  const preview = run(...args,'--stdout');
  assert.equal(preview.status,0,preview.stderr);
  assert.equal(run(...args).status,0);
  const saved = fs.readFileSync(path.join(root,'CONTEXT.md'),'utf8');
  assert.equal(saved,preview.stdout);
  assert.match(saved,/Fix search.*Retry failed.*Test page two.*fix\/search.*search\.js/s);
  assert.doesNotMatch(saved,/private|\.env/);
  assert.equal(git('status','--porcelain'),before);
  assert.notEqual(run(...args).status,0);
});
