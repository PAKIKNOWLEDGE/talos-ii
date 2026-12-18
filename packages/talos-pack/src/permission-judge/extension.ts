// pi adapter for permission-judge.
// Enforcement point is pi's `tool_call` hook. Hard rules and effective session
// deny rules run first; Judge only decides whether a soft risk needs a human.

import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, join, normalize, resolve } from "node:path";
import { matchCommand, matchPath } from "./rules.js";
import { parseJudgeVerdict, renderJudgePrompt } from "./judge.js";
import {
  ABORTED_REASON,
  APPROVAL_TIMEOUT_MS,
  ApprovalQueue,
  NO_UI_REASON,
  formatPendingLabel,
  hasDialogUI,
  settlePendingFromMenu,
  startDirectApproval,
} from "./approval.js";
import type { ApprovalDecision, ApprovalRequest, SessionAllowScope } from "./approval.js";
import {
  SessionRuleStore,
  denialReason,
  digestString,
  requestAborted,
  sameActiveSession,
  sameSessionIdentity,
  snapshotSession,
} from "./session-rules.js";
import type { PiAppendEntry, SessionRuleView, SessionSnapshot } from "./session-rules.js";
import {
  safeCommandSummary,
  safePathDisplay,
  safeWorkspaceLabel,
} from "./sanitize.js";

export { SessionRuleStore, SessionRules } from "./session-rules.js";
export type { SessionRuleView, SessionSnapshot } from "./session-rules.js";

type Pi = PiAppendEntry & {
  on: (name: "tool_call", cb: (event: any, ctx: any) => Promise<any>) => void;
  registerCommand: (name: string, cmd: { description?: string; handler: (args: string, ctx: any) => Promise<void> }) => void;
};

export interface JudgeChoice {
  provider: string;
  id: string;
}

function modelCost(model: any): number {
  const c = model?.cost;
  if (!c || typeof c !== "object") return Number.POSITIVE_INFINITY;
  const input = typeof c.input === "number" ? c.input : Number.POSITIVE_INFINITY;
  const output = typeof c.output === "number" ? c.output : Number.POSITIVE_INFINITY;
  return input + output;
}

export function chooseJudgeModel(ctx: any, explicit?: JudgeChoice): any | undefined {
  const registry = ctx?.modelRegistry;
  if (!registry) return undefined;
  if (explicit) {
    const found = registry.find?.(explicit.provider, explicit.id);
    if (found) return found;
  }
  if (typeof registry.getAvailable !== "function") return undefined;
  const models = registry.getAvailable() ?? [];
  if (models.length === 0) return undefined;
  return [...models].sort((a, b) => {
    const byCost = modelCost(a) - modelCost(b);
    if (byCost !== 0) return byCost;
    return `${a.provider}/${a.id}`.localeCompare(`${b.provider}/${b.id}`);
  })[0];
}

interface NormalizedTarget {
  workspace: string;
  normalized: string;
  workspaceDigest: string;
  targetDigest: string;
  targetLabel: string;
  workspaceLabel: string;
}

function normalizeTargetPath(cwd: string, rawPath: string): NormalizedTarget | undefined {
  if (!rawPath || typeof rawPath !== "string") return undefined;
  try {
    const workspace = realpathSync.native(cwd);
    const absolute = resolve(workspace, rawPath);
    let existing = absolute;
    const tail: string[] = [];
    while (!existsSync(existing)) {
      const parent = dirname(existing);
      if (parent === existing) return undefined;
      tail.unshift(basename(existing));
      existing = parent;
    }
    const realExisting = realpathSync.native(existing);
    const normalized = normalize(join(realExisting, ...tail));
    const key = (value: string) => process.platform === "win32" ? value.toLowerCase() : value;
    const workspaceDigest = digestString(key(workspace));
    const targetDigest = digestString(key(normalized));
    return {
      workspace,
      normalized,
      workspaceDigest,
      targetDigest,
      targetLabel: safePathDisplay(workspace, rawPath, normalized, targetDigest),
      workspaceLabel: safeWorkspaceLabel(workspace, workspace),
    };
  } catch {
    return undefined;
  }
}

interface ParamsSummary {
  digest: string;
  summary: string;
}

function paramsSummary(tool: string, input: Record<string, unknown>): ParamsSummary | undefined {
  if (tool === "write") {
    if (typeof input.content !== "string") return undefined;
    const digest = digestString(`write\0${input.content}`);
    return { digest, summary: `content ${input.content.length} chars; parameters #${digest.slice(0, 8)}` };
  }
  if (tool === "edit") {
    if (!Array.isArray(input.edits) || input.edits.length === 0) return undefined;
    const edits: Array<{ oldText: string; newText: string }> = [];
    let oldChars = 0;
    let newChars = 0;
    for (const item of input.edits) {
      if (!item || typeof item !== "object") return undefined;
      const edit = item as { oldText?: unknown; newText?: unknown };
      if (typeof edit.oldText !== "string" || typeof edit.newText !== "string") return undefined;
      oldChars += edit.oldText.length;
      newChars += edit.newText.length;
      edits.push({ oldText: edit.oldText, newText: edit.newText });
    }
    const digest = digestString(JSON.stringify(edits));
    return {
      digest,
      summary: `${edits.length} edit(s); old ${oldChars} chars; new ${newChars} chars; parameters #${digest.slice(0, 8)}`,
    };
  }
  return undefined;
}

function setPermissionStatus(ctx: any, text: string): void {
  try {
    if (ctx?.hasUI !== false && typeof ctx.ui?.setStatus === "function") {
      ctx.ui.setStatus("talos-permission", text);
    }
  } catch {
    // Status display is best-effort; stale contexts are handled by callers.
  }
}

async function notify(ctx: any, message: string): Promise<void> {
  try {
    await ctx.ui?.notify?.(message);
  } catch {
    // Notifications are best-effort in non-interactive modes.
  }
}

function ruleBlockReason(base: string, rule: SessionRuleView): string {
  const parts = [base, `Rule ${rule.id.slice(0, 8)} (${rule.source}; ${rule.scope}).`];
  if (rule.reason) parts.push(`Reason: ${rule.reason}`);
  if (rule.guidance) parts.push(`Guidance: ${rule.guidance}`);
  return parts.join(" ");
}

function ruleDetail(rule: SessionRuleView): string {
  return [
    `Behavior: ${rule.behavior}`,
    `Source: ${rule.source}`,
    `Action: ${rule.tool} (${rule.kind})`,
    `Target: ${rule.label}`,
    `Scope: ${rule.scope}`,
    `Reason: ${rule.reason}`,
    rule.guidance ? `Guidance: ${rule.guidance}` : "",
    `Effective: ${rule.createdAt ?? "unknown"}`,
    `ID: ${rule.id}`,
  ].filter(Boolean).join("\n");
}

function changedWhileWaitingBlock(): { block: true; reason: string } {
  return { block: true, reason: "Blocked: session or branch changed while awaiting approval; request was not executed." };
}

function restoreFailedBlock(): { block: true; reason: string } {
  return { block: true, reason: "Blocked: session rules could not be restored; refusing to run." };
}

function saveNotice(label: string, save: { ok: boolean; storage: string }): string {
  if (!save.ok) return `${label} was not saved.`;
  if (save.storage === "memory") return `${label} kept in memory only; not persisted.`;
  if (save.storage === "deferred") return `${label} accepted by the session; not written to disk yet.`;
  return `${label} saved for this session.`;
}

function staleOrAborted(ctx: any, active: SessionSnapshot): { block: true; reason: string } | undefined {
  if (!sameActiveSession(ctx, active)) return changedWhileWaitingBlock();
  if (requestAborted(ctx)) return { block: true, reason: ABORTED_REASON };
  return undefined;
}

function scopePreviewFor(tool: string, target: NormalizedTarget, params: ParamsSummary): string {
  return `${tool} ${target.targetLabel} in ${target.workspaceLabel}; exact parameters #${params.digest.slice(0, 8)}`;
}

function buildSessionAllow(tool: string, target: NormalizedTarget, params: ParamsSummary): SessionAllowScope {
  return {
    tool,
    workspaceDigest: target.workspaceDigest,
    targetDigest: target.targetDigest,
    paramsDigest: params.digest,
    targetLabel: target.targetLabel,
    workspaceLabel: target.workspaceLabel,
    scopePreview: scopePreviewFor(tool, target, params),
  };
}

export function createPermissionJudgeExtension(deps?: {
  judge?: (req: { tool: string; command?: string; path?: string; reason: string; context: string }, ctx: any) => Promise<{ decision: "allow" | "ask"; reason: string }>;
  judgeSelector?: JudgeChoice;
  judgeChoice?: (ctx: any) => JudgeChoice | undefined;
  timeoutMs?: number;
  approvalTimeoutMs?: number;
  failClosed?: boolean;
}) {
  const store = new SessionRuleStore();
  const queue = new ApprovalQueue();
  const timeoutMs = deps?.timeoutMs ?? 15000;
  const approvalTimeoutMs = deps?.approvalTimeoutMs ?? APPROVAL_TIMEOUT_MS;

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
    const selector = deps?.judgeSelector ?? deps?.judgeChoice?.(ctx);
    const model = chooseJudgeModel(ctx, selector);
    if (!model || !ctx.modelRegistry?.complete) return { decision: "ask", reason: "Judge unavailable; ask." };
    const prompt = renderJudgePrompt({ ...req, context: "" });
    try {
      const result = await Promise.race([
        ctx.modelRegistry.complete(model, { messages: [{ role: "user", content: prompt }] }, {}),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), timeoutMs)),
      ]);
      const text = typeof result === "string"
        ? result
        : Array.isArray(result?.content)
          ? result.content.map((part: any) => part.text ?? "").join("")
          : JSON.stringify(result ?? "");
      const verdict = parseJudgeVerdict(text);
      return { decision: verdict.decision === "allow" ? "allow" : "ask", reason: verdict.reason };
    } catch {
      return { decision: "ask", reason: "Judge unavailable; ask." };
    }
  }

  async function requestHumanApproval(
    ctx: any,
    active: SessionSnapshot,
    request: ApprovalRequest,
  ): Promise<ApprovalDecision> {
    if (requestAborted(ctx)) {
      setPermissionStatus(ctx, "Talos: approval aborted");
      return { kind: "cancel", reason: ABORTED_REASON };
    }
    if (!hasDialogUI(ctx)) {
      setPermissionStatus(ctx, "Talos: approval unavailable (no UI)");
      return { kind: "cancel", reason: NO_UI_REASON };
    }
    const pending = queue.create(active, request, approvalTimeoutMs);
    setPermissionStatus(ctx, `Talos: ${request.route}; pending ${queue.activeCount(ctx)}`);
    startDirectApproval(ctx, pending);
    let signal: AbortSignal | undefined;
    try {
      signal = ctx.signal;
    } catch {
      signal = undefined;
    }
    const onAbort = () => pending.settle({ kind: "cancel", reason: ABORTED_REASON });
    if (signal?.aborted) onAbort();
    else signal?.addEventListener("abort", onAbort, { once: true });
    const decision = await pending.decision;
    signal?.removeEventListener("abort", onAbort);
    const remaining = queue.activeCount(ctx);
    setPermissionStatus(ctx, remaining > 0 ? `Talos: human approval; pending ${remaining}` : "Talos: ready");
    return decision;
  }

  async function openPendingMenu(ctx: any): Promise<void> {
    if (!hasDialogUI(ctx)) {
      await notify(ctx, "Pending approvals require an interactive UI.");
      return;
    }
    const pending = queue.listActive(ctx);
    if (pending.length === 0) {
      await notify(ctx, "No pending approvals.");
      return;
    }
    const optionToId = new Map<string, string>();
    const options = pending.map((item) => {
      const option = `${formatPendingLabel(item)} — ${item.request.route}`;
      optionToId.set(option, item.id);
      return option;
    });
    options.push("Cancel");
    const selected = await ctx.ui.select(`Pending approvals (${pending.length})`, options);
    if (!selected || selected === "Cancel") return;
    const id = optionToId.get(selected);
    const target = pending.find((item) => item.id === id);
    if (!target) return;
    const settled = await settlePendingFromMenu(ctx, target);
    if (!settled) await notify(ctx, "Pending approval was already settled or cancelled.");
    const remaining = queue.activeCount(ctx);
    setPermissionStatus(ctx, remaining > 0 ? `Talos: human approval; pending ${remaining}` : "Talos: ready");
  }

  async function openRulesMenu(ctx: any, pi: Pi): Promise<void> {
    if (!hasDialogUI(ctx)) {
      await notify(ctx, "Session rules require an interactive UI.");
      return;
    }
    if (store.restoreFailed(ctx)) {
      await notify(ctx, "Session rules could not be restored. Use /permission session-rules delete to clear them.");
      return;
    }
    const behavior = await ctx.ui.select("Session rules: filter by behavior", ["All behaviors", "Deny only", "Allow only", "Cancel"]);
    if (!behavior || behavior === "Cancel") return;
    const source = await ctx.ui.select("Session rules: filter by source", ["All sources", "User", "Legacy", "Cancel"]);
    if (!source || source === "Cancel") return;
    const rules = store.rulesFor(ctx).list().filter((rule) => {
      const behaviorMatch = behavior === "All behaviors" ||
        (behavior === "Deny only" && rule.behavior === "deny") ||
        (behavior === "Allow only" && rule.behavior === "allow");
      const sourceMatch = source === "All sources" || rule.source === source.toLowerCase();
      return behaviorMatch && sourceMatch;
    });
    if (rules.length === 0) {
      await notify(ctx, "No session rules match this filter.");
      return;
    }
    const optionToId = new Map<string, string>();
    const options = rules.map((rule) => {
      const option = `${rule.label} — ${rule.behavior}/${rule.source} [${rule.id}]`;
      optionToId.set(option, rule.id);
      return option;
    });
    options.push("Cancel");
    const selected = await ctx.ui.select("Select a session rule", options);
    if (!selected || selected === "Cancel") return;
    const id = optionToId.get(selected);
    const rule = rules.find((item) => item.id === id);
    if (!rule) return;
    const detail = ruleDetail(rule);
    const action = await ctx.ui.select(`Session rule\n${detail}`, ["Revoke this rule", "Cancel"]);
    if (action !== "Revoke this rule") return;
    const confirm = await ctx.ui.select(
      `Revoke this rule? This removes only the selected rule; other rules remain.\n${detail}`,
      ["Revoke rule", "Cancel"],
    );
    if (confirm !== "Revoke rule") {
      await notify(ctx, "Revoke cancelled; session rules unchanged.");
      return;
    }
    const result = store.revoke(ctx, pi, rule.id);
    if (!result.ok) {
      await notify(ctx, "Failed to revoke rule: not saved.");
      return;
    }
    if (result.storage === "memory") await notify(ctx, "Rule revoked (memory only; not persisted).");
    else if (result.storage === "deferred") await notify(ctx, "Rule revoked in memory; session file not written yet.");
    else await notify(ctx, "Rule revoked.");
  }

  async function clearAllWithConfirmation(ctx: any, pi: Pi): Promise<void> {
    if (!hasDialogUI(ctx)) {
      await notify(ctx, "Clear all requires interactive confirmation; no changes made.");
      return;
    }
    const failed = store.restoreFailed(ctx);
    const count = failed ? 0 : store.rulesFor(ctx).list().length;
    const title = `Clear all ${count} session rule(s)? This removes every deny and allow rule in this session.${failed ? " It also clears damaged rule records." : ""}`;
    const choice = await ctx.ui.select(title, ["Clear all session rules", "Cancel"]);
    if (choice !== "Clear all session rules") {
      await notify(ctx, "Clear cancelled; session rules unchanged.");
      return;
    }
    const result = store.clear(ctx, pi);
    if (!result.ok) {
      await notify(ctx, "Failed to clear session rules: not saved.");
      return;
    }
    if (result.storage === "memory") await notify(ctx, "Session rules cleared (memory only; not persisted).");
    else if (result.storage === "deferred") await notify(ctx, "Session rules cleared in memory; session file not written yet.");
    else await notify(ctx, "Session rules cleared.");
  }

  async function openPermissionMenu(ctx: any, pi: Pi): Promise<void> {
    if (!hasDialogUI(ctx)) {
      await notify(ctx, "Permission menu requires an interactive UI. Usage: /permission judge | session-rules list | delete");
      return;
    }
    const pendingCount = queue.listActive(ctx).length;
    const failed = store.restoreFailed(ctx);
    const ruleCount = failed ? 0 : store.rulesFor(ctx).list().length;
    const choice = await ctx.ui.select("Permission", [
      `Pending approvals (${pendingCount})`,
      `Session rules (${ruleCount})`,
      "Cancel",
    ]);
    if (!choice || choice === "Cancel") return;
    if (choice.startsWith("Pending approvals")) await openPendingMenu(ctx);
    else if (choice.startsWith("Session rules")) await openRulesMenu(ctx, pi);
  }

  return function permissionJudgeExtension(pi: Pi) {
    pi.registerCommand("permission", {
      description: "Manage permission approvals and session rules",
      handler: async (args: string, ctx: any) => {
        const a = args.trim();
        if (a === "session-rules list") {
          if (store.restoreFailed(ctx)) {
            await notify(ctx, "Session rules could not be restored.");
            return;
          }
          const rows = store.rulesFor(ctx).list();
          await notify(ctx, rows.length ? rows.map((r) => `- ${r.label}`).join("\n") : "No session rules.");
          return;
        }
        if (a === "session-rules delete") {
          await clearAllWithConfirmation(ctx, pi);
          return;
        }
        if (a === "judge") {
          const model = chooseJudgeModel(ctx, deps?.judgeSelector ?? deps?.judgeChoice?.(ctx));
          await notify(ctx, model ? `Judge: ${model.provider}/${model.id}` : "Judge: unavailable; ask.");
          return;
        }
        if (!a) {
          await openPermissionMenu(ctx, pi);
          return;
        }
        await notify(ctx, "Usage: /permission [judge | session-rules list | delete]");
      },
    });
    pi.registerCommand("permissions", {
      description: "Show pending permission approvals",
      handler: async (_args: string, ctx: any) => {
        await openPendingMenu(ctx);
      },
    });
    pi.registerCommand("rules", {
      description: "Manage session permission rules",
      handler: async (_args: string, ctx: any) => {
        await openRulesMenu(ctx, pi);
      },
    });

    pi.on("tool_call", async (event: any, ctx: any) => {
      const tool: string = String(event.toolName ?? "");
      const input: Record<string, unknown> = event.input && typeof event.input === "object" ? event.input : {};
      const active = snapshotSession(ctx);
      if (store.restoreFailed(ctx)) {
        setPermissionStatus(ctx, "Talos: blocked by damaged session rules");
        return restoreFailedBlock();
      }

      if (tool === "bash" && typeof input.command === "string") {
        const cmd = input.command;
        const rules = store.rulesFor(ctx);
        const denied = rules.findDeny(tool, cmd);
        if (denied) {
          setPermissionStatus(ctx, "Talos: blocked by session rule");
          return { block: true, reason: ruleBlockReason("Blocked: user denied this command in this session. Do not retry.", denied) };
        }
        const hit = matchCommand(cmd);
        if (!hit) return undefined;
        if (hit.decision === "deny") {
          setPermissionStatus(ctx, "Talos: blocked by hard rule");
          return { block: true, reason: hit.reason };
        }
        const verdict = await runJudge(ctx, { tool, command: cmd, reason: hit.reason });
        const afterJudge = staleOrAborted(ctx, active);
        if (afterJudge) return afterJudge;
        if (verdict.decision === "allow") {
          setPermissionStatus(ctx, "Talos: Judge allowed");
          return undefined;
        }
        const request: ApprovalRequest = {
          tool: "bash",
          action: "command",
          targetSummary: safeCommandSummary(cmd),
          reason: verdict.reason || hit.reason,
          denyScopeLabel: "command prefix",
          route: "Judge -> human approval",
        };
        const decision = await requestHumanApproval(ctx, active, request);
        if (!sameSessionIdentity(ctx, active)) return changedWhileWaitingBlock();
        if (requestAborted(ctx)) return { block: true, reason: ABORTED_REASON };
        if (store.restoreFailed(ctx)) return restoreFailedBlock();
        const existing = store.rulesFor(ctx).findDeny(tool, cmd);
        if (existing) {
          return { block: true, reason: ruleBlockReason("Blocked: user denied this command in this session. Do not retry.", existing) };
        }
        if (!sameActiveSession(ctx, active)) return changedWhileWaitingBlock();
        if (decision.kind === "cancel") return { block: true, reason: decision.reason };
        if (decision.kind === "allow-once") return undefined;
        if (decision.kind === "deny") {
          const prefix = cmd.split(/\s+/).slice(0, 2).join(" ") || cmd;
          const saved = store.add(ctx, pi, tool, prefix, {
            reason: "User denied this command in this session.",
            guidance: decision.guidance,
          });
          const base = decision.guidance
            ? `Blocked: user denied. Do not retry this command. Guidance: ${decision.guidance}`
            : "Blocked: user denied. Do not retry this command.";
          await notify(ctx, saveNotice("Session deny rule", saved));
          return { block: true, reason: denialReason(base, saved) };
        }
        return { block: true, reason: "Blocked: unsupported approval scope." };
      }

      if (tool === "read" || tool === "write" || tool === "edit") {
        const rawPath = typeof input.path === "string" ? input.path : typeof input.file === "string" ? input.file : undefined;
        if (!rawPath) return undefined;
        const rules = store.rulesFor(ctx);
        const legacyDeny = rules.findDeny(tool, rawPath);
        if (legacyDeny) {
          setPermissionStatus(ctx, "Talos: blocked by session rule");
          const base = tool === "read"
            ? "Blocked: user denied this path in this session. Do not retry."
            : `Blocked: user denied this ${tool} in this session. Do not retry.`;
          return { block: true, reason: ruleBlockReason(base, legacyDeny) };
        }
        const hard = matchPath(rawPath);
        if (hard?.decision === "deny") {
          setPermissionStatus(ctx, "Talos: blocked by hard rule");
          return { block: true, reason: hard.reason };
        }
        if (tool === "read") return undefined;

        const normalized = normalizeTargetPath(ctx.cwd, rawPath);
        const params = paramsSummary(tool, input);
        if (normalized) {
          const targetDeny = rules.findTargetDeny(tool, normalized.workspaceDigest, normalized.targetDigest);
          if (targetDeny) {
            setPermissionStatus(ctx, "Talos: blocked by session rule");
            return { block: true, reason: ruleBlockReason(`Blocked: user denied this ${tool} in this session. Do not retry.`, targetDeny) };
          }
          if (params) {
            const allow = rules.findAllow(tool, normalized.workspaceDigest, normalized.targetDigest, params.digest);
            if (allow) {
              setPermissionStatus(ctx, "Talos: session allow matched");
              return undefined;
            }
          }
        } else if (rules.hasTargetDeny(tool)) {
          return { block: true, reason: "Blocked: could not verify this target against session rules; request was not executed." };
        }

        const targetLabel = normalized?.targetLabel ?? safePathDisplay(ctx.cwd, rawPath);
        const sessionAllow = normalized && params ? buildSessionAllow(tool, normalized, params) : undefined;
        const request: ApprovalRequest = {
          tool,
          action: tool === "write" ? "write file" : "edit file",
          targetSummary: targetLabel,
          changeSummary: params?.summary,
          reason: "Not yet approved for this session.",
          denyScopeLabel: "this exact target",
          route: `human approval (${tool})`,
          sessionAllow,
        };
        const decision = await requestHumanApproval(ctx, active, request);
        if (!sameSessionIdentity(ctx, active)) return changedWhileWaitingBlock();
        if (requestAborted(ctx)) return { block: true, reason: ABORTED_REASON };
        if (store.restoreFailed(ctx)) return restoreFailedBlock();
        const latest = store.rulesFor(ctx);
        const legacyAgain = latest.findDeny(tool, rawPath);
        if (legacyAgain) {
          return { block: true, reason: ruleBlockReason(`Blocked: user denied this ${tool} in this session. Do not retry.`, legacyAgain) };
        }
        if (normalized) {
          const targetAgain = latest.findTargetDeny(tool, normalized.workspaceDigest, normalized.targetDigest);
          if (targetAgain) {
            return { block: true, reason: ruleBlockReason(`Blocked: user denied this ${tool} in this session. Do not retry.`, targetAgain) };
          }
        }
        if (!sameActiveSession(ctx, active)) return changedWhileWaitingBlock();
        if (decision.kind === "cancel") return { block: true, reason: decision.reason };
        if (decision.kind === "allow-once") return undefined;
        if (decision.kind === "allow-session") {
          if (!normalized || !params || !sessionAllow) {
            return { block: true, reason: "Blocked: session allow scope could not be verified; request was not executed." };
          }
          const saved = store.addAllow(ctx, pi, {
            tool,
            workspaceDigest: normalized.workspaceDigest,
            targetDigest: normalized.targetDigest,
            paramsDigest: params.digest,
            targetLabel: normalized.targetLabel,
            reason: "Allowed for this session with exact target and parameters.",
          });
          if (!saved.ok) {
            await notify(ctx, saveNotice("Session allow rule", saved));
            return { block: true, reason: "Blocked: session allow was not saved; request was not executed." };
          }
          await notify(ctx, saveNotice("Session allow rule", saved));
          return undefined;
        }
        if (decision.kind === "deny") {
          if (!normalized) {
            return { block: true, reason: "Blocked: user denied this request. Do not retry. Rule was not saved because the target path could not be verified." };
          }
          const saved = store.addTargetDeny(ctx, pi, {
            tool,
            workspaceDigest: normalized.workspaceDigest,
            targetDigest: normalized.targetDigest,
            targetLabel: normalized.targetLabel,
            reason: "User denied this target in this session.",
            guidance: decision.guidance,
          });
          const base = decision.guidance
            ? `Blocked: user denied this ${tool} in this session. Do not retry. Guidance: ${decision.guidance}`
            : `Blocked: user denied this ${tool} in this session. Do not retry.`;
          await notify(ctx, saveNotice("Session deny rule", saved));
          return { block: true, reason: denialReason(base, saved) };
        }
        return { block: true, reason: "Blocked: unsupported approval scope." };
      }
    });
  };
}

export const permissionJudgeExtension = createPermissionJudgeExtension();
export default permissionJudgeExtension;
