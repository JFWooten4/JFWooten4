const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { SOURCE_URL, PACK_IDS, CACHE_FILE, selectCatalog, renderCatalog, publishCatalog } = require("../../api/_publish-pony-catalog");

const root = path.resolve(__dirname, "../..");
const snapshot = JSON.parse(fs.readFileSync(path.join(root, CACHE_FILE), "utf8"));
const excluded = ["idw-comics", "pony-life", "g5-remaining"];

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pony-catalog-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  fs.mkdirSync(path.dirname(path.join(directory, CACHE_FILE)), { recursive: true });
  fs.writeFileSync(path.join(directory, CACHE_FILE), JSON.stringify(snapshot));
  return directory;
}

function verifyOutputs(directory, catalog) {
  const json = JSON.parse(fs.readFileSync(path.join(directory, "pnm.json"), "utf8"));
  assert.deepEqual(json, catalog);
  const html = fs.readFileSync(path.join(directory, "pnm"), "utf8");
  assert.deepEqual([...html.matchAll(/<li><code>([^<]+)<\/code><\/li>/g)].map(match => match[1]),
    catalog.packs.flatMap(pack => pack.names));
  assert.match(html, /href="\/pnm\.json"/);
  assert.doesNotMatch(html, /<script\b/);
}

test("the committed catalog contains exactly the chosen packs and unique slugs", () => {
  const catalog = selectCatalog(snapshot);
  assert.deepEqual(catalog, snapshot);
  assert.deepEqual(catalog.packs.map(pack => pack.id), PACK_IDS);
  for (const id of excluded) assert.ok(!PACK_IDS.includes(id));
  const names = catalog.packs.flatMap(pack => pack.names);
  assert.equal(names.length, new Set(names).size);
  assert.ok(names.length > 1000);
  assert.ok(names.includes("frazzle-rock"));
  const pets = catalog.packs.find(pack => pack.id === "g4-pets");
  assert.ok(pets.names.includes("owloysius"));
  assert.ok(!names.includes("owlowiscious"));
});

test("refresh filters out excluded and unapproved new packs", async t => {
  const directory = fixture(t);
  const live = structuredClone(snapshot);
  live.packs[0].names.push("synthetic-test-slug");
  live.packs.push(...[...excluded, "future-pack"].map(id =>
    ({ id, label: id, description: id, names: ["not-for-publication"] })));
  const result = await publishCatalog(directory, {
    fetchCatalog: async url => {
      assert.equal(url, SOURCE_URL);
      return { ok: true, json: async () => live };
    },
  });
  assert.equal(result.refreshed, true);
  assert.ok(result.catalog.packs[0].names.includes("synthetic-test-slug"));
  assert.deepEqual(result.catalog.packs.map(pack => pack.id), PACK_IDS);
  verifyOutputs(directory, result.catalog);
});

test("network errors and malformed upstream data preserve the offline snapshot", async t => {
  const directory = fixture(t);
  for (const fetchCatalog of [
    async () => { throw new Error("offline"); },
    async () => ({ ok: false, status: 503 }),
    async () => ({ ok: true, json: async () => ({ version: 1, packs: [] }) }),
  ]) {
    const warnings = [];
    const result = await publishCatalog(directory, { fetchCatalog, warn: message => warnings.push(message) });
    assert.equal(result.refreshed, false);
    assert.equal(warnings.length, 1);
    verifyOutputs(directory, snapshot);
  }
  const offline = await publishCatalog(directory, {
    offline: true, fetchCatalog: () => assert.fail("offline mode must not fetch"),
  });
  assert.equal(offline.refreshed, false);
  verifyOutputs(directory, snapshot);
});

test("invalid slugs, duplicates, and HTML markup cannot corrupt the page", () => {
  const invalid = structuredClone(snapshot);
  invalid.packs[0].names.push(invalid.packs[1].names[0]);
  assert.throws(() => selectCatalog(invalid), /duplicate pony slug/);
  invalid.packs[0].names.pop();
  invalid.packs[0].names.push("<script>");
  assert.throws(() => selectCatalog(invalid), /Invalid/);
  const safe = structuredClone(snapshot);
  safe.packs[0].label = "<script>alert(1)</script>";
  assert.match(renderCatalog(selectCatalog(safe)), /&lt;script&gt;/);
  assert.doesNotMatch(renderCatalog(selectCatalog(safe)), /<script\b/);
});
