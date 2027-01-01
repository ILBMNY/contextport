import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { openProject } from 'contextport';

function sample(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'contextport graph '));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const cli = fileURLToPath(new URL('../bin/contextport.js',import.meta.url));
  const run = (...args) => spawnSync(process.execPath,[cli,...args],{cwd:root,encoding:'utf8'});
  const write = (name,text) => fs.writeFileSync(path.join(root,name),text);
  write('core.ts','export function compute() { return "do not expose"; }');
  write('report.ts',[
    'import {compute as run} from "./core.js";',
    'import {helper} from "./ignored";',
    'function other(run: () => void) { run(); }',
    'const comment = "run()"; // run()',
    'export function display() { run(); run(); }'
  ].join('\n'));
  write('entry.ts','import * as ui from "./report";\nui.display();');
  write('styles.ts','import "./core";');
  write('unrelated.ts','export const compute = 1;');
  write('ignored.ts','export function helper() {}');
  write('.contextportignore','ignored.ts\n');
  return {run,write,api:openProject(root)};
}

test('graph follows relative aliases, counts real uses and respects the file selection', t => {
  const {run,write} = sample(t);
  const out = run('--stdout','--near','core.ts','--map');
  assert.equal(out.status,0,out.stderr);
  const graph = out.stdout.split('## Connected files')[1].split('\n## ')[0];
  assert.match(graph,/1 \| report.ts:5 -> core.ts \(2 references\).*1 \| styles.ts -> core.ts \(import only\).*2 \| entry.ts:2 -> report.ts/s);
  assert.doesNotMatch(out.stdout,/ignored\.ts|do not expose/);
  assert.doesNotMatch(graph,/unrelated/);
  write('core.ts','import "./entry"; export function compute() {}');
  const cycle = run('--stdout','--near','core.ts','--only','core.ts','--only','report.ts');
  assert.equal(cycle.status,0,cycle.stderr);
  assert.doesNotMatch(cycle.stdout,/entry\.ts|styles\.ts/);
  assert.equal((run('--stdout','--near','core.ts').stdout.match(/\d \| .* -> /g) ?? []).length,3);
  for (const name of ['ignored.ts','../core.ts','missing.ts','']) {
    assert.equal(run('--stdout','--near',name).status,1);
  }
});

test('nearby evidence ranks matching checkpoints before limiting results and ignores newly hidden paths', t => {
  const {run,write,api} = sample(t);
  for (const file of ['core.ts','report.ts','entry.ts','unrelated.ts']) {
    const saved = run('save','--task','Fix refresh','--decision','Review '+file.split('.')[0],'--evidence','decision:1='+file);
    assert.equal(saved.status,0,saved.stderr);
  }
  const options = {query:'refresh',near:'core.ts'};
  assert.deepEqual(api.search(options).map(x=>x.distance),[0,1,2,undefined]);
  assert.equal(api.search({...options,limit:1,related:true})[0].distance,0);
  assert.deepEqual(api.search({...options,query:'absent'}),[]);
  const result = run('search','refresh','--near','core.ts','--limit','2','--json');
  assert.deepEqual(JSON.parse(result.stdout).map(x=>x.distance),[0,1]);
  assert.doesNotMatch(result.stdout,/core\.ts|report\.ts/);
  const preview = api.resume({near:'core.ts',changesOnly:false});
  assert.match(preview,/report.ts:5 -> core.ts/);
  assert.throws(()=>api.resume({near:'core.ts'}));
  write('.contextportignore','ignored.ts\nreport.ts\n');
  assert.deepEqual(api.search(options).map(x=>x.distance),[0,undefined,undefined,undefined]);
  assert.throws(()=>api.search({...options,near:'report.ts'}));
});
