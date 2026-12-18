import { randomUUID } from "node:crypto";
import { redactSensitiveText, sanitizeGuidance, sanitizeLine } from "./sanitize.js";
import { requestAborted, sameActiveSession } from "./session-rules.js";
import type { SessionSnapshot } from "./session-rules.js";

export const APPROVAL_TIMEOUT_MS = 120000;
export const NO_UI_REASON = "Approval unavailable: no interactive UI; request was not executed.";
export const CANCELLED_REASON = "Approval cancelled; request was not executed.";
export const TIMEOUT_REASON = "Approval timed out; request was not executed.";
export const UI_ERROR_REASON = "Approval UI failed; request was not executed.";
export const ABORTED_REASON = "Approval aborted; request was not executed.";
export const GUIDANCE_CANCEL_REASON = "Guidance input cancelled; request was not executed.";
export const SESSION_PREVIEW_CANCEL_REASON = "Session allow cancelled; request was not executed.";
export const INVALIDATED_REASON = "Approval invalidated by session or branch change.";

export const OPTION_ALLOW_ONCE = "Allow once (this request only; no rule saved)";
export const OPTION_ALLOW_SESSION = "Allow for this session";
export const OPTION_DENY_SESSION = "Deny for this session";
export const OPTION_DENY_GUIDANCE = "Deny with guidance";
export const OPTION_CANCEL = "Cancel (do not run; no rule saved)";
export const OPTION_CONFIRM_SESSION = "Confirm session allow scope";

export interface SessionAllowScope {
  tool: string;
  workspaceDigest: string;
  targetDigest: string;
  paramsDigest: string;
  targetLabel: string;
  workspaceLabel: string;
  scopePreview: string;
}

export interface ApprovalRequest {
  tool: string;
  action: string;
  targetSummary: string;
  changeSummary?: string;
  reason: string;
  denyScopeLabel: string;
  route: string;
  sessionAllow?: SessionAllowScope;
}

export type ApprovalDecision =
  | { kind: "allow-once" }
  | { kind: "allow-session" }
  | { kind: "deny"; guidance?: string }
  | { kind: "cancel"; reason: string };

interface DialogOptions {
  signal?: AbortSignal;
}

interface UiDialogContext {
  hasUI?: boolean;
  ui?: {
    select?: (title: string, options: string[], opts?: DialogOptions) => Promise<string | undefined>;
    input?: (title: string, placeholder?: string, opts?: DialogOptions) => Promise<string | undefined>;
  };
}

export function hasDialogUI(ctx: unknown): boolean {
  const candidate = ctx as UiDialogContext | undefined;
  return Boolean(candidate && candidate.hasUI !== false && typeof candidate.ui?.select === "function");
}

function optionValue(options: string[], prefix: string): string | undefined {
  return options.find((option) => option === prefix) ?? options.find((option) => option.startsWith(prefix));
}

function approvalTitle(request: ApprovalRequest): string {
  const target = sanitizeLine(redactSensitiveText(request.targetSummary), 180);
  const change = request.changeSummary ? sanitizeLine(redactSensitiveText(request.changeSummary), 180) : "";
  const reason = sanitizeLine(redactSensitiveText(request.reason), 240);
  return [
    `Permission required: ${request.tool} — ${request.action}`,
    `Target: ${target}`,
    change ? `Change: ${change}` : "",
    `Reason: ${reason}`,
    `Route: ${request.route}`,
    `Scope: allow once runs only this request; session allow is exact tool/workspace/target/parameters; deny applies to ${request.denyScopeLabel}.`,
  ].filter(Boolean).join("\n");
}

export class PendingApproval {
  readonly id: string;
  readonly createdAt: string;
  readonly snapshot: SessionSnapshot;
  readonly request: ApprovalRequest;
  readonly decision: Promise<ApprovalDecision>;
  private readonly abortController = new AbortController();
  private readonly timer: ReturnType<typeof setTimeout> | undefined;
  private resolveDecision!: (decision: ApprovalDecision) => void;
  private settled = false;

  constructor(snapshot: SessionSnapshot, request: ApprovalRequest, timeoutMs = APPROVAL_TIMEOUT_MS) {
    this.id = randomUUID();
    this.createdAt = new Date().toISOString();
    this.snapshot = snapshot;
    this.request = request;
    const decision = Promise.withResolvers<ApprovalDecision>();
    this.decision = decision.promise;
    this.resolveDecision = decision.resolve;
    const effectiveTimeout = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : APPROVAL_TIMEOUT_MS;
    this.timer = setTimeout(() => {
      this.settle({ kind: "cancel", reason: TIMEOUT_REASON });
    }, effectiveTimeout);
  }

  get isSettled(): boolean {
    return this.settled;
  }

  get abortSignal(): AbortSignal {
    return this.abortController.signal;
  }

  settle(decision: ApprovalDecision): boolean {
    if (this.settled) return false;
    this.settled = true;
    clearTimeout(this.timer);
    this.abortController.abort();
    this.resolveDecision(decision);
    return true;
  }
}

export class ApprovalQueue {
  private entries = new Map<string, PendingApproval>();

  create(snapshot: SessionSnapshot, request: ApprovalRequest, timeoutMs: number): PendingApproval {
    const pending = new PendingApproval(snapshot, request, timeoutMs);
    this.entries.set(pending.id, pending);
    void pending.decision.then(() => {
      if (this.entries.get(pending.id) === pending) this.entries.delete(pending.id);
    });
    return pending;
  }

  remove(id: string): void {
    this.entries.delete(id);
  }

  listActive(ctx: unknown): PendingApproval[] {
    const active: PendingApproval[] = [];
    for (const pending of [...this.entries.values()]) {
      if (pending.isSettled) {
        this.entries.delete(pending.id);
        continue;
      }
      if (!sameActiveSession(ctx, pending.snapshot) || requestAborted(ctx)) {
        pending.settle({ kind: "cancel", reason: INVALIDATED_REASON });
        this.entries.delete(pending.id);
        continue;
      }
      active.push(pending);
    }
    return active;
  }

  activeCount(ctx: unknown): number {
    return this.listActive(ctx).length;
  }
}

async function askApproval(ctx: UiDialogContext, pending: PendingApproval): Promise<ApprovalDecision | undefined> {
  if (!hasDialogUI(ctx) || typeof ctx.ui?.select !== "function") return undefined;
  const request = pending.request;
  const options: string[] = [OPTION_ALLOW_ONCE];
  if (request.sessionAllow) {
    const preview = sanitizeLine(redactSensitiveText(request.sessionAllow.scopePreview), 180);
    options.push(`${OPTION_ALLOW_SESSION} (${preview})`);
  }
  options.push(`${OPTION_DENY_SESSION} (${request.denyScopeLabel})`);
  options.push(`${OPTION_DENY_GUIDANCE} (${request.denyScopeLabel}; guidance for model)`);
  options.push(OPTION_CANCEL);

  try {
    const choice = await ctx.ui.select(approvalTitle(request), options, { signal: pending.abortSignal });
    if (pending.isSettled) return undefined;
    if (!choice || !options.includes(choice)) {
      return { kind: "cancel", reason: CANCELLED_REASON };
    }
    if (choice === optionValue(options, OPTION_ALLOW_ONCE)) {
      return { kind: "allow-once" };
    }
    if (request.sessionAllow && choice === optionValue(options, OPTION_ALLOW_SESSION)) {
      const scope = request.sessionAllow;
      const previewTitle = [
        "Confirm session allow scope",
        `Tool: ${scope.tool}`,
        `Workspace: ${scope.workspaceLabel}`,
        `Target: ${scope.targetLabel}`,
        `Parameters: exact parameters #${scope.paramsDigest.slice(0, 8)}`,
        "Scope: this session only; another target, workspace, or changed parameters require approval again.",
      ].join("\n");
      const previewOptions = [OPTION_CONFIRM_SESSION, OPTION_CANCEL];
      const confirm = await ctx.ui.select(previewTitle, previewOptions, { signal: pending.abortSignal });
      if (pending.isSettled) return undefined;
      if (confirm === OPTION_CONFIRM_SESSION) return { kind: "allow-session" };
      return { kind: "cancel", reason: SESSION_PREVIEW_CANCEL_REASON };
    }
    if (choice === optionValue(options, OPTION_DENY_SESSION)) {
      return { kind: "deny" };
    }
    if (choice === optionValue(options, OPTION_DENY_GUIDANCE)) {
      if (typeof ctx.ui.input !== "function") {
        return { kind: "cancel", reason: "Guidance input is unavailable; request was not executed." };
      }
      const guidance = await ctx.ui.input(
        "Guidance for the model (optional; saved with this session rule)",
        "e.g. use the existing config instead",
        { signal: pending.abortSignal },
      );
      if (pending.isSettled) return undefined;
      if (guidance === undefined) {
        return { kind: "cancel", reason: GUIDANCE_CANCEL_REASON };
      }
      return { kind: "deny", guidance: sanitizeGuidance(guidance) };
    }
    return { kind: "cancel", reason: CANCELLED_REASON };
  } catch {
    if (pending.isSettled) return undefined;
    return { kind: "cancel", reason: UI_ERROR_REASON };
  }
}

export function startDirectApproval(ctx: unknown, pending: PendingApproval): void {
  if (pending.isSettled) return;
  if (!hasDialogUI(ctx)) {
    pending.settle({ kind: "cancel", reason: NO_UI_REASON });
    return;
  }
  void askApproval(ctx as UiDialogContext, pending)
    .then((decision) => {
      if (decision) pending.settle(decision);
    })
    .catch(() => {
      pending.settle({ kind: "cancel", reason: UI_ERROR_REASON });
    });
}

export async function settlePendingFromMenu(ctx: unknown, pending: PendingApproval): Promise<boolean> {
  if (pending.isSettled) return false;
  if (!hasDialogUI(ctx)) {
    return pending.settle({ kind: "cancel", reason: NO_UI_REASON });
  }
  const decision = await askApproval(ctx as UiDialogContext, pending);
  if (!decision) return false;
  return pending.settle(decision);
}

export function formatPendingLabel(pending: PendingApproval): string {
  const target = sanitizeLine(redactSensitiveText(pending.request.targetSummary), 100);
  return `${pending.request.tool} (${pending.request.action}): ${target} [${pending.id}]`;
}
