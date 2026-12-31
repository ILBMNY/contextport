#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { scan } from '../src/scan.js';
import { fileCount, render } from '../src/render.js';
import { projectNotes } from '../src/notes.js';
import { count } from '../src/budget.js';
import { demo } from '../src/demo.js';
import { save, load, compare } from '../src/checkpoint.js';

const help = `Usage: contextport [directory] [options]

  save [directory]           Replace the local checkpoint with current notes and file metadata
  resume [directory]         Print the saved notes and refreshed project report
  switch TARGET [directory]  Print a handoff for claude, codex, chatgpt or gemini
  --changes-only    With resume or switch, omit the full project inventory
  Use ./save, ./resume or ./switch for directories with those names.

  --demo            Preview a built-in sample without scanning your files
  --init            Create editable .contextport/notes.json and exit
  --no-notes        Skip saved notes for this run
  --task TEXT       Current goal
  --decision TEXT   Record a decision (repeatable)
  --issue TEXT      Known issue (repeatable)
  --next TEXT       Suggested next step (repeatable)
  --max-chars N     Limit Markdown length (minimum 512)
  --max-tokens N    Limit Markdown to N o200k_base tokens (minimum 128)
  --focus PATH      Prioritize a project-relative file or folder (repeatable)
  --stats           Print file, character and token counts to stderr
  -v, --version     Show installed version
  --stdout          Preview without writing
  --force           Replace an existing ContextPort handoff
  -h, --help        Show usage`;

try {
  const many = { type: 'string', multiple: true };
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    demo: { type: 'boolean' }, init: { type: 'boolean' }, 'no-notes': { type: 'boolean' },
    'changes-only': { type: 'boolean' },
    task: { type: 'string' }, decision: many, issue: many, next: many,
    'max-chars': { type: 'string' },
    'max-tokens': { type: 'string' }, focus: many, stats: { type: 'boolean' },
    version: { type: 'boolean', short: 'v' },
    stdout: { type: 'boolean' }, force: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }
  }});
  if (values.version) {
    console.log(JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
  } else if (values.help) {
    console.log(help);
  } else {
    const command = ['save', 'resume', 'switch'].includes(positionals[0]) && positionals.shift();
    const target = command === 'switch' ? positionals.shift() : undefined;
    if (command === 'switch' && !['claude','codex','chatgpt','gemini'].includes(target)) {
      throw Error('Choose a target: claude, codex, chatgpt or gemini.');
    }
    if (values['changes-only'] && !command) throw Error('--changes-only requires resume or switch.');
    if (command) {
      const allowed = command === 'save'
        ? ['task','decision','issue','next','no-notes']
        : ['max-chars','max-tokens','focus','stats','stdout','no-notes','changes-only'];
      for (const key of Object.keys(values)) {
        if (!allowed.includes(key)) throw Error('--' + key + ' cannot be used with ' + command + '.');
      }
    }
    if (positionals.length > 1) throw Error('Expected one project directory.');
    const chars = readLimit(values, 'max-chars', 512);
    const tokens = readLimit(values, 'max-tokens', 128);
    if (values.demo && (positionals.length || values.init || values.force)) {
      throw Error('--demo cannot be combined with a directory, --init or --force.');
    }
    const root = values.demo ? null : fs.realpathSync(positionals[0] ?? '.');
    if (command === 'save') {
      const notes = projectNotes(root, values);
      const { files } = scan(root, notes.task);
      save(root, files, notes);
      console.log('Saved .contextport/checkpoint.json (' + fileCount(files.length) + '). Run contextport resume to review.');
    } else if (values.init) {
      projectNotes(root, values);
      console.log('Created .contextport/notes.json. Edit your notes, then run with --stdout to preview.');
    } else {
      const sample = values.demo ? demo(values) : null;
      const saved = command && load(root);
      const notes = saved ? (values['no-notes'] ? {} : saved.notes) : sample?.notes ?? projectNotes(root, values);
      const data = sample?.data ?? scan(root, notes.task, values.focus);
      if (saved) {
        data.checkpoint = compare(root, data.files, saved);
        data.target = target;
        data.changesOnly = values['changes-only'];
        values.stdout = true;
      }
      const report = render(sample ? 'search-demo (example)' : path.basename(root), data, notes, chars, tokens);
      if (values.stats) console.error(fileCount(data.files.length) + (sample ? ' in demo' : ' scanned') + ' | ' + report.length +
        ' characters | ' + count(report) + ' tokens (o200k_base)');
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
