const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

export function build({repo, login, branch, commits, pulls, issues}) {
  const mine = row => row.author?.login?.toLowerCase() === login.toLowerCase();
  const seen = new Set(commits.map(c => c.sha));
  const queue = [];
  const waiting = [...pulls];
  while (waiting.length) {
    const index = waiting.findIndex(p => p.base.ref === branch || !waiting.some(other =>
      other.head.repo?.full_name === p.base.repo?.full_name && other.head.ref === p.base.ref));
    const [p] = waiting.splice(Math.max(index, 0), 1);
    const parent = pulls.find(other => other.head.repo?.full_name === p.base.repo?.full_name &&
      other.head.ref === p.base.ref && p.base.ref !== branch);
    const unique = p.items.filter(c => {
      if (!mine(c) || seen.has(c.sha)) return false;
      seen.add(c.sha);
      return true;
    });
    queue.push({
      number: p.number, title: p.title, base: p.base.ref, draft: p.draft,
      parent: parent?.number, commits: unique
    });
  }
  const tasks = issues.filter(i => !i.pull_request && !i.assignees?.length);
  return {repo, login, branch, queue, landed: commits.filter(mine),
    pending: queue.reduce((n, p) => n + p.commits.length, 0), tasks: tasks.slice(0, 5)};
}

export function render({repo, login, branch, queue, landed, pending, tasks}) {
  const url = 'https://github.com/' + repo.split('/').map(encodeURIComponent).join('/');
  const link = (suffix, label) => `<a href="${url}${suffix}">${esc(label)} ↗</a>`;
  const log = items => items.map(c => `<p class="commit">${link('/commit/' + encodeURIComponent(c.sha), c.sha.slice(0,7))}
    ${esc(c.commit.message.split('\n')[0])}</p>`).join('') || '<p>No matching commits in this sample.</p>';
  const cards = queue.map(p => `
    <details>
      <summary><b>#${p.number}</b> ${esc(p.title)}
        <small>${p.draft ? 'Draft' : 'Open'} · ${p.parent ? 'Based on #' + p.parent : 'Targets ' + esc(p.base)}
        · ${p.commits.length} unique</small></summary>
      ${log(p.commits)}
      ${link('/pull/' + p.number + '/files','Review changes')}
      &nbsp; ${link('/pull/' + p.number + '/checks','Checks')}
    </details>`).join('');
  const first = queue.find(p => p.base === branch && p.commits.length);
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Contribution Desk · ${esc(repo)}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f3f5f1;color:#18362e;font:16px/1.55 system-ui;overflow-wrap:anywhere}
main{max-width:920px;margin:auto;padding:40px 5%}header,section{display:flex;gap:12px;flex-wrap:wrap;align-items:center}
header{justify-content:space-between;font-weight:700}a{color:#116852;text-underline-offset:4px}
h1{font-size:clamp(31px,6vw,54px);letter-spacing:-.055em;margin:30px 0 0;line-height:1.1}
h2{font-size:20px;letter-spacing:-.03em;margin:30px 0 10px}article,details,aside{border-radius:14px;padding:18px;background:white;border:1px solid #dce4db}
article{flex:1 1 155px;align-self:stretch}strong{display:block;font-size:38px;letter-spacing:-.05em;line-height:1.2}
aside{margin-top:16px;background:#153e36;color:white}aside a{color:#bbefae}
details{margin:8px 0}summary{cursor:pointer;font-weight:600}small{display:block;color:#53675f;font-weight:400;margin-top:5px}
b,.commit a{font:600 14px monospace;margin-right:8px;color:#117257}.commit{font-size:14px}
footer{font-size:13px;margin:32px 0;color:#566761}header span:before{content:'◆';color:#218c5c;margin-right:9px}
</style><main>
<header><span>Contribution Desk</span>${link('',repo)}</header>
<h1>What’s ready for review?</h1>
<p>@${esc(login)} · Snapshot ${new Date().toISOString().slice(0,16).replace('T',' ')} UTC</p>
<section><article><strong>${landed.length}</strong>Commits on ${esc(branch)}</article>
<article><strong>${pending}</strong>Unique commits in open PRs</article>
<article><strong>${queue.length}</strong>Open PRs sampled</article></section>
<aside>${first ? link('/pull/' + first.number + '/files','Start with #' + first.number) +
  ' · Check the diff and tests before merging into ' + esc(branch) + '.' :
  link('/issues','Find an issue') + ' · Reproduce the problem and write a failing test first.'}</aside>
<h2>Review order</h2>
${cards || '<p>No open pull requests found.</p>'}
<details><summary>Recent commits on ${esc(branch)}</summary>${log(landed)}</details>
<h2>Unassigned issues</h2>
${tasks.map(i => '<p>' + link('/issues/' + i.number,'#' + i.number + ' ' + i.title) + '</p>').join('') ||
  '<p>None in the sample. ' + link('/blob/' + encodeURIComponent(branch) + '/README.md','Check the project roadmap') + '</p>'}
<footer>Counts use GitHub author logins and exact commit IDs. A commit shared by multiple PRs appears once.
Includes up to 100 recent default-branch commits, the oldest 10 open PRs and 100 commits per PR.
Issues come from the latest 100 issue and PR records. Squashed commits may have new IDs.
These figures describe repository activity. GitHub uses separate
<a href="https://docs.github.com/en/account-and-profile/reference/profile-contributions-reference">profile contribution rules</a>.</footer>
</main></html>`;
}
