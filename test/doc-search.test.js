import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { openProject } from 'contextport';

function fixture(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(),'contextport docs '));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const cli = fileURLToPath(new URL('../bin/contextport.js',import.meta.url));
  const run = (...args) => spawnSync(process.execPath,[cli,...args],{cwd,encoding:'utf8'});
  const write = (file,value) => fs.writeFileSync(path.join(cwd,file),value);
  write('README.md','Old cache uses keys.\r\n# Cache keys\r\nCache keys token=privatevalue\r\n');
  write('notes.txt','Cache keys should never wrap.');
  write('other.md','Cache keys are unselected.');
  return {cwd,run,write,api:openProject(cwd)};
}

test('combined search keeps current docs and past decisions distinct and masks before matching', t => {
  const {cwd,run,write,api} = fixture(t);
  const query = 'cache keys';
  const documents = ['README.md','notes.txt','README.md'];
  const args = ['search',query,'--in-doc','README.md','--in-doc','notes.txt'];
  const first = run(...args,'--json');
  assert.equal(first.status,0,first.stderr);
  assert.deepEqual(JSON.parse(first.stdout).checkpoints,[]);
  assert.equal(fs.existsSync(path.join(cwd,'.contextport')),false);
  const save = run('save','--task','Expiry','--decision','Cache keys use IDs token=privatevalue');
  assert.equal(save.status,0,save.stderr);
  const result = api.searchWithDocs({query,documents});
  assert.deepEqual(result,JSON.parse(run(...args,'--json').stdout));
  assert.equal(result.checkpoints.length,1);
  assert.match(result.checkpoints[0].match,/Cache keys use IDs token=\[REDACTED\]/);
  assert.deepEqual(result.documents.map(x=>x.line),[2,3,1,1]);
  assert.doesNotMatch(JSON.stringify(result),/unselected|privatevalue/);
  assert.deepEqual(api.searchWithDocs({query:'privatevalue',documents}),{checkpoints:[],documents:[]});
  const limited = run(...args,'--limit','1');
  assert.match(limited.stdout,/Expiry/);
  assert.match(limited.stdout,/README.md#L2  # Cache keys/);
  assert.doesNotMatch(limited.stdout,/notes.txt|#L3/);
  assert.ok(Array.isArray(JSON.parse(run('search',query,'--json').stdout)));
  write('README.md','x'.repeat(500)+' cache keys\n');
  const past = api.searchWithDocs({query,documents:['README.md'],asOf:'2000-01-01'});
  assert.deepEqual(past.checkpoints,[]);
  assert.match(past.documents[0].text,/^…x{39} cache keys$/);
  write('README.md','İ'.repeat(240)+' cache keys\n');
  const [hit] = api.searchWithDocs({query,documents:['./README.md']}).documents;
  assert.match(hit.text,/^…İ{39} cache keys$/);
});

test('document search rejects unselected paths, hidden, malformed, oversized and linked files', t => {
  const {cwd,run,write,api} = fixture(t);
  write('.contextportignore','other.md\n');
  write('code.js','cache');
  write('large.md','x'.repeat(512001));
  write('binary.txt','cache\0');
  fs.linkSync(path.join(cwd,'notes.txt'),path.join(cwd,'linked.md'));
  const documents = ['README.md'];
  for (const name of ['../README.md','other.md','code.js','large.md','binary.txt','linked.md',null]) {
    assert.throws(()=>api.searchWithDocs({query:'cache',limit:1,documents:[...documents,name]}));
  }
  for (const options of [{query:''},{limit:21},{documents:[]},{documents:Array(6).fill('README.md')}]) {
    assert.throws(()=>api.searchWithDocs({query:'cache',documents,...options}));
  }
  assert.equal(run('history','--in-doc','README.md').status,1);
  assert.equal(run('--in-doc','README.md').status,1);
  assert.equal(run('save','--task','cache').status,0);
  write('.contextport/checkpoint.json','broken');
  const bad = run('search','cache','--in-doc','README.md');
  assert.match(bad.stderr,/checkpoint JSON/);
  assert.equal(bad.stdout,'');
});
