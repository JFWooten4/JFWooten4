const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const {webcrypto, createHash} = require("node:crypto");
const {execFileSync} = require("node:child_process");
const {mkdtempSync, rmSync} = fs;
const {tmpdir} = require("node:os");
const path = require("node:path");
const {receive} = require("../patch-receiver/receive");
const {makePatch, validate, proposedCommitMessage} = require("../../api/_search-editor");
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
test("redirect form downloads one handoff without an editor installation", () => {
  const page = fs.readFileSync("static/search.html", "utf8");
  const form = page.match(/<form id="redirect-form">([\s\S]*?)<\/form>/)[1];
  assert.equal((form.match(/<button\b/g) || []).length, 1);
  assert.match(form, /Download redirect/);
  assert.doesNotMatch(page, /Install Extension from Location|localhost:5000/);
});

test("proposed commit message describes the normalized mapping and registry", () => {
  assert.equal(proposedCommitMessage({key:"New", href:"https://example.com", comment:"Documentation"}),
    "🔧 Add redirect /new\n\nMap /new to https://example.com in redirects/main.toml.\n\nReference: Documentation");
  assert.equal(proposedCommitMessage({key:"_9", href:"/example"}),
    "🔧 Add redirect /_9\n\nMap /_9 to /example in redirects/law.toml.");
  assert.throws(() => proposedCommitMessage({key:"bad\nkey", href:"/example"}));
});

test("browser downloads a handoff and the native receiver applies only the reviewed patch", async t => {
  const source = '[redirects]\n"old" = "/old"\n';
  const root = mkdtempSync(path.join(tmpdir(), "wooten-patch-"));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const git = (...args) => execFileSync("git", args, {cwd: root, encoding: "utf8"});
  git("init", "-b", "main");
  git("remote", "add", "origin", "https://github.com/JFWooten4/JFWooten4.git");
  fs.mkdirSync(path.join(root, "redirects"));
  const target = path.join(root, "redirects/main.toml");
  fs.writeFileSync(target, source);
  fs.writeFileSync(path.join(root, "redirects/priority.toml"), '[PRIORITY]\n"taken" = "/taken"\n');
  git("add", "redirects");
  git("-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-m", "fixture");

  let downloaded, blob;
  const elements = new Map(), handlers = new Map();
  class DownloadURL extends URL {
    static createObjectURL(value) { blob = value; return "blob:test"; }
    static revokeObjectURL() {}
  }
  vm.runInNewContext(fs.readFileSync("api/_search-editor.js", "utf8"), {
    URL: DownloadURL, Blob, TextEncoder, crypto: webcrypto, setTimeout: callback => callback(),
    document: {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, {
          value: "", showModal() {}, checkValidity: () => true, reportValidity: () => true,
          setCustomValidity() {}, addEventListener(type, handler) { handlers.set(id + ":" + type, handler); }
        });
        return elements.get(id);
      },
      createElement() { return {click() { downloaded = this.download; }, remove() {}}; },
      body: {appendChild() {}}
    },
    async fetch() { return {ok: true, text: async () => source}; }
  });
  handlers.get("new-redirect:click")();
  const deadline = Date.now() + 1000;
  while (elements.get("redirect-editor-status").textContent.startsWith("Reading") && Date.now() < deadline) {
    await new Promise(resolve => setImmediate(resolve));
  }
  elements.get("redirect-key").value = "new";
  elements.get("redirect-href").value = "/new";
  await handlers.get("redirect-form:submit")({preventDefault() {}});
  assert.equal(downloaded, "wooten-redirect.json");
  const handoff = await blob.text();
  const data = JSON.parse(handoff);
  assert.equal(data.hash, createHash("sha256").update(source).digest("hex"));
  assert.equal(data.patch, makePatch(source, data.input).patch);

  assert.throws(() => receive(root, JSON.stringify({...data, patch: data.patch + "x"}), true), /patch does not match/);
  assert.throws(() => receive(root, JSON.stringify({...data, hash: "stale"}), true), /Registry changed/);
  assert.throws(() => receive(root, JSON.stringify({...data, input: {key: "taken", href: "/new"}}), true), /already exists/);
  git("checkout", "-b", "other");
  assert.throws(() => receive(root, handoff, true), /on main/);
  git("checkout", "main");
  fs.appendFileSync(target, "# dirty\n");
  assert.throws(() => receive(root, handoff, true), /existing registry changes/);
  git("restore", "redirects/main.toml");

  assert.equal(receive(root, handoff).patch, data.patch);
  assert.equal(fs.readFileSync(target, "utf8"), source);
  assert.equal(receive(root, handoff, true).commitMessage, proposedCommitMessage(data.input));
  assert.equal(fs.readFileSync(target, "utf8"), source + '"new" = "/new"\n');
  assert.equal(git("diff", "--cached"), "");
  assert.match(git("diff"), /\+"new" = "\/new"/);
  assert.throws(() => receive(root, handoff, true), /existing registry changes/);
});
