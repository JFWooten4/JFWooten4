const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const {webcrypto} = require("node:crypto");
const {makePatch, validate, proposedCommitMessage} = require("../patch-receiver/patch-core");
test("ordinary patch adds one mapping at the end of its table", () => {
  const p = makePatch('[redirects]\n"old" = "/old"\n', {key:"New",href:"/new",comment:"example"});
  assert.equal(p.patch, 'diff --git a/redirects/main.toml b/redirects/main.toml\n--- a/redirects/main.toml\n+++ b/redirects/main.toml\n@@ -1,2 +1,3 @@\n [redirects]\n "old" = "/old"\n+"new" = "/new" # example\n');
});
test("legal prefixes insert into the right table", () => {
  const source = '[redirects."_"]\n"0" = "/old"\n\n[redirects."+"]\n"0" = "/old"\n';
  assert.match(makePatch(source, {key:"_1",href:"/new"}).patch, /\+"1" = "\/new"\n \n \[redirects\."\+"\]/);
  assert.equal(makePatch(source, {key:"+1",href:"/new"}).heading, '[redirects."+"]');
});
test("reject duplicate, unsafe, and ambiguous inputs", () => {
  assert.throws(() => makePatch('[redirects]\n"old" = "/old"\n', {key:"OLD",href:"/new"}));
  assert.throws(() => makePatch('[redirects]\n[redirects]\n', {key:"new",href:"/new"}));
  for (const href of ["//evil.test","/%2fexample.com","javascript:alert(1)","https://u:p@example.com","/bad\n"]) assert.throws(() => validate({key:"new",href}));
  assert.throws(() => validate({key:"new",href:"/x",comment:"bad\nline"}));
});
test("website and receiver use the same generator", () => {
  const site = fs.readFileSync("api/_search-editor.js","utf8"), core = fs.readFileSync(".github/patch-receiver/patch-core.js","utf8");
  assert.ok(site.startsWith(core));
  const receiver = fs.readFileSync(".github/patch-receiver/extension.js", "utf8");
  assert.ok(receiver.startsWith(core.slice(0, core.indexOf("if (typeof module"))));
});

test("redirect form has one automatic handoff action and no manual patch import", () => {
  const page = fs.readFileSync("static/search.html", "utf8");
  const form = page.match(/<form id="redirect-form">([\s\S]*?)<\/form>/)[1];
  assert.equal((form.match(/<button\b/g) || []).length, 1);
  assert.match(form, /id="redirect-open" type="submit"/);
  assert.doesNotMatch(form, /redirect-prepare|redirect-patch/);
  const manifest = JSON.parse(fs.readFileSync(".github/patch-receiver/package.json", "utf8"));
  assert.ok(manifest.activationEvents.includes("onStartupFinished"));
  assert.ok(!manifest.contributes.commands.some(command => command.command === "wootenPatch.apply"));
});

test("proposed commit message describes the normalized mapping and registry", () => {
  assert.equal(proposedCommitMessage({key:"New", href:"https://example.com", comment:"Documentation"}),
    "🔧 Add redirect /new\n\nMap /new to https://example.com in redirects/main.toml.\n\nReference: Documentation");
  assert.equal(proposedCommitMessage({key:"_9", href:"/example"}),
    "🔧 Add redirect /_9\n\nMap /_9 to /example in redirects/law.toml.");
  assert.throws(() => proposedCommitMessage({key:"bad\nkey", href:"/example"}));
});

test("the redirected web editor receives, saves, retries, and deduplicates handoffs", async () => {
  const source = '[redirects]\n"old" = "/old"\n';
  const base = {scheme: "vscode-vfs", authority: "github", path: "/JFWooten4/JFWooten4"};
  const workspaceState = new Map();
  const globalState = new Map([["automaticRedirectHandoff", true]]);
  const commands = new Map(), focusListeners = [], saved = [], errors = [];
  let clipboard, insertion;
  let opened;
  const elements = new Map();
  const handlers = new Map();
  const browser = {URLSearchParams, URL, TextEncoder, crypto: webcrypto};
  vm.runInNewContext(fs.readFileSync("api/_search-editor.js", "utf8"), {
    ...browser,
    document: {
      getElementById(id) {
        if (!elements.has(id)) {
          elements.set(id, {
            value: "", showModal() {}, checkValidity: () => true, reportValidity: () => true,
            setCustomValidity() {}, addEventListener(type, handler) { handlers.set(id + ":" + type, handler); }
          });
        }
        return elements.get(id);
      }
    },
    location: {hash: "", assign(url) { opened = url; }},
    navigator: {clipboard: {async writeText(value) { clipboard = value; }}},
    async fetch() { return {ok: true, text: async () => source}; }
  });
  async function send(key) {
    elements.get("redirect-key").value = key;
    elements.get("redirect-href").value = "/new";
    await handlers.get("redirect-form:submit")({preventDefault() {}});
    assert.equal(opened, "https://github.dev/JFWooten4/JFWooten4/blob/main/redirects/main.toml");
    assert.equal(JSON.parse(clipboard).input.key, key);
  }
  handlers.get("new-redirect:click")();
  const deadline = Date.now() + 1000;
  while (elements.get("redirect-editor-status").textContent.startsWith("Reading") && Date.now() < deadline) {
    await new Promise(resolve => setImmediate(resolve));
  }
  let readFails = false, editFails = false;
  const document = {
    uri: "registry", version: 1, lineCount: 3, isDirty: false, getText: () => source,
    async save() { saved.push(insertion); return true; }
  };
  const vscode = {
    UIKind: {Web: 2},
    env: {
      uiKind: 2, appHost: "vscode.dev",
      clipboard: {
        async readText() {
          if (readFails) throw Error("Clipboard unavailable");
          return clipboard;
        },
        async writeText(value) { clipboard = value; }
      }
    },
    workspace: {
      workspaceFolders: [{uri: base}],
      async openTextDocument(uri) {
        assert.equal(uri, "/JFWooten4/JFWooten4/redirects/main.toml");
        return document;
      },
      async applyEdit() { return !editFails; }
    },
    Uri: {joinPath: (root, path) => root.path + "/" + path},
    Position: class { constructor(line, column) { Object.assign(this, {line, column}); } },
    Range: class {},
    WorkspaceEdit: class {
      insert(uri, position, text) { insertion = {line: position.line, text}; }
    },
    window: {
      state: {focused: true},
      onDidChangeWindowState(listener) { focusListeners.push(listener); },
      registerUriHandler() {},
      async showWarningMessage() { return "Apply patch"; },
      async showTextDocument() {},
      async showInformationMessage() {},
      showErrorMessage(error) { errors.push(error); }
    },
    commands: {
      registerCommand(name, callback) { commands.set(name, callback); },
      async executeCommand() {}
    },
    extensions: {getExtension() {}}
  };
  const module = {exports: {}};
  vm.runInNewContext(fs.readFileSync(".github/patch-receiver/extension.js", "utf8"), {
    module, require: () => vscode, crypto: webcrypto, TextEncoder, URL
  });
  const nextTurn = () => new Promise(resolve => setImmediate(resolve));
  const waitForSave = async count => {
    const deadline = Date.now() + 1000;
    while (saved.length < count && !errors.length && Date.now() < deadline) await nextTurn();
    assert.equal(saved.length, count, errors.join("\n"));
    await nextTurn();
  };
  await send("startup");
  module.exports.activate({
    subscriptions: [], workspaceState: {get: key => workspaceState.get(key), update: (key, value) => workspaceState.set(key, value)},
    globalState
  });
  await waitForSave(1);
  assert.deepEqual(saved[0], {line: 2, text: '"startup" = "/new"\n'});

  await send("refocused");
  const delivered = clipboard;
  focusListeners[0]({focused: true});
  await waitForSave(2);
  clipboard = delivered;
  await commands.get("wootenPatch.receive")();
  assert.equal(saved.length, 2);

  await send("retry");
  readFails = true;
  await commands.get("wootenPatch.receive")();
  assert.match(errors.pop(), /Clipboard unavailable/);
  readFails = false;
  editFails = true;
  await commands.get("wootenPatch.receive")();
  assert.match(errors.pop(), /Editor rejected the patch/);
  editFails = false;
  await commands.get("wootenPatch.receive")();
  assert.deepEqual(saved[2], {line: 2, text: '"retry" = "/new"\n'});
  assert.deepEqual(errors, []);
});
