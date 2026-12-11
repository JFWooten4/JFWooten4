const assert = require("node:assert/strict");
const test = require("node:test");
const tools = require("../../api/_mcp-tools");
const entries = [
  { key: "paper", href: "https://wooten.link/paper.pdf", comment: "Research paper" },
  { key: "external", href: "https://example.com/", comment: "Research reference" },
  { key: "text", href: "https://wooten.link/static/readme.txt", comment: "Public text" },
];

test("catalog candidates are canonical, and exclusions are honored", () => {
  const { catalog } = tools.readCatalog();
  const pack = catalog.packs[0];
  const expected = pack.names.at(-1);
  assert.equal(tools.randomPonyName({ pack: pack.id, exclude: pack.names.slice(0, -1) }).name, expected);
  assert.throws(() => tools.randomPonyName({ pack: pack.id, exclude: pack.names }), /No eligible/);
  assert.throws(() => tools.randomPonyName({ pack: "unknown" }), /Unknown/);
});

test("shortlinks and search return public entries only", () => {
  assert.equal(tools.resolveShortlink("PAPER", entries).href, entries[0].href);
  assert.equal(tools.resolveShortlink("__proto__", entries).found, false);
  assert.equal(tools.searchSite("research", 1, entries).total, 2);
  assert.equal(tools.searchSite("research", 1, entries).results.length, 1);
});

test("document retrieval never follows external links or fetches PDFs", async () => {
  const forbidden = () => assert.fail("Unexpected fetch");
  assert.equal((await tools.getSiteDocument("external", entries, forbidden)).status, "link-only");
  assert.equal((await tools.getSiteDocument("paper", entries, forbidden)).status, "link-only");
  assert.equal((await tools.getSiteDocument("https://example.com", entries, forbidden)).found, false);
  const result = await tools.getSiteDocument("text", entries, async (url, options) => {
    assert.equal(url, entries[2].href);
    assert.equal(options.redirect, "manual");
    return new Response("x".repeat(33000), { headers: { "Content-Type": "text/plain" } });
  });
  assert.equal(result.content.length, 32000);
  assert.equal(result.truncated, true);
});
