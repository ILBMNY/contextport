import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { filterRecords } from '../src/dashboard.js';
import extension from '../editors/vscode/extension.cjs';

const cli = fileURLToPath(new URL('../bin/contextport.js',import.meta.url));
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'cp viewer-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const run = (...args) => execFileSync(process.execPath,[cli,...args],{cwd:root,encoding:'utf8'});
  fs.writeFileSync(path.join(root,'customer-list.txt'),'not for sharing');
  run('save','--task','Cursor bug','--failed','Retry duplicates results','--issue','token=privateValue');
  return {root,run};
}

test('dashboard contains masked notes, no file inventory and inert untrusted text', t => {
  const {run} = fixture(t);
  run('save','--task','</script><img src=x onerror=attack()>');
  const html = run('dashboard');
  assert.doesNotMatch(html,/privateValue|customer-list|<img|NONCE_VALUE|RECORDS_VALUE|FILTER_FUNCTION|innerHTML/);
  assert.match(html,/REDACTED/);
  assert.match(html,/default-src 'none'/);
  assert.equal(html.match(/<\/script>/g).length,1);
  const script = html.match(/<script nonce="[^"]+">([\s\S]+)<\/script>/)[1];
  assert.doesNotThrow(()=>new Script(script));
  const rows = JSON.parse(script.match(/const records = (.*);/)[1]);
  assert.equal(rows.length,2);
  assert.equal(rows[0].notes.task,'</script><img src=x onerror=attack()>');
  assert.equal(filterRecords(rows,'Retry CURSOR','','failed')[0].notes.task,'Cursor bug');
  assert.equal(filterRecords(rows,'','other','').length,0);
  assert.equal(filterRecords(rows,'','(no branch)','').length,2);
  assert.equal(filterRecords(rows,'','','next').length,0);
});

test('extension command handlers call the real CLI and open unsaved masked text', async t => {
  const {root,run} = fixture(t);
  const commands = new Map(), docs = [], errors = [];
  const uri = {scheme:'file',fsPath:root};
  const context = {subscriptions:[],globalState:{get:()=>cli}};
  const vscode = {
    commands:{registerCommand:(id,fn)=>commands.set(id,fn)},
    workspace:{isTrusted:true,workspaceFolders:[{uri}],openTextDocument:async doc=>doc},
    window:{
      showTextDocument:async doc=>docs.push(doc.content),showInputBox:async ()=>'cursor',
      showQuickPick:async items=>items[0],showErrorMessage:message=>errors.push(message)
    }
  };
  extension.register(context,vscode);
  const before = run('history','--json');
  for (const mode of ['preview','browse','find']) await commands.get('contextport.'+mode)();
  assert.deepEqual(errors,[]);
  assert.equal(docs.length,3);
  assert.match(docs[0],/Project map/);
  for (const text of docs.slice(1)) {
    assert.match(text,/Cursor bug.*Retry duplicates results.*REDACTED/s);
    assert.doesNotMatch(text,/privateValue/);
  }
  assert.equal(run('history','--json'),before);
  assert.ok(!fs.existsSync(path.join(root,'CONTEXT.md')));
  vscode.workspace.isTrusted=false;
  await commands.get('contextport.preview')();
  assert.match(errors[0],/trusted/);
  assert.equal(docs.length,3);
});
