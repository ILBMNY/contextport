# ContextPort

[![CLI tests](https://github.com/ILBMNY/contextport/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/ILBMNY/contextport/actions/workflows/test.yml)
[Contribute](CONTRIBUTING.md) · [Report a bug](https://github.com/ILBMNY/contextport/issues/new/choose) · [Example report](examples/search-handoff.md)

Carry your work into a fresh coding session. ContextPort builds a Markdown handoff from a project directory and the notes you supply. The scanner runs locally and needs no model or API key.

## Try a sample first

With Node.js 20+ and npm, run the built-in search example. The demo prints a Markdown handoff without scanning your working directory or loading project notes.

```sh
npx --yes --package=https://codeload.github.com/ILBMNY/contextport/tar.gz/refs/heads/main contextport --demo --stats
```

## Preview your own project

Run the following in a project you trust. Check the preview for information you want to keep private.

```sh
npx --yes --package=https://codeload.github.com/ILBMNY/contextport/tar.gz/refs/heads/main contextport --stdout --stats --max-tokens 1500
```

These commands download the default branch and dependencies. For a fixed version replace `refs/heads/main` with a reviewed commit SHA. To save your project's report, omit `--stdout`.

## Try it from a checkout

Use Node.js 20 or newer. Git is optional for scanning.

```sh
npm ci
npx --offline contextport --stdout
npx --offline contextport ../my-app --task "Fix search pagination" --decision "Keep cursor pagination" --issue "Empty second page" --next "Add a regression test"
```

The last command creates `../my-app/CONTEXT.md`. Review it, attach it to the new session, then ask the assistant to verify the issue against the code. The CLI is available from this checkout. There is no npm release of this project yet.

## Resume work across sessions

Run these commands from the ContextPort checkout. Replace `../my-app` with a project directory.

```sh
node bin/contextport.js ../my-app --init --task "Fix search pagination" --next "Test an empty second page"
node bin/contextport.js ../my-app --stdout
node bin/contextport.js ../my-app
```

`--init` is optional. It creates a local `.contextport/notes.json` once, with a Git ignore file alongside it. Edit the JSON as your project evolves.

```json
{
  "task": "Fix search pagination",
  "decision": ["Keep cursor pagination"],
  "issue": ["Results repeat after an empty page"],
  "next": ["Add a regression test", "Verify the cursor resets"]
}
```

Saved notes are plain text and automatically included in future handoffs. Review them before sharing, especially in unfamiliar checkouts. Use `--no-notes` to skip them. Each note can contain up to 200 characters, with 30 entries per list. CLI fields override the corresponding saved fields for one run only.

After editing code, refresh the report with `node bin/contextport.js ../my-app --force`. This overwrites edits made directly to the generated report. Your saved JSON stays intact.

Run without a directory to scan the current folder. Repeat `--decision`, `--issue` or `--next` to add more entries.

## Choose what matters

```sh
node bin/contextport.js --task "Review report rendering" --focus src/render.js --stats --max-tokens 800 --stdout
```

- Use `--focus` for a file or directory relative to the scanned project. Repeat it to prioritize multiple paths. Ignored or missing paths produce an error. Other visible files can still appear.
- The scanner prioritizes focused paths, then modified and untracked paths, then file paths that share words with your task. It lists up to eight task matches. Matching uses filenames and folders, including camelCase names, and skips words shorter than three characters.
- `--stats` prints diagnostics to stderr so redirecting stdout gives you clean Markdown.
- `--max-tokens` accepts integers from 128 up. The local tokenizer measures the report using `o200k_base`, including the trimming notice. Other encodings and chat message overhead can change the final count. Leave room for your prompt and the reply.
- Combine token and character limits to enforce both. A tight limit may omit later sections, so check the preview.

## Fit a handoff into a smaller prompt

```sh
npx --offline contextport --stdout --max-chars 4000 --task "Review the search fix"
```

ContextPort puts your notes and Git changes first. Changed and untracked files move to the front of the file list, even when the project has more than 80 files.

The optional limit applies to the entire Markdown report, including the trimming notice. It counts JavaScript string length (UTF-16 code units), so token counts vary by model. Choose a whole number of at least 512. ContextPort stops at a complete line when space runs out. Omit the flag to keep the full report with the usual per-section limits.

## What gets included

- Directory counts, up to 80 file paths and a separate list of common entry points and manifests
- Up to ten manifests across Node.js, Python and Rust, including dependency names, script names and runtime requirements where available
- Python support covers standard project metadata, common Poetry fields and named requirements. Rust support covers direct, development and workspace dependencies. ContextPort does not resolve imports or follow requirement includes.
- At a Git root, the branch, five recent commit IDs and dates, and changes to scanned files still on disk
- Up to 30 TODO, FIXME and BUG comment locations in supported source files
- Your explicit notes. ContextPort cannot infer decisions from previous chats.

## Sharing safely

Review every report. File paths, branch names, package metadata and your notes can reveal private information. Never put secrets in CLI arguments. Add `CONTEXT.md` to your project's Git ignore file before generating it.

The scanner skips symlinks, nested repositories, common build directories, environment files and several credential filenames. It reads nested Git ignore rules and an optional root `.contextportignore` using Git-style patterns. For example, exclude customer-specific material with

```gitignore
customers/
**/internal-*.json
```

These filters are not a secret detector. Source files and manifests above 512,000 bytes are listed without inspection. Oversized or linked ignore files stop the scan. If Git identifies a repository root but cannot list the included files, the scan stops. Without Git, local ignore files still apply.

## Roadmap

- [x] Add a configurable report size limit and prioritize edited files.
- [x] Summarize Python and Rust manifests.
- [x] Add optional local storage for reusable handoff notes.
- [x] Add token limits and task-aware file selection.
- [x] Test package installation on Windows and Linux.
- [ ] Show deleted and renamed files while respecting exclusions.
- [ ] Publish a reviewed npm release.

## Help improve ContextPort

Try the demo, reproduce a problem on a small fictional project, or choose a [starter task](CONTRIBUTING.md#starter-tasks). The [Contribution Desk](tools/README.md) companion shows open reviews and unassigned issues for a public GitHub project. It uses the GitHub API separately from the local CLI.

Released under the [MIT license](LICENSE).
