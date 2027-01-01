import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { openProject } from 'contextport';

function project(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(),'contextport decisions '));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const cli = fileURLToPath(new URL('../bin/contextport.js',import.meta.url));
  const run = (...args) => spawnSync(process.execPath,[cli,...args],{cwd,encoding:'utf8'});
  const write = (file,value) => fs.writeFileSync(path.join(cwd,file),value);
  const load = () => JSON.parse(fs.readFileSync(path.join(cwd,'.contextport/checkpoint.json'),'utf8'));
  write('cache.js','before');
  write('now-hidden.js','before');
  const args = ['--task','Ship offline cache','--decision','Use a TTL','--decision','Keep IDs stable'];
  const saved = run('save',...args,'--evidence','decision:1=cache.js','--evidence','decision:2=cache.js');
  assert.equal(saved.status,0,saved.stderr);
  const original = load();
  const change = ['revise',original.id+':1','--decision','Use explicit invalidation','--because','TTL served stale pages token=privatevalue'];
  return {run,write,load,original,change,args,api:openProject(cwd)};
}

test('decision replacements record the reason and separate historical edits from live files', t => {
  const {run,write,load,original,change,api} = project(t);
  const preview = run(...change,'--preview');
  assert.match(preview.stdout,/Use a TTL/);
  assert.doesNotMatch(preview.stdout,/privatevalue/);
  assert.deepEqual(load(),original);
  write('cache.js','after edit');
  write('now-hidden.js','also edited');
  write('client.js','new file');
  const result = run(...change);
  assert.equal(result.status,0,result.stderr);
  const current = load();
  assert.deepEqual(current.notes.decision,['Use explicit invalidation','Keep IDs stable']);
  assert.deepEqual(current.evidence.map(e=>e.ref),['decision:2']);
  assert.doesNotMatch(JSON.stringify(current),/privatevalue|Use a TTL/);
  write('later.js','after both saves');
  write('.contextportignore','now-hidden.js\n');
  const diff = api.diff({from:original.id,files:true});
  assert.deepEqual(diff.files,[{path:'cache.js',kind:'updated'},{path:'client.js',kind:'new'}]);
  assert.deepEqual(diff.revisions,[{slot:1,reason:'TTL served stale pages token=[REDACTED]'}]);
  assert.equal(api.diff({from:original.id}).files,undefined);
  assert.deepEqual(JSON.parse(run('diff',original.id,'--files','--json').stdout),diff);
  assert.match(api.resume({id:original.id}),/superseded/);
  assert.match(api.resume(),/replaces .*TTL served stale pages/);
  assert.doesNotMatch(run('resume','--no-notes').stdout,/served stale|replaces/);
  assert.equal(api.search({query:'stale pages'})[0].id,current.id);
  assert.doesNotMatch(run('export','--field','decision').stdout,/served stale|Use a TTL/);
  assert.equal(run(...change).status,1);
  assert.deepEqual(load(),current);
  assert.match(run('watch','--once').stdout,/Saved/);
  assert.deepEqual(load().revisions,current.revisions);
});

test('reject missing or duplicate decisions and do not let stale editable notes undo a change', t => {
  const {run,load,original,change,args} = project(t);
  for (const invalid of [change.slice(0,4),[...change,'--decision','extra'],
    ['revise',original.id+':3',...change.slice(2)],
    ['revise',original.id+':1','--decision','Keep IDs stable','--because','duplicate']]) {
    assert.equal(run(...invalid).status,1);
  }
  assert.deepEqual(load(),original);
  assert.equal(run('--init',...args).status,0);
  assert.equal(run(...change).status,0);
  const updated = load();
  assert.match(run('watch','--once').stderr,/conflict/);
  assert.deepEqual(load(),updated);
});
