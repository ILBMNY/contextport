import { build, render } from './report.mjs';

async function get(url) {
  const response = await fetch(url, {
    headers: { Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) {
    const advice = [403, 429].includes(response.status)
      ? 'Check the public API rate limit and retry later.'
      : 'Check that the repository is public and spelled correctly.';
    throw Error('GitHub returned ' + response.status + '. ' + advice);
  }
  return response.json();
}

async function run() {
  const [repo = 'ILBMNY/contextport', login = repo.split('/')[0]] = process.argv.slice(2);
  if (!/^[\w-]+\/[\w.-]+$/.test(repo) || /\/(?:\.|\.\.)$/.test(repo) || !/^[\w-]+$/.test(login)) {
    throw Error('Usage: node tools/desk.mjs owner/project username');
  }
  const api = 'https://api.github.com/repos/' + repo;
  const meta = await get(api);
  const [commits, pulls, issues] = await Promise.all([
    meta.size === 0 && !meta.pushed_at ? [] : get(api + '/commits?per_page=100'),
    get(api + '/pulls?state=open&sort=created&direction=asc&per_page=10'),
    get(api + '/issues?state=open&per_page=100')
  ]);
  for (const pr of pulls) {
    pr.items = await get(api + '/pulls/' + pr.number + '/commits?per_page=100');
  }
  const report = build({ repo, login, branch: meta.default_branch, commits, pulls, issues });
  process.stdout.write(render(report));
}

run().catch(error => {
  console.error('Contribution Desk: ' + error.message);
  process.exitCode = 1;
});
