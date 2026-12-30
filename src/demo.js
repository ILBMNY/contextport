import { prioritize } from './prioritize.js';
import { summarize } from './manifests.js';

// Deliberately synthetic. This path never opens a project, notes file or Git repository.
export function demo(flags) {
  const notes = {
    task: flags.task ?? 'Fix repeated results on the second search page',
    decision: flags.decision ?? ['Keep cursor pagination'],
    issue: flags.issue ?? ['An empty response reuses the previous cursor'],
    next: flags.next ?? ['Add a regression test for the empty page']
  };
  const files = ['README.md', 'package.json', 'src/search.js', 'test/search.test.js'];
  const changes = [' M src/search.js', '?? test/search.test.js'];
  const pkg = summarize('package.json', JSON.stringify({
    name: 'search-demo', engines: { node: '>=20' }, scripts: { test: 'node --test' }
  }));
  return {
    notes,
    data: {
      ...prioritize(files, changes, notes.task, flags.focus),
      changes, branch: 'fix/search-cursor', tasks: ['FIXME src/search.js:18'],
      manifests: [{ rel: 'package.json', pkg }]
    }
  };
}
