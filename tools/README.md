# Contribution Desk

Generate a read-only HTML snapshot for a public GitHub repository and a contributor. No dependencies, credentials or installation are required beyond Node.js 20+.

From the repository root, run the following command and open the resulting file in your browser. Use a fresh output filename if you want to keep earlier reports.

```sh
node tools/desk.mjs ILBMNY/contextport ILBMNY > contributions.html
```

Replace the first argument with an owner/repository and the second with a GitHub login. Re-run to refresh. The command makes up to 14 requests to the public GitHub REST API per run. If GitHub limits requests, wait before retrying.

## Reading the report

- Expand a pull request to see matching commits, review changes and inspect CI checks.
- Where possible, review the base pull request before dependent branches. Check the base again after a merge.
- Pick an unassigned issue, confirm it still needs work, and reproduce it before proposing a fix.
- Counts refer to authored commits in the sample, not GitHub profile credit. The report looks at the latest 100 default-branch commits, the oldest 10 open PRs with up to 100 commits each, and the latest 100 issue and PR records. It compares exact commit IDs. Rebased or squashed changes may have new IDs.

The tool only reads public metadata. It never creates activity on GitHub. Test the report logic offline with `node --test test/report.test.js`.
