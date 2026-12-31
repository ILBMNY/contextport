# ContextPort Local

A small desktop companion to a trusted ContextPort source checkout. Requires a trusted local workspace and a VS Code extension host running Node 20 or newer. Remote and virtual workspaces are unsupported.

Run npm ci --ignore-scripts in your trusted ContextPort checkout first. In VS Code run **ContextPort: Select Trusted CLI** and pick the checkout’s bin/contextport.js. This path is saved in the extension’s global state. Select only a copy you trust to run. Choose another copy by repeating the command.

- **Preview Current Handoff** opens an unsaved Markdown document for the project on disk.
- **Browse Saved Checkpoints** lets you select a save by date, branch or task.
- **Search Related Notes** finds keyword and vocabulary matches. Use a short query without secrets.

Use the ContextPort CLI to save checkpoints. Results are masked and limited to 1,200 tokens. Review the text before sharing. Unsaved editor changes do not appear. The extension uses the local CLI and does not send documents to a model.

To package from this directory with the VS Code extension packaging tool installed, run vsce package --no-dependencies. Install the resulting VSIX with Extensions: Install from VSIX.
