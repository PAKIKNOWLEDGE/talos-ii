// pi adapter for permission-judge.
// Enforcement point is pi's `tool_call` hook. Rules run first; when a rule
// says `ask`, the configured judge decides allow/ask. A user deny writes a
// session rule; the same tool+prefix is then blocked without prompting again.

import { matchCommand, matchPath } from "./rules.js";
import { parseJudgeVerdict, renderJudgePrompt } from "./judge.js";

type Pi = {
  on: (name: "tool_call", cb: (event: any, ctx: any) => Promise<any>) => void;
  registerCommand: (name: string, cmd: { description?: string; handler: (args: string, ctx: any) => Promise<void> }) => void;
};

export class SessionRules {
  private rules: Array<{ tool: string; prefix: string }> = [];
  add(tool: string, prefix: string): void {
    this.rules.push({ tool, prefix });
  }
  matches(tool: string, target: string): boolean {
    return this.rules.some((r) => r.tool === tool && target.startsWith(r.prefix));
  }
  clear(): void {
    this.rules = [];
  }
  list(): Array<{ tool: string; prefix: string }> {
    return [...this.rules];
  }
}

export function createPermissionJudgeExtension(deps?: {
  judge?: (req: { tool: string; command?: string; path?: string; reason: string; context: string }, ctx: any) => Promise<{ decision: "allow" | "ask"; reason: string }>;
  judgeSelector?: (ctx: any) => { provider: string; id: string } | undefined;
  timeoutMs?: number;
}) {
  const sessionRules = new SessionRules();
  const timeoutMs = deps?.timeoutMs ?? 15000;

  async function runJudge(ctx: any, req: { tool: string; command?: string; path?: string; reason: string }): Promise<{ decision: "allow" | "ask"; reason: string }> {
    if (deps?.judge) {
      try {
        const verdict = await Promise.race([
          deps.judge({ ...req, context: "" }, ctx),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), timeoutMs)),
        ]);
        return verdict.decision === "allow" ? verdict : { decision: "ask", reason: verdict.reason };
      } catch {
        return { decision: "ask", reason: "Judge unavailable; ask." };
      }
    }
    const sel = deps?.judgeSelector?.(ctx);
    if (!sel || !ctx.modelRegistry?.find) return { decision: "ask", reason: "Judge unavailable; ask." };
    const model = ctx.modelRegistry.find(sel.provider, sel.id);
    if (!model) return { decision: "ask", reason: "Judge unavailable; ask." };
    const prompt = renderJudgePrompt({ ...req, context: "" });
    try {
      const result = await Promise.race([
        ctx.modelRegistry.complete(model, { messages: [{ role: "user", content: prompt }] }, {}),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), timeoutMs)),
      ]);
      const text = typeof result === "string" ? result : result?.content?.[0]?.text ?? JSON.stringify(result ?? "");
      const verdict = parseJudgeVerdict(text);
      return { decision: verdict.decision === "allow" ? "allow" : "ask", reason: verdict.reason };
    } catch {
      return { decision: "ask", reason: "Judge unavailable; ask." };
    }
  }

  return function permissionJudgeExtension(pi: Pi) {
    pi.registerCommand("permission", {
      description: "Manage permission-judge session rules",
      handler: async (args: string, ctx: any) => {
        const a = args.trim();
        if (a === "session-rules list") {
          const rows = sessionRules.list();
          await ctx.ui.notify(rows.length ? rows.map((r) => `${r.tool}: ${r.prefix}`).join("\n") : "No session rules.");
          return;
        }
        if (a === "session-rules delete") {
          sessionRules.clear();
          await ctx.ui.notify("Session rules cleared.");
          return;
        }
        await ctx.ui.notify("Usage: /permission session-rules list | delete");
      },
    });

    pi.on("tool_call", async (event: any, ctx: any) => {
      const tool: string = String(event.toolName ?? "");
      const input: any = event.input ?? {};

      if (tool === "bash" && typeof input.command === "string") {
        const cmd: string = input.command;
        if (sessionRules.matches(tool, cmd)) {
          return { block: true, reason: "Blocked: user denied this command in this session. Do not retry." };
        }
        const hit = matchCommand(cmd);
        if (!hit) return undefined;
        if (hit.decision === "deny") return { block: true, reason: hit.reason };
        const verdict = await runJudge(ctx, { tool, command: cmd, reason: hit.reason });
        if (verdict.decision === "allow") return undefined;
        const ok = ctx.ui?.confirm ? await ctx.ui.confirm("Allow this command?", verdict.reason) : false;
        if (!ok) {
          sessionRules.add(tool, cmd.split(/\s+/).slice(0, 2).join(" ") || cmd);
          return { block: true, reason: "Blocked: user denied. Do not retry this command." };
        }
        return undefined;
      }

      if (["read", "write", "edit"].includes(tool)) {
        const path = typeof input.path === "string" ? input.path : typeof input.file === "string" ? input.file : undefined;
        if (!path) return undefined;
        if (sessionRules.matches(tool, path)) {
          return { block: true, reason: "Blocked: user denied this path in this session. Do not retry." };
        }
        const hit = matchPath(path);
        if (!hit) return undefined;
        if (hit.decision === "deny") return { block: true, reason: hit.reason };
        const verdict = await runJudge(ctx, { tool, path, reason: hit.reason });
        if (verdict.decision === "allow") return undefined;
        const ok = ctx.ui?.confirm ? await ctx.ui.confirm("Allow access to this path?", verdict.reason) : false;
        if (!ok) {
          sessionRules.add(tool, path.split(/[\\/]/).slice(0, 6).join("/") || path);
          return { block: true, reason: "Blocked: user denied. Do not retry this path." };
        }
      }
    });
  };
}

export const permissionJudgeExtension = createPermissionJudgeExtension();
export default permissionJudgeExtension;
