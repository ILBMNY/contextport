import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { retention } from '../src/retention.js';
import { load } from '../src/checkpoint.js';

function fixture(t, n = 3) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'contextport retention ')));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const cli = fileURLToPath(new URL('../bin/contextport.js',import.meta.url));
  const run = (...args) => spawnSync(process.execPath,[cli,...args],{cwd:root,encoding:'utf8'});
  const file = (...parts) => path.join(root,'.contextport',...parts);
  assert.equal(run('save','--task','current').status,0);
  const latest = load(root);
  fs.mkdirSync(file('history'));
  for (let i=0; i<n; i++) {
    const id = String(i).padStart(12,'0');
    const entry = {...latest,id,savedAt:new Date(1700000000000 + 1000*i).toISOString(),notes:{task:'private ' + i}};
    fs.writeFileSync(file('history',id+'.json'),JSON.stringify(entry));
  }
  return {root,run,file,latest};
}

const code = preview => preview.match(/--apply ([0-9a-f]{24})/)[1];

test('reviewed retention makes room at capacity and restores original records on demand', t => {
  const {root,run,file,latest} = fixture(t,100);
  const first = '000000000000';
  const bytes = fs.readFileSync(file('history',first+'.json'));
  assert.match(run('save').stderr,/History full/);
  const preview = run('retention','--keep','98').stdout;
  assert.match(preview,/Retire 2/);
  assert.doesNotMatch(preview,/private|000000000002/);
  assert.equal(fs.existsSync(file('retired')),false);
  assert.equal(run('retention','--keep','98','--apply',code(preview)).status,0);
  assert.deepEqual(load(root),latest);
  assert.throws(() => load(root,first));
  assert.match(run('retention').stdout,/000000000000/);
  assert.equal(run('save','--task','next').status,0);
  const restore = run('retention','--restore',first);
  assert.equal(run('retention','--restore',first,'--apply',code(restore.stdout)).status,0);
  assert.deepEqual(fs.readFileSync(file('history',first+'.json')),bytes);
  assert.equal(load(root).notes.task,'next');
  assert.throws(() => retention(root,{restore:'000000000001'}),/full/);
});

test('refuse stale reviews, collisions, tracked files and concurrent writers', t => {
  const {root,file} = fixture(t);
  const keep = '1';
  const apply = code(retention(root,{keep}));
  const first = file('history','000000000000.json');
  const original = fs.readFileSync(first,'utf8');
  fs.writeFileSync(first,original.replace('private','changed'));
  assert.throws(() => retention(root,{keep,apply}),/mismatch/);
  fs.writeFileSync(first,original);
  fs.writeFileSync(file('saving.lock'),'1');
  assert.throws(() => retention(root,{keep,apply}),/EEXIST/);
  fs.unlinkSync(file('saving.lock'));
  fs.mkdirSync(file('retired'));
  const dest = file('retired','000000000000.json');
  fs.writeFileSync(dest,'keep me');
  assert.throws(() => retention(root,{keep,apply}),/collision/);
  assert.equal(fs.readFileSync(dest,'utf8'),'keep me');
  fs.unlinkSync(dest);
  const git = (...args) => execFileSync('git',args,{cwd:root,stdio:'pipe'});
  git('init','-q');
  git('add','-f','.contextport/history');
  assert.throws(() => retention(root,{keep,apply}),/untracked/);
  assert.equal(fs.readdirSync(file('history')).length,3);
  for (const args of [{keep:'-1'},{keep:'101'},{restore:'../file'},{keep,restore:'000000000000'},{apply}]) {
    assert.throws(() => retention(root,args));
  }
});
