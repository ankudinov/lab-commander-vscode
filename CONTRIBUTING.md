# Contributing to Lab Commander

User-facing installation, configuration, and link syntax are documented in
[README.md](README.md). This guide covers development in the local repository
and its development container.

## Implementation

Lab Commander builds on the
[playground prototype](https://github.com/ankudinov/lab-commander-playground/tree/quarto-1260-test/extensions/quarto-command-links).
It uses Quarto's `registerPreviewLinkCustomHandler` API, released in Quarto
extension 1.141.0 via [PR #1260](https://github.com/quarto-dev/quarto/pull/1260).
Use Quarto extension 1.142.0 or later. It registers the
`command` scheme at editor startup and disposes the registration when unloaded.

## Development container

The container includes Node.js 24, Zsh, code-server, and the Quarto CLI.
The image preloads the latest stable Quarto extension from Open VSX for both
desktop VS Code and browser-based code-server. Desktop VS Code also requests
Quarto from Marketplace when attaching, through
`customizations.vscode.extensions` in `devcontainer.json`.

The image build tests and packages Lab Commander from this repository and installs
its local VSIX for both editors. Both extension directories use the extension
installer so the extensions are registered in their profiles. No Lab Commander
Marketplace publication is needed. Its VSIX is stored at
`/usr/local/share/lab-commander/lab-commander.vsix` in the image.

Export the browser editor password in the host environment before starting:

```sh
export CODER_PASSWORD='your-password'
```

Open this repository with **Dev Containers: Reopen in Container** in VS Code,
or start it from the host with the Dev Container CLI:

```sh
devcontainer up --workspace-folder .
```

Open <http://localhost:8080> for code-server and log in with `CODER_PASSWORD`.
VS Code must inherit that variable from its launching environment.
If it is unset, the container works in VS Code but code-server is skipped.
Recreate the container after changing the password.
Browser editor logs are available at `/tmp/code-server.log` inside the container.

Closing the VS Code dev-container window stops the container. For a container
started from the CLI or left running in the background, run `make stop` on the
host. With Podman, you can also use `make stop DOCKER=podman`.


Rebuild the development container after changing Lab Commander source. Its
separate build stage packages the local VSIX without compiling Quarto.

## Local development and packaging

There are two development dependencies:

| Dependency | Purpose |
| --- | --- |
| `@vscode/vsce` | Packages the extension into a VSIX. |
| `vscode-uri` | Tests command-link parsing with VS Code's URI behavior. |

npm manages their dependencies through `package-lock.json`. None of these npm
packages are included in the VSIX.

With Node.js 24, run these commands from the repository root:

```sh
npm ci
npm test
npm run package
```

The package command creates `lab-commander-0.1.0.vsix`. Install it with
**Extensions: Install from VSIX** to test without a container rebuild.
The `lab-commander` publisher is a local packaging identifier; confirm publisher
ownership before a future Marketplace release.

Packaging disables VSCE's relative-link rewriting to preserve the `command:`
examples in README.md. Use absolute URLs for documentation links in the README.

## Manual testing

For a disposable SSH target with an EOS-style prompt and canned command replies,
see [the EOS mock](examples/eos-mock/README.md). It can run as a separate container
or a small Python app in this local development workspace.

The example at [examples/command-links.qmd](examples/command-links.qmd) stays in
this repository for manual testing. Open it from the workspace; it is excluded
from the container build context and the VSIX.

1. Use the development container, or install Quarto 1.142.0 or later from your
   editor's extension store and the Lab Commander VSIX in your development editor.
2. Trust this development workspace. Desktop VS Code requires a one-time trust
   choice; the container's code-server starts with workspace trust disabled.
3. Add `workbench.action.terminal.new` to
   `labCommander.preview.allowedCommands` in **User** or **Remote User** Settings.
4. Open `examples/command-links.qmd` with **Quarto: Preview** in the integrated
   editor preview and try both terminal links.
5. Remove the command from the allowlist and confirm the links are blocked.
