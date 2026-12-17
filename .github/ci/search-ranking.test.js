const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync("static/search.html", "utf8");
const functions = source.slice(source.indexOf("    function normalizeTopicText"), source.indexOf("    function initializeSearch"));
const context = vm.createContext({ URL });
vm.runInContext(functions, context);

const fixtures = [
  { key: "a", href: "https://example.org/stellar", searchText: "stellar docs" },
  { key: "stellar", href: "https://example.com/protocol", searchText: "stellar reference" },
  { key: "stellar-docs", href: "https://docs.example.com", searchText: "stellar docs" },
  { key: "+0", href: "https://example.com", searchText: "law" }
];
const search = (query) => Array.from(context.searchEntries(fixtures, query), (item) => item.key);

test("exact key wins over earlier destination and key substring matches", () => {
  assert.deepEqual(search("  STELLAR "), ["stellar", "a", "stellar-docs"]);
});

test("exact destination wins over a URL prefix match", () => {
  assert.deepEqual(search("https://example.com"), ["+0", "stellar"]);
});

test("topic matches, literal special keys, and empty search keep working", () => {
  assert.deepEqual(search("stellar docs"), ["a", "stellar-docs"]);
  assert.deepEqual(search("+0"), ["+0"]);
  assert.deepEqual(search("  "), ["a", "stellar", "stellar-docs", "+0"]);
});
