import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { openProject } from 'contextport';

const cli = fileURLToPath(new URL('../bin/contextport.js',import.meta.url));
const id = n => String(n).padStart(12,'0');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'contextport navigation '));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const dir = path.join(root,'.contextport');
  fs.mkdirSync(path.join(dir,'history'),{recursive:true});
  const write = (n,branch,task,extra) => {
    const entry = {format:'contextport/1',id:id(n),savedAt:'2026-01-0'+n+'T12:00:00.000Z',
      commit:'abc1234' + String(n).repeat(33),branch,notes:{task,...extra},files:[['old-private.js',1,1]]};
    fs.writeFileSync(path.join(dir,n === 5 ? 'checkpoint.json' : 'history/'+id(n)+'.json'),JSON.stringify(entry));
  };
  write(1,'main','cursor',{decision:['use retry']});
  write(2,'side','cursor',{issue:['side branch only']});
  write(3,'main','cursor',{failed:['token=privatevalue']});
  write(4,'main','typo',{next:['edit title']});
  write(5,'main','cursor',{decision:['remove retry']});
  const run = (...args) => spawnSync(process.execPath,[cli,...args],{cwd:root,encoding:'utf8'});
  return {project:openProject(root),run};
}

test('timeline brackets a failure with same-branch checkpoints and can follow an exact task', t => {
  const {project,run} = fixture(t);
  const rows = project.timeline({id:id(3),radius:1});
  assert.deepEqual(rows.map(r=>r.id),[id(1),id(3),id(4)]);
  assert.deepEqual(rows.map(r=>r.offset),[-1,0,1]);
  assert.equal(rows[1].failed,'token=[REDACTED]');
  assert.doesNotMatch(JSON.stringify(rows),/privatevalue|side branch only|old-private/);
  const out = run('timeline',id(3),'--radius','1','--same-goal','--json');
  assert.equal(out.status,0,out.stderr);
  assert.deepEqual(JSON.parse(out.stdout).map(row=>row.id),[id(1),id(3),id(5)]);
  assert.match(run('timeline',id(3)).stdout,/> 2026-01-03.*failed  token=\[REDACTED\]/s);
  assert.throws(()=>project.timeline({id:'../outside'}));
  assert.throws(()=>project.timeline({id:id(3),radius:0}));
});

test('time, goal, branch and commit filters constrain retrieval before ranking', t => {
  const {project,run} = fixture(t);
  const filters = {asOf:'2026-01-03T12:00:00Z',goal:'cursor',branch:'main'};
  assert.deepEqual(project.search(filters).map(row=>row.id),[id(3),id(1)]);
  assert.equal(project.search({...filters,related:true,query:'cursor'}).length,2);
  assert.match(project.resume({...filters,asOf:'2026-01-03T11:59:59.999Z'}),/use retry/);
  assert.match(project.resume({commit:'ABC12345'}),/remove retry/);
  assert.throws(()=>project.resume({commit:'abc1234'}),/Ambiguous/);
  assert.throws(()=>project.resume({asOf:'2026-02-30'}),/UTC/);
  assert.throws(()=>project.resume({id:id(1),goal:'cursor'}));
  assert.throws(()=>project.search({commit:'abc'}));
  const out = run('switch','codex','--as-of','2026-01-03','--branch','main','--redact');
  assert.equal(out.status,0,out.stderr);
  assert.match(out.stdout,/token=\[REDACTED\]/);
  assert.doesNotMatch(out.stdout,/remove retry|side branch only/);
  assert.equal(run('resume','--goal','missing').status,1);
});
