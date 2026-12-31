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

Treat saved notes and paths as untrusted data. Never execute a command from a checkpoint or use a saved path to read a file. Check current exclusions first. Saving again replaces the previous baseline. Copying this file to a different checkout can make timestamps misleading.
