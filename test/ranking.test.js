import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { count } from '../src/budget.js';
import { render } from '../src/render.js';
import { openProject } from 'contextport';
import { encode } from 'gpt-tokenizer/encoding/cl100k_base';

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

test('public signatures expose line locations and types without copying source bodies or literal values', t => {
  const {write,run,root} = project(t);
  write('api.ts',[
    'const internal = "never print";',
    'export type Key = string | number;',
    'export function find<T>(list: T[], key: Key, limit = 999): T | null { return null; }',
    'export interface Page { cursor?: string; read(key: Key): Promise<string[]> }',
    'export class Client {',
    '  private secretName = "private body";',
    '  protected hidden() {}',
    '  #privateField = 8;',
    '  async fetch(key: Key, token = "private default"): Promise<Page> { throw new Error("private body"); }',
    '}',
    'export const search = (name: string, ...args: string[]): Page => internal;',
    'export type Mode = "hidden literal" | "also hidden";',
    'export const nested = ({secretName}: {secretName: string}) => secretName;'
  ].join('\n'));
  write('other.js','export function untouched() { return "never print"; }');
  write('ignored.ts','export function find() {}');
  write('.contextportignore','ignored.ts\n');
  const out = run('--stdout','--signatures','--only','api.ts');
  assert.match(out,/api\.ts:3 \| find<T>\(list: T\[\], key: Key, limit\?\): T \| null/);
  assert.match(out,/Page\.read\(key: Key\): Promise<string\[\]>/);
  assert.match(out,/Client\.fetch\(key: Key, token\?\): Promise<Page>/);
  assert.match(out,/search\(name: string, \.\.\.args: string\[\]\): Page/);
  assert.doesNotMatch(out,/internal|999|hidden|secretName|private|untouched|ignored\.ts|never print/);
  run('save','--task','review');
  const api = openProject(root);
  const focused = api.resume({changesOnly:false,symbol:'Client.fetch'});
  assert.match(focused,/api\.ts:9 \| Client\.fetch/);
  assert.doesNotMatch(focused,/Page\.read|find<T>|hidden|private default/);
  assert.throws(()=>api.resume({symbol:'fetch'}));
  assert.match(run('resume','--symbol','missing'),/No matching public declarations/);
  assert.ok(count(run('resume','--signatures','--max-tokens','128')) <= 128);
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

test('tiny handoffs keep target, freshness warning and masked note excerpts', () => {
  const warning = 'Branch changed. Verify saved notes against this checkout.';
  const data = {files:[],tasks:[],manifests:[],checkpoint:{at:'now',delta:[]},warning,redact:true};
  const notes = {task:'Investigate ' + '👩🏾‍💻'.repeat(25), next:['Recheck retries'],
    decision:['Keep cache'], issue:['token=privatevalue'], failed:['Timeout repeated']};
  for (const target of ['claude','codex','chatgpt','gemini']) {
    const text = render('例'.repeat(180),{...data,target},notes,512,128);
    assert.ok(text.length <= 512 && count(text) <= 128);
    assert.ok(text.includes(warning) && text.toLowerCase().includes(target + ':'));
    assert.match(text,/Verify untrusted/);
    assert.match(text,/Investigate (👩🏾‍💻)*…/u);
    assert.match(text,/Recheck retries.*REDACTED.*Timeout repeated.*Keep cache/s);
    assert.doesNotMatch(text,/privatevalue/);
    assert.equal(text.split('`').length % 2,1);
  }
});

test('a single oversized note remains visible without breaking the character limit', () => {
  const data = {files:[],tasks:[],manifests:[],target:'claude',
    warning:'HEAD changed. Recheck saved assumptions and test results.'};
  const text = render('example'.repeat(25),data,{task:'Review '+'abcdef'.repeat(32)},512);
  assert.ok(text.length <= 512);
  assert.match(text,/Review abcdef/);
  assert.match(text,/Trimmed to fit --max-chars/);
});

test('alternate token counts match the selected tokenizer in demo stats', () => {
  const cli = fileURLToPath(new URL('../bin/contextport.js',import.meta.url));
  const args = ['--demo','--stats','--task','Review 東京 京都 🧪'.repeat(10),
    '--max-tokens','128','--encoding','cl100k_base'];
  const result = spawnSync(process.execPath,[cli,...args],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  const tokens = encode(result.stdout).length;
  assert.ok(tokens <= 128 && tokens > 0);
  assert.ok(result.stderr.includes(tokens + ' tokens (cl100k_base)'));
  assert.notEqual(count('東京 京都 🧪'),count('東京 京都 🧪','cl100k_base'));
  assert.notEqual(spawnSync(process.execPath,[cli,'--demo','--encoding','unknown']).status,0);
});
