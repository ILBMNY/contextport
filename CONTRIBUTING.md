# Contributing to ContextPort

## First run

Fork the project, clone your fork, and open a terminal in the repository with Node.js 20+ and Git. Create a branch from the latest `main`.

```sh
git switch -c fix/my-change
npm ci --ignore-scripts
node bin/contextport.js --demo --stats
npm test
```

The demo should show four sample files and a search pagination task. A working checkout can run all tests without GitHub credentials.

## Starter tasks

Check [open issues](https://github.com/ILBMNY/contextport/issues) and [pull requests](https://github.com/ILBMNY/contextport/pulls) before starting. If someone is already working on a task, offer to test their branch.

| Task | Where to start | How to verify it |
| --- | --- | --- |
| Recognize Kotlin script markers | `src/scan.js` | A temporary `.kts` file with a TODO reports its line number without exposing the comment text. |
| Summarize Go modules | `src/manifests.js` and `src/scan.js` | Handle both single and grouped requirements. Keep replacement paths and comments out of reports. |
| Show tracked deletions | `src/scan.js` | Delete a tracked file in a temporary repository. Test that deleted credentials and ignored paths stay excluded. |

## Test and submit

For faster iteration, run `node --test test/cli.test.js` for the CLI or `node --test test/report.test.js` for Contribution Desk. Before opening a pull request, run the full suite and inspect `git diff --check`. GitHub checks the packaged CLI on Windows and Ubuntu with Node.js 20 and 24.

Keep each pull request focused on one behavior. Include a small temporary project in the CLI tests for new scanning rules. Use invented data, including for privacy tests. Check paths on both Windows and Linux.

For bug reports, include the Node version, operating system, command, expected result and a minimal reproduction. Remove private paths and credentials. Please avoid uploading real project handoffs.

## Maintainer review

Reproduce the problem, confirm the test catches it, and inspect output for accidental disclosure. Check that the branch targets the intended base and automated checks pass. Verify dependent pull requests against the updated base after a merge. Use [Contribution Desk](tools/README.md) to see overlapping commits and review order.
