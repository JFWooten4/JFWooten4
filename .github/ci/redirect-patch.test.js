const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {makePatch, validate, proposedCommitMessage} = require("../../patch-receiver/patch-core");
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
  const site = fs.readFileSync("static/search-editor.js","utf8"), core = fs.readFileSync("patch-receiver/patch-core.js","utf8");
  assert.ok(site.startsWith(core));
  const receiver = fs.readFileSync("patch-receiver/extension.js", "utf8");
  assert.ok(receiver.startsWith(core.slice(0, core.indexOf("if (typeof module"))));
});

test("redirect form has one automatic handoff action and no manual patch import", () => {
  const page = fs.readFileSync("static/search.html", "utf8");
  const form = page.match(/<form id="redirect-form">([\s\S]*?)<\/form>/)[1];
  assert.equal((form.match(/<button\b/g) || []).length, 1);
  assert.match(form, /id="redirect-open" type="submit"/);
  assert.doesNotMatch(form, /redirect-prepare|redirect-patch/);
  const manifest = JSON.parse(fs.readFileSync("patch-receiver/package.json", "utf8"));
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
