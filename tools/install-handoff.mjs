import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../integrations/contextport-handoff/', import.meta.url));
const targets = { claude: '.claude', codex: '.agents' };

function install() {
  const [agent, project, ...extra] = process.argv.slice(2);
  if (!Object.hasOwn(targets, agent) || !project || extra.length) {
    throw Error('Usage: node tools/install-handoff.mjs <claude|codex> <project-directory>');
  }
  let dir = fs.realpathSync(project);
  if (!fs.statSync(dir).isDirectory() || dir === path.parse(dir).root) {
    throw Error('Select a project folder.');
  }
  for (const part of [targets[agent], 'skills']) {
    dir = path.join(dir, part);
    const info = fs.lstatSync(dir, { throwIfNoEntry: false });
    if (!info) fs.mkdirSync(dir);
    else if (!info.isDirectory()) throw Error('Refusing a linked or non-directory skill path.');
  }
  dir = path.join(dir, 'contextport-handoff');
  if (fs.lstatSync(dir, { throwIfNoEntry: false })) throw Error('Skill already exists. No files replaced.');
  fs.mkdirSync(dir);
  let instructions = fs.readFileSync(path.join(source, 'SKILL.md'), 'utf8');
  if (agent === 'claude') {
    instructions = instructions.replace(/^---\r?\n/, '---\ndisable-model-invocation: true\n');
  } else {
    fs.mkdirSync(path.join(dir, 'agents'));
    fs.copyFileSync(path.join(source, 'agents/openai.yaml'), path.join(dir, 'agents/openai.yaml'), fs.constants.COPYFILE_EXCL);
  }
  fs.writeFileSync(path.join(dir, 'SKILL.md'), instructions, { flag: 'wx' });
  console.log('Installed in ' + dir + '. Review these project files before committing.');
}

try { install(); }
catch (error) {
  console.error('contextport: ' + error.message);
  process.exitCode = 1;
}
