const fs = require("node:fs");
const path = require("node:path");
const { loadRedirects } = require("./_redirects");
const { normalizePath, resolveRedirect } = require("./_redirect-core");
const { isPdfDestination, pdfPageDestination, navigateToDestination } = require("./_pdf-pages");

function loadRuntimeRedirects(root = path.resolve(__dirname, "..")) {
  const filename = path.join(root, "api", "_redirect-lookup.generated.json");
  try {
    return JSON.parse(fs.readFileSync(filename, "utf8"));
  } catch (error) {
    // An unbuilt local checkout can still run its original development handler.
    // A present but invalid build artifact must not be silently ignored.
    if (error.code !== "ENOENT") throw error;
    return loadRedirects(root);
  }
}

const redirects = loadRuntimeRedirects();
const SEARCH_URL = "https://wooten.link/search";

function renderPdfRedirect(destination) {
  const escaped = destination.replace(/[&"<>]/g, (character) => ({
    "&": "&amp;",
    '"': "&quot;",
    "<": "&lt;",
    ">": "&gt;",
  })[character]);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="dark">
  <meta name="theme-color" content="#0b0b11">
  <meta name="robots" content="noindex, follow">
  <title>Opening PDF</title>
  <style>
    :root{background:#0b0b11;color:#f8faff;font:16px/1.5 system-ui,sans-serif;color-scheme:dark}
    body{margin:0;min-block-size:100vh;display:grid;place-items:center}
    main{padding:1.25rem;text-align:center}
    svg{display:block;width:min(20rem,78vw);height:auto;margin:0 auto 1rem}
    h1{margin:0 0 .375rem;font-size:1.625rem;line-height:1.2;letter-spacing:-.035em}
    a{color:#a6dfff;text-underline-offset:.2em}
    a:focus-visible{outline:2px solid #f8faff;outline-offset:4px}
    @media(prefers-reduced-motion:no-preference){
      .dash{animation:lift .38s ease-out both}
      @keyframes lift{from{transform:translate(-6px,3px)}to{transform:translate(0)}}
    }
  </style>
  <noscript><meta http-equiv="refresh" content="0;url=${escaped}"></noscript>
</head>
<body>
  <main>
    <svg class="dash" viewBox="0 0 280 132" width="280" height="132" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="rainbow" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop stop-color="#a385ff"/><stop offset=".18" stop-color="#64a9ff"/>
          <stop offset=".35" stop-color="#6ceeaa"/><stop offset=".55" stop-color="#ffe46d"/>
          <stop offset=".76" stop-color="#ffac58"/><stop offset="1" stop-color="#ff6279"/>
        </linearGradient>
      </defs>
      <path d="M20 111 98 79M49 118l60-23M15 88l72-25" fill="none" stroke="url(#rainbow)" stroke-width="3" stroke-linecap="round" opacity=".72"/>
      <path d="m235 25 3 7 7 3-7 3-3 7-3-7-7-3 7-3zM67 36l2 4 5 2-5 2-2 4-2-4-5-2 5-2z" fill="#f6de8c"/>
      <circle cx="254" cy="60" r="2" fill="#9adeff"/><circle cx="89" cy="25" r="2" fill="#ff92ad"/>
      <g stroke="#32204d" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <path fill="url(#rainbow)" d="M121 66C96 61 86 85 51 79c7 8 22 11 36 8-10 7-21 9-32 8 14 11 35 6 46-4 9-8 17-13 27-12z"/>
        <path fill="#67baff" d="M193 77c15-1 20-6 30-7 4 1 5 6 2 9l-17 11-20-2M126 77l-23 13-5 10 8 3 30-14"/>
        <path fill="#93dbff" d="M108 73c9-13 26-19 42-15l12-14c0-6 2-12 6-16l4-12c5 2 9 7 11 12 13-1 24 5 28 15l13 4c4 3 4 9-1 12l-17 6-12-2-12 15 16 5 14-1c7 0 8 8 1 11l-24 4-23-7c-10 8-26 13-41 8l-15 13-17 1c-5-2-4-7 0-10l13-8 3-11c-5-3-6-7-1-10z"/>
        <path fill="url(#rainbow)" d="M199 33c-9-9-26-7-36 1l-1-8c-11 7-14 17-12 26l-8 10 20-7-3 8c11-9 18-19 30-21l-4-4c8 1 16 3 21 7-1-5-3-9-7-12z"/>
        <path fill="#b4eaff" d="M153 78c-13-1-25-9-31-19-5-8-7-15-14-20 10-1 20 3 26 10-3-5-5-11-9-14 12 1 24 11 29 23 0-6-2-10-4-15 12 8 20 22 15 30-2 4-6 6-12 5z"/>
        <path d="M137 58c4 6 9 10 15 12M216 56l4-1" fill="none"/>
        <path fill="#fff" d="M188 52c2-8 10-12 16-7 4 4 2 12-3 14-6 3-14-1-13-7z"/>
        <ellipse cx="200" cy="51" rx="4" ry="6" fill="#ae347d" stroke="none"/>
        <circle cx="201" cy="49" r="1.6" fill="#fff" stroke="none"/>
      </g>
      <path fill="#fff" d="M122 85c-1-3 2-5 5-4 1-3 6-3 8 0 4-1 5 4 1 5h-12z"/>
      <path fill="#ff6884" d="m130 86-3 5h3l-3 5 8-7h-3l2-3z"/>
    </svg>
    <h1>Opening PDF</h1>
    <a id="destination" href="${escaped}">Open PDF manually</a>
  </main>
  <script>
    ${isPdfDestination.toString()}
    ${pdfPageDestination.toString()}
    ${navigateToDestination.toString()}
    const destination = document.getElementById("destination").getAttribute("href");
    navigateToDestination(destination, window.location);
  </script>
</body>
</html>`;
}

function handler(request, response) {
  const destination = resolveRedirect(redirects, request.query.path, SEARCH_URL);

  response.setHeader("Cache-Control", "no-store");
  // Fragments never reach the server; let HTML navigations translate PDF pages.
  if (isPdfDestination(destination)) {
    response.setHeader("Vary", "Accept");
    if (request.method === "GET" && /(?:^|,)\s*text\/html(?:\s*;|\s*,|\s*$)/i.test(request.headers?.accept || "")) {
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      return response.status(200).send(renderPdfRedirect(destination));
    }
  }

  return response.redirect(307, destination);
}

module.exports = handler;
module.exports.normalizePath = normalizePath;
module.exports.loadRuntimeRedirects = loadRuntimeRedirects;
