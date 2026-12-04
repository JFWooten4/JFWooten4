"use strict";

const repository = "JFWooten4/JFWooten4";
const reserved = new Set(["search", "search-index.json", "search-editor.js", "api", "codex", "friends", "assets", "scripts", "404", "404.html", "index", "index.html", "favicon.ico", "robots.txt", "sitemap.xml", "feed.xml", "legal", "static", "redirects"]);
function validate(input) {
  const key = String(input.key || "").toLowerCase(), href = input.href, comment = input.comment || "";
  if (!/^(?:[a-z0-9]|[_+][a-z0-9])[a-z0-9._-]{0,79}$/.test(key) || reserved.has(key)) throw Error("Invalid or reserved shortlink key.");
  if (typeof href !== "string" || href.length > 2048 || /[\s\\<>\u0000-\u001f\u007f]/u.test(href) || /%(?![a-f0-9]{2})/i.test(href)) throw Error("Invalid destination.");
  if (!/^https?:\/\//i.test(href) && !(href.startsWith("/") && !href.startsWith("//") && !/^\/%(?:2f|5c)/i.test(href))) throw Error("Use an HTTP(S) URL or root-relative path.");
  const url = new URL(href, "https://wooten.link");
  if (url.username || url.password || !["https:", "http:"].includes(url.protocol)) throw Error("Invalid destination.");
  if (typeof comment !== "string" || comment.length > 240 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(comment)) throw Error("Invalid comment.");
  const prefix = /^[+_]/.test(key) ? key[0] : "";
  return {key, href, comment, path: prefix ? "redirects/law.toml" : "redirects/main.toml", heading: prefix ? "[redirects." + JSON.stringify(prefix) + "]" : "[redirects]", mapping: JSON.stringify(key.slice(prefix.length)) + " = " + JSON.stringify(href) + (comment ? " # " + comment : "")};
}
function proposedCommitMessage(input) {
  const entry = validate(input);
  return "🔧 Add redirect /" + entry.key + "\n\nMap /" + entry.key + " to " + entry.href + " in " + entry.path + "." +
    (entry.comment ? "\n\nReference: " + entry.comment : "");
}
function makePatch(source, input) {
  const entry = validate(input);
  if (typeof source !== "string" || !source.endsWith("\n") || source.includes("\r")) throw Error("Unsupported registry format.");
  const lines = source.slice(0, -1).split("\n");
  const headings = lines.flatMap((line, index) => line.trim() === entry.heading ? [index] : []);
  if (headings.length !== 1) throw Error("Redirect table is missing or ambiguous.");
  let end = headings[0] + 1;
  while (end < lines.length && !/^\s*\[/.test(lines[end])) {
    const match = lines[end].match(/^\s*("(?:\\.|[^"\\])*")\s*=/);
    if (match && JSON.parse(match[1]).toLowerCase() === entry.key.replace(/^[+_]/, "")) throw Error("Shortlink already exists.");
    end++;
  }
  while (end > headings[0] + 1 && !lines[end - 1].trim()) end--;
  const start = Math.max(headings[0], end - 3), stop = Math.min(lines.length, end + 3);
  const before = lines.slice(start, end), after = lines.slice(end, stop);
  const path = entry.path;
  return { ...entry, patch: ["diff --git a/" + path + " b/" + path, "--- a/" + path, "+++ b/" + path, "@@ -" + (start + 1) + "," + (stop - start) + " +" + (start + 1) + "," + (stop - start + 1) + " @@", ...before.map(x => " " + x), "+" + entry.mapping, ...after.map(x => " " + x), ""].join("\n") };
}
const vscode = require("vscode");

function activate(context) {
  let pending, receiving = false, asking = false;
  const consentKey = "automaticRedirectHandoff";
  const consumedKey = "lastRedirectHandoff";
  function root() {
    const folders = vscode.workspace.workspaceFolders;
    if (folders?.length !== 1) throw Error("Open the Wooten Link repository in GitHub.dev first.");
    const uri = folders[0].uri;
    if (uri.scheme !== "vscode-vfs" || !/^github(?:\+|$)/i.test(uri.authority) || uri.path.replace(/\/$/, "").toLowerCase() !== "/" + repository.toLowerCase()) throw Error("This is not the Wooten Link virtual repository.");
    return uri;
  }
  async function apply(automatic = false) {
    if (receiving) return;
    receiving = true;
    try {
      const base = root();
      const copied = await vscode.env.clipboard.readText();
      if (copied.length > 24000) { if (automatic) return; throw Error("Patch is too large."); }
      let data;
      try { data = JSON.parse(copied); } catch { if (automatic) return; throw Error("No Wooten Link redirect was received."); }
      const now = Date.now();
      if (data?.version !== 2 || data.repository !== repository || data.branch !== "main" || !/^[a-f0-9]{32}$/.test(data.id) || !Number.isSafeInteger(data.expires) || data.expires < now || data.expires > now + 15 * 60 * 1000 || !/^[a-f0-9]{64}$/.test(data.hash)) {
        if (automatic) return;
        throw Error("No fresh Wooten Link main-branch redirect was received.");
      }
      if (context.workspaceState.get(consumedKey) === data.id) return;
      const entry = validate(data.input);
      const commitMessage = proposedCommitMessage(data.input);
      if (data.commitMessage !== undefined && data.commitMessage !== commitMessage) throw Error("Proposed commit message does not match the redirect.");
      const document = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(base, entry.path));
      if (document.isDirty) throw Error("Save or discard existing edits first.");
      const source = document.getText(), version = document.version;
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source));
      const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
      if (hash !== data.hash || makePatch(source, data.input).patch !== data.patch) throw Error("Registry changed or patch does not match. Prepare a fresh patch.");
      const approval = await vscode.window.showWarningMessage("Apply one uncommitted redirect in " + entry.path + "?", {modal: true, detail: entry.mapping + "\n\nProposed commit message:\n" + commitMessage + "\n\nConfirm the workspace is on main before continuing."}, "Apply patch");
      if (approval !== "Apply patch") {
        await context.workspaceState.update(consumedKey, data.id);
        return;
      }
      if (document.version !== version || document.isDirty || root().toString() !== base.toString()) throw Error("Workspace changed while reviewing.");
      const header = data.patch.split("\n")[3].match(/^@@ -(\d+),\d+ \+\d+,\d+ @@$/);
      const added = data.patch.split("\n").slice(4).findIndex(line => line.startsWith("+"));
      const line = Number(header[1]) - 1 + added;
      const position = line === document.lineCount ? document.positionAt(source.length) : new vscode.Position(line, 0);
      const edit = new vscode.WorkspaceEdit();
      edit.insert(document.uri, position, entry.mapping + "\n");
      if (!(await vscode.workspace.applyEdit(edit))) throw Error("Editor rejected the patch.");
      await context.workspaceState.update(consumedKey, data.id);
      await vscode.window.showTextDocument(document, {preview: false, selection: new vscode.Range(position, position)});
      // Saving makes the edit visible to GitHub Repositories' Source Control provider.
      if (!(await document.save())) {
        vscode.window.showWarningMessage("Redirect applied in the editor. Save the registry to see the change in Source Control.");
      }
      await vscode.commands.executeCommand("workbench.view.scm");
      // Only use a real matching Git API input box; never overwrite an existing draft.
      let prefilled = false;
      try {
        const git = vscode.extensions.getExtension("vscode.git");
        const api = git?.exports?.getAPI?.(1);
        const target = api?.repositories?.find(repo => repo.rootUri.toString() === base.toString());
        if (target?.inputBox && !target.inputBox.value) {
          target.inputBox.value = commitMessage;
          prefilled = true;
        }
      } catch {}
      if (prefilled) {
        vscode.window.showInformationMessage("Redirect applied and commit message filled in. Review and commit in Source Control.");
      } else {
        // The remote provider may not expose its input box. Replace only our own handoff envelope.
        let copiedMessage = false;
        try {
          if (await vscode.env.clipboard.readText() === copied) {
            await vscode.env.clipboard.writeText(commitMessage);
            copiedMessage = true;
          }
        } catch {}
        const action = await vscode.window.showInformationMessage(
          copiedMessage ? "Redirect applied. Proposed commit message copied; paste it into Source Control and commit."
            : "Redirect applied. Use the proposed commit message in Source Control.",
          "Copy commit message"
        );
        if (action === "Copy commit message") {
          try { await vscode.env.clipboard.writeText(commitMessage); }
          catch { vscode.window.showWarningMessage("Clipboard unavailable. Proposed commit message: " + commitMessage); }
        }
      }
    } catch (error) { vscode.window.showErrorMessage("Wooten Link: " + error.message + " Return to Reference Lookup and retry."); }
    finally { receiving = false; }
  }
  async function receiveAutomatically(configure = false) {
    try { root(); } catch { return; }
    // GitHub.dev can redirect to vscode.dev while keeping the same GitHub workspace.
    if (vscode.env.uiKind !== vscode.UIKind.Web || asking) return;
    const preference = context.globalState.get(consentKey);
    if (!configure && preference === false) return;
    if (configure || preference !== true) {
      asking = true;
      try {
        const choice = await vscode.window.showInformationMessage(
          "Allow Wooten Link to check the clipboard when you open or return to this repository? Unrelated clipboard content is ignored; each edit still requires approval.",
          "Enable automatic handoff", "Not now", "Never"
        );
        if (choice === "Never") await context.globalState.update(consentKey, false);
        if (choice !== "Enable automatic handoff") return;
        await context.globalState.update(consentKey, true);
      } finally {
        asking = false;
      }
    }
    await apply(true);
  }
  function whenFocused(callback) {
    if (vscode.window.state.focused) { void callback(); return; }
    const listener = vscode.window.onDidChangeWindowState(state => {
      if (state.focused) { listener.dispose(); void callback(); }
    });
    context.subscriptions.push(listener);
  }
  context.subscriptions.push(
    vscode.commands.registerCommand("wootenPatch.enable", () => receiveAutomatically(true)),
    vscode.commands.registerCommand("wootenPatch.receive", () => apply()),
    vscode.window.onDidChangeWindowState(state => {
      if (state.focused && context.globalState.get(consentKey) === true) void receiveAutomatically();
    }),
    vscode.commands.registerCommand("wootenPatch.pair", async () => {
      try {
        root();
        const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
        pending = {path: "/apply-" + nonce, expires: Date.now() + 15 * 60 * 1000};
        const uri = vscode.Uri.parse(vscode.env.uriScheme + "://" + context.extension.id + pending.path);
        const external = await vscode.env.asExternalUri(uri);
        const target = "https://wooten.link/search/#wooten-editor=" + encodeURIComponent(external.toString(true));
        await vscode.env.openExternal(vscode.Uri.parse(target));
      } catch (error) { vscode.window.showErrorMessage(error.message); }
    }),
    vscode.window.registerUriHandler({async handleUri(uri) {
      if (!pending || pending.path !== uri.path || pending.expires < Date.now()) return;
      pending = undefined;
      whenFocused(() => apply());
    }})
  );
  whenFocused(() => receiveAutomatically());
}
module.exports = {activate};
