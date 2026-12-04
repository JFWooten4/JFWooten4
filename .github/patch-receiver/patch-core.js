"use strict";

const repository = "JFWooten4/JFWooten4";
const reserved = new Set(["search", "search-index.json", "search-editor.js", "api", "codex", "friends", "assets", "scripts", "404", "404.html", "index", "index.html", "favicon.ico", "robots.txt", "sitemap.xml", "feed.xml", "legal", "static", "redirects"]);
function validate(input) {
  const key = String(input.key || "").toLowerCase(), href = input.href, comment = input.comment || "";
  if (!/^(?:[a-z0-9]|[_+][a-z0-9])[a-z0-9._-]{0,79}$/.test(key) || reserved.has(key)) throw Error("Invalid or reserved shortlink key.");
  if (typeof href !== "string" || href.length > 2048 || /[\s\\<>\u0000-\u001f\u007f]/u.test(href) || /%(?![a-f0-9]{2})/i.test(href)) throw Error("Invalid destination.");
  if (!/^https?:\/\//i.test(href) && !(href.startsWith("/") && !href.startsWith("//") && !/^\/%(?:2f|5c)/i.test(href))) throw Error("Use an HTTP(S) URL or root-relative path.");
  const url = new URL(href, "https://wooten.link");
  if (url.username || url.password || !["https:", "http:"].includes(url.protocol)) throw Error("Invalid destination.");
  if (typeof comment !== "string" || comment.length > 240 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(comment)) throw Error("Invalid comment.");
  const prefix = /^[+_]/.test(key) ? key[0] : "";
  return {key, href, comment, path: prefix ? "redirects/law.toml" : "redirects/main.toml", heading: prefix ? "[redirects." + JSON.stringify(prefix) + "]" : "[redirects]", mapping: JSON.stringify(key.slice(prefix.length)) + " = " + JSON.stringify(href) + (comment ? " # " + comment : "")};
}
function proposedCommitMessage(input) {
  const entry = validate(input);
  return "🔧 Add redirect /" + entry.key + "\n\nMap /" + entry.key + " to " + entry.href + " in " + entry.path + "." +
    (entry.comment ? "\n\nReference: " + entry.comment : "");
}
function makePatch(source, input) {
  const entry = validate(input);
  if (typeof source !== "string" || !source.endsWith("\n") || source.includes("\r")) throw Error("Unsupported registry format.");
  const lines = source.slice(0, -1).split("\n");
  const headings = lines.flatMap((line, index) => line.trim() === entry.heading ? [index] : []);
  if (headings.length !== 1) throw Error("Redirect table is missing or ambiguous.");
  let end = headings[0] + 1;
  while (end < lines.length && !/^\s*\[/.test(lines[end])) {
    const match = lines[end].match(/^\s*("(?:\\.|[^"\\])*")\s*=/);
    if (match && JSON.parse(match[1]).toLowerCase() === entry.key.replace(/^[+_]/, "")) throw Error("Shortlink already exists.");
    end++;
  }
  while (end > headings[0] + 1 && !lines[end - 1].trim()) end--;
  const start = Math.max(headings[0], end - 3), stop = Math.min(lines.length, end + 3);
  const before = lines.slice(start, end), after = lines.slice(end, stop);
  const path = entry.path;
  return { ...entry, patch: ["diff --git a/" + path + " b/" + path, "--- a/" + path, "+++ b/" + path, "@@ -" + (start + 1) + "," + (stop - start) + " +" + (start + 1) + "," + (stop - start + 1) + " @@", ...before.map(x => " " + x), "+" + entry.mapping, ...after.map(x => " " + x), ""].join("\n") };
}
if (typeof module !== "undefined" && module.exports) module.exports = {repository, validate, makePatch, proposedCommitMessage};
