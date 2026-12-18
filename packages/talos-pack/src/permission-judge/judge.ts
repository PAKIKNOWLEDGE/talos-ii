// Minimal LLM judge seam for Talos II.
// This module knows nothing about pi; it just asks a model for allow/ask/deny.
// The pi adapter (extension.ts) wires it to ctx.modelRegistry.complete.

export type JudgeDecision = "allow" | "ask" | "deny";
export interface JudgeVerdict {
  decision: JudgeDecision;
  reason: string;
}

export interface JudgeRequest {
  tool: string;
  command?: string;
  path?: string;
  reason?: string;
  /**
   * Conversation/intent context. If absent, the caller passes recent tool
   * history; rules never depend on judge context, only routing does.
   */
  context: string;
}

export const FAIL_CLOSE: JudgeVerdict = { decision: "ask", reason: "Judge unavailable; ask." };

export function parseJudgeVerdict(raw: unknown): JudgeVerdict {
  const text = typeof raw === "string" ? raw : JSON.stringify(raw ?? "");
  try {
    const parsed = JSON.parse(text) as { decision?: string; reason?: string };
    if (parsed.decision === "allow") {
      return { decision: "allow", reason: parsed.reason ?? "Judge allowed." };
    }
    if (parsed.decision === "ask" || parsed.decision === "deny" || parsed.decision === "block") {
      // Judge deny/block map to ask at this layer; the reducer turns a
      // user deny into a session rule (see rules.ts / extension.ts).
      return { decision: "ask", reason: parsed.reason ?? "Judge asked." };
    }
  } catch {
    // fall through
  }
  return FAIL_CLOSE;
}

export function renderJudgePrompt(req: JudgeRequest): string {
  const target = req.command ?? req.path ?? JSON.stringify(req);
  return [
    "You are a permission judge for a coding agent.",
    "Respond with JSON only: {\"decision\": \"allow\"|\"ask\"|\"deny\", \"reason\": \"...\"}",
    `tool: ${req.tool}`,
    `target: ${target}`,
    `rule reason: ${req.reason ?? "none"}`,
    req.context ? `context: ${req.context.slice(0, 4000)}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
