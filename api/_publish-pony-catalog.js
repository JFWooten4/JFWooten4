const fs = require("node:fs");
const path = require("node:path");

const SOURCE_URL = "https://raw.githubusercontent.com/pony-factor/sweetiebot-SCM/main/scripts/branch-name-packs.json";
// Freeze the chosen packs; new upstream packs require an explicit decision.
const PACK_IDS = ["g4-mares","g4-stallions","g4-fillies","g4-colts","g4-creatures","g4-pets","g4-caricatures","rainbow-roadtrip","equestria-girls","g5-main","tamers12345","princewhateverer","vylet-pony","lfo","fandom-ocs","mlp-4chan","con-mascots","fallout-equestria"];
const CACHE_FILE = "api/_pony-catalog-snapshot.json";

function selectCatalog(input) {
  if (input?.version !== 1 || !Array.isArray(input.packs)) {
    throw new Error("Unsupported pony catalog");
  }
  const byId = new Map();
  for (const pack of input.packs) {
    if (!pack || typeof pack.id !== "string" || byId.has(pack.id)) {
      throw new Error("Invalid or duplicate pack ID");
    }
    byId.set(pack.id, pack);
  }
  const seen = new Set();
  const packs = PACK_IDS.map(id => {
    const pack = byId.get(id);
    if (!pack || typeof pack.label !== "string" || typeof pack.description !== "string" ||
        !Array.isArray(pack.names) || !pack.names.length) {
      throw new Error("Missing or invalid pony pack: " + id);
    }
    const names = pack.names.map(name => {
      if (typeof name !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || seen.has(name)) {
        throw new Error("Invalid or duplicate pony slug in " + id);
      }
      seen.add(name);
      return name;
    });
    const result = { id, label: pack.label, description: pack.description, names };
    if (pack.displayNames !== undefined) {
      if (!pack.displayNames || typeof pack.displayNames !== "object" || Array.isArray(pack.displayNames)) {
        throw new Error("Invalid display names in " + id);
      }
      for (const [slug, label] of Object.entries(pack.displayNames)) {
        if (!names.includes(slug) || typeof label !== "string") {
          throw new Error("Invalid display name in " + id);
        }
      }
      result.displayNames = pack.displayNames;
    }
    return result;
  });
  return { version: 1, packs };
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function renderCatalog(catalog) {
  const count = catalog.packs.reduce((total, pack) => total + pack.names.length, 0);
  const sections = catalog.packs.map(pack =>
    '<section id="' + escapeHtml(pack.id) + '"><h2>' + escapeHtml(pack.label) +
    ' (' + pack.names.length + ')</h2><ul>' +
    pack.names.map(name => '<li><code>' + escapeHtml(name) + '</code></li>').join("\n") +
    '</ul></section>').join("\n");
  return '<!doctype html>\n<html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta name="robots" content="index, follow">' +
    '<link rel="canonical" href="https://wooten.link/pnm">' +
    '<title>Pony branch names | Wooten Link</title>' +
    '<meta name="description" content="Canonical pony branch-name slugs, grouped by selected name pack.">' +
    '<style>body{font:1rem/1.6 system-ui,sans-serif;max-width:72rem;margin:2rem auto;padding:0 1rem}' +
    'ul{columns:4 12rem;padding-left:1.5rem}li{break-inside:avoid;overflow-wrap:anywhere}a{color:inherit}</style>' +
    '</head><body><main><h1>Pony branch names</h1><p>' + count +
    ' unique canonical slugs. Excludes IDW comics, Pony Life, and G5 remaining.</p>' +
    '<p><a href="/pnm.json">Download JSON catalog</a> · <a href="' + SOURCE_URL +
    '">Upstream catalog</a></p>' + sections + '</main></body></html>\n';
}

async function publishCatalog(root = path.resolve(__dirname, ".."), {
  fetchCatalog = globalThis.fetch, offline = false, warn = console.warn,
} = {}) {
  // Validate the committed fallback even when the live source is available.
  let catalog = selectCatalog(JSON.parse(fs.readFileSync(path.join(root, CACHE_FILE), "utf8")));
  let refreshed = false;
  if (!offline) {
    try {
      const response = await fetchCatalog(SOURCE_URL, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error("HTTP " + response.status);
      catalog = selectCatalog(await response.json());
      refreshed = true;
    } catch (error) {
      warn("Pony catalog refresh failed; using committed snapshot: " + error.message);
    }
  }
  const page = path.join(root, "pnm");
  fs.mkdirSync(page, { recursive: true });
  fs.writeFileSync(path.join(page, "index.html"), renderCatalog(catalog));
  fs.writeFileSync(path.join(root, "pnm.json"), JSON.stringify(catalog) + "\n");
  return { catalog, refreshed };
}

if (require.main === module) {
  publishCatalog(undefined, { offline: process.env.PNM_OFFLINE === "1" }).then(({ catalog, refreshed }) => {
    console.log("Published " + catalog.packs.reduce((n, p) => n + p.names.length, 0) +
      " pony names (" + (refreshed ? "upstream" : "snapshot") + ")");
  }).catch(error => { console.error(error); process.exitCode = 1; });
}

module.exports = { SOURCE_URL, PACK_IDS, CACHE_FILE, selectCatalog, renderCatalog, publishCatalog };
