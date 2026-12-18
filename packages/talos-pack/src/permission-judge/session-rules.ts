import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { sanitizeGuidance, sanitizeLine } from "./sanitize.js";

export const SESSION_RULE_ENTRY_TYPE = "talos.permission.session-rules";
export const RULE_DIGEST_HEX = /^[0-9a-f]{64}$/;

export function digestString(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function safeRuleLabel(tool: string, prefixLength: number, prefixDigest: string): string {
  const kind = tool === "bash" ? "command" : "path";
  return `${tool} ${kind} prefix #${prefixDigest.slice(0, 8)} (${prefixLength} chars)`;
}

export interface PiAppendEntry {
  appendEntry?: (customType: string, data?: unknown) => void;
}

export interface SessionEntryView {
  id?: unknown;
  timestamp?: unknown;
  type?: unknown;
  customType?: unknown;
  data?: unknown;
}

export interface SessionManagerView {
  getBranch?: () => SessionEntryView[];
  getLeafId?: () => string | null;
  getSessionId?: () => string;
  getSessionFile?: () => string | undefined;
  getEntry?: (id: string) => SessionEntryView | undefined;
}

export interface SessionSnapshot {
  manager?: SessionManagerView;
  sessionId?: string;
  leafId?: string | null;
}

export type SaveStorage = "memory" | "deferred" | "accepted" | "failed";

export interface SaveResult {
  ok: boolean;
  storage: SaveStorage;
  changed: boolean;
  error?: string;
}

export interface SessionRuleView {
  id: string;
  tool: string;
  behavior: "deny" | "allow";
  kind: "prefix" | "target" | "allow";
  source: "user" | "legacy";
  label: string;
  scope: string;
  reason: string;
  guidance?: string;
  createdAt?: string;
  targetLabel?: string;
}

interface StoredRule {
  id: string;
  tool: string;
  behavior: "deny" | "allow";
  kind: "prefix" | "target" | "allow";
  source: "user" | "legacy";
  reason: string;
  guidance?: string;
  createdAt?: string;
  prefixLength?: number;
  prefixDigest?: string;
  workspaceDigest?: string;
  targetDigest?: string;
  paramsDigest?: string;
  targetLabel?: string;
}

export interface RuleMeta {
  id?: string;
  source?: "user" | "legacy";
  reason?: string;
  guidance?: string;
  createdAt?: string;
}

export interface TargetDenyInput {
  tool: string;
  workspaceDigest: string;
  targetDigest: string;
  targetLabel: string;
  reason: string;
  guidance?: string;
}

export interface AllowInput {
  tool: string;
  workspaceDigest: string;
  targetDigest: string;
  paramsDigest: string;
  targetLabel: string;
  reason: string;
}

function ruleToView(rule: StoredRule): SessionRuleView {
  let label: string;
  if (rule.kind === "prefix") {
    label = safeRuleLabel(rule.tool, rule.prefixLength ?? 0, rule.prefixDigest ?? "");
  } else if (rule.kind === "allow") {
    label = `${rule.tool} allow ${rule.targetLabel ?? "target (redacted)"}`;
  } else {
    label = `${rule.tool} target ${rule.targetLabel ?? "target (redacted)"}`;
  }
  const scope = rule.kind === "prefix"
    ? (rule.tool === "bash" ? "session command prefix" : "session path prefix")
    : rule.kind === "allow"
      ? "session exact target + parameters"
      : "session exact target";
  return {
    id: rule.id,
    tool: rule.tool,
    behavior: rule.behavior,
    kind: rule.kind,
    source: rule.source,
    label,
    scope,
    reason: rule.reason,
    guidance: rule.guidance,
    createdAt: rule.createdAt,
    targetLabel: rule.targetLabel,
  };
}

export class SessionRules {
  private rules: StoredRule[] = [];
  private fallbackSequence = 0;

  add(tool: string, prefix: string, meta: RuleMeta = {}): void {
    if (!tool || !prefix) return;
    this.addDigest(tool, prefix.length, digestString(prefix), meta);
  }

  addDigest(tool: string, prefixLength: number, prefixDigest: string, meta: RuleMeta = {}): void {
    if (!tool || !Number.isInteger(prefixLength) || prefixLength <= 0 || !RULE_DIGEST_HEX.test(prefixDigest)) return;
    const source = meta.source ?? (meta.id ? "user" : "legacy");
    this.rules.push({
      id: meta.id ?? `legacy:${this.fallbackSequence++}`,
      tool,
      behavior: "deny",
      kind: "prefix",
      source,
      reason: meta.reason ?? (source === "legacy" ? "Legacy session denial." : "User denied this operation in this session."),
      guidance: meta.guidance,
      createdAt: meta.createdAt,
      prefixLength,
      prefixDigest,
    });
  }

  addTargetDeny(input: TargetDenyInput & { id: string; source?: "user" | "legacy"; createdAt?: string }): void {
    if (!input.id || !input.tool || !RULE_DIGEST_HEX.test(input.workspaceDigest) || !RULE_DIGEST_HEX.test(input.targetDigest)) return;
    this.rules.push({
      id: input.id,
      tool: input.tool,
      behavior: "deny",
      kind: "target",
      source: input.source ?? "user",
      reason: input.reason || "User denied this target in this session.",
      guidance: input.guidance,
      createdAt: input.createdAt,
      workspaceDigest: input.workspaceDigest,
      targetDigest: input.targetDigest,
      targetLabel: input.targetLabel,
    });
  }

  addAllow(input: AllowInput & { id: string; source?: "user" | "legacy"; createdAt?: string }): void {
    if (
      !input.id ||
      !input.tool ||
      !RULE_DIGEST_HEX.test(input.workspaceDigest) ||
      !RULE_DIGEST_HEX.test(input.targetDigest) ||
      !RULE_DIGEST_HEX.test(input.paramsDigest)
    ) return;
    this.rules.push({
      id: input.id,
      tool: input.tool,
      behavior: "allow",
      kind: "allow",
      source: input.source ?? "user",
      reason: input.reason || "Allowed for this session with exact scope.",
      createdAt: input.createdAt,
      workspaceDigest: input.workspaceDigest,
      targetDigest: input.targetDigest,
      paramsDigest: input.paramsDigest,
      targetLabel: input.targetLabel,
    });
  }

  remove(id: string): boolean {
    if (!id) return false;
    const before = this.rules.length;
    this.rules = this.rules.filter((rule) => rule.id !== id);
    return this.rules.length !== before;
  }

  findDeny(tool: string, target: string): SessionRuleView | undefined {
    const match = this.rules.find((rule) =>
      rule.behavior === "deny" &&
      rule.kind === "prefix" &&
      rule.tool === tool &&
      typeof rule.prefixLength === "number" &&
      typeof rule.prefixDigest === "string" &&
      target.length >= rule.prefixLength &&
      digestString(target.slice(0, rule.prefixLength)) === rule.prefixDigest,
    );
    return match ? ruleToView(match) : undefined;
  }

  matches(tool: string, target: string): boolean {
    return Boolean(this.findDeny(tool, target));
  }

  findTargetDeny(tool: string, workspaceDigest: string, targetDigest: string): SessionRuleView | undefined {
    const match = this.rules.find((rule) =>
      rule.behavior === "deny" &&
      rule.kind === "target" &&
      rule.tool === tool &&
      rule.workspaceDigest === workspaceDigest &&
      rule.targetDigest === targetDigest,
    );
    return match ? ruleToView(match) : undefined;
  }

  hasTargetDeny(tool: string): boolean {
    return this.rules.some((rule) => rule.behavior === "deny" && rule.kind === "target" && rule.tool === tool);
  }

  findAllow(tool: string, workspaceDigest: string, targetDigest: string, paramsDigest: string): SessionRuleView | undefined {
    const match = this.rules.find((rule) =>
      rule.behavior === "allow" &&
      rule.kind === "allow" &&
      rule.tool === tool &&
      rule.workspaceDigest === workspaceDigest &&
      rule.targetDigest === targetDigest &&
      rule.paramsDigest === paramsDigest,
    );
    return match ? ruleToView(match) : undefined;
  }

  clear(): void {
    this.rules = [];
  }

  list(): SessionRuleView[] {
    return this.rules.map(ruleToView);
  }
}

type SessionRuleEntryData =
  | {
    op: "add";
    id: string;
    tool: string;
    prefixLength: number;
    prefixDigest: string;
    source: "user" | "legacy";
    reason: string;
    guidance?: string;
    createdAt: string;
  }
  | {
    op: "add";
    kind: "target";
    id: string;
    tool: string;
    workspaceDigest: string;
    targetDigest: string;
    targetLabel: string;
    source: "user" | "legacy";
    reason: string;
    guidance?: string;
    createdAt: string;
  }
  | {
    op: "allow";
    id: string;
    tool: string;
    workspaceDigest: string;
    targetDigest: string;
    paramsDigest: string;
    targetLabel: string;
    source: "user" | "legacy";
    reason: string;
    createdAt: string;
  }
  | { op: "revoke"; id: string }
  | { op: "clear" };

export function getSessionManager(ctx: unknown): SessionManagerView | undefined {
  if (!ctx || typeof ctx !== "object" || !("sessionManager" in ctx)) return undefined;
  const candidate = ctx.sessionManager;
  if (!candidate || typeof candidate !== "object") return undefined;
  const manager = candidate as SessionManagerView;
  return typeof manager.getBranch === "function" ? manager : undefined;
}

function isSessionRuleEntry(entry: SessionEntryView | undefined): entry is SessionEntryView {
  return Boolean(entry && entry.type === "custom" && entry.customType === SESSION_RULE_ENTRY_TYPE);
}

function isValidClearEntry(entry: SessionEntryView | undefined): boolean {
  if (!isSessionRuleEntry(entry) || !entry.data || typeof entry.data !== "object") return false;
  return (entry.data as { op?: unknown }).op === "clear";
}

function entryTime(entry: SessionEntryView): string | undefined {
  if (typeof entry.timestamp === "string" && entry.timestamp) return entry.timestamp;
  if (typeof entry.timestamp === "number" && Number.isFinite(entry.timestamp)) return new Date(entry.timestamp).toISOString();
  return undefined;
}

function applySessionRuleEntry(rules: SessionRules, entry: SessionEntryView | undefined, index: number): boolean {
  if (!isSessionRuleEntry(entry)) return true;
  if (!entry.data || typeof entry.data !== "object") return false;
  const data = entry.data as Record<string, unknown>;
  const legacyId = typeof entry.id === "string" && entry.id ? entry.id : `legacy:${index}`;
  if (data.op === "clear") {
    rules.clear();
    return true;
  }
  if (data.op === "revoke") {
    if (typeof data.id !== "string" || !data.id) return false;
    rules.remove(data.id);
    return true;
  }
  if (data.op === "allow") {
    if (
      typeof data.id !== "string" || !data.id ||
      typeof data.tool !== "string" || !data.tool ||
      typeof data.workspaceDigest !== "string" || !RULE_DIGEST_HEX.test(data.workspaceDigest) ||
      typeof data.targetDigest !== "string" || !RULE_DIGEST_HEX.test(data.targetDigest) ||
      typeof data.paramsDigest !== "string" || !RULE_DIGEST_HEX.test(data.paramsDigest) ||
      typeof data.targetLabel !== "string" || !data.targetLabel
    ) return false;
    rules.addAllow({
      id: data.id,
      tool: data.tool,
      workspaceDigest: data.workspaceDigest,
      targetDigest: data.targetDigest,
      paramsDigest: data.paramsDigest,
      targetLabel: sanitizeLine(data.targetLabel, 160),
      source: data.source === "legacy" ? "legacy" : "user",
      reason: typeof data.reason === "string" ? sanitizeLine(data.reason, 240) : "Allowed for this session with exact scope.",
      createdAt: typeof data.createdAt === "string" ? data.createdAt : entryTime(entry),
    });
    return true;
  }
  if (data.op !== "add" || typeof data.tool !== "string" || !data.tool) return false;
  if (data.kind === "target") {
    if (
      typeof data.id !== "string" || !data.id ||
      typeof data.workspaceDigest !== "string" || !RULE_DIGEST_HEX.test(data.workspaceDigest) ||
      typeof data.targetDigest !== "string" || !RULE_DIGEST_HEX.test(data.targetDigest) ||
      typeof data.targetLabel !== "string" || !data.targetLabel
    ) return false;
    rules.addTargetDeny({
      id: data.id,
      tool: data.tool,
      workspaceDigest: data.workspaceDigest,
      targetDigest: data.targetDigest,
      targetLabel: sanitizeLine(data.targetLabel, 160),
      source: data.source === "legacy" ? "legacy" : "user",
      reason: typeof data.reason === "string" ? sanitizeLine(data.reason, 240) : "User denied this target in this session.",
      guidance: typeof data.guidance === "string" ? sanitizeGuidance(data.guidance) : undefined,
      createdAt: typeof data.createdAt === "string" ? data.createdAt : entryTime(entry),
    });
    return true;
  }
  // Legacy raw prefix records are read without rewriting history.
  if (typeof data.prefix === "string" && data.prefix) {
    rules.add(data.tool, data.prefix, {
      id: legacyId,
      source: "legacy",
      reason: "Legacy session denial.",
      createdAt: entryTime(entry),
    });
    return true;
  }
  if (
    typeof data.prefixLength === "number" &&
    Number.isInteger(data.prefixLength) &&
    data.prefixLength > 0 &&
    typeof data.prefixDigest === "string" &&
    RULE_DIGEST_HEX.test(data.prefixDigest)
  ) {
    const hasIdentity = typeof data.id === "string" && data.id;
    const source = data.source === "user" || data.source === "legacy" ? data.source : hasIdentity ? "user" : "legacy";
    rules.addDigest(data.tool, data.prefixLength, data.prefixDigest, {
      id: hasIdentity ? data.id : legacyId,
      source,
      reason: typeof data.reason === "string" ? sanitizeLine(data.reason, 240) : undefined,
      guidance: typeof data.guidance === "string" ? sanitizeGuidance(data.guidance) : undefined,
      createdAt: typeof data.createdAt === "string" ? data.createdAt : entryTime(entry),
    });
    return true;
  }
  return false;
}

export function snapshotSession(ctx: unknown): SessionSnapshot {
  try {
    const manager = getSessionManager(ctx);
    return {
      manager,
      sessionId: typeof manager?.getSessionId === "function" ? manager.getSessionId() : undefined,
      leafId: typeof manager?.getLeafId === "function" ? manager.getLeafId() : undefined,
    };
  } catch {
    return {};
  }
}

export function sameSessionIdentity(ctx: unknown, snapshot: SessionSnapshot): boolean {
  if (!snapshot.manager) return true;
  try {
    const manager = getSessionManager(ctx);
    if (!manager || manager !== snapshot.manager) return false;
    if (typeof manager.getSessionId === "function" && manager.getSessionId() !== snapshot.sessionId) return false;
    return true;
  } catch {
    return false;
  }
}

export function sameActiveSession(ctx: unknown, snapshot: SessionSnapshot): boolean {
  if (!snapshot.manager) return true;
  try {
    const manager = getSessionManager(ctx);
    if (!manager || manager !== snapshot.manager) return false;
    if (typeof manager.getSessionId === "function" && manager.getSessionId() !== snapshot.sessionId) return false;
    if (typeof manager.getLeafId === "function" && manager.getLeafId() !== snapshot.leafId) return false;
    return true;
  } catch {
    return false;
  }
}

export function requestAborted(ctx: unknown): boolean {
  try {
    if (!ctx || typeof ctx !== "object" || !("signal" in ctx)) return false;
    const signal = ctx.signal;
    if (!signal || typeof signal !== "object" || !("aborted" in signal)) return false;
    return Boolean(signal.aborted);
  } catch {
    return true;
  }
}

export function appendSessionRuleEntry(pi: PiAppendEntry, ctx: unknown, data: SessionRuleEntryData): SaveResult {
  if (typeof pi.appendEntry !== "function") {
    return { ok: false, storage: "failed", changed: false, error: "session entry API unavailable" };
  }
  try {
    const manager = getSessionManager(ctx);
    const beforeLeaf = typeof manager?.getLeafId === "function" ? manager.getLeafId() : undefined;
    pi.appendEntry(SESSION_RULE_ENTRY_TYPE, data);
    if (manager) {
      const afterLeaf = typeof manager.getLeafId === "function" ? manager.getLeafId() : undefined;
      if (typeof manager.getLeafId === "function" && afterLeaf === beforeLeaf) {
        return { ok: false, storage: "failed", changed: false, error: "session entry was not accepted" };
      }
      if (typeof manager.getEntry === "function" && afterLeaf) {
        const entry = manager.getEntry(afterLeaf);
        if (!entry || entry.type !== "custom" || entry.customType !== SESSION_RULE_ENTRY_TYPE) {
          return { ok: false, storage: "failed", changed: false, error: "session entry was not accepted" };
        }
      }
    }
    const file = typeof manager?.getSessionFile === "function" ? manager.getSessionFile() : undefined;
    const storage: SaveStorage = !file ? "memory" : existsSync(file) ? "accepted" : "deferred";
    return { ok: true, storage, changed: true };
  } catch (error) {
    return {
      ok: false,
      storage: "failed",
      changed: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export function denialReason(base: string, save: SaveResult): string {
  if (!save.ok) return `${base} Rule was not saved; this operation is still blocked.`;
  if (save.storage === "memory") return `${base} Rule is in memory only and was not persisted.`;
  if (save.storage === "deferred") return `${base} Rule was accepted by the session but not written to disk yet.`;
  return base;
}

interface BranchRuleCache {
  sessionId: string | undefined;
  leafId: string | null;
  rules: SessionRules;
  restoreError?: string;
}

export class SessionRuleStore {
  private cache = new WeakMap<object, BranchRuleCache>();
  private fallback = new WeakMap<object, SessionRules>();

  rulesFor(ctx: unknown): SessionRules {
    const manager = getSessionManager(ctx);
    if (!manager) {
      if (ctx && typeof ctx === "object") {
        let rules = this.fallback.get(ctx);
        if (!rules) {
          rules = new SessionRules();
          this.fallback.set(ctx, rules);
        }
        return rules;
      }
      return new SessionRules();
    }
    const sessionId = typeof manager.getSessionId === "function" ? manager.getSessionId() : undefined;
    const leafId = typeof manager.getLeafId === "function" ? manager.getLeafId() : null;
    const cached = this.cache.get(manager as object);
    if (cached && cached.sessionId === sessionId && cached.leafId === leafId) return cached.rules;
    const rules = new SessionRules();
    const branch = typeof manager.getBranch === "function" ? manager.getBranch() : [];
    let lastClearIndex = -1;
    for (let i = 0; i < branch.length; i += 1) {
      if (isValidClearEntry(branch[i])) lastClearIndex = i;
    }
    let restoreError: string | undefined;
    for (let i = lastClearIndex + 1; i < branch.length; i += 1) {
      if (!applySessionRuleEntry(rules, branch[i], i)) {
        restoreError = "invalid session rule entry";
        break;
      }
    }
    this.cache.set(manager as object, { sessionId, leafId, rules, restoreError });
    return rules;
  }

  restoreFailed(ctx: unknown): boolean {
    const manager = getSessionManager(ctx);
    if (!manager) return false;
    this.rulesFor(ctx);
    return Boolean(this.cache.get(manager as object)?.restoreError);
  }

  add(ctx: unknown, pi: PiAppendEntry, tool: string, prefix: string, meta: RuleMeta = {}): SaveResult {
    const manager = getSessionManager(ctx);
    if (!manager) {
      this.rulesFor(ctx).add(tool, prefix, meta);
      return { ok: true, storage: "memory", changed: true };
    }
    if (!prefix) return { ok: false, storage: "failed", changed: false, error: "empty rule prefix" };
    const id = meta.id ?? randomUUID();
    const source = meta.source ?? "user";
    const reason = sanitizeLine(meta.reason ?? "User denied this operation in this session.", 240);
    return appendSessionRuleEntry(pi, ctx, {
      op: "add",
      id,
      tool,
      prefixLength: prefix.length,
      prefixDigest: digestString(prefix),
      source,
      reason,
      ...(meta.guidance ? { guidance: sanitizeGuidance(meta.guidance) } : {}),
      createdAt: meta.createdAt ?? new Date().toISOString(),
    });
  }

  addTargetDeny(ctx: unknown, pi: PiAppendEntry, input: TargetDenyInput): SaveResult {
    const manager = getSessionManager(ctx);
    if (!manager) {
      this.rulesFor(ctx).addTargetDeny({ ...input, id: randomUUID(), source: "user" });
      return { ok: true, storage: "memory", changed: true };
    }
    const id = randomUUID();
    const reason = sanitizeLine(input.reason, 240);
    return appendSessionRuleEntry(pi, ctx, {
      op: "add",
      kind: "target",
      id,
      tool: input.tool,
      workspaceDigest: input.workspaceDigest,
      targetDigest: input.targetDigest,
      targetLabel: sanitizeLine(input.targetLabel, 160),
      source: "user",
      reason,
      ...(input.guidance ? { guidance: sanitizeGuidance(input.guidance) } : {}),
      createdAt: new Date().toISOString(),
    });
  }

  addAllow(ctx: unknown, pi: PiAppendEntry, input: AllowInput): SaveResult {
    const manager = getSessionManager(ctx);
    if (!manager) {
      this.rulesFor(ctx).addAllow({ ...input, id: randomUUID(), source: "user" });
      return { ok: true, storage: "memory", changed: true };
    }
    const id = randomUUID();
    return appendSessionRuleEntry(pi, ctx, {
      op: "allow",
      id,
      tool: input.tool,
      workspaceDigest: input.workspaceDigest,
      targetDigest: input.targetDigest,
      paramsDigest: input.paramsDigest,
      targetLabel: sanitizeLine(input.targetLabel, 160),
      source: "user",
      reason: sanitizeLine(input.reason, 240),
      createdAt: new Date().toISOString(),
    });
  }

  revoke(ctx: unknown, pi: PiAppendEntry, id: string): SaveResult {
    const manager = getSessionManager(ctx);
    if (!manager) {
      const changed = this.rulesFor(ctx).remove(id);
      return { ok: true, storage: "memory", changed };
    }
    if (!id) return { ok: false, storage: "failed", changed: false, error: "empty rule id" };
    return appendSessionRuleEntry(pi, ctx, { op: "revoke", id });
  }

  clear(ctx: unknown, pi: PiAppendEntry): SaveResult {
    const manager = getSessionManager(ctx);
    if (!manager) {
      const rules = this.rulesFor(ctx);
      const changed = rules.list().length > 0;
      rules.clear();
      return { ok: true, storage: "memory", changed };
    }
    // Always append a valid clear when the user explicitly clears, even if no
    // valid rules were restored, so a prior corrupt record is bounded by it.
    return appendSessionRuleEntry(pi, ctx, { op: "clear" });
  }
}
