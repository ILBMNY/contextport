# ContextPort

Carry your work into a fresh coding session. ContextPort builds a Markdown handoff from a project directory and the notes you supply. The scanner runs locally and needs no model or API key.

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

Run without a directory to scan the current folder. Repeat `--decision`, `--issue` or `--next` to add more entries. Use `--force` to regenerate a ContextPort file. This replaces all earlier notes, so include any you want to keep. Use `--stdout` for a read-only preview.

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

These filters are not a secret detector. Source files and manifests above 512,000 bytes are listed without inspection. The same size limit applies to local ignore files. Git details may be unavailable for large repositories or when Git is missing.

## Roadmap

- [x] Add a configurable report size limit and prioritize edited files.
- [x] Summarize Python and Rust manifests.
- [x] Add optional local storage for reusable handoff notes.
- [ ] Show deleted and renamed files while respecting exclusions.

See [Contributing](CONTRIBUTING.md) to help. Released under the [MIT license](LICENSE).
