# Lab Commander

Lab Commander runs explicitly allowed VS Code commands from links in Quarto's
integrated preview.

## Requirements and installation

Lab Commander requires VS Code 1.85 or later and the Quarto extension with the
preview link-handler API from [PR #1260](https://github.com/quarto-dev/quarto/pull/1260).
Until that API is released, use Quarto built from
[`feat/preview-link-handler-api`](https://github.com/quarto-dev/quarto/tree/feat/preview-link-handler-api).

Lab Commander is currently distributed as a local VSIX. Use **Extensions:
Install from VSIX** in the Command Palette to install the package. See the
[contributor guide](CONTRIBUTING.md) for building both extensions in the development
container or packaging Lab Commander locally.

## Command links

In **User** or **Remote User** Settings, allow the exact command IDs you need:

```json
{
  "labCommander.preview.allowedCommands": [
    "workbench.action.terminal.new"
  ]
}
```

Trust your workspace, add a link such as this to a `.qmd` document, and open it
with **Quarto: Preview** in the integrated editor preview:

```markdown
[New terminal](command:workbench.action.terminal.new)
```

No commands are allowed by default. Workspace and Workspace Folder settings
cannot grant permissions or override User grants. Permissions and workspace
trust are checked on every invocation; command IDs match exactly.

To pass arguments, append a percent-encoded JSON array after `?`. For example,
the terminal command accepts `[{"config":{"name":"Lab Commander"}}]`:

```markdown
[Named terminal](command:workbench.action.terminal.new?%5B%7B%22config%22%3A%7B%22name%22%3A%22Lab%20Commander%22%7D%7D%5D)
```

Generate the query with `encodeURIComponent(JSON.stringify(args))`. Quarto
already decodes it into a VS Code URI; Lab Commander parses it once, preserving
literal percent sequences and plus signs. An absent or empty query passes no
arguments. Authorities, nonempty fragments, and non-array arguments are rejected.
Top-level serialized URI objects (`$mid: 1`) and objects containing only standard
URI fields including `scheme` and `path` are revived as `vscode.Uri` instances.
Nested objects and command sequences are passed through unchanged.

Allowed commands receive unrestricted arguments and may have broad effects.
Allowing `runCommands` also permits its nested command sequences without
separate grants. Preview document scripts can invoke links without a click;
only allow commands for documents you trust. Errors use fixed messages without
including argument values.

## Limitations

Links work in the VSCode integrated Quarto preview only.
Only one extension can handle the `command` scheme in Quarto; disable other Quarto command-link helpers (if any) before using Lab Commander.
