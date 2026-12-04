"use strict";

const {createServer} = require("node:http");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");

const resources = new Map([
  ["/package.json", {file: "package.json", type: "application/json"}],
  ["/extension.js", {file: "extension.js", type: "text/javascript"}]
]);

createServer((request, response) => {
  // The web editor and its extension worker fetch these public files from separate origins.
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  response.setHeader("Access-Control-Allow-Private-Network", "true");
  response.setHeader("Cache-Control", "no-store");
  if (request.method === "OPTIONS") {
    response.writeHead(204, {"Access-Control-Allow-Methods": "GET, OPTIONS"}).end();
    return;
  }
  const resource = resources.get(request.url);
  if (request.method !== "GET" || !resource) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, {"Content-Type": resource.type}).end(readFileSync(join(__dirname, resource.file)));
}).listen(5000, "127.0.0.1", () => {
  console.log("Wooten Link Patch Receiver is available at http://localhost:5000");
});
