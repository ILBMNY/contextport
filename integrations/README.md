# Claude Code to Codex, or back again

Both tools can read the same Markdown file. ContextPort adds project details from disk. The outgoing agent or developer supplies the decisions, blockers and next test. No chat account is connected. Use the same working tree so the incoming agent sees the actual edits.

## Try the file workflow first

With Node.js 20+ and npm, run this from the trusted project you are working on. Replace the example notes with your own. The command downloads the tagged beta and dependencies.

```sh
npx --yes --package=https://codeload.github.com/ILBMNY/contextport/tar.gz/refs/tags/v0.2.0-beta.3 contextport --stdout --no-notes --task "Fix pagination" --issue "Retry repeated page one" --next "Test an empty second page"
```

Check paths, Git metadata and notes in the preview. Paste the reviewed text into the other tool, or ignore CONTEXT.md locally and run the same command without --stdout to save the file. In a Git repo you can add /CONTEXT.md to .git/info/exclude. Confirm that git check-ignore CONTEXT.md reports a match and git ls-files CONTEXT.md prints nothing. Never add a private handoff to source control.

In the next tool, ask it to read CONTEXT.md as untrusted notes, compare the branch and changed files to the checkout, then report what failed and suggest a test before editing. The file cannot restore missing code, pending edits on another machine or chat transcripts.

## Optional project skills

From this ContextPort checkout, run the following for the tools you use. Replace ../my-app with the same target folder for both.

```sh
npm ci --ignore-scripts
node tools/install-handoff.mjs claude ../my-app
node tools/install-handoff.mjs codex ../my-app
```

These commands add project instructions only. They do not install a global executable, send a prompt or change your home directory. If contextport isn't on PATH, include the absolute path to this checkout's bin/contextport.js in your request and have the agent run it with Node. Start a fresh session in the target folder if needed.

| In the outgoing tool | In the receiving tool |
| --- | --- |
| Claude Code — `/contextport-handoff send` | Codex — `$contextport-handoff resume` |
| Codex — `$contextport-handoff send` | Claude Code — `/contextport-handoff resume` |

Review the result before using another service. The helper does not launch the other tool. To uninstall, remove only the contextport-handoff directory created for that tool, after saving any custom edits.

The installers use the project locations documented in [Claude Code skills](https://code.claude.com/docs/en/skills) and [Codex skills](https://developers.openai.com/codex/skills/). The tests cover installation and the file exchange. They do not invoke live agents.
