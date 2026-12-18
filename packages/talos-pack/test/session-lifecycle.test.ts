import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import {
  appendUserMessage,
  createFileSession,
  createPermissionHarness,
  createTempWorkspace,
  makeToolCall,
  reopenFileSession,
  resultText,
} from "./pi-harness.ts";
import type { PermissionHarness } from "./pi-harness.ts";

const REQUEST = "npm publish";

describe("session rule lifecycle", () => {
  it("keeps a denial across extension reload on the same session manager", async () => {
    const workspace = createTempWorkspace();
    let first: PermissionHarness | undefined;
    let second: PermissionHarness | undefined;
    try {
      const session = createFileSession(workspace, "reload session");
      first = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Deny for this session",
        sessionManager: session.manager,
        cwd: workspace.cwd,
      });
      const denied = await first.run(makeToolCall(REQUEST, "reload-deny-1"));
      assert.equal(denied.isError, true);
      assert.equal(first.marker.executions(), 0);
      first.dispose();
      first = undefined;

      second = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Allow once",
        sessionManager: session.manager,
        cwd: workspace.cwd,
      });
      const retry = await second.run(makeToolCall(REQUEST, "reload-deny-2"));
      assert.equal(retry.isError, true);
      assert.equal(second.marker.executions(), 0);
      assert.equal(existsSync(second.marker.markerPath), false);
      assert.equal(second.judgeCalls.length, 0);
      assert.equal(second.approvalCalls.length, 0);
      assert.match(resultText(retry), /user denied this command/);
      await second.runCommand("session-rules list");
      assert.match(second.notifications.at(-1) ?? "", /- bash command prefix #[0-9a-f]{8} \(11 chars\)/);
      assert.equal((second.notifications.at(-1) ?? "").includes("npm publish"), false);
    } finally {
      first?.dispose();
      second?.dispose();
      workspace.cleanup();
    }
  });

  it("keeps a denial after closing and reopening from the temporary session file", async () => {
    const workspace = createTempWorkspace();
    let first: PermissionHarness | undefined;
    let reopened: PermissionHarness | undefined;
    try {
      const session = createFileSession(workspace, "reopen session");
      first = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Deny for this session",
        sessionManager: session.manager,
        cwd: workspace.cwd,
      });
      const denied = await first.run(makeToolCall(REQUEST, "reopen-deny-1"));
      assert.equal(denied.isError, true);
      assert.equal(first.marker.executions(), 0);
      first.dispose();
      first = undefined;

      const manager = reopenFileSession(session.file, workspace.sessionDir);
      reopened = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Allow once",
        sessionManager: manager,
        cwd: workspace.cwd,
      });
      const retry = await reopened.run(makeToolCall(REQUEST, "reopen-deny-2"));
      assert.equal(retry.isError, true);
      assert.equal(reopened.marker.executions(), 0);
      assert.equal(existsSync(reopened.marker.markerPath), false);
      assert.equal(reopened.judgeCalls.length, 0);
      assert.equal(reopened.approvalCalls.length, 0);
      assert.match(resultText(retry), /user denied this command/);
      await reopened.runCommand("session-rules list");
      assert.match(reopened.notifications.at(-1) ?? "", /- bash command prefix #[0-9a-f]{8} \(11 chars\)/);
      assert.equal((reopened.notifications.at(-1) ?? "").includes("npm publish"), false);
    } finally {
      first?.dispose();
      reopened?.dispose();
      workspace.cleanup();
    }
  });

  it("keeps a denial across compaction without calling a model", async () => {
    const workspace = createTempWorkspace();
    let harness: PermissionHarness | undefined;
    try {
      const session = createFileSession(workspace, "compaction session");
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Deny for this session",
        sessionManager: session.manager,
        cwd: workspace.cwd,
      });
      const denied = await harness.run(makeToolCall(REQUEST, "compact-deny-1"));
      assert.equal(denied.isError, true);
      assert.equal(harness.marker.executions(), 0);

      const keptEntryId = appendUserMessage(session.manager, "message after denial");
      const rawBranch = session.manager.getBranch();
      assert.ok(rawBranch.some((entry) => entry.type === "custom"));
      session.manager.appendCompaction("compaction summary; no model call", keptEntryId, 100);
      const contextEntries = session.manager.buildContextEntries();
      assert.equal(contextEntries.some((entry) => entry.type === "custom"), false);
      assert.ok(session.manager.getBranch().some((entry) => entry.type === "custom"));

      const retry = await harness.run(makeToolCall(REQUEST, "compact-deny-2"));
      assert.equal(retry.isError, true);
      assert.equal(harness.marker.executions(), 0);
      assert.equal(existsSync(harness.marker.markerPath), false);
      assert.equal(harness.judgeCalls.length, 1);
      assert.equal(harness.approvalCalls.length, 1);
      assert.match(resultText(retry), /user denied this command/);
    } finally {
      harness?.dispose();
      workspace.cleanup();
    }
  });
});
