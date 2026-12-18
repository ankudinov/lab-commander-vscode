// SPDX-License-Identifier: Apache-2.0
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const { compileFunction } = require("node:vm");
const { URI } = require("vscode-uri");

// Load the extension with a fake VS Code API for each test.
const source = readFileSync(require.resolve("../extension.js"), "utf8");
const load = compileFunction(source, ["require", "module"]);
// Record terminal commands without opening a real terminal.
const commandId = "workbench.action.terminal.new";
// Encode arguments and parse the link as Quarto does.
const link = (command = commandId, args) => URI.parse(
  `command:${command}${args === undefined ? "" : `?${encodeURIComponent(JSON.stringify(args))}`}`
);

async function fixture({ apiMissing = false, apiError,
  registrationError, missing = false } = {}) {
  const calls = [];
  const warnings = [];
  const errors = [];
  let handler;
  const disposable = { dispose() { handler = undefined; } };
  const setting = { globalValue: [commandId] };
  const api = apiMissing ? {} : {
    registerPreviewLinkCustomHandler(scheme, callback) {
      assert.equal(this, api);
      assert.equal(scheme, "command");
      if (registrationError) throw new Error("synthetic registration failure");
      handler = callback;
      return disposable;
    }
  };

  const vscode = {
    Uri: URI,
    workspace: {
      isTrusted: true,
      getConfiguration(section) {
        assert.equal(section, "labCommander.preview");
        return { inspect(key) {
          assert.equal(key, "allowedCommands");
          return setting;
        } };
      }
    },
    commands: { async executeCommand(...args) { calls.push(args); } },
    extensions: { getExtension(id) {
      assert.equal(id, "quarto.quarto");
      return missing ? undefined : { async activate() {
        if (apiError) throw new Error("synthetic activation failure");
        return api;
      } };
    } },
    window: {
      showWarningMessage(message) { warnings.push(message); },
      showErrorMessage(message) { errors.push(message); }
    }
  };

  const module = { exports: {} };
  load(id => {
    assert.equal(id, "vscode");
    return vscode;
  }, module);

  const context = { subscriptions: [] };
  await module.exports.activate(context);

  return { vscode, setting, context, calls, warnings, errors, disposable,
    click: uri => handler(uri), get handler() { return handler; } };
}

// Check command registration, execution, and cleanup.
test("registers the current Quarto API and disposes its handler", async () => {
  const f = await fixture();
  assert.deepEqual(f.context.subscriptions, [f.disposable]);
  await f.click(link());
  assert.deepEqual(f.calls, [[commandId]]);
  f.context.subscriptions[0].dispose();
  assert.equal(f.handler, undefined);
});

// Check that startup failures show an error without registering a handler.
test("reports missing API, missing Quarto, activation and registration failures", async () => {
  for (const options of [{ apiMissing: true }, { missing: true },
    { apiError: true }, { registrationError: true }]) {
    const f = await fixture(options);
    assert.equal(f.handler, undefined);
    assert.equal(f.errors.length, 1);
    assert.equal(f.calls.length, 0);
    assert.equal(f.context.subscriptions.length, 0);
  }
});

// Check trust and User permissions again on every invocation.
test("rechecks workspace trust and User grants on each click", async () => {
  const f = await fixture();
  f.vscode.workspace.isTrusted = false;
  await f.click(link());
  assert.equal(f.calls.length, 0);
  f.vscode.workspace.isTrusted = true;
  await f.click(link());
  assert.equal(f.calls.length, 1);
  f.setting.globalValue = [];
  await f.click(link());
  assert.equal(f.calls.length, 1);
  assert.equal(f.warnings.length, 2);
});

// Only User settings can grant or revoke command permissions.
test("Workspace and Folder settings cannot grant or revoke commands", async () => {
  const f = await fixture();
  f.setting.globalValue = [];
  f.setting.workspaceValue = [commandId];
  f.setting.workspaceFolderValue = [commandId];
  await f.click(link());
  assert.equal(f.calls.length, 0);
  f.setting.globalValue = [commandId];
  f.setting.workspaceValue = [];
  f.setting.workspaceFolderValue = [];
  await f.click(link());
  assert.equal(f.calls.length, 1);
});

// Reject malformed permission lists and require exact command IDs.
test("requires exact grants and fails closed for malformed settings", async () => {
  const f = await fixture();
  const invalid = [undefined, null, commandId, ["*"],
    [commandId.toUpperCase()], [commandId, 42], [commandId, ""],
    [commandId, "bad id"], [commandId, "bad\u0000id"]];
  for (const value of invalid) {
    f.setting.globalValue = value;
    await f.click(link());
  }
  assert.equal(f.calls.length, 0);
  assert.equal(f.warnings.length, invalid.length);
});

// Reject invalid links and arguments without executing commands.
test("rejects malformed command links and non-array arguments", async () => {
  const f = await fixture();
  const invalid = ["https:example.invalid", "command:",
    `command://host/${commandId}`, `command:${commandId}#fragment`,
    "command:bad%20id", "command:bad%00id", "command:x?%7B",
    "command:x?null", "command:x?%7B%7D", "command:x?42"];
  for (const value of invalid) await f.click(URI.parse(value));
  assert.equal(f.calls.length, 0);
  assert.equal(f.warnings.length, invalid.length);
});

// Preserve argument values by decoding the query only once.
test("parses Quarto's decoded query once, preserving percent, plus and Unicode", async () => {
  const f = await fixture();
  const args = ["100%", "%20", "%25", "a+b", "#?&", "日本語", { name: "Lab" }, null, 42];
  await f.click(link(commandId, args));
  assert.deepEqual(f.calls, [[commandId, ...args]]);
  await f.click(URI.parse(`command:${commandId}?`));
  assert.deepEqual(f.calls[1], [commandId]);
});

// Restore URI arguments from plain objects and serialized URIs.
test("revives top-level URI components and serialized URIs", async () => {
  const f = await fixture();
  const file = URI.file("/tmp/synthetic-document.qmd");
  const components = { scheme: "file", path: file.path };
  await f.click(link(commandId, [components, file.toJSON()]));
  // Skip the command ID and check that both arguments match the original URI.
  for (const value of f.calls[0].slice(1)) {
    assert.ok(URI.isUri(value));
    assert.equal(value.toString(), file.toString());
  }
});

// Pass nested commands and ordinary argument objects through unchanged.
test("leaves ordinary objects, arrays and nested command data unchanged", async () => {
  const f = await fixture();
  f.setting.globalValue = ["runCommands"];
  const args = [{ commands: [{ command: "synthetic.command", arguments: ["%20"] }] },
    { scheme: "custom", path: "value", other: true },
    { $mid: 2, scheme: "file", path: "/tmp/synthetic.qmd" },
    [{ scheme: "file", path: "/tmp/nested.qmd" }]];
  await f.click(link("runCommands", args));
  assert.deepEqual(f.calls, [["runCommands", ...args]]);
});

// Reject invalid URI components before executing the command.
test("rejects invalid URI argument components without dispatch", async () => {
  const f = await fixture();
  for (const arg of [{ $mid: 1 }, { $mid: 1, scheme: "bad scheme" },
    { scheme: "file", path: 42 }, { scheme: "file", path: "/tmp/x", query: 42 }]) {
    await f.click(link(commandId, [arg]));
  }
  assert.equal(f.calls.length, 0);
  assert.equal(f.warnings.length, 4);
});

// Keep synthetic sensitive values out of error and warning messages.
test("does not expose document arguments or command errors in messages", async () => {
  const f = await fixture();
  f.vscode.commands.executeCommand = async () => {
    throw new Error("synthetic-sensitive-value");
  };
  await f.click(link(commandId, ["synthetic-sensitive-value"]));
  await f.click(URI.parse(`command:${commandId}?synthetic-sensitive-value`));
  assert.equal(f.errors.length, 1);
  assert.equal(f.warnings.length, 1);
  // Check that no notification contains the synthetic marker.
  assert.doesNotMatch([...f.errors, ...f.warnings].join("\n"), /synthetic-sensitive-value/);
});
