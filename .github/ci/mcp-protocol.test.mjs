import assert from "node:assert/strict";
import test from "node:test";
import endpoint from "../../api/mcp.mjs";

const url = "https://wooten.link/mcp";
const headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
async function rpc(method, params = {}, id = 1, extraHeaders = {}) {
  const body = { jsonrpc: "2.0", method, params };
  if (id !== null) body.id = id;
  const response = await endpoint.fetch(new Request(url, {
    method: "POST", headers: { ...headers, ...extraHeaders }, body: JSON.stringify(body),
  }));
  if (id === null) {
    assert.equal(response.status, 202);
    return null;
  }
  assert.equal(response.status, 200);
  const text = await response.text();
  const messages = response.headers.get("content-type")?.includes("text/event-stream")
    ? text.split("\n").filter(line => line.startsWith("data:")).map(line => JSON.parse(line.slice(5)))
    : [JSON.parse(text)];
  const reply = messages.find(message => message.id === id);
  assert.ok(reply, text);
  assert.equal(reply.error, undefined, text);
  return reply.result;
}

test("MCP discovery and tool calls work via stateless Streamable HTTP", async () => {
  const init = await rpc("initialize", {
    protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "site-ci", version: "1.0.0" },
  });
  assert.ok(init.capabilities.tools);
  const protocol = { "MCP-Protocol-Version": init.protocolVersion };
  await rpc("notifications/initialized", {}, null, protocol);
  const list = await rpc("tools/list", {}, 2, protocol);
  assert.deepEqual(list.tools.map(tool => tool.name).sort(),
    ["get_pony_catalog", "get_site_document", "random_pony_name", "resolve_shortlink", "search_site"].sort());
  const result = await rpc("tools/call", { name: "random_pony_name", arguments: {} }, 3, protocol);
  assert.ok(!result.isError);
  assert.match(JSON.parse(result.content[0].text).name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
});

test("unrelated browser origins are denied", async () => {
  const response = await endpoint.fetch(new Request(url, { headers: { Origin: "https://example.com" } }));
  assert.equal(response.status, 403);
});
