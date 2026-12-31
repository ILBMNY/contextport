import { count } from '../src/budget.js';
import { render } from '../src/render.js';
import { rankRelated } from '../src/rank.js';

// Fixed, synthetic inputs. These checks compare retrieval and retained facts,
// not an agent's ability to solve a task or another product's speed.
const records = [
  ['Search cursor', 'Retry duplicates pagination results'],
  ['Next page', 'Pagination duplicates results'],
  ['Login timeout', 'Refresh token expired'],
  ['Auth loop', 'Refresh token expired after sleep'],
  ['Theme picker', 'Dark mode'],
  ['Build', 'Missing dependency']
].map(([task, note]) => ({row:{ task, branch:'main' }, fields:[task,note]}));

const probes = [
  ['cursor','Next page'],
  ['timeout','Auth loop'],
  ['theme','Theme picker'],
  ['dependency','Build']
];
let exact = 0, related = 0;
for (const [query, expected] of probes) {
  const matches = records.filter(r => r.fields.join(' ').toLowerCase().includes(query));
  if (matches.some(r => r.row.task === expected)) exact++;
  if (rankRelated(records,query).slice(0,3).some(r => r.task === expected)) related++;
}
console.log('Synthetic retrieval targets in top 3 | literal ' + exact + '/' + probes.length +
  ' | related ' + related + '/' + probes.length);
const data = {files:Array.from({length:60},(_,i) => 'module' + i + '.js'),tasks:[],manifests:[],
  checkpoint:{at:'2026-12-31T00:00:00.000Z',delta:['Updated: module7.js']}};
const notes = {task:'Fix search cursor',next:['Test empty page'],issue:['Repeated results'],
  failed:Array.from({length:20},(_,i)=>'Attempt ' + i + ' repeated the same page after retry')};
const facts = [notes.task, notes.next[0], notes.issue[0], notes.failed[0]];
const full = render('sample',data,notes);
console.log('Full report | ' + count(full) + ' tokens');
for (const limit of [128,256,512]) {
  const result = render('sample',data,notes,Infinity,limit);
  const kept = facts.filter(fact => result.includes(fact)).length;
  console.log('Budget ' + limit + ' | ' + count(result) + ' tokens | ' + kept + '/4 selected facts');
  if (count(result) > limit || kept < facts.length) process.exitCode = 1;
}
