import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import tools from "./_mcp-tools.js";

const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: true };
const textResult = value => ({ content: [{ type: "text", text: JSON.stringify(value) }] });
const key = z.string().trim().min(1).max(200);

function register(server, name, description, inputSchema, run) {
  server.registerTool(name, { description, inputSchema, annotations }, async args => {
    try { return textResult(await run(args)); }
    catch (error) {
      console.error(name, error.message);
      return { ...textResult({ error: "Unable to complete the public-data request." }), isError: true };
    }
  });
}

const handler = createMcpHandler(server => {
  register(server, "get_pony_catalog", "Read canonical pony-name packs from the deployed catalog. Reports snapshot fallback explicitly.",
    z.object({}), () => tools.readCatalog());
  register(server, "random_pony_name", "Choose a random canonical branch-name candidate, excluding provided slugs. Verify repository availability separately.",
    z.object({ exclude: z.array(z.string().max(100)).max(10000).optional(), pack: key.optional() }),
    args => tools.randomPonyName(args));
  register(server, "resolve_shortlink", "Resolve an exact public Wooten Link shortlink key without visiting its destination.",
    z.object({ key }), args => tools.resolveShortlink(args.key));
  register(server, "search_site", "Search the published shortlink index by key, destination, or comment.",
    z.object({ query: key, limit: z.number().int().min(1).max(100).default(20) }),
    args => tools.searchSite(args.query, args.limit));
  register(server, "get_site_document", "Read a registered same-origin public text document by shortlink key; returns links for PDFs, external destinations, and other unsupported content.",
    z.object({ key }), args => tools.getSiteDocument(args.key));
}, { serverInfo: { name: "wooten-link", version: "1.0.0" } });

export default {
  async fetch(request) {
    // Server-to-server clients normally omit Origin. Reject unrelated browser origins.
    const origin = request.headers.get("origin");
    if (origin && origin !== "https://wooten.link" && origin !== new URL(request.url).origin) {
      return new Response("Forbidden origin", { status: 403 });
    }
    return handler(request);
  },
};
