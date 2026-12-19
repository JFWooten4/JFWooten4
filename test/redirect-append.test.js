const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { planRedirectAppend } = require("../lib/redirect-append");
const { normalizePath } = require("../api/_redirect-core");
const { discoverRedirectFiles, parseRedirects } = require("../api/_redirects");

const main = "redirects/main.toml";
const law = "redirects/law.toml";
const supplemental = "redirects/stellar.toml";
const paths = ["/search/", "/SomeStatic/nested", "/published%2Dalias"];
const source = new Map([
  [main, '# ordinary keys\r\n[redirects]\r\n"old" = "https://example.com/old" # keep\r\n\r\n# tail\r\n'],
  [law, '[redirects."_"]\n"sec" = "https://example.com/sec"\n\n# cases\n[redirects."+"]\n"example" = "https://example.com/case"'],
  [supplemental, '[redirects]\n"existing-stellar" = "https://example.com/stellar"\n']
]);
const request = (key, destination = "https://example.com/a%20b#page=2", comment = "") => ({ key, destination, comment });

test("ordinary redirect writes one line, preserves CRLF, and does not touch snapshot inputs", () => {
  const result = planRedirectAppend(request("Ordinary-New", undefined, "important"), source, paths);
  assert.equal(result.file, main);
  assert.equal(result.key, "ordinary-new");
  assert.equal(result.shortlink, "https://wooten.link/ordinary-new");
  assert.equal(result.content.replace(result.line + "\r\n", ""), source.get(main));
  assert.equal(parseRedirects(result.content)[result.key], result.href);
  assert.equal(source.get(main).includes(result.key), false);
});

test("each legal prefix goes into the existing correct table without shifting other lines", () => {
  const a = planRedirectAppend(request("_NewStatute"), source, paths);
  assert.equal(a.file, law);
  assert.equal(a.content.replace(a.line + "\n", ""), source.get(law));
  assert.ok(a.content.indexOf(a.line) < a.content.indexOf('[redirects."+"]'));
  const b = planRedirectAppend(request("+NewCase"), source, paths);
  assert.equal(b.shortlink, "https://wooten.link/%2Bnewcase");
  assert.equal(normalizePath(new URL(b.shortlink).pathname), "+newcase");
  assert.deepEqual(parseRedirects(b.content), { _sec: "https://example.com/sec", "+example": "https://example.com/case", "+newcase": b.href });
  assert.equal(b.content, source.get(law) + "\n" + b.line);
});

test("duplicates in any registry and static or routing prefixes are rejected", () => {
  for (const key of ["OLD", "existing-stellar", "_SEC", "+Example"]) {
    assert.throws(() => planRedirectAppend(request(key), source, paths), /already exists/);
  }
  for (const key of ["codex", "mcp", "api", "Search", "somestatic", "published-alias"]) {
    assert.throws(() => planRedirectAppend(request(key), source, paths), /public route/);
  }
});

test("validation rejects malformed keys, destination URLs, comments, and missing route inventory", () => {
  for (const key of ["", "a/b", "%2bte", "a%ZZ", "two words", "☆", "x".repeat(65)]) {
    assert.throws(() => planRedirectAppend(request(key), source, paths), /shortlink key/);
  }
  for (const href of ["javascript:void(0)", "ftp://example.com", "//example.com", "/static", "https://user:secret@example.com",
    "https://@example.com", "https:///invalid", "https://example.com/a%QZ", "https://example.com/a\nb", "https://example.com/a\\b"]) {
    assert.throws(() => planRedirectAppend(request("new", href), source, paths), /URL/);
  }
  assert.throws(() => planRedirectAppend(request("new", undefined, "a\nb"), source, paths), /comment/);
  assert.throws(() => planRedirectAppend(request("new"), source, []), /route inventory/);
});

test("a fresh snapshot rejects reuse of an already-added key even if the value is identical", () => {
  const draft = request("concurrency-case");
  const first = planRedirectAppend(draft, source, paths);
  const latest = new Map(source);
  latest.set(first.file, first.content);
  assert.throws(() => planRedirectAppend(draft, latest, paths), /already exists/);
  assert.throws(() => planRedirectAppend({ ...draft, key: "CONCURRENCY-CASE" }, latest, paths), /already exists/);
});

test("all current repository registry files can be loaded and a proposed edit preserves unrelated data", () => {
  const root = path.join(__dirname, "..");
  const registries = new Map(discoverRedirectFiles(root).map((file) => [file, fs.readFileSync(path.join(root, file), "utf8")]));
  const before = parseRedirects(registries.get(main));
  const marker = "fixture-example-redirect-do-not-publish";
  const edit = planRedirectAppend(request(marker), registries, paths);
  const after = parseRedirects(edit.content);
  assert.equal(after[marker], edit.href);
  delete after[marker];
  assert.deepEqual(after, before);
});
