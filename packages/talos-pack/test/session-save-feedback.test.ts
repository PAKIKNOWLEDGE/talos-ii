import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import {
  appendUserMessage,
  createDeferredFileSession,
  createFileSession,
  createPermissionHarness,
  createTempWorkspace,
  makeToolCall,
  reopenFileSession,
  resultText,
} from "./pi-harness.ts";
import type { PermissionHarness } from "./pi-harness.ts";

const REQUEST = "npm publish";

describe("session rule save feedback", () => {
  it("reports deferred file creation, then persists the accepted rule after the first message", async () => {
    const workspace = createTempWorkspace();
    let harness: PermissionHarness | undefined;
    let reopened: PermissionHarness | undefined;
    try {
      const deferred = createDeferredFileSession(workspace);
      assert.equal(existsSync(deferred.file), false);
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Deny for this session",
        sessionManager: deferred.manager,
        cwd: workspace.cwd,
      });
      const denied = await harness.run(makeToolCall(REQUEST, "save-deferred-1"));
      assert.equal(denied.isError, true);
      assert.equal(harness.marker.executions(), 0);
      assert.equal(existsSync(harness.marker.markerPath), false);
      assert.match(resultText(denied), /accepted by the session but not written to disk yet/);
      assert.equal(existsSync(deferred.file), false);
      await harness.runCommand("session-rules list");
      assert.match(harness.notifications.at(-1) ?? "", /^- bash command prefix #[0-9a-f]{8} \(11 chars\)$/);

      appendUserMessage(deferred.manager, "first user message flushes the deferred file");
      assert.equal(existsSync(deferred.file), true);
      harness.dispose();
      harness = undefined;

      reopened = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Allow once",
        sessionManager: reopenFileSession(deferred.file, workspace.sessionDir),
        cwd: workspace.cwd,
      });
      const retry = await reopened.run(makeToolCall(REQUEST, "save-deferred-2"));
      assert.equal(retry.isError, true);
      assert.equal(reopened.marker.executions(), 0);
      assert.equal(existsSync(reopened.marker.markerPath), false);
      assert.equal(reopened.judgeCalls.length, 0);
      assert.equal(reopened.approvalCalls.length, 0);
      assert.match(resultText(retry), /user denied this command/);
    } finally {
      harness?.dispose();
      reopened?.dispose();
      workspace.cleanup();
    }
  });

  it("uses conservative accepted wording on an existing session file", async () => {
    const workspace = createTempWorkspace();
    let harness: PermissionHarness | undefined;
    let reopened: PermissionHarness | undefined;
    try {
      const session = createFileSession(workspace, "normal save session");
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Deny for this session",
        sessionManager: session.manager,
        cwd: workspace.cwd,
      });
      const denied = await harness.run(makeToolCall(REQUEST, "save-normal-1"));
      assert.equal(denied.isError, true);
      assert.equal(harness.marker.executions(), 0);
      const text = resultText(denied);
      assert.equal(text.includes("not saved"), false);
      assert.equal(text.includes("memory only"), false);
      assert.equal(text.includes("not written to disk yet"), false);
      assert.equal(existsSync(session.file), true);

      harness.dispose();
      harness = undefined;
      reopened = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Allow once",
        sessionManager: reopenFileSession(session.file, workspace.sessionDir),
        cwd: workspace.cwd,
      });
      const retry = await reopened.run(makeToolCall(REQUEST, "save-normal-2"));
      assert.equal(retry.isError, true);
      assert.equal(reopened.marker.executions(), 0);
      assert.equal(existsSync(reopened.marker.markerPath), false);
      assert.equal(reopened.judgeCalls.length, 0);
      assert.equal(reopened.approvalCalls.length, 0);
    } finally {
      harness?.dispose();
      reopened?.dispose();
      workspace.cleanup();
    }
  });
});
