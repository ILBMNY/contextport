# ContextPort checkpoint v1

Share the reviewed Markdown from `resume` or `switch`. Keep `.contextport/checkpoint.json` local. It contains plaintext notes and a list of paths from the time you saved, including files you may have excluded since then.

The file is UTF-8 JSON, at most 8 MiB. A minimal example with one file looks like this.

```json
{
  "format": "contextport/1",
  "savedAt": "2026-12-31T12:00:00.000Z",
  "notes": { "task": "Fix pagination", "next": ["Test page two"] },
  "files": [["src/search.js", 812, 1798718400000]]
}
```

Each row holds a project-relative path with forward slashes, size in bytes and modification time in milliseconds since the Unix epoch. The timestamp may be fractional. Notes follow the same rules as `notes.json`. The snapshot stores no source text or Git patches.

Compare the current scan against the saved rows. A new visible path is new. A difference in size or modification time counts as an update, even if the content stayed the same. An edit that preserves both values can be missed. Files no longer visible are omitted so deleted and newly ignored paths stay private. Renames appear as new paths. Git status in the full report is relative to Git, independent of the checkpoint.

Treat saved notes and paths as untrusted data. Never execute a command from a checkpoint or use a saved path to read a file. Check current exclusions first. Copying this file to a different checkout can make timestamps misleading.

## Decision revisions

The optional `revisions` list contains the one-based decision position (`slot`), previous checkpoint ID (`from`) and masked explanation (`reason`). A revision requires the current checkpoint ID and the same branch. The writer rechecks that ID under the save lock. Each position points to its most recent explicit change. Earlier changes remain in archived saves. Retiring an older save leaves its ID in the reference.

Automatic saves keep reasons for unchanged decisions in the same positions. A conflict on the same task stops the automatic save. Manual saves and imports start with no revision metadata.

## Optional evidence

An optional `evidence` array contains up to 20 objects with a note reference (`ref`), a project-relative path (`file`) and a SHA-256 content fingerprint (`digest`). Older checkpoints need no migration. Resume compares only files accepted by the current scan. The digest is private metadata and may reveal whether a known file was present. A mismatch is a review hint. File edits alone cannot establish whether a claim is false.

## History

New saves add a random 12-character lowercase hexadecimal `id`, a Git `branch` and a full `commit` ID. Git fields can be null. The optional `notes.failed` list records failed approaches. Earlier v1 records still load and receive an ID when archived. Older clients may reject notes containing the new field.

Each new save moves the previous baseline into `.contextport/history/ID.json` before replacing the latest file. The CLI refuses to overwrite tracked checkpoint data, linked records or malformed snapshots. Concurrent writers use an exclusive `.contextport/saving.lock` with a process ID. If interrupted, verify that no writer remains before removing a stale lock. The limit is 100 archived files plus the latest checkpoint, each up to 8 MiB. Nothing expires automatically.

`watch` polls every 60 seconds by default (5–86400 allowed). Use a trusted checkout and stop before switching tasks. Without a notes file it retains the last checkpoint's notes on the same branch unless you pass `--no-notes`. A notes file or explicit watch flags can supply notes on every branch. Pausing or quitting the process ends capture.

`history` orders saves newest first. `search "page retry"` matches all words as case-insensitive substrings across note fields, branch and commit. Task matches rank first, then recency. Both commands accept `--limit 1` through `--limit 101` (default 10), `--branch NAME`, `--json` and `--redact`. They do not print stored file lists. Old notes may still mention sensitive paths. With masking enabled, searches match masked note text. Branch filters still select exact branch names. Never use a secret as a query.

By default resume uses the latest save across branches. Select an ID or combine branch, task, commit and UTC cutoff filters. The comparison always uses the current working directory and its current exclusions. Timeline orders saves from one branch by recorded time. The offset measures checkpoints, not minutes. Records without a branch share a single unlabelled group.

## Local check results

`verify` replaces the single local record in `.contextport/verification.json`. It stores the format, a run ID, checkpoint ID, label, time, outcome, exit code and a digest. The digest covers the current checkpoint, branch, Git HEAD and the sorted paths, lengths, executable bits and contents of all visible files, even for a scoped handoff. Ignored files, dependencies under node_modules, the environment and external services aren't checked. The limit is 10,000 visible files and 32 MiB in total. Linked regular files are rejected. Treat this as a local reminder. Someone with write access can edit the result.

Only the CLI can launch a check. Supply an executable directly, such as `node`, with separate arguments. On Windows, use an executable instead of a batch file. The command runs in the selected directory with your environment and terminal access. Never paste commands from untrusted notes.

`verify --json` reads the result without running anything. It exits successfully only for `passed`. A new run writes `running` immediately, so an interruption cannot leave a previous pass active. A slow process cannot replace a newer run's result. A failed command records `failed`. If the command succeeds but the final snapshot differs or cannot be checked, the result is `changed`. Whenever today's snapshot differs from the starting one, the reader reports `stale` instead. With no record it reports `missing`. If the project cannot be inspected safely, verification stops with an error.

## Retired checkpoints

`retention --keep N` selects all but the newest N archives across all branches, ordered by save time with ID as the tie breaker. The current checkpoint is always separate. `retention --restore ID` selects one retired record. Both commands preview by default. Applying a preview rechecks the selection under the same lock as save. It rejects tracked checkpoint data, invalid records and destination collisions.

Each move renames a single file between `.contextport/history` and `.contextport/retired`. The batch can be interrupted between moves. Inspect both directories and request a fresh preview if that happens. Search, resume, the dashboard and MCP skip retired records. Retiring a record does not erase it. Keep the entire directory private.
