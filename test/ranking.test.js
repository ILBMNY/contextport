import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { count } from '../src/budget.js';
import { render } from '../src/render.js';
import { openProject } from 'contextport';

function project(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'contextport-ranking-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const cli = fileURLToPath(new URL('../bin/contextport.js',import.meta.url));
  const run = (...args) => execFileSync(process.execPath,[cli,...args],{cwd:root,encoding:'utf8'});
  const write = (name,value) => fs.writeFileSync(path.join(root,name),value);
  return {run,write,root};
}

test('related retrieval finds a second incident via project vocabulary and preserves strict search', t => {
  const {run,root} = project(t);
  run('save','--task','Cursor problem','--failed','Retry duplicates pagination results');
  run('save','--task','Next page','--issue','Pagination duplicates results');
  run('save','--task','Rebuild CSS');
  run('save','--task','Reset password=demoPrivateValue');
  const api = openProject(root);
  assert.deepEqual(api.search({query:'cursor'}).map(r=>r.task),['Cursor problem']);
  const matches = api.search({query:'cursor',related:true});
  assert.deepEqual(matches.map(r=>r.reason),['keyword','related']);
  assert.equal(matches[1].task,'Next page');
  assert.ok(matches[1].matchedTerms.includes('pagination'));
  assert.deepEqual(api.search({query:'demoPrivateValue',related:true}),[]);
  assert.deepEqual(api.search({query:'absent',related:true}),[]);
  assert.deepEqual(JSON.parse(run('search','cursor','--related','--redact','--json')),JSON.parse(JSON.stringify(matches)));
});

test('code map ranks imports and omits excluded files, strings and executable bodies', t => {
  const {run,write} = project(t);
  write('a.ts','export const unrelated = 3');
  write('index.ts', [
    "import { read } from './worker.js'",
    "import './local'",
    "import '../hidden'",
    "export function start() { throw Error('private payload') }"
  ].join('\n'));
  write('worker.ts','// export function fake() {}\nexport interface Result {}\nexport const read = () => 3');
  write('local.ts','export function shouldStayPrivate() {}');
  write('.contextportignore','local.ts');
  const out = run('--stdout','--map','--focus','index.ts');
  assert.match(out,/Code map.*index\.ts \| start:4 -> worker\.ts.*Result:2, read:3.*unrelated:1/s);
  assert.doesNotMatch(out,/local\.ts|hidden|shouldStayPrivate|private payload|fake/);
  assert.doesNotMatch(run('--stdout'),/Code map|Result:2/);
});

test('small reports keep the next step and blocker ahead of repeated failed attempts', () => {
  const data = {files:[],tasks:[],manifests:[],checkpoint:{at:'now',delta:[]}};
  const notes = {task:'Fix cursor',next:['Check empty page'],issue:['Page repeats'],
    failed:Array.from({length:30},(_,i)=>'Attempt '+i+' '+'retry '.repeat(20))};
  const full = render('demo',data,notes);
  for (const limit of [128,160,256,512]) {
    const report = render('demo',data,notes,Infinity,limit);
    assert.ok(count(report) <= limit);
    assert.match(report,/Fix cursor.*Check empty page.*Page repeats.*Trimmed/s);
    assert.ok(!/## [^\n]+\n\n_Trimmed/.test(report));
  }
  assert.equal(render('demo',data,notes,full.length,count(full)),full);
  assert.ok(render('demo',data,notes,512,128).length <= 512);
});
