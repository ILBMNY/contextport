import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { count } from '../src/budget.js';

const cli = fileURLToPath(new URL('../bin/contextport.js',import.meta.url));
function example(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(),'contextport scope '));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const write = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(cwd,name)),{recursive:true});
    fs.writeFileSync(path.join(cwd,name),text);
  };
  write('app/front/page.js',[
    'import "../elsewhere.js"', 'export function page() {', '  const token = "examplevalue"',
    '  return token', '}', '// line beyond selection'
  ].join('\r\n'));
  write('app/front/a b.ts','export const example = 3');
  write('app/elsewhere.js','// TODO unrelated\nexport const unrelated = 2');
  write('app/front/ignored.js','// TODO private');
  write('.contextportignore','ignored.js\n');
  write('app2/package.json',JSON.stringify({name:'unrelated-package'}));
  write('README.md','Example\nSecond line');
  const run = (args,input='') => spawnSync(process.execPath,[cli,...args],{cwd,input,encoding:'utf8'});
  return {run,write,cwd};
}

test('file selection scopes markers, manifest data, imports, inventory and the tree', t => {
  const {run} = example(t);
  const result = run(['--only','app/front/','--map','--tree','--stdout','--receipt']);
  assert.equal(result.status,0,result.stderr);
  assert.equal(JSON.parse(result.stderr).files,2);
  assert.match(result.stdout,/page:2/);
  assert.match(result.stdout,/## File tree\n\n- `app\/`\n  - `front\/`\n    - `a b.ts`/);
  assert.doesNotMatch(result.stdout,/elsewhere|unrelated|ignored\.js|package\.json|examplevalue|README/);
  for (const args of [['--focus','README.md'],['--doc','README.md#L1'],['--git-changes'],['--source','app/elsewhere.js#L1']]) {
    assert.equal(run(['--stdout','--only','app/front',...args]).status,1);
  }
});

test('piped lists support NUL, UTF-8 BOM, spaces and CRLF and fail closed on empty or bad selections', t => {
  const {run,cwd} = example(t);
  for (const input of ['\uFEFFapp/front/a b.ts\r\nREADME.md\r\n','app/front/a b.ts\0README.md\0']) {
    const out = run(['--stdout','--paths-from-stdin','--only','README.md'],input);
    assert.equal(out.status,0,out.stderr);
    assert.match(out.stdout,/2 files/);
    assert.doesNotMatch(out.stdout,/page\.js|elsewhere/);
  }
  for (const input of ['', '\n','app/front/ignored.js','../outside','README.md\nabsent','x'.repeat(1048577)]) {
    const out = run(['--paths-from-stdin'],input);
    assert.equal(out.status,1);
    assert.equal(out.stdout,'');
  }
  assert.ok(!fs.existsSync(path.join(cwd,'CONTEXT.md')));
});

test('source excerpts are explicit, bounded, masked and measured after trimming', t => {
  const {run,write} = example(t);
  const out = run(['--source','app/front/page.js#L2-L4','--doc','README.md#L1','--stdout','--receipt']);
  assert.equal(out.status,0,out.stderr);
  assert.match(out.stdout,/L2 export function page.*L3 .*\[REDACTED\].*L4/s);
  assert.doesNotMatch(out.stdout,/examplevalue|line beyond selection|import "/);
  const receipt = JSON.parse(out.stderr);
  assert.equal(receipt.tokens,count(out.stdout));
  assert.deepEqual(receipt.excerpts.map(x=>x.shownLines),[1,3]);
  assert.doesNotMatch(out.stderr,/function page|return token|examplevalue/);
  write('long.py', ('# '+ 'long '.repeat(55)+'\n').repeat(20));
  const small = run(['--source','long.py#L1-L20','--source','app/front/page.js#L1','--stdout',
    '--receipt','--max-tokens','128','--encoding','cl100k_base']);
  const cost = JSON.parse(small.stderr);
  assert.equal(cost.tokens,count(small.stdout,'cl100k_base'));
  assert.equal(cost.trimmed,true);
  assert.ok(cost.tokens <= 128);
  assert.equal(cost.excerpts[0].shownLines,(small.stdout.match(/- `L\d+ /g) ?? []).length);
  assert.equal(cost.excerpts[0].clippedLines,cost.excerpts[0].shownLines);
  assert.equal(cost.excerpts[1].tokens,0);
  for (const name of ['app/front/ignored.js#L1','app/front/page.js','long.py#L1-L21','README.md#L1']) {
    assert.equal(run(['--source',name,'--stdout']).status,1);
  }
});

test('project guidance follows visible ancestors without mixing siblings or opening text by default', t => {
  const {run,write} = example(t);
  write('AGENTS.md','Root guidance\n\nShared instruction');
  write('app/CLAUDE.md','Run app tests\nsecret=privatevalue');
  write('app/front/GEMINI.md','Check layout\n');
  write('app/front/CLAUDE.md','Ignored guidance');
  write('app2/AGENTS.md','Sibling content');
  write('.contextportignore','app/front/CLAUDE.md\n');
  const args = ['--rules-for','app/front/page.js','--stdout'];
  const paths = run(args);
  assert.equal(paths.status,0,paths.stderr);
  const section = paths.stdout.split('## Nearby guidance')[1].split('\n## ')[0];
  assert.match(section,/AGENTS\.md.*app\/CLAUDE\.md.*app\/front\/GEMINI\.md/s);
  assert.doesNotMatch(section,/app2|front\/CLAUDE/);
  assert.doesNotMatch(paths.stdout,/Shared instruction|Run app tests|Check layout/);
  const text = run([...args,'--rule-text','--receipt','--omit-rule','app/front/GEMINI.md']);
  assert.equal(text.status,0,text.stderr);
  assert.match(text.stdout,/L3 Shared instruction.*L1 Run app tests.*secret=\[REDACTED\]/s);
  assert.doesNotMatch(text.stdout,/privatevalue|Check layout|GEMINI\.md|Ignored guidance|Sibling content/);
  assert.deepEqual(JSON.parse(text.stderr).excerpts.map(x=>x.path),['AGENTS.md','app/CLAUDE.md']);
  const narrow = run([...args,'--only','app/front/page.js','--rule-text']);
  assert.match(narrow.stdout,/No matching files in this selection/);
  assert.doesNotMatch(narrow.stdout,/AGENTS|CLAUDE|GEMINI/);
  assert.equal(run(['--stdout','--rule-text']).status,1);
  assert.equal(run([...args,'--omit-rule','README.md']).status,1);
  assert.equal(run([...args,'--rules-for','../other.js']).status,1);
});
