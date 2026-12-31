const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const path = require('node:path');


const key = 'contextport.trustedCli';
const execute = promisify(execFile);

async function selectCli(context, vscode) {
  const choice = await vscode.window.showOpenDialog({
    title: 'Select a trusted ContextPort bin/contextport.js (runs local code)',
    canSelectMany: false, canSelectFiles: true, canSelectFolders: false,
    filters: { JavaScript: ['js'] }
  });
  const uri = choice?.[0];
  if (!uri) return;
  if (uri.scheme !== 'file' || path.basename(uri.fsPath) !== 'contextport.js') {
    throw Error('Select the local bin/contextport.js file from your trusted installation.');
  }
  await context.globalState.update(key, uri.fsPath);
  return uri.fsPath;
}

async function run(context, mode, vscode) {
  const { workspace, window } = vscode;
  if (!workspace.isTrusted) throw Error('ContextPort requires a trusted workspace.');
  if (mode === 'configure') return selectCli(context, vscode);
  const folders = workspace.workspaceFolders;
  if (!folders?.length) throw Error('Open a project folder first.');
  const folder = folders.length === 1 ? folders[0] : await window.showWorkspaceFolderPick();
  if (!folder) return;
  if (folder.uri.scheme !== 'file') throw Error('Choose a local directory.');
  const cli = context.globalState.get(key) || await selectCli(context, vscode);
  if (!cli) return;
  const root = folder.uri.fsPath;
  const invoke = async args => {
    try {
      const output = await execute(process.execPath, [cli,...args], {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
        cwd: path.dirname(cli), windowsHide: true, timeout: 30000, maxBuffer: 2 * 1024 * 1024
      });
      return output.stdout;
    } catch {
      throw Error('Check your trusted CLI installation and project. Browse and search require a saved checkpoint.');
    }
  };
  let report;
  if (mode === 'preview') {
    report = await invoke([root,'--stdout','--redact','--max-tokens','1200']);
  } else {
    const args = ['history',root];
    if (mode === 'find') {
      const query = await window.showInputBox({prompt:'Search saved notes (avoid secrets)',ignoreFocusOut:true});
      if (!query?.trim()) return;
      args.splice(0,2,'search','--related','--json','--limit','101','--redact','--',query.trim(),root);
    } else args.push('--json','--limit','101','--redact');
    const rows = JSON.parse(await invoke(args));
    if (!rows.length) return window.showInformationMessage('No matching checkpoints.');
    const picked = await window.showQuickPick(rows.map(row => ({
      label: row.task || 'Untitled checkpoint',
      description: [row.savedAt,row.branch,row.id].filter(Boolean).join(' · '),
      detail: row.match || row.reason, id: row.id
    })), {matchOnDetail:true,matchOnDescription:true,placeHolder:'Preview a checkpoint without changing files'});
    if (!picked) return;
    const at = picked.id ? ['--at',picked.id] : [];
    report = await invoke(['resume',root,...at,'--changes-only','--redact','--max-tokens','1200']);
  }
  const doc = await workspace.openTextDocument({content:report,language:'markdown'});
  await window.showTextDocument(doc,{preview:true});
}

function register(context, vscode) {
  for (const mode of ['configure','preview','browse','find']) {
    context.subscriptions.push(vscode.commands.registerCommand('contextport.'+mode,
      () => run(context, mode, vscode).catch(err => vscode.window.showErrorMessage(err.message))));
  }
}

exports.activate = context => register(context, require('vscode'));
exports.register = register;
