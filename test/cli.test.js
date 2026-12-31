import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { count } from '../src/budget.js';

function fixture(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'contextport test-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const file = name => path.join(cwd, name);
  const write = (name, value) => {
    fs.mkdirSync(path.dirname(file(name)), { recursive: true });
    fs.writeFileSync(file(name), value);
  };
  const run = (...args) => spawnSync(process.execPath,
    [fileURLToPath(new URL('../bin/contextport.js', import.meta.url)), ...args], { cwd, encoding: 'utf8' });
  const git = (...args) => execFileSync('git', args, {cwd});
  return { write, file, run, git };
}

test('demo works without reading project notes or touching the current project', t => {
  const {write, run, file} = fixture(t);
  write('.contextport/notes.json','invalid');
  write('private.js','// TODO');
  const result = run('--demo','--stats','--focus','src/search.js','--max-tokens','160');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout,/search-demo.*Focus files.*src\/search.js/s);
  assert.match(result.stderr,/4 files in demo/);
  assert.ok(count(result.stdout) <= 160);
  assert.doesNotMatch(result.stdout,/private/);
  assert.deepEqual(fs.readdirSync(file('.')).sort(), ['.contextport','private.js']);
  assert.equal(run('--demo','--init').status, 1);
  assert.equal(run('--demo','--force').status, 1);
  assert.equal(run('--demo','.').status, 1);
});

test('single-file preview reports matching counts without creating files', t => {
  const {write, run, file} = fixture(t);
  write('requirements.txt', 'requests==2.0');
  const result = run('--stdout','--stats');
  assert.match(result.stdout, /Project map · 1 file\n/);
  assert.match(result.stderr, /^1 file scanned/);
  assert.deepEqual(fs.readdirSync(file('.')), ['requirements.txt']);
});

test('counts the complete Unicode handoff and keeps diagnostics out of stdout', t => {
  const {write, run} = fixture(t);
  for (let i = 0; i < 60; i++) write('資料/東京-' + i + '.py', '');
  const result = run('--stdout','--stats','--task','Review 🧪 <|endoftext|>','--max-tokens','128','--max-chars','512');
  assert.equal(result.status, 0, result.stderr);
  assert.ok(result.stdout.length <= 512 && count(result.stdout) <= 128);
  assert.match(result.stdout, /Review 🧪.*Trimmed/s);
  assert.ok(result.stderr.includes(count(result.stdout) + ' tokens (o200k_base)'));
  assert.doesNotMatch(result.stdout, /files scanned/);
});

test('exact token limit preserves the full report and rejects invalid budgets', t => {
  const {write, run} = fixture(t);
  for (let i = 0; i < 30; i++) write('module-' + i + '.js', '');
  const full = run('--stdout').stdout;
  assert.equal(run('--stdout','--max-tokens',String(count(full))).stdout, full);
  const short = run('--stdout','--max-tokens','128').stdout;
  assert.ok(short.includes('Trimmed to fit --max-tokens') && count(short) <= 128);
  assert.equal(run('--max-tokens','127').status, 1);
  assert.equal(run('--init','--stats').status, 1);
});

test('focus and task terms select relevant paths and markers before cutoffs', t => {
  const {write, run} = fixture(t);
  for (let i = 0; i < 90; i++) write('a-' + i + '.js','// TODO');
  write('z/searchCursor.js','// FIXME');
  write('z/tests/case.js','// BUG');
  write('z/tests/edge.py','# TODO');
  const result = run('--stdout','--task','Repair search cursor','--focus','z/tests/','--focus','a-1.js');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout,/Focus files.*a-1.js.*case.js.*edge.py.*Task matches.*searchCursor.js/s);
  assert.match(result.stdout,/BUG z\/tests\/case.js:1.*FIXME z\/searchCursor.js:1/s);
});

test('focus cannot bypass exclusions or read a path outside the project', t => {
  const {write, run} = fixture(t);
  write('.contextportignore','hidden/');
  write('hidden/test.js','');
  write('.env','');
  for (const target of ['hidden','.env','../other']) {
    const result = run('--stdout','--focus',target);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
  }
});

test('oversized ignore files stop scanning before exposing any filenames', t => {
  const {write, run} = fixture(t);
  write('.contextportignore', '#'.repeat(512001));
  write('sensitive.py','');
  const result = run('--stdout');
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr,/Cannot safely read/);
});

test('previews notes, dependencies and markers without source or script bodies', t => {
  const {write, run, file} = fixture(t);
  write('src/main.js','// TODO: private text');
  write('package.json',JSON.stringify({ scripts:{test:'private command'},dependencies:{foo:'private URL'} }));
  const result = run('--stdout','--task','Ship','--next','Check','--next','Review');
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stdout,/Ship.*Check.*Review.*foo.*TODO src\/main.js:1/s);
  assert.doesNotMatch(result.stdout,/private/);
  assert.ok(!fs.existsSync(file('CONTEXT.md')));
});

test('applies nested exclusions and common sensitive file defaults', t => {
  const {write, run} = fixture(t);
  write('.contextportignore','local/');
  write('src/.gitignore','*.log\n!keep.log');
  for (const name of ['src/keep.log','src/private.log','local/private.js','.env.prod','private.pem','node_modules/private.js']) write(name,'');
  const result = run('--stdout');
  assert.match(result.stdout,/keep.log/);
  assert.doesNotMatch(result.stdout,/private|\.env/);
});

test('only replaces generated output with explicit force', t => {
  const {write, run, file} = fixture(t);
  write('package.json','{');
  assert.equal(run().status,0);
  assert.equal(run().status,1);
  assert.equal(run('--force','--task','Updated').status,0);
  assert.match(fs.readFileSync(file('CONTEXT.md'),'utf8'),/Updated/);
  write('CONTEXT.md','personal notes');
  assert.equal(run('--force').status,1);
  assert.equal(fs.readFileSync(file('CONTEXT.md'),'utf8'),'personal notes');
});

test('limits Git status to included paths and excludes commit messages', t => {
  const {git, write, run} = fixture(t);
  git('init','-q','-b','main');
  write('first file.js','one');
  git('add','first file.js');
  git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','private subject');
  write('first file.js','two');
  write('.env','private');
  const result = run('--stdout');
  assert.match(result.stdout,/M first file.js.*Recent commits/s);
  assert.doesNotMatch(result.stdout,/private|\.env/);
});

test('prioritizes edited paths even beyond the 80-file cutoff', t => {
  const {git, write, run} = fixture(t);
  git('init','-q','-b','main');
  for (let i = 0; i < 90; i++) write('file-' + i + '.js','');
  write('z last.js','one');
  git('add','.');
  git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','baseline');
  write('z last.js','changed');
  assert.match(run('--stdout').stdout, /## Files\n\n- `z last.js`/);
  const short = run('--stdout','--max-chars','512','--task','Fix search');
  assert.equal(short.status, 0, short.stderr);
  assert.ok(short.stdout.length <= 512);
  assert.match(short.stdout, /Fix search.*M z last.js.*Trimmed/s);
});

test('respects exact limits and writes the same bounded Markdown as preview', t => {
  const {file, write, run} = fixture(t);
  for (let i = 0; i < 50; i++) write('sample-' + i + '.js','');
  const full = run('--stdout').stdout;
  assert.ok(full.length > 512);
  assert.equal(run('--stdout','--max-chars',String(full.length)).stdout, full);
  const preview = run('--stdout','--max-chars','512').stdout;
  assert.equal(run('--max-chars','512').status, 0);
  assert.equal(fs.readFileSync(file('CONTEXT.md'),'utf8'), preview);
  assert.ok(preview.length <= 512);
  assert.match(preview, /\n\n_Trimmed to fit --max-chars\._\n$/);
});

test('rejects invalid limits before creating output', t => {
  const {file, run} = fixture(t);
  for (const value of ['511','512.5','1e3','large']) {
    const result = run('--max-chars',value);
    assert.equal(result.status, 1);
    assert.match(result.stderr,/--max-chars/);
  }
  assert.ok(!fs.existsSync(file('CONTEXT.md')));
});

test('notes persist across edits and temporary overrides stay local to a run', t => {
  const {git, run, file, write} = fixture(t);
  git('init', '-q');
  assert.equal(run('--init','--task','Ship','--next','Review','--next','Test').status, 0);
  assert.ok(!fs.existsSync(file('CONTEXT.md')));
  assert.equal(git('status','--porcelain').length, 0);
  assert.equal(run('--init','--task','Overwrite').status, 1);
  const preview = run('--stdout','--task','Temporary');
  assert.match(preview.stdout,/Temporary.*Review.*Test/s);
  assert.doesNotMatch(preview.stdout,/Ship|\.contextport/);
  assert.doesNotMatch(run('--stdout','--no-notes').stdout,/Ship|Review/);
  assert.equal(run().status, 0);
  write('server.py','# FIXME: avoid including this comment');
  assert.equal(run('--force').status, 0);
  assert.match(fs.readFileSync(file('CONTEXT.md'),'utf8'),/Ship.*Review.*FIXME server.py:1/s);
});

test('bad notes fail safely and previews never initialize files', t => {
  const {run, write, file} = fixture(t);
  assert.equal(run('--init','--stdout').status, 1);
  assert.ok(!fs.existsSync(file('.contextport')));
  for (const bad of ['{ private', '{"next":"private"}', '{"private":[]}']) {
    write('.contextport/notes.json', bad);
    const result = run();
    assert.equal(result.status, 1);
    assert.doesNotMatch(result.stderr,/private/);
    assert.ok(!fs.existsSync(file('CONTEXT.md')));
    assert.equal(run('--no-notes','--stdout').status, 0);
  }
});

test('summarizes Python and Rust dependencies without urls, versions or scripts', t => {
  const {run, write} = fixture(t);
  write('pyproject.toml','[project]\nname="shop"\nrequires-python=">=3.10"\ndependencies=["httpx[http2]>=1","local @ https://private"]\n[project.scripts]\nshop="private:main"');
  write('rust/Cargo.toml','[package]\nname="parser"\n[dependencies]\nserde={git="https://private"}\n[dev-dependencies]\ncriterion="0.5"');
  write('worker/requirements.txt','--index-url https://private\nrequests==2.0\n./private\n# private');
  write('broken/Cargo.toml','[private');
  const result = run('--stdout');
  assert.equal(result.status, 0, result.stderr);
  for (const item of ['Python','>=3.10','shop','httpx','local','Rust','parser','serde','criterion','requests','Manifest unreadable']) {
    assert.ok(result.stdout.includes(item), item);
  }
  assert.doesNotMatch(result.stdout,/private|http2|==2.0|0\.5/);
});

test('resume refreshes visible files and Git without mutating the saved checkpoint', t => {
  const {write, run, file, git} = fixture(t);
  git('init', '-q');
  write('main.js','const value = 1');
  write('hide.js','private content');
  git('add','.');
  git('-c','user.name=Test','-c','user.email=test@example.org','commit','-qm','initial');
  const result = run('save','--task','Fix pagination','--next','Check page two');
  assert.equal(result.status,0,result.stderr);
  assert.equal(git('status','--porcelain').toString(),'');
  const read = () => fs.readFileSync(file('.contextport/checkpoint.json'),'utf8');
  const before = read();
  assert.doesNotMatch(before,/private content|const value/);
  write('main.js','const value = 123');
  write('new.js','');
  write('.contextportignore','hide.js');
  const resumed = run('resume');
  assert.equal(resumed.status,0,resumed.stderr);
  assert.match(resumed.stdout,/Fix pagination.*Check page two.*Updated: main\.js.*New: new\.js/s);
  assert.match(resumed.stdout,/ M main\.js/);
  assert.doesNotMatch(resumed.stdout,/hide\.js|checkpoint\.json/);
  const compact = run('resume','--changes-only');
  assert.equal(compact.status,0,compact.stderr);
  assert.match(compact.stdout,/Updated: main\.js/);
  assert.doesNotMatch(compact.stdout,/## Files|## Project map|## Git/);
  assert.ok(count(compact.stdout) < count(resumed.stdout));
  assert.equal(read(),before);
  assert.ok(!fs.existsSync(file('CONTEXT.md')));
  assert.equal(run('--init','--task','Another task').status,0);
  assert.equal(run('save').status,0);
  assert.match(run('resume').stdout,/Another task.*No new or updated visible files/s);
  git('add','-f','.contextport/checkpoint.json');
  assert.match(run('save').stderr,/untracked/);
});

test('switch respects output budgets and keeps notes optional across targets', t => {
  const {write, run} = fixture(t);
  write('main.js','');
  assert.equal(run('save','--task','Saved goal').status,0);
  for (const target of ['claude','codex','chatgpt','gemini']) {
    const result = run('switch',target,'--max-tokens','128','--stats');
    assert.equal(result.status,0,result.stderr);
    assert.ok(result.stdout.toLowerCase().includes(target + ':'));
    assert.match(result.stdout,/Saved goal/);
    assert.ok(count(result.stdout) <= 128);
    assert.match(result.stderr,/tokens/);
  }
  assert.doesNotMatch(run('resume','--no-notes').stdout,/Saved goal/);
  assert.notEqual(run('switch','bogus').status,0);
  assert.notEqual(run('save','--demo').status,0);
});

test('checkpoint reads and writes reject unknown formats and linked files', t => {
  const {write, run, file} = fixture(t);
  assert.match(run('resume').stderr,/save first/);
  const name = '.contextport/checkpoint.json';
  write(name,'{"format":"future"}');
  assert.notEqual(run('save').status,0);
  assert.match(run('resume').stderr,/unsupported/);
  assert.equal(fs.readFileSync(file(name),'utf8'),'{"format":"future"}');
  fs.linkSync(file(name),file('alias'));
  assert.match(run('resume').stderr,/Unsafe/);
  assert.match(run('save').stderr,/Unsafe/);
});

test('history ranks matches and recalls failed attempts by ID without leaking old paths', t => {
  const {write, run, file} = fixture(t);
  write('obsolete.js','data');
  assert.equal(run('save','--task','Cursor timeout','--failed','Retry doubled latency').status,0);
  const first = JSON.parse(run('history','--json').stdout)[0];
  assert.match(first.id,/^[a-f0-9]{12}$/);
  write('.contextportignore','obsolete.js');
  assert.equal(run('save','--task','Network','--issue','cursor timeout').status,0);
  const result = run('search','TIMEOUT cursor','--json','--limit','1');
  assert.equal(result.status,0,result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).map(r=>r.id),[first.id]);
  assert.match(run('search','latency').stdout,/Retry doubled latency/);
  assert.doesNotMatch(run('history').stdout,/obsolete/);
  const old = run('resume','--at',first.id);
  assert.match(old.stdout,/Cursor timeout.*Retry doubled latency/s);
  assert.doesNotMatch(old.stdout,/obsolete/);
  assert.match(run('resume').stdout,/Network/);
  assert.match(run('resume','--at','../outside').stderr,/checkpoint ID/);
  assert.notEqual(run('history','--limit','0').status,0);
  assert.notEqual(run('search').status,0);
  fs.linkSync(file('.contextport/history/' + first.id + '.json'),file('alias'));
  assert.match(run('history').stderr,/Unsafe/);
});

test('branch recall warns when the current checkout diverges', t => {
  const {write,run,git} = fixture(t);
  git('init','-q','-b','main');
  const commit = () => git('-c','user.name=Test','-c','user.email=test@example.org','commit','-qam','fixture');
  write('index.js','one');
  git('add','.');
  commit();
  assert.equal(run('save','--task','original').status,0);
  write('index.js','two');
  commit();
  assert.match(run('resume','--changes-only').stdout,/HEAD changed/);
  git('switch','-q','-c','other');
  assert.equal(run('save','--task','second').status,0);
  assert.match(run('resume','--branch','main').stdout,/Branch changed.*original/s);
  assert.doesNotMatch(run('history','--branch','main').stdout,/second/);
  assert.equal(git('status','--porcelain').toString(),'');
  git('add','-f','.contextport/history');
  assert.match(run('save').stderr,/untracked/);
});

test('watch once skips duplicate snapshots and refreshes only when needed', t => {
  const {write,run} = fixture(t);
  const tick = () => run('watch','--once','--task','Follow changes');
  write('src/app.js','one');
  assert.match(tick().stdout,/Saved/);
  assert.match(tick().stdout,/No changes/);
  write('.env','private');
  assert.match(tick().stdout,/No changes/);
  write('src/app.js','longer');
  assert.match(tick().stdout,/Saved/);
  assert.equal(JSON.parse(run('history','--json').stdout).length,2);
  assert.notEqual(run('watch','--once','--interval','0').status,0);
});

test('legacy saves migrate and unsafe history directories block rotation', t => {
  const {write,run,file} = fixture(t);
  const legacy = {format:'contextport/1',savedAt:'2026-01-01T00:00:00Z',notes:{task:'Legacy'},files:[]};
  write('.contextport/checkpoint.json',JSON.stringify(legacy));
  write('.contextport/history','unrelated');
  assert.match(run('save').stderr,/Unsafe history/);
  assert.match(run('resume').stdout,/Legacy/);
  fs.unlinkSync(file('.contextport/history'));
  assert.equal(run('save','--task','New').status,0);
  const rows = JSON.parse(run('history','--json').stdout);
  assert.equal(rows.length,2);
  assert.match(run('resume','--at',rows[1].id).stdout,/Legacy/);
});

test('redaction masks output before budgeting and keeps history JSON valid', t => {
  const {run,write} = fixture(t);
  write('ghp_1234567890123456.js','');
  const notes = ['--task','password="two words"','--failed','Bearer demo.value','--issue','https://bob:fake@example.org'];
  assert.equal(run('save',...notes).status,0);
  const output = run('resume','--redact','--max-tokens','256','--stats');
  assert.equal(output.status,0,output.stderr);
  assert.doesNotMatch(output.stdout,/two words|demo\.value|bob:fake|ghp_/);
  assert.match(output.stdout,/REDACTED/);
  assert.match(output.stderr,new RegExp(count(output.stdout) + ' tokens'));
  const rows = JSON.parse(run('search','Bearer','--redact','--json').stdout);
  assert.equal(rows[0].task,'password=[REDACTED]');
  assert.equal(rows[0].match,'Bearer [REDACTED]');
  assert.match(run('resume').stdout,/two words/);
});

test('watch preserves one-off notes on the same branch without a notes file', t => {
  const {run,write} = fixture(t);
  assert.equal(run('save','--failed','Retry loop').status,0);
  write('a.js','changed');
  assert.match(run('watch','--once').stdout,/Saved/);
  assert.match(run('resume').stdout,/Retry loop/);
  assert.match(run('watch','--once','--no-notes').stdout,/Saved/);
  assert.doesNotMatch(run('resume').stdout,/Retry loop/);
});

test('preview never writes and opt-in masking protects new manual and watched notes', t => {
  const { file, run, write } = fixture(t);
  write('a.txt','local');
  const args = ['--task','password=example','--issue','Bearer private'];
  const preview = run('save','--preview',...args);
  assert.deepEqual(JSON.parse(preview.stdout), {
    notes:{task:'password=[REDACTED]',issue:['Bearer [REDACTED]']},fileCount:1,maskOnSave:false
  });
  assert.ok(!fs.existsSync(file('.contextport')));
  assert.equal(run('save','--mask-notes',...args).status,0);
  const saved = () => fs.readFileSync(file('.contextport/checkpoint.json'),'utf8');
  assert.doesNotMatch(saved(),/example|private/);
  assert.equal(run('watch','--once','--mask-notes','--next','token=private').status,0);
  assert.doesNotMatch(saved(),/example|private/);
  assert.deepEqual(JSON.parse(saved()).notes.next,['token=[REDACTED]']);
  assert.equal(run('watch','--once','--preview').status,1);
});

test('share selected notes across projects with review before writing', t => {
  const { write, run, file } = fixture(t);
  write('private.js', 'source');
  write('other/file.txt', 'local copy');
  assert.equal(run('save','--task','fix retries','--next','token=superprivate','--failed','internal').status, 0);
  const transfer = run('export');
  assert.equal(transfer.status, 0, transfer.stderr);
  assert.deepEqual(JSON.parse(transfer.stdout), {format:'contextport-notes/1',
    notes:{task:'fix retries', next:['token=[REDACTED]']}});
  assert.deepEqual(JSON.parse(run('export','--field','failed').stdout).notes, {failed:['internal']});
  assert.equal(run('export','--field','files').status, 1);
  write('bundle.json', transfer.stdout);
  const preview = run('import','bundle.json','other');
  const code = preview.stdout.match(/--apply ([a-f0-9]{24})/)[1];
  assert.ok(!fs.existsSync(file('other/.contextport')));
  assert.equal(run('import','bundle.json','--apply',code).status, 1);
  write('bundle.json', transfer.stdout.replace('fix retries','modified'));
  assert.equal(run('import','bundle.json','other','--apply',code).status, 1);
  assert.ok(!fs.existsSync(file('other/.contextport')));
  write('bundle.json', transfer.stdout);
  run('--init','other','--task','original');
  run('save','other');
  const result = run('import','bundle.json','other','--apply',code);
  assert.equal(result.status, 0, result.stderr);
  const report = run('switch','codex','other','--stdout');
  assert.match(report.stdout, /fix retries/);
  assert.match(report.stdout, /file\.txt/);
  assert.doesNotMatch(report.stdout, /private\.js|internal|superprivate/);
  assert.match(run('history','other').stdout, /original/);
  assert.match(run('other','--stdout').stdout, /original/);
});

test('reject malformed, oversized or unexpected bundle data and sanitize terminal controls', t => {
  const { write, run, file } = fixture(t);
  const format = 'contextport-notes/1';
  for (const bad of ['{', 'x'.repeat(160001), {format,notes:{task:'x'},files:[]},
    {format,notes:{next:'no'}}, {format,notes:{task:'x',extra:'no'}}, {format,notes:{}},
    {format:'other',notes:{task:'x'}}]) {
    write('notes.json', typeof bad === 'string' ? bad : JSON.stringify(bad));
    assert.equal(run('import','notes.json').status, 1);
  }
  write('notes.json',JSON.stringify({format,notes:{task:'\x1b[2Jsecret=private'}}));
  const preview = run('import','notes.json');
  assert.match(preview.stdout,/REDACTED/);
  assert.doesNotMatch(preview.stdout,/private|\x1b/);
  assert.ok(!fs.existsSync(file('.contextport')));
});

test('document excerpts require explicit visible ranges and respect budgets', t => {
  const { write, run } = fixture(t);
  write('docs/how.md','private text\r\nretry twice\r\ntoken=superprivate\r\nnever show');
  write('hidden.md','hidden text');
  write('.contextportignore','hidden.md\n');
  write('raw.txt','ab\0cd');
  assert.doesNotMatch(run('--stdout').stdout,/retry twice/);
  const args = ['--doc','docs/how.md#L2-L3','--stdout'];
  const result = run(...args);
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stdout,/L2 retry twice/);
  assert.match(result.stdout,/L3 token=\[REDACTED\]/);
  assert.doesNotMatch(result.stdout,/private text|never show|superprivate/);
  run('save','--task','test');
  const switched = run('switch','claude',...args,'--max-chars','512');
  assert.match(switched.stdout,/L2 retry twice/);
  assert.ok(switched.stdout.length <= 512);
  for (const path of ['hidden.md#L1','../how.md#L1','docs/how.md#L5','docs/how.md#L2-L1','raw.txt#L1']) {
    assert.equal(run('--stdout','--doc',path).status,1);
  }
  assert.equal(run('resume','--changes-only',...args).status,1);
});

test('linked decisions survive automatic saves and warn on content changes even with identical metadata', t => {
  const {write, file, run} = fixture(t);
  const date = new Date(1700000000000);
  const edit = value => {
    write('cache.js',value);
    fs.utimesSync(file('cache.js'),date,date);
  };
  edit('cache = true');
  const args = ['save','--task','Review policy','--decision','Keep cache','--evidence','decision:1=cache.js'];
  const preview = run(...args,'--preview');
  assert.deepEqual(JSON.parse(preview.stdout).evidence,[{ref:'decision:1',file:'cache.js'}]);
  assert.ok(!fs.existsSync(file('.contextport')));
  assert.equal(run(...args).status,0);
  assert.doesNotMatch(run('resume').stdout,/Evidence to recheck/);
  edit('cache = null');
  const out = run('switch','codex','--changes-only');
  assert.match(out.stdout,/decision:1 changed evidence: cache.js/);
  assert.doesNotMatch(out.stdout,/Updated: cache.js|cache = null/);
  assert.doesNotMatch(run('resume','--no-notes').stdout,/linked notes|changed evidence/);
  write('other.txt','force automatic save');
  assert.match(run('watch','--once').stdout,/Saved/);
  assert.match(run('resume').stdout,/decision:1 changed evidence/);
  assert.doesNotMatch(run('export','--field','decision').stdout,/cache\.js|digest/);
  write('.contextportignore','cache.js\n');
  const hidden = run('resume');
  assert.match(hidden.stdout,/decision:1 evidence unavailable/);
  assert.doesNotMatch(hidden.stdout,/cache\.js/);
  assert.equal(run(...args).status,1);
  assert.match(run('watch','--once').stdout,/Saved/);
  assert.doesNotMatch(fs.readFileSync(file('.contextport/checkpoint.json'),'utf8'),/cache\.js/);
});

test('invalid evidence never gets attached to unrelated notes or paths', t => {
  const {write, run, file} = fixture(t);
  write('main.js','visible');
  write('.env','private');
  for (const value of ['task=.env','task=../outside','next:2=main.js','task:1=main.js','decision:0=main.js']) {
    assert.equal(run('save','--task','test','--evidence',value).status,1);
  }
  assert.ok(!fs.existsSync(file('.contextport')));
  assert.equal(run('save','--task','test','--evidence','task=main.js').status,0);
  write('main.js','changed');
  assert.equal(run('watch','--once','--task','replacement').status,0);
  assert.doesNotMatch(run('resume').stdout,/linked notes|changed evidence/);
});
