#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { scan } from '../src/scan.js';
import { fileCount, render } from '../src/render.js';
import { projectNotes } from '../src/notes.js';
import { count, tokenEncoding } from '../src/budget.js';
import { demo } from '../src/demo.js';
import { compare } from '../src/checkpoint.js';
import { bundle, receive, excerpts, guidance } from '../src/exchange.js';
import { diffNotes, formatDiff } from '../src/diff.js';
import { revise } from '../src/decisions.js';
import { retention } from '../src/retention.js';
import { capture, freshness, history, watch } from '../src/memory.js';
import { select, timeline, formatTimeline } from '../src/navigation.js';
import { inputPaths } from '../src/scope.js';
import { receipt } from '../src/receipt.js';
import { hook, diagnose } from '../src/hooks.js';
import { requirePass, runCheck, verification } from '../src/verification.js';

const help = `Usage: contextport [directory] [options]

  save [directory]           Save locally and archive the previous checkpoint
  --preview                  Show masked notes and file count without saving
  --mask-notes               Mask common credentials in new save or watch notes
  --evidence REF=FILE        Link a saved note to a visible file, e.g. decision:1=app.js
  export [directory]         Print masked saved notes (defaults to task and next)
  --field NAME               Select fields instead of defaults (repeatable)
  import FILE [directory]    Preview a notes bundle before saving with --apply CODE
  --doc PATH#L1-L5           Quote selected visible .md or .txt lines (repeatable)
  --source PATH#L1-L5        Quote selected source lines with masking (repeatable)
  --only PATH                Restrict inventory to a visible file or folder (repeatable)
  --rules-for FILE           List nearby AGENTS.md, CLAUDE.md and GEMINI.md files
  --rule-text                Quote up to 20 nonblank lines from each matched file
  --omit-rule FILE           Exclude a specific guidance file from the scan
  --paths-from-stdin         Add exact newline or NUL-separated paths to the selection
  --tree                     Show a nested tree instead of a flat file list
  --receipt                  Print JSON counts and excerpt costs to stderr
  --patch FILE               Quote changed lines against HEAD (repeatable)
  --git-changes              Include visible deletions and renames against HEAD
  mcp DIRECTORY              Serve read-only local history over stdio (optional SDK)
  watch [directory]          Save on change (--interval seconds, default 60, or --once)
  hook [directory]           Inspect Git post-commit integration (--install or --remove)
  doctor [directory]         Check local notes, history, Git hook and freshness (--json)
  verify [directory]         Check the last result (--json) or run --label NAME -- COMMAND
  --require-pass NAME        Require a matching current pass for resume or switch
  history [directory]        List recent checkpoints (--branch NAME, --limit N, --json)
  timeline ID [directory]    Masked nearby saves on the same branch (--radius N, --same-goal, --json)
  --goal TEXT                Match the saved task exactly
  --commit HASH              Match a full commit or at least 7 leading hex digits
  --as-of UTC                Latest eligible save by UTC date or timestamp
  retention [directory]      List retired IDs or preview --keep N / --restore ID
  --apply CODE               Confirm a reviewed import or retention preview
  diff ID [directory]        Compare masked notes to latest or --to ID (supports --json)
  --files                    Include visible file changes between the two saves
  revise ID:N [directory]    Replace decision N with --decision TEXT --because TEXT
  dashboard [directory]      Print a private, masked HTML snapshot to stdout
  search QUERY [directory]   Search notes, branches and commits using history options
  --related         Rank keywords and include notes with shared vocabulary
  --in-doc PATH     Search a current .md or .txt file alongside notes (repeatable)
  --map             Show a JavaScript/TypeScript symbol and dependency map
  --signatures      Show public JS/TS declarations without bodies or defaults
  --symbol NAME     Find one export or member, e.g. Client.fetch
  --near FILE       Trace JS/TS imports and prioritize checkpoints with nearby evidence
  --at ID                    Resume or switch from a checkpoint ID
  --branch NAME              Filter history or resume the latest save on a branch
  resume [directory]         Print the saved notes and refreshed project report
  switch TARGET [directory]  Print a handoff for claude, codex, chatgpt or gemini
  --changes-only    With resume or switch, omit the full project inventory
  Prefix a directory matching a command with ./ to scan it.

  --demo            Preview a built-in sample without scanning your files
  --init            Create editable .contextport/notes.json and exit
  --no-notes        Skip saved notes for this run
  --redact          Mask common credential patterns in previews and history
  --task TEXT       Current goal
  --decision TEXT   Record a decision (repeatable)
  --issue TEXT      Known issue (repeatable)
  --failed TEXT     Failed approach and reason (repeatable)
  --next TEXT       Suggested next step (repeatable)
  --max-chars N     Limit Markdown length (minimum 512)
  --max-tokens N    Limit Markdown to N tokens (minimum 128)
  --encoding NAME   Token counting for budgets and stats (o200k_base or cl100k_base)
  --focus PATH      Prioritize a project-relative file or folder (repeatable)
  --stats           Print file, character and token counts to stderr
  -v, --version     Show installed version
  --stdout          Preview without writing
  --force           Replace an existing ContextPort handoff
  -h, --help        Show usage`;

try {
  const many = { type: 'string', multiple: true };
  const args = process.argv.slice(2);
  const separator = args[0] === 'verify' ? args.indexOf('--') : -1;
  const check = separator < 0 ? undefined : args.splice(separator).slice(1);
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    demo: { type: 'boolean' }, init: { type: 'boolean' }, 'no-notes': { type: 'boolean' },
    'changes-only': { type: 'boolean' },
    field: many, doc: many, 'in-doc': many, apply: { type: 'string' },
    source: many, only: many, 'paths-from-stdin': {type:'boolean'},
    'rules-for': many, 'rule-text': {type:'boolean'}, 'omit-rule': many,
    tree: {type:'boolean'}, receipt: {type:'boolean'},
    patch: many, 'git-changes': { type: 'boolean' },
    to: { type: 'string' },
    keep: { type: 'string' }, restore: { type: 'string' },
    preview: { type: 'boolean' }, 'mask-notes': { type: 'boolean' },
    evidence: many,
    files: {type:'boolean'}, because: {type:'string'},
    install: {type:'boolean'}, remove: {type:'boolean'},
    label: {type:'string'}, 'require-pass': {type:'string'},
    goal: {type:'string'}, commit: {type:'string'}, 'as-of': {type:'string'},
    radius: {type:'string'}, 'same-goal': {type:'boolean'},
    related: { type: 'boolean' }, map: { type: 'boolean' },
    signatures: {type:'boolean'}, symbol: {type:'string'},
    near: {type:'string'},
    task: { type: 'string' }, decision: many, issue: many, next: many, failed: many,
    at: { type: 'string' }, branch: { type: 'string' }, limit: { type: 'string' },
    interval: { type: 'string' }, once: { type: 'boolean' }, json: { type: 'boolean' }, redact: { type: 'boolean' },
    'max-chars': { type: 'string' },
    encoding: { type: 'string' },
    'max-tokens': { type: 'string' }, focus: many, stats: { type: 'boolean' },
    version: { type: 'boolean', short: 'v' },
    stdout: { type: 'boolean' }, force: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }
  }});
  if (values.version) {
    console.log(JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
  } else if (values.help) {
    console.log(help);
  } else {
    const commands = ['save', 'resume', 'switch', 'history', 'search', 'watch', 'mcp','dashboard','export','import','diff','retention','timeline','hook','doctor','revise','verify'];
    const command = commands.includes(positionals[0]) && positionals.shift();
    const input = ['import','diff','timeline','revise'].includes(command) && positionals.shift();
    const query = command === 'search' ? positionals.shift() : '';
    if (command === 'search' && !query?.trim()) throw Error('Expected a search query.');
    const target = command === 'switch' ? positionals.shift() : undefined;
    if (command === 'switch' && !['claude','codex','chatgpt','gemini'].includes(target)) {
      throw Error('Choose a target: claude, codex, chatgpt or gemini.');
    }
    if (values.branch === '') throw Error('Expected a branch name.');
    const noteFlags = ['task','decision','issue','next','failed','no-notes','mask-notes'];
    const filters = ['branch','commit','goal','as-of'];
    const listing = [...filters,'limit','json','redact','near'];
    const output = ['max-chars','max-tokens','focus','stats','stdout','no-notes','changes-only','at',...filters,'redact','map'];
    output.push('doc','encoding','patch','git-changes','source','only','paths-from-stdin','tree','receipt');
    output.push('rules-for','rule-text','omit-rule','signatures','symbol','near','require-pass');
    const options = { export: ['field','at','branch'], import: ['apply'], diff: ['to','json','files'],
      revise: ['decision','because','preview'],
      timeline: ['radius','same-goal','json'],
      hook: ['install','remove'], doctor: ['json'],
      verify: ['label','json'],
      retention: ['keep','restore','apply'],
      mcp: [], dashboard: [], save: [...noteFlags,'preview','evidence'], watch: [...noteFlags,'interval','once'],
      history: listing, search: [...listing,'related','in-doc'], resume: output, switch: output };
    if (values.map && (values.demo || values['changes-only'])) throw Error('--map requires a full project scan.');
    if (values.near !== undefined && (values.demo || values['changes-only'])) throw Error('--near requires a full project scan.');
    if ((values.signatures || values.symbol !== undefined) && (values.demo || values['changes-only'])) {
      throw Error('Signatures require a full project scan.');
    }
    if (values.doc && (values.demo || values['changes-only'])) throw Error('--doc requires a full project scan.');
    if ((values.source || values.tree) && (values.demo || values['changes-only'])) {
      throw Error('--source and --tree require a full project scan.');
    }
    if ((values.only || values['paths-from-stdin']) && (values.demo || values['git-changes'])) {
      throw Error('A path selection excludes --demo and --git-changes.');
    }
    if (values.receipt && values.stats) throw Error('Choose --stats or --receipt.');
    if (values['rule-text'] && !values['rules-for']) throw Error('--rule-text requires --rules-for.');
    if ((values['rules-for'] || values['omit-rule']) && (values.demo || values['changes-only'])) {
      throw Error('Guidance options require a full project scan.');
    }
    if (values['omit-rule'] && values['git-changes']) throw Error('--omit-rule excludes --git-changes.');
    if ((values.patch || values['git-changes']) && (values.demo || values['changes-only'])) {
      throw Error('--patch and --git-changes require a full project scan.');
    }
    if (command) {
      for (const key of Object.keys(values)) {
        if (!options[command].includes(key)) throw Error('--' + key + ' cannot be used with ' + command + '.');
      }
    } else {
      for (const key of ['changes-only','at',...filters,'radius','same-goal','limit','json','interval','once','related','field','apply','preview','mask-notes','to','keep','restore','evidence','install','remove','because','files','label','require-pass','in-doc']) {
        if (values[key] !== undefined) throw Error('--' + key + ' requires a checkpoint command.');
      }
    }
    if (values['as-of'] !== undefined) values.asOf = values['as-of'];
    if (positionals.length > 1) throw Error('Expected one project directory.');
    const chars = readLimit(values, 'max-chars', 512);
    const tokens = readLimit(values, 'max-tokens', 128);
    const encoding = tokenEncoding(values.encoding);
    if (values.demo && (positionals.length || values.init || values.force)) {
      throw Error('--demo cannot be combined with a directory, --init or --force.');
    }
    if (command === 'mcp' && !positionals[0]) throw Error('mcp requires an explicit project directory.');
    const root = values.demo ? null : fs.realpathSync(positionals[0] ?? '.');
    if (command === 'verify') {
      if (check !== undefined) {
        if (values.json) throw Error('Use --json only when reading the most recent result.');
        const outcome = runCheck(root,values.label,check);
        console.error('ContextPort check: ' + outcome);
        if (outcome !== 'passed') process.exitCode = 1;
      } else {
        if (values.label !== undefined) throw Error('Supply an explicit command after --.');
        const result = verification(root);
        console.log(values.json ? JSON.stringify(result,null,2) :
          [result.status,result.label,result.id,result.at].filter(Boolean).join('  '));
        if (result.status !== 'passed') process.exitCode = 1;
      }
    } else if (command === 'hook') {
      console.log(hook(root,values));
    } else if (command === 'doctor') {
      const check = diagnose(root);
      console.log(values.json ? JSON.stringify(check,null,2) : [
        'Git post-commit hook: ' + check.hook, 'Active checkpoints: ' + check.checkpoints,
        ...check.warnings.map(message => 'Warning: ' + message),
        ...check.errors.map(message => 'Error: ' + message)
      ].join('\n'));
      if (check.errors.length) process.exitCode = 1;
    } else if (command === 'timeline') {
      const radius = values.radius === undefined ? 2 : readLimit(values,'radius',1);
      const rows = timeline(root,{id:input,radius,sameGoal:values['same-goal']});
      console.log(values.json ? JSON.stringify(rows,null,2) : formatTimeline(rows));
    } else if (command === 'retention') {
      console.log(retention(root,values));
    } else if (command === 'revise') {
      console.log(revise(root,input,values));
    } else if (command === 'diff') {
      const result = diffNotes(root, input, values.to, values.files);
      console.log(values.json ? JSON.stringify(result, null, 2) : formatDiff(result));
    } else if (command === 'export') {
      console.log(bundle(select(root, values).notes, values.field));
    } else if (command === 'import') {
      console.log(receive(root, input, values.apply));
    } else if (command === 'dashboard') {
      const { dashboard } = await import('../src/dashboard.js');
      process.stdout.write(dashboard(root));
    } else if (command === 'mcp') {
      const { serve } = await import('../src/mcp.js').catch(err => {
        if (err.code !== 'ERR_MODULE_NOT_FOUND') throw err;
        throw Error('MCP requires @modelcontextprotocol/sdk 1.x and zod 4.x. See README for installation.');
      });
      await serve(root);
    } else if (command === 'history' || command === 'search') {
      console.log(history(root, query, values));
    } else if (command === 'watch') {
      watch(root, values);
    } else if (command === 'save') {
      capture(root, values);
    } else if (values.init) {
      projectNotes(root, values);
      console.log('Created .contextport/notes.json. Edit your notes, then run with --stdout to preview.');
    } else {
      if (values['paths-from-stdin']) {
        values.only = [...(values.only ?? []), ...await inputPaths(process.stdin)];
      }
      const sample = values.demo ? demo(values) : null;
      const saved = command && select(root, values);
      const notes = saved ? (values['no-notes'] ? {} : saved.notes) : sample?.notes ?? projectNotes(root, values);
      const data = sample?.data ?? scan(root, notes.task, values.focus, values.map, values);
      data.redact = values.redact;
      data.encoding = encoding;
      data.tree = values.tree;
      if (values['rules-for']) {
        Object.assign(data, guidance(root, data.files, values['rules-for'], values['rule-text']));
      }
      if (values.doc) data.docs = excerpts(root, data.files, values.doc);
      if (values.source) data.sources = excerpts(root, data.files, values.source, true);
      if (saved) {
        if (values['require-pass'] !== undefined) data.verification = requirePass(root,values['require-pass'],saved.id);
        data.checkpoint = compare(root, data.files, saved, !values['no-notes']);
        data.warning = freshness(root, saved, data.branch);
        data.target = target;
        data.changesOnly = values['changes-only'];
        values.stdout = true;
      }
      const report = render(sample ? 'search-demo (example)' : path.basename(root), data, notes, chars, tokens);
      if (values.receipt) console.error(JSON.stringify(receipt(report, data)));
      if (values.stats) console.error(fileCount(data.files.length) + (sample ? ' in demo' : ' scanned') + ' | ' + report.length +
        ' characters | ' + count(report, encoding) + ' tokens (' + encoding + ')');
      writeReport(root, report, values);
    }
  }
} catch (err) {
  console.error('contextport: ' + err.message);
  process.exitCode = 1;
}

function readLimit(values, name, minimum) {
  const raw = values[name];
  if (raw === undefined) return Infinity;
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) < minimum) {
    throw Error('--' + name + ' must be a whole number of at least ' + minimum + '.');
  }
  return Number(raw);
}

function writeReport(root, report, values) {
  if (values.stdout || values.demo) process.stdout.write(report);
  else {
    const out = path.join(root, 'CONTEXT.md');
    if (fs.existsSync(out)) {
      const info = fs.lstatSync(out);
      if (!info.isFile() || info.nlink !== 1 || info.size > 2000000 ||
          !fs.readFileSync(out,'utf8').startsWith('<!-- Generated by ContextPort -->')) {
        throw Error('Refusing to replace an unrelated or linked CONTEXT.md. Use --stdout.');
      }
      if (!values.force) throw Error('CONTEXT.md exists. Use --force to regenerate or --stdout to preview.');
      const tmp = out + '.' + process.pid + '.tmp';
      fs.writeFileSync(tmp, report, { flag: 'wx', mode: 0o600 });
      fs.renameSync(tmp, out);
    } else fs.writeFileSync(out, report, { flag: 'wx', mode: 0o600 });
    console.log('Created ' + out + '\nReview before sharing.');
  }
}
