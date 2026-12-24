// SPDX-License-Identifier: Apache-2.0
const vscode = require("vscode");

// End-to-end flow: Quarto parses a preview link into a Uri, then calls our
// registered handler. We validate the link, check the user's permission, and
// dispatch the command through VS Code.

class CommandLinkError extends Error {}

// Turn a parsed command URI into { command, args }, without running anything.
// For command:example.action?%5B%22hello%22%5D, Quarto supplies a Uri whose
// path is "example.action" and whose query is the decoded JSON ["hello"].
function parseCommand(uri) {
  const command = uri.path;
  // Accept only the command scheme, with a nonempty command ID in its path.
  if (uri.scheme.toLowerCase() !== "command" || uri.authority || uri.fragment ||
      !command || command.startsWith("//") || /[\s\p{Cc}]/u.test(command)) {
    throw new CommandLinkError("Invalid preview command link.");
  }

  let args;
  try {
    // Quarto calls Uri.parse before this handler: the query is already decoded.
    // JSON.parse turns that text into JavaScript values. Do not call
    // decodeURIComponent again: a literal "%20" argument must stay "%20",
    // rather than becoming a space. A missing or empty query means no arguments.
    args = uri.query ? JSON.parse(uri.query) : [];
  } catch {
    throw new CommandLinkError("Preview command arguments must be a JSON array.");
  }
  // Valid JSON can also be an object, string, number, or null. Require an array
  // because each item will become one positional argument to executeCommand.
  if (!Array.isArray(args)) {
    throw new CommandLinkError("Preview command arguments must be a JSON array.");
  }
  // JSON cannot preserve class instances. Restore supported URI objects among
  // the immediate arguments, while leaving nested application data untouched.
  return { command, args: args.map(reviveUri) };
}

// These are the URI components accepted from argument objects. For example,
// { scheme: "file", path: "/tmp/example.qmd" } describes a local file URI.
const uriFields = ["scheme", "authority", "path", "query", "fragment"];

// "Revive" means rebuilding a vscode.Uri instance from an ordinary JSON object.
// Some VS Code commands expect that instance rather than a file-path string.
function reviveUri(value) {
  // Primitives, null, and arrays are normal command arguments, not URI objects.
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }
  // VS Code's serialized URI format uses "$mid: 1" as a type marker.
  // Object.hasOwn checks the object itself, rather than its prototype.
  // Also accept an unmarked object if it has scheme/path and no extra fields;
  // extra fields usually mean the object is application data, not a URI.
  // If a marker exists but is not 1, leave the object unchanged.
  const marked = Object.hasOwn(value, "$mid");
  const isUri = marked ? value.$mid === 1
    : typeof value.scheme === "string" && Object.hasOwn(value, "path") &&
      Object.keys(value).every(key => uriFields.includes(key));
  if (!isUri) return value;

  // A scheme must start with a letter; remaining characters may be letters,
  // digits, plus, dot, or hyphen. The /i flag allows either letter case.
  if (typeof value.scheme !== "string" || !/^[a-z][a-z0-9+.-]*$/i.test(value.scheme)) {
    throw new CommandLinkError("Invalid URI argument in preview command link.");
  }
  // Copy only recognized components, and require strings for fields supplied
  // by the document. Omitted components use vscode.Uri.from's default values.
  // This also avoids passing serialization metadata such as "$mid" to VS Code.
  const components = {};
  for (const key of uriFields) {
    if (value[key] === undefined) continue;
    if (typeof value[key] !== "string") {
      throw new CommandLinkError("Invalid URI argument in preview command link.");
    }
    components[key] = value[key];
  }
  try {
    // VS Code performs its own URI checks too. Translate any error into our
    // fixed validation message, without exposing the original object or error.
    return vscode.Uri.from(components);
  } catch {
    throw new CommandLinkError("Invalid URI argument in preview command link.");
  }
}

// Permission has two independent requirements: a trusted workspace and an exact
// command ID granted in User/Remote User Settings. Passing link validation alone
// never grants permission to execute a command.
function checkPermission(command) {
  if (!vscode.workspace.isTrusted) {
    throw new CommandLinkError("Preview commands require a trusted workspace.");
  }
  // inspect() exposes values at each settings level. A normal get() would merge
  // those levels and could let a repository's .vscode/settings.json grant its
  // own permissions. Read only globalValue (User/Remote User Settings) instead.
  // Read it on every invocation so permission changes take effect immediately.
  const setting = vscode.workspace.getConfiguration("labCommander.preview")
    .inspect("allowedCommands");
  // Optional chaining (?.) handles a missing setting. Without an explicit User
  // value, the empty array grants nothing; workspace/folder values are ignored.
  const allowed = setting?.globalValue === undefined ? [] : setting.globalValue;
  // Reject the entire list if any entry is malformed. Do not silently keep its
  // valid entries: an invalid permission configuration must grant nothing.
  if (!Array.isArray(allowed) || !allowed.every(id =>
    typeof id === "string" && id.length > 0 && !/[\s\p{Cc}]/u.test(id))) {
    throw new CommandLinkError(
      "Lab Commander: Allowed Commands must contain nonempty command IDs without whitespace in User or Remote User Settings."
    );
  }
  // includes() compares full strings exactly. Wildcards and different letter
  // case have no special meaning, so "*" does not grant every command.
  if (!allowed.includes(command)) {
    throw new CommandLinkError(
      "Preview command blocked. Allow its exact ID in labCommander.preview.allowedCommands in User or Remote User Settings."
    );
  }
}

// Quarto calls this asynchronous handler for links with the command scheme.
// Keep validation/permission errors separate from command execution errors so
// the user can distinguish a blocked link from a command that failed to run.
async function handleCommand(uri) {
  let invocation;
  try {
    invocation = parseCommand(uri);
    checkPermission(invocation.command);
  } catch (error) {
    void vscode.window.showWarningMessage(error instanceof CommandLinkError
      ? error.message : "Invalid preview command link.");
    return;
  }
  try {
    // The spread operator (...) passes array items as separate arguments:
    // executeCommand("example.action", ...["hello", 42]) passes "hello" and 42.
    // await lets this catch block handle a command's rejected promise too.
    await vscode.commands.executeCommand(invocation.command, ...invocation.args);
  } catch {
    // Exceptions and return values can contain document arguments or secrets.
    void vscode.window.showErrorMessage(
      "Preview command failed. Check that the command is available and its arguments are valid."
    );
  }
}

// VS Code calls the exported activate() function when the extension starts.
async function activate(context) {
  let api;
  try {
    // Extension IDs have the form publisher.name. Activate Quarto to obtain its
    // public API; optional chaining handles a missing Quarto installation.
    api = await vscode.extensions.getExtension("quarto.quarto")?.activate();
  } catch {
    void vscode.window.showErrorMessage(
      "Lab Commander could not activate Quarto. Check that the Quarto extension is available."
    );
    return;
  }
  // Quarto 1.141.0 and later expose this registration function. Optional
  // chaining (?.) returns undefined if no API object is available, so the check
  // below can report the missing requirement without throwing an exception.
  const register = api?.registerPreviewLinkCustomHandler;
  // An older Quarto release may not include this API. Explain the
  // missing requirement and stop activation before trying to register it.
  if (typeof register !== "function") {
    void vscode.window.showErrorMessage(
      "Lab Commander requires Quarto's preview link-handler API. Update the Quarto extension to version 1.142.0 or later from your editor's extension store."
    );
    return;
  }
  try {
    // call(api, ...) preserves the API object as the function's "this" value.
    // Quarto returns a disposable that releases ownership of the command scheme;
    // adding it to subscriptions lets VS Code perform that cleanup for us.
    context.subscriptions.push(register.call(api, "command", handleCommand));
  } catch {
    // Quarto permits one handler per scheme. Another extension may already own
    // "command", so report the conflict without printing arbitrary error text.
    void vscode.window.showErrorMessage(
      "Lab Commander could not register its Quarto command-link handler. Check whether another extension already handles command links."
    );
  }
}

// CommonJS exports make activate visible to VS Code. The parsing and permission
// helpers stay internal; VS Code only needs the extension's entry point.
module.exports = { activate };
