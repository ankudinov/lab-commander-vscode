# lab-commander-vscode

Lab Commander VSCode extension. This extension adds support for command URLs in Quarto preview and some useful lab features.

Until the required API is released on Quarto side, Quarto VSCode extension must be installed from the [correct branch](https://github.com/quarto-dev/quarto/tree/feat/preview-link-handler-api). Check the [corresponding PR](https://github.com/quarto-dev/quarto/pull/1260) for the details.

## Development container

The container includes Node.js 24, Zsh, code-server, the Quarto CLI, and the
Quarto VS Code extension built from `feat/preview-link-handler-api`. The extension
is installed for both desktop VS Code and browser-based code-server.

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

The first build downloads and compiles Quarto. Extension updates are disabled
in both editors to preserve the branch build; rebuild without cache to pick up
new commits. Its source revision is recorded in
`/usr/local/share/quarto-extension/quarto-revision` inside the container.
