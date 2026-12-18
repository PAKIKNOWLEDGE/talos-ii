import { createRequire } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Type } from "typebox";
import {
  ExtensionRunner,
  SessionManager,
  createEventBus,
  defineTool,
  discoverAndLoadExtensions,
} from "@earendil-works/pi-coding-agent";
import type { ExtensionUIContext, ModelRegistry, ToolDefinition } from "@earendil-works/pi-coding-agent";

const PACK_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIST_ENTRY = join(PACK_ROOT, "dist", "permission-judge", "index.js");

export interface ToolCall {
  type: "toolCall";
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

interface BeforeToolCallContext {
  toolCall: ToolCall;
  args: Record<string, unknown>;
}

interface ToolCallResultPart {
  type?: string;
  text?: string;
}

export interface ToolCallOutcome {
  toolCall: ToolCall;
  result: {
    content?: ToolCallResultPart[];
  };
  isError: boolean;
}

interface RunToolCallOptions {
  tools: unknown[];
  assistantMessage: unknown;
  context: { messages: unknown[] };
  signal?: AbortSignal;
  beforeToolCall?: (context: BeforeToolCallContext) => Promise<unknown>;
}

type RunToolCall = (toolCall: ToolCall, options: RunToolCallOptions) => Promise<ToolCallOutcome>;

// pi-agent-core is a dependency of pi-coding-agent, not a direct pack dependency.
// Resolve it through the installed coding-agent package instead of adding one.
const piEntry = realpathSync(fileURLToPath(import.meta.resolve("@earendil-works/pi-coding-agent")));
const piRequire = createRequire(piEntry);
const agentCorePkg = piRequire.resolve("@earendil-works/pi-agent-core/package.json");
const agentCoreModule = (await import(
  pathToFileURL(join(dirname(agentCorePkg), "dist", "index.js")).href
)) as { runToolCall: RunToolCall };
const runToolCall = agentCoreModule.runToolCall;

export interface MarkerTool {
  tool: ToolDefinition;
  markerPath: string;
  executions(): number;
}

export function createMarkerTool(name: string, markerPath: string): MarkerTool {
  let count = 0;
  const tool = defineTool({
    name,
    label: name,
    description: "Test-only harmless tool. Writes a marker file; never executes command strings.",
    parameters: Type.Object({ command: Type.String() }),
    async execute(_toolCallId: string, params: { command: string }) {
      count += 1;
      writeFileSync(markerPath, params.command, "utf8");
      return {
        content: [{ type: "text", text: "marker written" }],
        details: {},
      };
    },
  });
  return { tool, markerPath, executions: () => count };
}

export function createWriteMarkerTool(markerPath: string): MarkerTool {
  let count = 0;
  const tool = defineTool({
    name: "write",
    label: "write",
    description: "Test-only harmless write tool. Writes supplied content to a controlled marker file.",
    parameters: Type.Object({ path: Type.String(), content: Type.String() }),
    async execute(_toolCallId: string, params: { path: string; content: string }) {
      count += 1;
      writeFileSync(markerPath, params.content, "utf8");
      return { content: [{ type: "text", text: "write marker written" }], details: {} };
    },
  });
  return { tool, markerPath, executions: () => count };
}

export function createEditMarkerTool(markerPath: string): MarkerTool {
  let count = 0;
  const tool = defineTool({
    name: "edit",
    label: "edit",
    description: "Test-only harmless edit tool. Writes supplied edit descriptions to a controlled marker file.",
    parameters: Type.Object({
      path: Type.String(),
      edits: Type.Array(Type.Object({ oldText: Type.String(), newText: Type.String() })),
    }),
    async execute(_toolCallId: string, params: { path: string; edits: Array<{ oldText: string; newText: string }> }) {
      count += 1;
      writeFileSync(markerPath, JSON.stringify(params.edits), "utf8");
      return { content: [{ type: "text", text: "edit marker written" }], details: {} };
    },
  });
  return { tool, markerPath, executions: () => count };
}

export function createReadMarkerTool(markerPath: string): MarkerTool {
  let count = 0;
  const tool = defineTool({
    name: "read",
    label: "read",
    description: "Test-only harmless read tool. Writes the requested path to a controlled marker file.",
    parameters: Type.Object({ path: Type.String() }),
    async execute(_toolCallId: string, params: { path: string }) {
      count += 1;
      writeFileSync(markerPath, params.path, "utf8");
      return { content: [{ type: "text", text: "read marker written" }], details: {} };
    },
  });
  return { tool, markerPath, executions: () => count };
}

export function makeReadToolCall(path: string, id = "read-1"): ToolCall {
  return {
    type: "toolCall",
    id,
    name: "read",
    arguments: { path },
  };
}

export function makeToolCall(command: string, id = "call-1"): ToolCall {
  return {
    type: "toolCall",
    id,
    name: "bash",
    arguments: { command },
  };
}

export function makeWriteToolCall(path: string, content: string, id = "write-1"): ToolCall {
  return {
    type: "toolCall",
    id,
    name: "write",
    arguments: { path, content },
  };
}

export function makeEditToolCall(
  path: string,
  edits: Array<{ oldText: string; newText: string }>,
  id = "edit-1",
): ToolCall {
  return {
    type: "toolCall",
    id,
    name: "edit",
    arguments: { path, edits },
  };
}

function makeAssistantMessage(toolCall: ToolCall) {
  return {
    role: "assistant" as const,
    content: [toolCall],
    api: "openai-completions",
    provider: "test",
    model: "scripted",
    usage: {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 0,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    },
    stopReason: "toolUse" as const,
    timestamp: Date.now(),
  };
}

export function resultText(outcome: ToolCallOutcome): string {
  return (outcome.result.content ?? [])
    .map((part) => (part.type === "text" ? part.text ?? "" : ""))
    .join("");
}

export async function runNativeToolCall(tool: ToolDefinition, toolCall: ToolCall): Promise<ToolCallOutcome> {
  return runToolCall(toolCall, {
    tools: [tool],
    assistantMessage: makeAssistantMessage(toolCall),
    context: { messages: [] },
  });
}

export interface JudgeCall {
  model: unknown;
  context: unknown;
  options: unknown;
}

export interface ApprovalCall {
  title: string;
  options: string[];
}

export interface SelectCall {
  title: string;
  options: string[];
}

export interface InputCall {
  title: string;
  placeholder?: string;
}

export interface StatusCall {
  key: string;
  text: string | undefined;
}

export type SelectAnswer = string | undefined | Promise<string | undefined>;
export type SelectHandler = (callIndex: number, title: string, options: string[]) => SelectAnswer;
export type SelectResult = SelectAnswer | SelectHandler;
export type InputAnswer = string | undefined | Promise<string | undefined>;
export type InputHandler = (callIndex: number, title: string) => InputAnswer;
export type InputResult = InputAnswer | InputHandler;

export interface PermissionHarnessOptions {
  judgeDecision: "allow" | "ask";
  selectResult?: SelectResult;
  inputResult?: InputResult;
  sessionManager?: SessionManager;
  cwd?: string;
  failAppendEntry?: boolean;
  hasUI?: boolean;
  approvalTimeoutMs?: number;
  signal?: AbortSignal;
}

export interface PermissionHarness {
  cwd: string;
  marker: MarkerTool;
  writeMarker: MarkerTool;
  editMarker: MarkerTool;
  readMarker: MarkerTool;
  judgeCalls: JudgeCall[];
  approvalCalls: ApprovalCall[];
  selectCalls: SelectCall[];
  inputCalls: InputCall[];
  statusCalls: StatusCall[];
  notifications: string[];
  readonly sessionManager: SessionManager;
  run(toolCall: ToolCall): Promise<ToolCallOutcome>;
  runCommand(args: string): Promise<void>;
  runNamedCommand(name: string, args: string): Promise<void>;
  activateSession(sessionManager: SessionManager): void;
  invalidateRunner(): void;
  setFailAppendEntry(fail: boolean): void;
  setSignal(signal: AbortSignal | undefined): void;
  dispose(): void;
}

export function appendUserMessage(sessionManager: SessionManager, text: string): string {
  const message = {
    role: "user",
    content: [{ type: "text", text }],
    timestamp: Date.now(),
  };
  return sessionManager.appendMessage(message as unknown as Parameters<SessionManager["appendMessage"]>[0]);
}

export interface TempWorkspace {
  root: string;
  cwd: string;
  sessionDir: string;
  cleanup(): void;
}

export function createTempWorkspace(prefix = "talos-perm-ws-"): TempWorkspace {
  const root = mkdtempSync(join(tmpdir(), prefix));
  const cwd = join(root, "workspace");
  const sessionDir = join(root, "sessions");
  mkdirSync(cwd, { recursive: true });
  mkdirSync(sessionDir, { recursive: true });
  return {
    root,
    cwd,
    sessionDir,
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

export interface FileSession {
  manager: SessionManager;
  file: string;
  userEntryId: string;
}

export function createFileSession(workspace: TempWorkspace, label: string): FileSession {
  const manager = SessionManager.create(workspace.cwd, workspace.sessionDir);
  const userEntryId = appendUserMessage(manager, label);
  const file = manager.getSessionFile();
  if (!file || !existsSync(file)) throw new Error("Persistent test session did not create its file");
  return { manager, file, userEntryId };
}

export function reopenFileSession(file: string, sessionDir: string): SessionManager {
  return SessionManager.open(file, sessionDir);
}

export interface DeferredFileSession {
  manager: SessionManager;
  file: string;
}

export function createDeferredFileSession(workspace: TempWorkspace): DeferredFileSession {
  const manager = SessionManager.create(workspace.cwd, workspace.sessionDir);
  const file = manager.getSessionFile();
  if (!file) throw new Error("Persistent test session did not assign a session file path");
  return { manager, file };
}

export interface ForkedFileSession {
  manager: SessionManager;
  file: string;
}

export function createForkedSessionFile(
  sourceFile: string,
  sessionDir: string,
  targetLeafId: string,
  cwd?: string,
): ForkedFileSession {
  // Mirrors AgentSessionRuntime.fork: open the parent file, then createBranchedSession.
  const manager = SessionManager.open(sourceFile, sessionDir, cwd);
  const file = manager.createBranchedSession(targetLeafId);
  if (!file) throw new Error("Failed to create forked session file");
  return { manager, file };
}

export function appendToolResultMessage(sessionManager: SessionManager, text: string): string {
  const message = {
    role: "toolResult",
    toolCallId: "tool-cache-1",
    toolName: "bash",
    content: [{ type: "text", text }],
    isError: false,
    timestamp: Date.now(),
  };
  return sessionManager.appendMessage(message as unknown as Parameters<SessionManager["appendMessage"]>[0]);
}

export async function waitFor(condition: () => boolean, timeoutMs = 2000): Promise<void> {
  const started = Date.now();
  while (!condition()) {
    if (Date.now() - started > timeoutMs) throw new Error("Timed out waiting for condition");
    const { promise, resolve } = Promise.withResolvers<void>();
    setTimeout(resolve, 0);
    await promise;
  }
}

async function withAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T | undefined> {
  if (!signal) return promise;
  if (signal.aborted) return undefined;
  return new Promise<T | undefined>((resolvePromise, rejectPromise) => {
    let done = false;
    const onAbort = () => {
      if (done) return;
      done = true;
      resolvePromise(undefined);
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        if (done) return;
        done = true;
        signal.removeEventListener("abort", onAbort);
        resolvePromise(value);
      },
      (error) => {
        if (done) return;
        done = true;
        signal.removeEventListener("abort", onAbort);
        rejectPromise(error);
      },
    );
  });
}

export async function createPermissionHarness(options: PermissionHarnessOptions): Promise<PermissionHarness> {
  if (!existsSync(DIST_ENTRY)) {
    throw new Error(`Built permission extension not found at ${DIST_ENTRY}. Run the unified offline test entry first.`);
  }

  const tempDir = mkdtempSync(join(tmpdir(), "talos-perm-pipe-"));
  const cwd = options.cwd ?? join(tempDir, "workspace");
  const agentDir = join(tempDir, "agent");
  mkdirSync(cwd, { recursive: true });
  mkdirSync(agentDir, { recursive: true });

  try {
    const bashMarker = createMarkerTool("bash", join(tempDir, "bash-marker.txt"));
    const writeMarker = createWriteMarkerTool(join(tempDir, "write-marker.txt"));
    const editMarker = createEditMarkerTool(join(tempDir, "edit-marker.txt"));
    const readMarker = createReadMarkerTool(join(tempDir, "read-marker.txt"));
    const tools = [bashMarker.tool, writeMarker.tool, editMarker.tool, readMarker.tool];

    let extensionEntry = DIST_ENTRY;
    if (options.approvalTimeoutMs !== undefined) {
      const extensionModule = join(PACK_ROOT, "dist", "permission-judge", "extension.js");
      const wrapperPath = join(tempDir, "permission-timeout-wrapper.mjs");
      writeFileSync(
        wrapperPath,
        `import { createPermissionJudgeExtension } from ${JSON.stringify(pathToFileURL(extensionModule).href)};\n` +
          `export default createPermissionJudgeExtension({ approvalTimeoutMs: ${Number(options.approvalTimeoutMs)} });\n`,
        "utf8",
      );
      extensionEntry = wrapperPath;
    }

    const loaded = await discoverAndLoadExtensions([extensionEntry], cwd, agentDir, createEventBus());
    if (loaded.errors.length > 0) {
      throw new Error(`Failed to load real permission extension: ${JSON.stringify(loaded.errors)}`);
    }
    if (loaded.extensions.length !== 1) {
      throw new Error(`Expected one loaded permission extension, got ${loaded.extensions.length}`);
    }

    const judgeCalls: JudgeCall[] = [];
    const approvalCalls: ApprovalCall[] = [];
    const selectCalls: SelectCall[] = [];
    const inputCalls: InputCall[] = [];
    const statusCalls: StatusCall[] = [];
    const notifications: string[] = [];
    let activeSessionManager = options.sessionManager ?? SessionManager.inMemory(cwd);
    let failAppendEntry = options.failAppendEntry === true;
    let activeSignal: AbortSignal | undefined = options.signal;

    const judgeModel = { provider: "test", id: "judge", cost: { input: 0, output: 0 } };
    const modelRegistry = {
      getAvailable: () => [judgeModel],
      find: (provider: string, id: string) =>
        provider === judgeModel.provider && id === judgeModel.id ? judgeModel : undefined,
      complete: async (model: unknown, context: unknown, requestOptions: unknown) => {
        judgeCalls.push({ model, context, options: requestOptions });
        const verdict = options.judgeDecision === "allow"
          ? { decision: "allow", reason: "judge allow" }
          : { decision: "ask", reason: "need approval" };
        return {
          role: "assistant",
          content: [{ type: "text", text: JSON.stringify(verdict) }],
          api: "openai-completions",
          provider: "test",
          model: "judge",
          usage: {
            input: 0,
            output: 0,
            cacheRead: 0,
            cacheWrite: 0,
            totalTokens: 0,
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
          },
          stopReason: "stop",
          timestamp: Date.now(),
        };
      },
    };

    const runner = new ExtensionRunner(
      loaded.extensions,
      loaded.runtime,
      cwd,
      activeSessionManager,
      modelRegistry as unknown as ModelRegistry,
    );

    runner.bindCore(
      {
        sendMessage: () => {},
        sendUserMessage: () => {},
        appendEntry: (customType: string, data: unknown) => {
          if (failAppendEntry) throw new Error("injected session storage failure");
          activeSessionManager.appendCustomEntry(customType, data);
        },
        appendUsage: () => {},
        setSessionName: () => {},
        getSessionName: () => activeSessionManager.getSessionName(),
        setLabel: () => {},
        getActiveTools: () => [],
        getAllTools: () => [],
        getSettings: () => ({} as never),
        setActiveTools: () => {},
        refreshTools: () => {},
        getCommands: () => [],
        setModel: async () => false,
        getThinkingLevel: () => "off",
        setThinkingLevel: () => {},
      },
      {
        getModel: () => undefined,
        getScopedModels: () => [],
        isIdle: () => true,
        isProjectTrusted: () => true,
        getSignal: () => activeSignal,
        abort: () => {},
        hasPendingMessages: () => false,
        shutdown: () => {},
        getContextUsage: () => undefined,
        compact: () => {},
        getSystemPrompt: () => "",
      },
    );

    const ui = {
      select: async (title: string, choices: string[], opts?: { signal?: AbortSignal }) => {
        const callIndex = selectCalls.length;
        selectCalls.push({ title, options: [...choices] });
        if (title.startsWith("Permission required")) {
          approvalCalls.push({ title, options: [...choices] });
        }
        const raw = typeof options.selectResult === "function"
          ? options.selectResult(callIndex, title, choices)
          : options.selectResult;
        const value = await withAbort(Promise.resolve(raw), opts?.signal);
        if (value === undefined) return undefined;
        if (choices.includes(value)) return value;
        return choices.find((option) => option.startsWith(value));
      },
      input: async (title: string, placeholder?: string, opts?: { signal?: AbortSignal }) => {
        const callIndex = inputCalls.length;
        inputCalls.push({ title, placeholder });
        const raw = typeof options.inputResult === "function"
          ? options.inputResult(callIndex, title)
          : options.inputResult;
        return withAbort(Promise.resolve(raw), opts?.signal);
      },
      confirm: async () => false,
      notify: (message: string) => {
        notifications.push(String(message));
      },
      setStatus: (key: string, text: string | undefined) => {
        statusCalls.push({ key, text });
      },
      custom: async () => undefined,
    } as unknown as ExtensionUIContext;

    if (options.hasUI === false) {
      runner.setUIContext(undefined as unknown as ExtensionUIContext, "print");
    } else {
      runner.setUIContext(ui, "tui");
    }

    const harness: PermissionHarness = {
      cwd,
      marker: bashMarker,
      writeMarker,
      editMarker,
      readMarker,
      judgeCalls,
      approvalCalls,
      selectCalls,
      inputCalls,
      statusCalls,
      notifications,
      get sessionManager() {
        return activeSessionManager;
      },
      async run(toolCall) {
        return runToolCall(toolCall, {
          tools,
          assistantMessage: makeAssistantMessage(toolCall),
          context: { messages: [] },
          signal: activeSignal,
          beforeToolCall: async (hookContext) => {
            return runner.emitToolCall({
              type: "tool_call",
              toolName: hookContext.toolCall.name,
              toolCallId: hookContext.toolCall.id,
              input: hookContext.args,
            });
          },
        });
      },
      async runCommand(args: string) {
        await harness.runNamedCommand("permission", args);
      },
      async runNamedCommand(name: string, args: string) {
        const command = runner.getCommand(name);
        if (!command) throw new Error(`${name} command not registered`);
        await command.handler(args, runner.createCommandContext());
      },
      activateSession(sessionManager: SessionManager) {
        activeSessionManager = sessionManager;
        // Host wiring stand-in: real pi creates a new runner on session switch; this keeps one
        // registered handler alive while changing the active session for the same-handler test.
        const runnerWithSession = runner as unknown as { sessionManager: SessionManager };
        runnerWithSession.sessionManager = sessionManager;
      },
      invalidateRunner() {
        runner.invalidate();
      },
      setFailAppendEntry(fail: boolean) {
        failAppendEntry = fail;
      },
      setSignal(signal: AbortSignal | undefined) {
        activeSignal = signal;
      },
      dispose() {
        rmSync(tempDir, { recursive: true, force: true });
      },
    };
    return harness;
  } catch (error) {
    rmSync(tempDir, { recursive: true, force: true });
    throw error;
  }
}
