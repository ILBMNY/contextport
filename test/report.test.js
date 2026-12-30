import test from 'node:test';
import assert from 'node:assert/strict';
import { build, render } from '../tools/report.mjs';

const commit = (sha, login='Dev') => ({sha, author:{login}, commit:{message:'Fix <script>\nbody'}});
const ref = name => ({ref:name, repo:{full_name:'dev/app'}});
const pr = (number, base, head, items) => ({
  number, base:ref(base), head:ref(head), items, title:'Review <img src=x>'
});
const input = {repo:'dev/app', login:'dev', branch:'main', commits:[commit('a')], issues:[], pulls:[]};

test('orders stacked pull requests and deduplicates shared commits', () => {
  const result = build({...input, pulls:[
    pr(2,'one','two',[commit('b'),commit('c')]),
    pr(1,'main','one',[commit('a'),commit('b'),commit('d','other')])
  ]});
  assert.equal(result.landed.length,1);
  assert.equal(result.pending,2);
  assert.deepEqual(result.queue.map(p=>[p.number,p.parent,p.commits.length]),[[1,undefined,1],[2,1,1]]);
});

test('filters assigned issues and pull requests and escapes titles and commit messages', () => {
  const result = build({...input, pulls:[pr(1,'main','one',[commit('b')])], issues:[
    {number:2,assignees:[{}]}, {number:3,pull_request:{}}, {number:4,title:'<script>alert(1)</script>'}
  ]});
  assert.deepEqual(result.tasks.map(i=>i.number),[4]);
  const page = render(result);
  assert.doesNotMatch(page,/<script>|<img |body<\/p>/);
  assert.match(page,/&lt;script&gt;/);
  assert.match(page,/Start with #1/);
});

test('unlinked authors and an empty queue produce a usable report', () => {
  const result = build({...input, commits:[{sha:'x',author:null}]});
  assert.equal(result.landed.length,0);
  assert.match(render(result),/No open pull requests found/);
});
