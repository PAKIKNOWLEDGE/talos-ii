// web_search tool with a Tavily -> DeepSeek chain.
// Keyless sources are deliberately not in the default chain (opt-in only).
import { Type } from "typebox";
import { runChain } from "./sources.js";

type Pi = {
  registerTool: (tool: Record<string, unknown>) => void;
};

export function createWebSearchExtension() {
  return function webSearchExtension(pi: Pi) {
    pi.registerTool({
      name: "web_search",
      label: "web_search",
      description: "Search the web. Tavily first, DeepSeek as fallback.",
      parameters: Type.Object({
        query: Type.String({ description: "Search query." }),
        limit: Type.Optional(Type.Number({ description: "Max results (default 10)." })),
        recency: Type.Optional(Type.Union([
          Type.Literal("day"),
          Type.Literal("week"),
          Type.Literal("month"),
          Type.Literal("year"),
        ], { description: "Recency filter." })),
      }),
      async execute(_id: string, args: any, signal?: AbortSignal) {
        const query = String(args?.query ?? "");
        if (!query.trim()) {
          return { content: [{ type: "text", text: "Error: query is required." }], details: { failures: [] } };
        }
        const limit = typeof args?.limit === "number" ? args.limit : undefined;
        const recency = ["day", "week", "month", "year"].includes(String(args?.recency)) ? args.recency : undefined;
        const { results, failures } = await runChain({ query, limit, recency }, undefined, signal);
        if (results.length === 0) {
          const detail = failures.map((f) => `${f.source}: ${f.error}`).join("; ") || "no results";
          return { content: [{ type: "text", text: `Error: web search failed (${detail})` }], details: { failures } };
        }
        const lines = results.slice(0, limit ?? 10).map((r, i) => {
          const head = `[${i + 1}] ${r.title ?? r.url ?? ""}`.trim();
          const url = r.url ? `    ${r.url}` : "";
          const snip = r.snippet ? `    ${String(r.snippet).slice(0, 240)}` : "";
          return [head, url, snip].filter(Boolean).join("\n");
        });
        return { content: [{ type: "text", text: lines.join("\n\n") }], details: { failures, count: results.length } };
      },
    });
  };
}

export const webSearchExtension = createWebSearchExtension();
export default webSearchExtension;
