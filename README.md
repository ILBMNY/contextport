# ContextPort

ContextPort saves your place when you switch coding chats. You jot down what you tried and what to do next. The CLI adds your Git changes and project layout, then writes it all to `CONTEXT.md`.

The CLI runs locally with Node.js 20+. Git is optional. No model or API key is required.

## Try it

This runs the [beta](https://github.com/ILBMNY/contextport/releases/tag/v0.2.0-beta.3) on four sample files. npm downloads the package and its dependencies. The demo doesn't read your project.

```sh
npx --yes --package=https://codeload.github.com/ILBMNY/contextport/tar.gz/refs/tags/v0.2.0-beta.3 contextport --demo --stats
```

Here's part of the output.

```markdown
## Known issues

`An empty response reuses the previous cursor`

## Next steps

`Add a regression test for the empty page`

## Task matches

- `src/search.js`
- `test/search.test.js`
```

[See a full report for a Python project](examples/search-handoff.md)

## Run it on your project

From a trusted project directory, preview the report before saving it.

```sh
npx --yes --package=https://codeload.github.com/ILBMNY/contextport/tar.gz/refs/tags/v0.2.0-beta.3 contextport --stdout --task "Fix search pagination" --next "Test an empty second page"
```

Remove `--stdout` to write `CONTEXT.md`. Add it to `.gitignore` first if you want to keep it local. Review the file before sharing it. ContextPort doesn't read your chat history or send the report anywhere.

## Working from a clone

Run these commands in the ContextPort checkout. Replace `../my-app` with your project's path. The CLI isn't on npm yet.

```sh
npm ci
node bin/contextport.js ../my-app --init --task "Fix search pagination"
node bin/contextport.js ../my-app --stdout --stats --max-tokens 1500
```

`--init` creates `.contextport/notes.json` and a local Git ignore file. Edit the notes as you work.

```json
{
  "task": "Fix search pagination",
  "decision": ["Keep cursor pagination"],
  "issue": ["An empty response reuses the previous cursor"],
  "next": ["Add a regression test for the empty page"]
}
```

The CLI loads these plain-text notes on each run. Use `--no-notes` to skip them. Command-line values override the matching fields for one run. Each entry can contain up to 200 characters, with up to 30 entries per list.

## Pick up where you left off

These commands run from the source checkout. The tagged beta above predates checkpoints.

```sh
node bin/contextport.js save ../my-app --task "Fix pagination" --decision "Keep cursors" --next "Test page two"
# Edit some files in ../my-app, then check what changed.
node bin/contextport.js resume ../my-app --changes-only --stats
node bin/contextport.js switch codex ../my-app --max-tokens 800
```

`save` archives the previous checkpoint locally and prints a new ID. Each manual save starts from `notes.json` and the flags you supply. Put ongoing decisions in `notes.json` so they survive the next save.

`resume` prints the saved notes alongside a fresh scan. Use `--changes-only` for the goal, next steps, notes and changed paths without the full inventory. Use `--no-notes` to omit notes. Neither command restores code.

`switch` adds a short starting prompt for `claude`, `codex`, `chatgpt` or `gemini`. Review the Markdown and paste it into the target chat. No API, login, chat history or automatic upload is involved.

The [checkpoint format](docs/checkpoints.md) explains privacy and change detection. The [ContextPort skill](skills/contextport/SKILL.md) shows agents how to save and verify a handoff.

## Did the tests run on this checkout?

After saving, run a check you trust. For a Node project that uses the built-in test runner, try this from its root.

```sh
contextport verify --label unit -- node --test
contextport verify --json
contextport switch codex --require-pass unit --redact
```

The last command prints a handoff only if the most recent check was labelled `unit`, exited successfully and still matches the latest checkpoint and visible files. Change a file or save a new checkpoint and you'll need to run the check again. The same option works on `resume`. In JavaScript and MCP, pass `requirePass: "unit"` to resume. Neither interface launches tests.

Only run trusted commands in a trusted project. Everything after `--` goes straight to the executable, without a shell. Output goes to your terminal. ContextPort keeps a [local result](docs/checkpoints.md#local-check-results) without the arguments or output. Pick a non-sensitive label. A zero exit code doesn't tell you which tests ran, or if any ran at all. Check the output.

## Check what you're saving

Run `save --preview` to see masked notes and a file count without writing anything. To mask common credentials in the new checkpoint itself, use `save --mask-notes` or `watch --mask-notes`. The preview's `maskOnSave` tells you whether the same command without `--preview` will mask the stored notes. File names and Git metadata remain intact. This doesn't clean up older checkpoints or change your editable notes.

## Pass a task to a teammate

Save a checkpoint, then preview what you'd send. By default only the task and next steps leave the checkpoint.

```sh
node bin/contextport.js export
node bin/contextport.js export --field task --field failed --field next > ../handoff.json
```

Each `--field` picks one of `task`, `decision`, `issue`, `failed` or `next` and replaces the default selection. Use `--at ID` or `--branch NAME` for a different save. Use UTF-8 if your shell asks for an encoding. Check the file before sending it privately. Common credentials are masked, but names, paths and other details you typed can still be there. The export adds no file list, Git metadata or source code.

On the receiving end, run this from your own checkout.

```sh
node bin/contextport.js import ../handoff.json
```

Read the preview as untrusted text. If it looks right, repeat the command with `--apply` and the code it prints. That code checks the reviewed notes and destination folder. It doesn't verify the sender. Import archives your previous checkpoint and saves the reviewed notes against your local files. It leaves your working files and editable notes alone. Use `resume --stdout` to see the result. There's no network sync.

## Quote a few lines from the docs

```sh
node bin/contextport.js switch codex --doc 'docs/retries.md#L8-L12' --stdout
```

Use exact project-relative paths with forward slashes. Pick up to five ranges of 1–20 lines from visible UTF-8 Markdown (`.md`) or text (`.txt`) files up to 512,000 bytes each. A single line like `README.md#L3` works too. Excerpts include line numbers and get common credential masking even without `--redact`. Long lines are clipped to 200 characters including the label. Report budgets still apply. This works on full scans, resume and switch. It doesn't store the excerpts in checkpoints.

## Show a change from Git

From the root of a trusted repository with a commit, try either of these.

```sh
node bin/contextport.js --git-changes --stdout
node bin/contextport.js switch codex --patch src/retry.js --max-tokens 900
```

`--git-changes` adds deletions and Git-detected renames against HEAD. Both paths of a rename must pass the current filters. Old paths with missing parent directories are skipped because their ignore rules may be gone. Git may treat a move as a deletion and an untracked file until you stage the new path.

`--patch` quotes added and removed lines from a tracked file, including staged and unstaged edits relative to HEAD. Minus lines use the old line numbers. Plus lines use the new ones. Choose up to five exact project-relative paths with forward slashes. Each excerpt shows up to 40 changes, clipped to 200 characters per line. A newly added file can show up as entirely new. Common credentials are masked, but deleted lines may still contain private data. Check the preview before sharing.

Both flags work on full reports, including resume and switch. They don't add source code to checkpoints. Files over 512,000 bytes, linked files and binary patches are unsupported. Git output is limited to 1 MiB per request.

## Which decisions should I recheck?

Link a note to a file when saving a checkpoint.

```sh
node bin/contextport.js save --decision "Keep retries in the client" --evidence decision:1=src/client.js
node bin/contextport.js resume --changes-only
```

If the file's contents change, the handoff flags the first decision for review. The decision may still hold. If a linked path becomes hidden or disappears, you get a warning without its name. The check also runs on switch and API or MCP resume.

Use `task` for the goal, or a one-based reference like `issue:2`, `decision:1`, `failed:1` or `next:3`. Repeat `--evidence` for up to 20 links. Add `--preview` to check the mapping before saving. Use exact paths to visible, single-link files up to 512,000 bytes. The checkpoint stores the path and a SHA-256 digest. Neither is included in a notes export.

Manual saves only include links you specify. On the same branch, watch keeps the original digest for unchanged notes in the same position while their files remain visible. Recheck the note before saving a fresh baseline.

## What changed since the last handoff?

Pick a checkpoint ID from `history`, then run `node bin/contextport.js diff ID` to compare it with the latest save. Add `--to SECOND_ID` for two specific saves or `--json` for a script.

The comparison shows additions and removals by note field. It flags a change of branch or commit without printing either name. It masks common credentials before comparing and ignores repeated entries and list order. A missing decision might just have been left out of the next save. Check the code before treating it as reversed.

Add `--files` to see up to 100 new or updated paths between the two snapshots. The comparison uses recorded sizes and modification times. Only paths that are still visible today can appear. It won't list deleted files or pick up edits after the second save. The API and MCP diff tool accept `files: true`.

## Replace a decision without losing the reason

Take the latest checkpoint ID from `history`. Use the position of the decision in the saved list, starting at 1. For example, replace `ID` below with that checkpoint ID.

```sh
node bin/contextport.js revise ID:1 --decision "Invalidate on write" --because "A timer served stale pages" --preview
node bin/contextport.js revise ID:1 --decision "Invalidate on write" --because "A timer served stale pages"
node bin/contextport.js diff ID --files
```

The preview writes nothing. The second command creates a new checkpoint on the same branch and archives the original. It keeps the other notes and drops evidence links for the replaced decision. Review or update your editable notes separately. Automatic saves stop on a conflicting decision for the same task. A new manual save starts a fresh set of decisions.

Resume shows the reason alongside the current choice. Inspect the directly replaced save to see a warning while the replacement is current. Reasons are searchable and stay out of exported notes. Only use `revise` when the change was intentional.

## Follow code across files

```sh
node bin/contextport.js --near src/client.ts --map --stdout
node bin/contextport.js search "retry" --near src/client.ts --limit 5 --redact
```

The first command follows relative JS and TS imports in both directions up to three edges away. Each row shows the distance, importing file, first reference line when available, and dependency. A file can have several routes to the starting point. The report shows one shortest route per file and prefers more references at the same distance. An import without a counted reference can be a side effect or re-export.

The second command ranks matching checkpoints by the nearest linked evidence before breaking ties with the normal search order. Distance zero means the evidence is linked directly to the selected file. Unlinked results come last. Use `history --near FILE` for the same ordering without a query.

This uses the optional TypeScript parser and the same scan limits as `--map`. It binds local import names in memory, so comments, strings and shadowed names don't inflate the count. It doesn't resolve dependency packages, dynamic imports or aliases from a tsconfig. Connections describe the current checkout. Review the evidence before relying on an old decision. Use `near` with search or a full resume in the API or MCP.

## Find an earlier attempt

Ever spent an hour rediscovering why a fix didn't work? Record the reason once, then search for it later.

```sh
node bin/contextport.js save ../my-app --task "Fix pagination" --failed "Retrying the cursor duplicated page one"
node bin/contextport.js watch ../my-app --interval 60
# Stop with Ctrl+C. In a new session:
node bin/contextport.js history ../my-app --limit 5 --redact
node bin/contextport.js search "cursor" ../my-app --json --redact
node bin/contextport.js resume ../my-app --branch main --changes-only --redact
```

Use `--at ID` with `resume` or `switch` to inspect a specific save. The code stays on your current branch. If the branch or commit differs, check the warning before trusting earlier notes.

To see what happened around a failure, take an ID from search and run `node bin/contextport.js timeline ID ../my-app`. The arrow marks your selected save. The two saves on each side come from the same branch. Use `--radius 1` through `--radius 10` to change that window. Add `--same-goal` to follow the exact task across interruptions. Each row includes the first failure, issue, decision and next step if available. Output is masked, including with `--json`.

```sh
node bin/contextport.js history ../my-app --branch main --goal "Fix pagination" --redact
node bin/contextport.js search "cursor" ../my-app --commit abc1234 --redact
node bin/contextport.js switch codex ../my-app --branch main --as-of 2026-01-31T15:00:00Z --redact
```

These filters work together on history, search, resume and switch. A date alone includes the entire UTC day. A timestamp includes saves up to that instant. Use at least seven hex digits for a commit. Resume and switch select the latest match and reject ambiguous commit prefixes. Pick either filters or `--at ID`. Historical notes are always compared with today's files.

`watch` runs in the foreground, checks immediately, then saves when file metadata, notes or Git state change. It doesn't record your chats or terminal. Use `--once` for a single check. History stays in plaintext under `.contextport`. Saving stops at 100 archived checkpoints.

## Search the docs and past decisions together

If the README says one thing and you remember deciding something else, search both.

```sh
contextport search "cache keys" --in-doc README.md --in-doc docs/storage.md --limit 3
```

You get saved checkpoints followed by matching lines from the **current** files. Branch and date filters, `--near` and `--related` apply to the checkpoints only. Every query word must appear on the same document line. Exact phrases come first. The search works before your first save too.

Choose up to five visible UTF-8 `.md` or `.txt` files of up to 512,000 bytes each. The limit applies to each group separately (1–20). Both groups mask common credentials before matching. Look over the excerpts for private details before sharing. For full context, use the returned line number with `--doc`.

With `--in-doc`, JSON has `checkpoints` and `documents` arrays. Plain history search still returns the original array. In JavaScript, call `project.searchWithDocs({query: "cache keys", documents: ["README.md"]})`. MCP search still reads only saved notes and metadata.

## Save after a Git commit

Run `node bin/contextport.js hook ../my-app` to inspect the current post-commit hook. This only checks its status. For an ordinary Git checkout you trust, use the following commands to enable automatic saves or remove them later.

```sh
node bin/contextport.js hook ../my-app --install
node bin/contextport.js doctor ../my-app --json
node bin/contextport.js hook ../my-app --remove
```

After each commit, Git runs one `watch --once --mask-notes` check. It sees the current working tree, including unstaged files. A failed check leaves the commit in place. The hook uses absolute paths to Node and this CLI. Keep both in a trusted location and remove the hook before moving or replacing the installation.

ContextPort leaves existing scripts, custom hooks directories and linked worktrees alone. Removal requires the exact script produced by this installation. If you manage your own hooks, you can run the one-shot check separately.

`doctor` checks the notes, ignore file, tracked private data, saved history, stale evidence and hook status. It prints counts and diagnostic messages without note contents or project paths. It doesn't repair files or install anything. Invalid data and scan errors return a nonzero exit code.

## Make room in history

Stop any running watcher. Preview which archives would be moved out of search, keeping the newest 80 plus your current save.

```sh
node bin/contextport.js retention --keep 80
```

Check the IDs and timestamps, then repeat with `--apply` and the code from the preview. Use any count from 0 through 100. The latest save stays put even with `--keep 0`. Older saves move to `.contextport/retired` in the same project. They still take up disk space and contain private plaintext.

Run `node bin/contextport.js retention` to list retired IDs. Use `retention --restore ID` to preview moving one back into history. Confirm with the new code. You'll need a free history slot. Restoring a save leaves your latest checkpoint and code alone.

## Send just the files that matter

For a handoff about one folder, try this from a project root. Replace the paths with your own.

```sh
node bin/contextport.js --only src/search --only test/search.js --tree --stdout
node bin/contextport.js switch codex --only src --source 'src/search.js#L3-L8' --receipt --max-tokens 600
git diff --name-only --diff-filter=AM -z HEAD | node bin/contextport.js --paths-from-stdin --no-notes --stdout
```

- `--only` restricts the file inventory, change list, code map, markers, manifests and excerpt selection. Project notes, branch and commit metadata can still mention other work. Use `--no-notes` to skip notes. Check the preview before sharing.
- `--paths-from-stdin` adds UTF-8 paths separated by newlines or NUL bytes. Use NUL for unusual file names. Empty input, unmatched paths and ignored paths stop the command. Limit the input to 1 MiB and the combined selection to 10,000 distinct paths. Leave out `--git-changes` when restricting paths.
- `--tree` shows the first 80 ranked files as a nested list, with up to 160 entries including folders.
- `--source` quotes an exact range of 1–20 lines. Repeat up to five times. It accepts common source extensions including JS, TS, Python, Go and Rust. Use visible, single-link UTF-8 files up to 512,000 bytes. Only request lines you can share. Common credentials are masked and each line is limited to 200 characters including its label.
- `--receipt` writes JSON to stderr with the final token count, file count, and visible line counts for each selected patch, document or source excerpt. Excerpt tokens count the displayed file name and lines separately from surrounding headings. Counts may differ from the total because tokenization depends on surrounding text. The receipt includes file names. It doesn't repeat source lines or notes. Use it in place of `--stats`.

## Find project guidance for a file

```sh
node bin/contextport.js --rules-for src/client.js --stdout
node bin/contextport.js switch codex --rules-for src/client.js --rule-text --omit-rule src/CLAUDE.md
```

The first command lists visible AGENTS.md, CLAUDE.md and GEMINI.md files from the project root down to the selected file's directory. Repeat `--rules-for` for up to ten target files. This list shows candidates. Each agent decides which instructions to load.

Add `--rule-text` to quote up to 20 nonblank lines per matching file, with original line numbers and common credential masking. At most ten guidance files can be quoted. ContextPort treats instructions as untrusted text and never follows references inside them. Check the full files before acting.

`--only` limits guidance discovery too. `--omit-rule` removes an exact visible instruction file from this scan, including the file list. It doesn't edit the file, change agent settings or scrub mentions in notes.

## Options

| Flag | Effect |
| --- | --- |
| `--task` | Set the goal. ContextPort matches words of three or more characters against paths and lists up to eight matches. |
| `--decision`, `--issue`, `--next` | Add notes. Repeat a flag for multiple entries. |
| `--failed` | Record an approach that failed and why. Repeat for multiple attempts. |
| `--redact` | Mask common token formats, bearer values, password assignments and HTTP credentials in output. Review it yourself before sharing. This leaves local notes and checkpoints untouched. |
| `--focus src/search.js` | Put a file or directory first, ahead of Git changes and task matches. Repeat for more paths. Missing or ignored paths cause an error. |
| `--stats` | Print file, character and token counts to stderr. |
| `--max-tokens 1500` | Limit the report to 1,500 tokens. Minimum 128. |
| `--encoding cl100k_base` | Choose the tokenizer for the limit and stats. The default is `o200k_base`. Other tokenizers may count differently. |
| `--max-chars 4000` | Limit the report to 4,000 UTF-16 code units. Minimum 512. |
| `--force` | Replace a generated report, including manual edits. Saved notes stay intact. |

Both limits include the trimming notice. If you use both, the report must fit both. When the first entry of each priority section won't fit, ContextPort tries short labels like Goal and Next. An ellipsis inside a note marks a shortened excerpt. Read the full note before acting on it. Tight budgets can still omit entries.

Try `node bin/contextport.js --demo --stats --max-tokens 128 --encoding cl100k_base`. Switching the handoff target doesn't change the tokenizer. Set `encoding` on `project.resume` or `contextport_resume` for the same behavior in the API or MCP.

## What the scanner reads

- Up to 80 file paths in the report, directory counts, entry points and up to 30 TODO, FIXME or BUG locations.
- Up to ten Node.js, Python or Rust manifests. The report can include dependency names, scripts and runtime requirements. The scanner doesn't resolve imports or follow requirements includes.
- At a Git root, the branch, five recent commit IDs and dates, and changes to scanned files still on disk. Use `--git-changes` for eligible deleted and renamed paths.

## Privacy

Paths, branch names, package metadata and notes can reveal private information. Keep secrets out of command-line arguments. Check saved notes in unfamiliar checkouts.

The scanner skips symlinks, nested repositories, common build directories, environment files and several credential filenames. It respects nested Git ignore rules. To exclude more paths, add a `.contextportignore` at the project root.

```gitignore
customers/
**/internal-*.json
```

These filters can't detect secrets. Source files and manifests over 512,000 bytes are listed without inspection. Linked or oversized ignore files stop the scan. If Git detects a repository root but can't list the included files, the scan stops. Local ignore files still apply without Git.

## Contributing

Run `npm test` from the checkout. The [starter tasks](CONTRIBUTING.md#starter-tasks) list the source files and test cases for each change.

[Report a bug](https://github.com/ILBMNY/contextport/issues/new/choose) · [CI results](https://github.com/ILBMNY/contextport/actions/workflows/test.yml) · [MIT license](LICENSE)

## Connect a coding agent

The source checkout includes a read-only MCP server. Run `npm ci --ignore-scripts` in this checkout. Save a checkpoint in a trusted project before connecting. For clients that use an `mcpServers` configuration, replace both paths below with absolute paths.

```json
{
  "mcpServers": {
    "contextport": {
      "command": "node",
      "args": ["/path/to/contextport/bin/contextport.js", "mcp", "/path/to/my-app"]
    }
  }
}
```

Ask the agent to search for a bug and resume the matching checkpoint. The server uses standard input and output. It opens no network port. Each process handles one directory selected at startup.

- `contextport_search` accepts an optional query (up to 200 characters) and limit (1–20, default 5). Omit the query for the latest saves.
- `contextport_resume` accepts an optional checkpoint ID, a token budget (`maxTokens`, 128–4096, default 800) and `changesOnly` (default true). Set it to false for the full project inventory.
- `contextport_timeline` takes an `id`, optional `radius` and optional `sameGoal`. Offset zero is the selected checkpoint.
- `contextport_diff` takes a starting checkpoint ID in `from` and an optional `to` ID. It returns changes in masked notes as JSON.

Search and resume support `branch`, `goal`, `commit` and `asOf` filters. All tools mask common credentials. They can still expose notes, branch names, paths and project metadata to the client, which may send them to a model provider. Only connect trusted clients to trusted repositories. The server cannot save, switch projects or run a caller-supplied command.

## Use the JavaScript API

From this checkout or a project with the packaged build installed, use the ESM export. The synchronous API has the same defaults as the MCP tools. TypeScript declarations ship with the package.

```js
import { openProject } from 'contextport';

const project = openProject('../my-app');
const [hit] = project.search({ query: 'cursor', limit: 1 });
if (hit?.id) console.log(project.diff({ from: hit.id }));
if (hit) console.log(project.resume({ id: hit.id, maxTokens: 512 }));
```

The packaged CLI and JavaScript API work without MCP. For MCP with a local tarball install, install `@modelcontextprotocol/sdk@^1.32.3` and `zod@^4.6.7` next to ContextPort in the same npm project.

## Find related work and map the code

When an exact search misses, try the same terms with `--related`. The following commands use a source checkout with `npm ci`.

```sh
node bin/contextport.js search "cursor" ../my-app --related --limit 4 --redact
node bin/contextport.js ../my-app --stdout --map --focus src/search.ts --redact
node bin/contextport.js resume ../my-app --map --max-tokens 800 --redact
```

Related search ranks individual keywords using BM25. It then looks for notes that share distinctive terms with the three strongest matches. For example, an old cursor bug may mention repeated results, which also appear in a later note about pagination. Direct matches come first. The labels show which words linked each result. This runs locally without an embedding model. It needs at least one keyword match and can miss synonyms or surface unrelated work. Default search still requires every term.

The optional code map uses the TypeScript parser to show named exports with line numbers and links between local ES modules. Focused files, changed files, task matches and their dependencies influence ranking. Only visible relative imports and re-exports are linked. Package aliases, dynamic imports and CommonJS calls are outside this first version. No project code is executed. Symbol names can be sensitive. Review the output before sharing.

To inspect a function without sending its implementation, try these from a checkout with TypeScript installed.

```sh
node bin/contextport.js --signatures --only src --stdout
node bin/contextport.js --symbol Client.fetch --stdout
```

The first command lists named exports and public class and interface members. The second finds an exact name, optionally qualified by the class or interface. Each line includes the path and declaration line number. Parameter names and common explicit types are visible. Bodies, comments, private members, literal values and default expressions stay out of the signature. An ellipsis marks simplified syntax. Inferred types and re-export aliases aren't resolved.

In the API or MCP, request `changesOnly: false` with `signatures: true` or `symbol: "Client.fetch"`. Like the code map, this is a bounded preview. Each file contributes at most 20 matches, the report shows up to 20 in total, and lines are capped at 200 characters.

The map considers up to 400 JS/TS files, 8 MiB of text total and 512,000 bytes per file. It lists up to 20 rows, eight names and four dependencies per row. For a packaged installation add `typescript@5.9` alongside ContextPort. For JavaScript and MCP, pass `related: true` to search or `changesOnly: false, map: true` to resume.

When a handoff exceeds its budget the formatter tries to keep one complete line each for the goal, next step, issue, failed attempt, focus and decision before spending room on longer lists. Review the trimming notice. A single long entry can still be left out.

Run `node tools/benchmark.mjs` from this checkout to reproduce the small synthetic retrieval and token-budget checks. These fixtures test known cases, not real-world success rates.

## Browse checkpoints locally

Run `node bin/contextport.js dashboard ../my-app > private-history.html` from a checkout. Choose a new output path outside any shared repository because shell redirection overwrites existing files. Open the resulting file locally to filter checkpoints by branch, words or note type. Select a checkpoint for its notes and a resume command. This is a static snapshot. Generate another one after saving more work.

The HTML contains all saved notes after best-effort credential masking. It excludes checkpoint file inventories and source text. Keep it private, just like the original notes.

For a trusted local VS Code workspace, the [desktop extension](editors/vscode/README.md) opens masked previews, browses history and searches related notes using a CLI you explicitly select.
