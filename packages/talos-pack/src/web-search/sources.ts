// Search source adapters: Tavily (primary) + DeepSeek (Search/Fetch).
// The keyless chain is intentionally NOT included by default; it is opt-in
// (privacy / ToS). Providers return a normalized list of results.

export interface SearchResult {
  title?: string;
  url?: string;
  snippet?: string;
  content?: string;
  score?: number;
  published?: string;
}

export interface SearchParams {
  query: string;
  limit?: number;
  recency?: "day" | "week" | "month" | "year";
}

export interface SearchAdapter {
  name: string;
  available(): boolean;
  search(params: SearchParams, signal?: AbortSignal): Promise<SearchResult[]>;
}

export class TavilyAdapter implements SearchAdapter {
  readonly name = "tavily";
  private key = process.env.TAVILY_API_KEY ?? "";
  available(): boolean {
    return Boolean(this.key);
  }
  async search(p: SearchParams, signal?: AbortSignal): Promise<SearchResult[]> {
    if (!this.available()) throw new Error("tavily: no API key");
    const body: Record<string, unknown> = { query: p.query, max_results: p.limit ?? 10 };
    if (p.recency) body.time_range = p.recency;
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.key}` },
      body: JSON.stringify(body),
      signal,
    });
    if (!res.ok) throw new Error(`tavily: HTTP ${res.status}`);
    const json = (await res.json()) as { results?: Array<Record<string, unknown>> };
    return (json.results ?? []).map((r) => ({
      title: typeof r.title === "string" ? r.title : undefined,
      url: typeof r.url === "string" ? r.url : undefined,
      snippet: typeof r.content === "string" ? r.content : typeof r.snippet === "string" ? r.snippet : undefined,
      score: typeof r.score === "number" ? r.score : undefined,
    }));
  }
}

export class DeepSeekAdapter implements SearchAdapter {
  readonly name = "deepseek";
  private key = process.env.DEEPSEEK_API_KEY ?? "";
  available(): boolean {
    return Boolean(this.key);
  }
  async search(p: SearchParams, signal?: AbortSignal): Promise<SearchResult[]> {
    if (!this.available()) throw new Error("deepseek: no API key");
    const res = await fetch("https://api.deepseek.com/v1/tools/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.key}` },
      body: JSON.stringify({ query: p.query, count: p.limit ?? 10, need_content: false, ...(p.recency ? {} : {}) }),
      signal,
    });
    if (!res.ok) throw new Error(`deepseek: HTTP ${res.status}`);
    const json = (await res.json()) as { results?: Array<Record<string, unknown>> };
    return (json.results ?? []).map((r) => ({
      title: typeof r.title === "string" ? r.title : undefined,
      url: typeof r.url === "string" ? r.url : undefined,
      snippet: typeof r.snippet === "string" ? r.snippet : typeof r.summary === "string" ? r.summary : undefined,
      score: typeof r.rerank_score === "number" ? r.rerank_score : undefined,
    }));
  }
}

export function defaultChain(): SearchAdapter[] {
  return [new TavilyAdapter(), new DeepSeekAdapter()];
}

export async function runChain(
  params: SearchParams,
  adapters: readonly SearchAdapter[] = defaultChain(),
  signal?: AbortSignal,
): Promise<{ results: SearchResult[]; failures: Array<{ source: string; error: string }> }> {
  const failures: Array<{ source: string; error: string }> = [];
  for (const a of adapters) {
    if (!a.available()) {
      failures.push({ source: a.name, error: "not configured" });
      continue;
    }
    try {
      const results = await a.search(params, signal);
      if (results.length > 0) return { results, failures };
      failures.push({ source: a.name, error: "empty" });
    } catch (e) {
      failures.push({ source: a.name, error: String((e as Error).message ?? e) });
    }
  }
  return { results: [], failures };
}
