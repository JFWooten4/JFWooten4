const { parseRedirectEntries } = require("../api/_redirects");
const { normalizePath } = require("../api/_redirect-core");

const main = "redirects/main.toml";
const law = "redirects/law.toml";
const entryPattern = /^\s*"(?:\\.|[^"\\])*"\s*=/;
const currentRouteRoots = ["api", "codex", "friends", "mcp", "pnm", "search", ".well-known"];

function requireRegistrySnapshot(registries) {
  if (!(registries instanceof Map) || !registries.has(main) || !registries.has(law)) {
    throw new Error("Both writable registries and the complete read-only registry snapshot are required.");
  }
  const entries = new Map();
  for (const [file, source] of registries) {
    if (!/^redirects\/[A-Za-z0-9-]+\.toml$/.test(file) || typeof source !== "string") {
      throw new Error("Invalid registry snapshot.");
    }
    const parsed = parseRedirectEntries(source);
    if (!parsed.length) throw new Error("Empty registry in snapshot.");
    for (const entry of parsed) {
      if (entries.has(entry.key)) throw new Error("Registry snapshot contains duplicate keys.");
      entries.set(entry.key, { ...entry, file });
    }
  }
  return entries;
}

function shortlinkKey(raw) {
  if (typeof raw !== "string" || !/^[+_]?[A-Za-z0-9](?:[A-Za-z0-9_-]{0,61}[A-Za-z0-9])?$/.test(raw)) {
    throw new Error("Use a shortlink key of up to 64 ASCII letters, numbers, hyphens, or underscores, with an optional legal prefix.");
  }
  return raw.toLowerCase();
}

function destinationUrl(raw) {
  if (typeof raw !== "string" || raw.length > 2048 || !/^https?:\/\/[^/?#]/i.test(raw) ||
      /[\s\u0000-\u001f\u007f\\]/u.test(raw) || /%(?![\da-f]{2})/i.test(raw)) {
    throw new Error("Enter an absolute HTTP or HTTPS URL with valid escaping.");
  }
  let parsed;
  try { parsed = new URL(raw); } catch { throw new Error("Invalid destination URL."); }
  if (!parsed.hostname || parsed.username || parsed.password || /^https?:\/\/[^/?#]*@/i.test(raw)) {
    throw new Error("Destination URLs cannot contain credentials.");
  }
  return raw;
}

function addAtTableEnd(source, header, line) {
  const lines = source.match(/[^\n]*\n|[^\n]+$/g) || [];
  const positions = [];
  let offset = 0;
  for (const text of lines) {
    offset += text.length;
    positions.push(offset);
  }
  const titles = lines.map((text) => text.trim().replace(/\s*#.*$/, ""));
  const table = titles.indexOf(header);
  if (table === -1 || titles.lastIndexOf(header) !== table) throw new Error("The destination registry table is missing or repeated.");
  let last = table;
  for (let i = table + 1; i < lines.length && !titles[i].startsWith("["); i++) {
    if (entryPattern.test(lines[i])) last = i;
  }
  const insertion = positions[last];
  const newline = lines[table].endsWith("\r\n") ? "\r\n" : "\n";
  const before = source.slice(0, insertion);
  const after = source.slice(insertion);
  return before + (before.endsWith("\n") ? "" : newline) + line + (before.endsWith("\n") || after ? newline : "") + after;
}

// Pass every registry and all public route paths from the same Git snapshot.
// This plans an edit only; it never opens a session, authorizes, commits, or pushes.
function planRedirectAppend({ key: rawKey, destination, comment = "" }, registries, publicPaths) {
  if (!Array.isArray(publicPaths) || !publicPaths.length || publicPaths.some(
    (p) => typeof p !== "string" || !p.startsWith("/") || p.startsWith("//")
  )) throw new Error("A public route inventory is required.");
  const entries = requireRegistrySnapshot(registries);
  const key = shortlinkKey(rawKey);
  if (entries.has(key)) throw new Error("This shortlink already exists.");
  if (currentRouteRoots.includes(key) || publicPaths.some((p) => normalizePath(p) === key)) {
    throw new Error("This shortlink conflicts with a public route.");
  }
  const href = destinationUrl(destination);
  if (typeof comment !== "string" || comment.length > 240 || /[\u0000-\u001f\u007f\u2028\u2029]/u.test(comment)) {
    throw new Error("Keep the comment to one line and no more than 240 characters.");
  }
  comment = comment.trim();
  const prefix = /^[+_]/.test(key) ? key[0] : "";
  const file = prefix ? law : main;
  const header = prefix ? `[redirects."${prefix}"]` : "[redirects]";
  const storedKey = key.slice(prefix.length);
  const line = `${JSON.stringify(storedKey)} = ${JSON.stringify(href)}${comment ? " # " + comment : ""}`;
  const content = addAtTableEnd(registries.get(file), header, line);
  const next = new Map(registries);
  next.set(file, content);
  const updated = requireRegistrySnapshot(next);
  const appended = updated.get(key);
  if (updated.size !== entries.size + 1 || appended?.href !== href || appended.file !== file || appended.comment !== comment ||
      [...entries].some(([id, old]) => JSON.stringify(old) !== JSON.stringify(updated.get(id)))) {
    throw new Error("The edit would change something besides the new shortlink.");
  }
  return { file, content, key, href, comment, line, shortlink: "https://wooten.link/" + encodeURIComponent(key) };
}

module.exports = { planRedirectAppend };
