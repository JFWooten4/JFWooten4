const fs = require("node:fs");
const path = require("node:path");
const { randomInt } = require("node:crypto");
const { selectCatalog } = require("./_publish-pony-catalog");
const { loadRedirectEntries } = require("./_redirects");

const SITE = "https://wooten.link";
const root = path.resolve(__dirname, "..");

function readCatalog(directory = root) {
  const published = path.join(directory, "pnm.json");
  const hasPublished = fs.existsSync(published);
  const file = hasPublished ? published : path.join(directory, "api/_pony-catalog-snapshot.json");
  return {
    catalog: selectCatalog(JSON.parse(fs.readFileSync(file, "utf8"))),
    source: hasPublished ? "published" : "committed-snapshot",
    url: SITE + "/pnm.json",
  };
}

function randomPonyName({ exclude = [], pack } = {}, directory = root) {
  const { catalog, source, url } = readCatalog(directory);
  const excluded = new Set(exclude);
  const packs = catalog.packs.filter(item => !pack || item.id === pack);
  if (!packs.length) throw new Error("Unknown pony name pack");
  const candidates = packs.flatMap(item => item.names.filter(name => !excluded.has(name))
    .map(name => ({ name, pack: item.id })));
  if (!candidates.length) throw new Error("No eligible pony names remain");
  return { ...candidates[randomInt(candidates.length)], source, url,
    note: "Check the target repository's branches before using this candidate." };
}

function publicEntries(directory = root) {
  return loadRedirectEntries(directory).map(({ key, href, comment }) => ({ key, href, comment }));
}

function resolveShortlink(key, entries = publicEntries()) {
  const normalized = key.trim().toLowerCase();
  const entry = entries.find(item => item.key === normalized);
  return entry ? { found: true, ...entry, url: SITE + "/" + encodeURIComponent(entry.key) }
    : { found: false, key: normalized };
}

function searchSite(query, limit = 20, entries = publicEntries()) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return { results: [], total: 0 };
  const matches = entries.filter(entry => {
    const haystack = [entry.key, entry.href, entry.comment].join(" ").toLowerCase();
    return terms.every(term => haystack.includes(term));
  });
  return { total: matches.length, results: matches.slice(0, limit) };
}

async function getSiteDocument(key, entries = publicEntries(), fetchDocument = globalThis.fetch) {
  const fixed = new Map([["pnm", "/pnm"], ["pnm.json", "/pnm.json"],
    ["search-index.json", "/search-index.json"]]);
  const normalized = key.trim().toLowerCase();
  const entry = fixed.has(normalized)
    ? { found: true, key: normalized, href: SITE + fixed.get(normalized) }
    : resolveShortlink(key, entries);
  if (!entry.found) return entry;
  let url;
  try { url = new URL(entry.href, SITE); } catch { return { ...entry, status: "link-only" }; }
  // Never fetch third-party destinations or arbitrary caller-supplied URLs.
  // PDFs and other binary documents remain links, not unbounded tool payloads.
  if (url.origin !== SITE || url.username || url.password ||
      /\.(?:pdf|zip|png|jpe?g|gif|webp|mp[34])$/i.test(url.pathname) ||
      !/^\/[a-z0-9][a-z0-9._/-]*$/i.test(url.pathname) ||
      /^\/(?:api|mcp)(?:\/|$)/i.test(url.pathname) || url.search) {
    return { ...entry, url: url.href, status: "link-only" };
  }
  url.hash = "";
  const response = await fetchDocument(url.href, {
    redirect: "manual", signal: AbortSignal.timeout(5000),
    headers: { Accept: "text/html, text/plain, application/json" },
  });
  const type = (response.headers.get("content-type") || "").split(";")[0].toLowerCase();
  if (!response.ok || !["text/html", "text/plain", "application/json", "text/markdown"].includes(type) || !response.body) {
    await response.body?.cancel();
    return { ...entry, url: url.href, status: "link-only", httpStatus: response.status };
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const maximum = 32000;
  let bytes = 0;
  let content = "";
  let truncated = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const remaining = maximum - bytes;
      content += decoder.decode(value.subarray(0, remaining), { stream: true });
      bytes += Math.min(value.length, remaining);
      if (value.length > remaining) { truncated = true; await reader.cancel(); break; }
    }
    content += decoder.decode();
  } finally { reader.releaseLock(); }
  return { ...entry, url: url.href, contentType: type, content, truncated, status: "retrieved" };
}

module.exports = { readCatalog, randomPonyName, publicEntries, resolveShortlink, searchSite, getSiteDocument };
