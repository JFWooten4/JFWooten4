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

(() => {
  const byId = id => document.getElementById(id);
  const dialog = byId("redirect-dialog"), form = byId("redirect-form"), open = byId("new-redirect");
  const key = byId("redirect-key"), href = byId("redirect-href"), comment = byId("redirect-comment");
  const preview = byId("redirect-preview"), handoff = byId("redirect-open"), status = byId("redirect-editor-status");
  const commitPreview = byId("redirect-commit-preview");
  let sources, paired, sending = false;
  const message = value => { status.textContent = value; };
  const raw = "https://raw.githubusercontent.com/" + repository + "/refs/heads/main/";
  function update() {
    preview.textContent = "https://wooten.link/" + encodeURIComponent(key.value.toLowerCase());
    key.setCustomValidity(typeof redirects !== "undefined" && Object.hasOwn(redirects, key.value.toLowerCase()) ? "This shortlink already exists." : "");
    let suggestion = "";
    try { suggestion = proposedCommitMessage({key: key.value, href: href.value, comment: comment.value}); } catch {}
    commitPreview.textContent = suggestion || "Enter a valid key and destination to see the proposed message.";
    handoff.disabled = sending || !sources || !form.checkValidity() || !suggestion;
  }
  function callback(value) {
    try {
      const url = new URL(value);
      if (!["github.dev", "vscode.dev"].includes(url.hostname) || url.protocol !== "https:" || url.port || url.username || url.password || url.pathname !== "/callback" || url.hash || url.searchParams.get("vscode-authority")?.toLowerCase() !== "pony-factor.wooten-patch-receiver" || !/^\/apply-[a-f0-9]{32}$/.test(url.searchParams.get("vscode-path") || "")) return null;
      return url.href;
    } catch { return null; }
  }
  async function load() {
    sources = null; update(); message("Reading the public main-branch redirect registries…");
    try {
      const files = ["redirects/main.toml", "redirects/law.toml"];
      sources = Object.fromEntries(await Promise.all(files.map(async path => {
        const response = await fetch(raw + path, {cache: "no-store", credentials: "omit"});
        if (!response.ok) throw Error("Registry unavailable.");
        const source = await response.text();
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source));
        return [path, {source, hash: Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("")}];
      })));
      message(paired ? "Connected to your editor." : "Install and enable the Wooten Link Patch Receiver in the web editor to receive the edit automatically."); update();
    } catch { message("Cannot read main. Close and reopen to retry."); }
  }
  function show() { if (!dialog.open) dialog.showModal(); void load(); }
  open.addEventListener("click", show);
  byId("redirect-close").addEventListener("click", () => dialog.close());
  form.addEventListener("input", update);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (sending || !sources || !form.reportValidity()) return;
    sending = true; update();
    try {
      const input = {key: key.value, href: href.value, comment: comment.value};
      const entry = validate(input), current = sources[entry.path];
      const result = makePatch(current.source, input);
      const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
      const envelope = JSON.stringify({version: 2, repository, branch: "main", id, expires: Date.now() + 15 * 60 * 1000, input, hash: current.hash, patch: result.patch, commitMessage: proposedCommitMessage(input)});
      if (envelope.length > 24000) throw Error("Redirect handoff is too large.");
      await navigator.clipboard.writeText(envelope);
      message("Redirect copied. Opening GitHub.dev for review. If no review appears, run Wooten Link: Receive Redirect in the editor.");
      location.assign(paired || "https://github.dev/" + repository + "/blob/main/" + entry.path);
    } catch (error) { message("Could not send redirect: " + error.message + " Allow clipboard access and retry."); }
    finally { sending = false; update(); }
  });
  const params = new URLSearchParams(location.hash.slice(1));
  if (params.has("wooten-editor")) {
    paired = callback(params.get("wooten-editor"));
    history.replaceState(null, "", location.pathname + location.search);
    show();
  }
})();
