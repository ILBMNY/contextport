import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { openProject } from 'contextport';
import { count } from '../src/budget.js';

const cli = fileURLToPath(new URL('../bin/contextport.js', import.meta.url));

function sample(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contextport mcp-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir,'main.js'), 'const hiddenBody = 1');
  execFileSync(process.execPath, [cli,'save',dir,'--task','Pagination','--failed','token=privatevalue']);
  fs.writeFileSync(path.join(dir,'main.js'), 'export function paginate() { return "hiddenBody"; }');
  fs.writeFileSync(path.join(dir,'.env'), 'privatevalue');
  return dir;
}

test('public API scopes memory to one project and searches masked text', t => {
  const dir = sample(t);
  const project = openProject(dir);
  assert.deepEqual(project.search({query:'privatevalue'}), []);
  const [item] = project.search({query:'pagination'});
  assert.equal(item.task,'Pagination');
  assert.throws(() => project.resume({id:'../outside'}));
  assert.throws(() => project.search({limit:21}));
  assert.throws(() => project.resume({maxTokens:0}));
  assert.throws(() => project.resume({encoding:'unknown'}));
  const result = project.resume({id:item.id,changesOnly:false});
  assert.match(result,/Updated: main.js/);
  assert.doesNotMatch(result,/privatevalue|hiddenBody|\.env/);
  assert.throws(() => openProject(path.parse(dir).root));
  assert.notEqual(spawnSync(process.execPath,[cli,'mcp']).status,0);
});

test('diff compares selected saves, masking before comparison and ignoring duplicate notes', t => {
  const dir = sample(t);
  const project = openProject(dir);
  const from = project.search()[0].id;
  const run = (...args) => execFileSync(process.execPath,[cli,...args,dir],{encoding:'utf8'});
  run('save','--task','Pagination','--failed','token=changed','--decision','Use cursor','--decision','Use cursor');
  const to = project.search({query:'Use cursor'})[0].id;
  run('save','--task','New goal','--next','Review tests');
  const diff = project.diff({from,to});
  assert.deepEqual(diff.changes,[{field:'decision',added:['Use cursor'],removed:[]}]);
  assert.deepEqual(JSON.parse(run('diff',from,'--to',to,'--json')),diff);
  assert.deepEqual(project.diff({from:to,to:from}).changes,[{field:'decision',added:[],removed:['Use cursor']}]);
  const output = run('diff',to);
  assert.match(output,/\+ New goal/);
  assert.match(output,/- Use cursor/);
  assert.doesNotMatch(output,/changed|privatevalue|main\.js/);
  assert.throws(() => project.diff({from,to:'../bad'}));
  assert.throws(() => project.diff({}));
});

test('real MCP client lists, searches and resumes without writing', {timeout:30000}, async t => {
  const dir = sample(t);
  const before = fs.readFileSync(path.join(dir,'.contextport/checkpoint.json'));
  const client = new Client({name:'integration-test',version:'1.0.0'});
  const transport = new StdioClientTransport({ command:process.execPath, args:[cli,'mcp',dir] });
  await client.connect(transport);
  try {
    const {tools} = await client.listTools();
    assert.deepEqual(tools.map(tool=>tool.name).sort(),['contextport_diff','contextport_resume','contextport_search','contextport_timeline']);
    assert.ok(tools.every(tool=>tool.annotations.readOnlyHint));
    const call = (name,args) => client.callTool({name,arguments:args});
    assert.equal((await call('contextport_resume',{requirePass:'unit'})).isError,true);
    assert.equal((await call('contextport_resume',{command:'node --test'})).isError,true);
    execFileSync(process.execPath,[cli,'verify',dir,'--label','unit','--',process.execPath,'--version'],{stdio:'pipe'});
    const verified = await call('contextport_resume',{requirePass:'unit'});
    assert.match(verified.content[0].text,/unit exited 0/);
    const search = await call('contextport_search',{query:'pagination'});
    const [entry] = JSON.parse(search.content[0].text);
    const timeline = await call('contextport_timeline',{id:entry.id,radius:1});
    assert.equal(JSON.parse(timeline.content[0].text)[0].offset,0);
    assert.doesNotMatch(timeline.content[0].text,/privatevalue|main\.js/);
    assert.equal((await call('contextport_timeline',{id:entry.id,radius:11})).isError,true);
    const beforeStart = await call('contextport_search',{asOf:'2000-01-01'});
    assert.deepEqual(JSON.parse(beforeStart.content[0].text),[]);
    const diff = await call('contextport_diff',{from:entry.id});
    assert.deepEqual(JSON.parse(diff.content[0].text).changes,[]);
    const files = await call('contextport_diff',{from:entry.id,files:true});
    assert.deepEqual(JSON.parse(files.content[0].text).files,[]);
    assert.equal((await call('contextport_diff',{from:entry.id, directory:'..'})).isError,true);
    const related = await call('contextport_search',{query:'pagination error',related:true});
    assert.equal(JSON.parse(related.content[0].text)[0].reason,'keyword');
    const mapped = await call('contextport_resume',{changesOnly:false,map:true});
    assert.match(mapped.content[0].text,/paginate:1/);
    assert.doesNotMatch(mapped.content[0].text,/hiddenBody/);
    const hit = await call('contextport_resume',{changesOnly:false,symbol:'paginate'});
    assert.match(hit.content[0].text,/main\.js:1 \| paginate\(\)/);
    assert.doesNotMatch(hit.content[0].text,/hiddenBody/);
    assert.equal((await call('contextport_resume',{symbol:'paginate'})).isError,true);
    const graph = await call('contextport_resume',{changesOnly:false,near:'main.js'});
    assert.match(graph.content[0].text,/Connected files near/);
    assert.equal((await call('contextport_search',{near:'../main.js'})).isError,true);
    const result = await call('contextport_resume',{id:entry.id,maxTokens:128});
    const output = result.content[0].text;
    assert.match(output,/Pagination/);
    assert.match(output,/REDACTED/);
    assert.doesNotMatch(output,/privatevalue|\.env|## Files/);
    assert.ok(count(output) <= 128);
    const alternate = await call('contextport_resume',{id:entry.id,maxTokens:128,encoding:'cl100k_base'});
    assert.match(alternate.content[0].text,/Pagination/);
    assert.ok(count(alternate.content[0].text,'cl100k_base') <= 128);
    assert.equal((await call('contextport_resume',{encoding:'invalid'})).isError,true);
    for (const args of [{directory:'..'},{id:'../outside'},{maxTokens:999999},{redact:false}]) {
      const rejected = await call('contextport_resume',args);
      assert.equal(rejected.isError,true);
    }
    const missing = await call('contextport_resume',{id:'000000000000'});
    assert.equal(missing.isError,true);
    assert.ok(!missing.content[0].text.includes(dir));
    assert.deepEqual(fs.readFileSync(path.join(dir,'.contextport/checkpoint.json')),before);
    assert.ok(!fs.existsSync(path.join(dir,'CONTEXT.md')));
  } finally { await client.close(); }
});
