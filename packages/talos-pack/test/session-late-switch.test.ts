import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  createFileSession,
  createPermissionHarness,
  createTempWorkspace,
  makeToolCall,
  resultText,
  waitFor,
} from "./pi-harness.ts";
import type { PermissionHarness } from "./pi-harness.ts";

const REQUEST = "npm publish";

describe("session switch while approval is pending", () => {
  it("late allow does not execute or pollute the new session", async () => {
    const workspace = createTempWorkspace();
    let harness: PermissionHarness | undefined;
    try {
      const sessionA = createFileSession(workspace, "late allow A");
      const sessionB = createFileSession(workspace, "late allow B");
      const gate = Promise.withResolvers<string | undefined>();
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: (callIndex) => (callIndex === 0 ? gate.promise : "Allow once"),
        sessionManager: sessionA.manager,
        cwd: workspace.cwd,
      });

      const pending = harness.run(makeToolCall(REQUEST, "late-allow-a-1"));
      await waitFor(() => harness!.approvalCalls.length === 1);
      harness.activateSession(sessionB.manager);
      gate.resolve("Allow once");
      const stale = await pending;
      assert.equal(stale.isError, true);
      assert.equal(harness.marker.executions(), 0);
      assert.equal(existsSync(harness.marker.markerPath), false);
      assert.match(resultText(stale), /session or branch changed/);

      await harness.runCommand("session-rules list");
      assert.equal(harness.notifications.at(-1), "No session rules.");
      harness.activateSession(sessionA.manager);
      await harness.runCommand("session-rules list");
      assert.equal(harness.notifications.at(-1), "No session rules.");

      harness.activateSession(sessionB.manager);
      const fresh = await harness.run(makeToolCall(REQUEST, "late-allow-b-1"));
      assert.equal(fresh.isError, false);
      assert.equal(harness.marker.executions(), 1);
      assert.equal(readFileSync(harness.marker.markerPath, "utf8"), REQUEST);
      assert.equal(harness.judgeCalls.length, 2);
      assert.equal(harness.approvalCalls.length, 2);
    } finally {
      harness?.dispose();
      workspace.cleanup();
    }
  });

  it("late deny does not write a rule into the new session", async () => {
    const workspace = createTempWorkspace();
    let harness: PermissionHarness | undefined;
    try {
      const sessionA = createFileSession(workspace, "late deny A");
      const sessionB = createFileSession(workspace, "late deny B");
      const gate = Promise.withResolvers<string | undefined>();
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: (callIndex) => (callIndex === 0 ? gate.promise : "Allow once"),
        sessionManager: sessionA.manager,
        cwd: workspace.cwd,
      });

      const pending = harness.run(makeToolCall(REQUEST, "late-deny-a-1"));
      await waitFor(() => harness!.approvalCalls.length === 1);
      harness.activateSession(sessionB.manager);
      gate.resolve("Deny for this session");
      const stale = await pending;
      assert.equal(stale.isError, true);
      assert.equal(harness.marker.executions(), 0);
      assert.equal(existsSync(harness.marker.markerPath), false);
      assert.match(resultText(stale), /session or branch changed/);

      await harness.runCommand("session-rules list");
      assert.equal(harness.notifications.at(-1), "No session rules.");
      harness.activateSession(sessionA.manager);
      await harness.runCommand("session-rules list");
      assert.equal(harness.notifications.at(-1), "No session rules.");

      harness.activateSession(sessionB.manager);
      const fresh = await harness.run(makeToolCall(REQUEST, "late-deny-b-1"));
      assert.equal(fresh.isError, false);
      assert.equal(harness.marker.executions(), 1);
      assert.equal(readFileSync(harness.marker.markerPath, "utf8"), REQUEST);
      assert.equal(harness.judgeCalls.length, 2);
      assert.equal(harness.approvalCalls.length, 2);
    } finally {
      harness?.dispose();
      workspace.cleanup();
    }
  });

  it("stale runner invalidation during approval cannot execute or write a rule", async () => {
    const workspace = createTempWorkspace();
    let oldHarness: PermissionHarness | undefined;
    let newHarness: PermissionHarness | undefined;
    try {
      const sessionA = createFileSession(workspace, "invalidated A");
      const sessionB = createFileSession(workspace, "invalidated B");
      const gate = Promise.withResolvers<string | undefined>();
      oldHarness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: () => gate.promise,
        sessionManager: sessionA.manager,
        cwd: workspace.cwd,
      });
      newHarness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Allow once",
        sessionManager: sessionB.manager,
        cwd: workspace.cwd,
      });

      const pending = oldHarness.run(makeToolCall(REQUEST, "invalidated-a-1"));
      await waitFor(() => oldHarness!.approvalCalls.length === 1);
      oldHarness.invalidateRunner();
      gate.resolve("Allow once");
      const stale = await pending;
      assert.equal(stale.isError, true);
      assert.equal(oldHarness.marker.executions(), 0);
      assert.equal(existsSync(oldHarness.marker.markerPath), false);
      assert.match(resultText(stale), /session or branch changed/);
      assert.equal(sessionA.manager.getEntries().some((entry) => entry.type === "custom"), false);

      await newHarness.runCommand("session-rules list");
      assert.equal(newHarness.notifications.at(-1), "No session rules.");
      const fresh = await newHarness.run(makeToolCall(REQUEST, "invalidated-b-1"));
      assert.equal(fresh.isError, false);
      assert.equal(newHarness.marker.executions(), 1);
      assert.equal(readFileSync(newHarness.marker.markerPath, "utf8"), REQUEST);
      assert.equal(newHarness.judgeCalls.length, 1);
      assert.equal(newHarness.approvalCalls.length, 1);
    } finally {
      oldHarness?.dispose();
      newHarness?.dispose();
      workspace.cleanup();
    }
  });
});
