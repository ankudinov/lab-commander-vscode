FROM node:24-bookworm AS quarto-build

RUN git clone --depth 1 --single-branch --branch feat/preview-link-handler-api \
    https://github.com/quarto-dev/quarto.git /src/quarto
WORKDIR /src/quarto
RUN git rev-parse HEAD > /tmp/quarto-revision && \
    npm install --global npm@11.19.0 && npm ci
# The prepublish hook builds the extension and its workspace dependencies.
RUN cd apps/vscode && npx --no vsce package --out /tmp/quarto.vsix

FROM node:24-bookworm AS lab-commander-build
WORKDIR /src/lab-commander
COPY package.json package-lock.json ./
RUN npm ci
COPY extension.js README.md LICENSE .vscodeignore ./
COPY test ./test
RUN npm test && npm run package -- --out /tmp/lab-commander.vsix

FROM mcr.microsoft.com/devcontainers/javascript-node:24-bookworm

USER root
ARG CODE_SERVER_VERSION=4.151.0
ARG QUARTO_CLI_VERSION=1.11.9

RUN arch="$(dpkg --print-architecture)" && \
    curl -fsSL --retry 3 \
      "https://github.com/coder/code-server/releases/download/v${CODE_SERVER_VERSION}/code-server_${CODE_SERVER_VERSION}_${arch}.deb" \
      -o /tmp/code-server.deb && \
    apt-get update && \
    apt-get install -y --no-install-recommends /tmp/code-server.deb sshpass && \
    rm -rf /var/lib/apt/lists/* /tmp/code-server.deb && \
    chsh -s /usr/bin/zsh node

RUN arch="$(dpkg --print-architecture)" && \
    curl -fsSL --retry 3 \
      "https://github.com/quarto-dev/quarto-cli/releases/download/v${QUARTO_CLI_VERSION}/quarto-${QUARTO_CLI_VERSION}-linux-${arch}.tar.gz" \
      -o /tmp/quarto.tar.gz && \
    mkdir -p /opt/quarto && \
    tar -xzf /tmp/quarto.tar.gz -C /opt/quarto --strip-components=1 && \
    ln -s /opt/quarto/bin/quarto /usr/local/bin/quarto && \
    rm /tmp/quarto.tar.gz && \
    quarto --version

COPY --from=quarto-build /tmp/quarto.vsix /tmp/quarto-revision /usr/local/share/quarto-extension/
COPY --from=lab-commander-build /tmp/lab-commander.vsix /usr/local/share/lab-commander/
COPY --chown=node:node .devcontainer/settings.json /home/node/.local/share/code-server/User/settings.json
COPY --chown=node:node .devcontainer/settings.json /home/node/.vscode-server/data/Machine/settings.json

ENV SHELL=/usr/bin/zsh
USER node
# Both editors use the same branch-built extension, without a Marketplace install.
RUN code-server --install-extension /usr/local/share/quarto-extension/quarto.vsix --force && \
    code-server --install-extension /usr/local/share/lab-commander/lab-commander.vsix --force && \
    code-server --extensions-dir /home/node/.vscode-server/extensions \
      --install-extension /usr/local/share/quarto-extension/quarto.vsix --force && \
    code-server --extensions-dir /home/node/.vscode-server/extensions \
      --install-extension /usr/local/share/lab-commander/lab-commander.vsix --force

RUN code-server --install-extension openai.chatgpt --force

COPY --chmod=0755 .devcontainer/entrypoint /bin/entrypoint
ENV CODEX_HOME=/workspaces/lab-commander-vscode/.codex
WORKDIR /workspaces/lab-commander-vscode
ENTRYPOINT ["/bin/entrypoint"]
CMD ["sleep", "infinity"]
