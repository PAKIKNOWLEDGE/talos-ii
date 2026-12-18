import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync } from "node:fs";
import {
  createFileSession,
  createPermissionHarness,
  createTempWorkspace,
  makeToolCall,
  resultText,
} from "./pi-harness.ts";
import type { PermissionHarness } from "./pi-harness.ts";

const REQUEST = "npm publish";

describe("session rule isolation", () => {
  it("same process independent loads: A deny, B allow, return to A blocked", async () => {
    const workspace = createTempWorkspace();
    let a: PermissionHarness | undefined;
    let b: PermissionHarness | undefined;
    try {
      const sessionA = createFileSession(workspace, "session A");
      const sessionB = createFileSession(workspace, "session B");
      a = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Deny for this session",
        sessionManager: sessionA.manager,
        cwd: workspace.cwd,
      });
      b = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Allow once",
        sessionManager: sessionB.manager,
        cwd: workspace.cwd,
      });

      const a1 = await a.run(makeToolCall(REQUEST, "isolation-a-1"));
      assert.equal(a1.isError, true);
      assert.equal(a.marker.executions(), 0);
      assert.equal(existsSync(a.marker.markerPath), false);
      assert.equal(a.judgeCalls.length, 1);
      assert.equal(a.approvalCalls.length, 1);
      await a.runCommand("session-rules list");
      assert.match(a.notifications.at(-1) ?? "", /- bash command prefix #[0-9a-f]{8} \(11 chars\)/);
      assert.equal((a.notifications.at(-1) ?? "").includes("npm publish"), false);

      const b1 = await b.run(makeToolCall(REQUEST, "isolation-b-1"));
      assert.equal(b1.isError, false);
      assert.equal(b.marker.executions(), 1);
      assert.equal(readFileSync(b.marker.markerPath, "utf8"), REQUEST);
      assert.equal(b.judgeCalls.length, 1);
      assert.equal(b.approvalCalls.length, 1);
      await b.runCommand("session-rules list");
      assert.equal(b.notifications.at(-1), "No session rules.");

      const a2 = await a.run(makeToolCall(REQUEST, "isolation-a-2"));
      assert.equal(a2.isError, true);
      assert.equal(a.marker.executions(), 0);
      assert.equal(existsSync(a.marker.markerPath), false);
      assert.equal(a.judgeCalls.length, 1);
      assert.equal(a.approvalCalls.length, 1);
      assert.match(resultText(a2), /user denied this command/);
    } finally {
      a?.dispose();
      b?.dispose();
      workspace.cleanup();
    }
  });

  it("same registered handler switching active sessions: A deny, B allow, back to A blocked", async () => {
    const workspace = createTempWorkspace();
    let harness: PermissionHarness | undefined;
    try {
      const sessionA = createFileSession(workspace, "switch A");
      const sessionB = createFileSession(workspace, "switch B");
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: (callIndex) => (callIndex === 0 ? "Deny for this session" : "Allow once"),
        sessionManager: sessionA.manager,
        cwd: workspace.cwd,
      });

      const a1 = await harness.run(makeToolCall(REQUEST, "switch-a-1"));
      assert.equal(a1.isError, true);
      assert.equal(harness.marker.executions(), 0);
      assert.equal(harness.judgeCalls.length, 1);
      assert.equal(harness.approvalCalls.length, 1);

      harness.activateSession(sessionB.manager);
      const b1 = await harness.run(makeToolCall(REQUEST, "switch-b-1"));
      assert.equal(b1.isError, false);
      assert.equal(harness.marker.executions(), 1);
      assert.equal(readFileSync(harness.marker.markerPath, "utf8"), REQUEST);
      assert.equal(harness.judgeCalls.length, 2);
      assert.equal(harness.approvalCalls.length, 2);
      await harness.runCommand("session-rules list");
      assert.equal(harness.notifications.at(-1), "No session rules.");

      harness.activateSession(sessionA.manager);
      rmSync(harness.marker.markerPath, { force: true });
      const a2 = await harness.run(makeToolCall(REQUEST, "switch-a-2"));
      assert.equal(a2.isError, true);
      assert.equal(harness.marker.executions(), 1);
      assert.equal(existsSync(harness.marker.markerPath), false);
      assert.equal(harness.judgeCalls.length, 2);
      assert.equal(harness.approvalCalls.length, 2);
      assert.match(resultText(a2), /user denied this command/);
      await harness.runCommand("session-rules list");
      assert.match(harness.notifications.at(-1) ?? "", /- bash command prefix #[0-9a-f]{8} \(11 chars\)/);
      assert.equal((harness.notifications.at(-1) ?? "").includes("npm publish"), false);
    } finally {
      harness?.dispose();
      workspace.cleanup();
    }
  });

  it("in-memory sessions isolate rules and report that rules were not persisted", async () => {
    let a: PermissionHarness | undefined;
    let b: PermissionHarness | undefined;
    try {
      a = await createPermissionHarness({ judgeDecision: "ask", selectResult: "Deny for this session" });
      b = await createPermissionHarness({ judgeDecision: "ask", selectResult: "Allow once" });

      const a1 = await a.run(makeToolCall(REQUEST, "memory-a-1"));
      assert.equal(a1.isError, true);
      assert.equal(a.marker.executions(), 0);
      assert.equal(a.judgeCalls.length, 1);
      assert.equal(a.approvalCalls.length, 1);
      assert.match(resultText(a1), /memory only/i);
      assert.match(resultText(a1), /not persisted/i);

      const b1 = await b.run(makeToolCall(REQUEST, "memory-b-1"));
      assert.equal(b1.isError, false);
      assert.equal(b.marker.executions(), 1);
      assert.equal(readFileSync(b.marker.markerPath, "utf8"), REQUEST);
      assert.equal(b.judgeCalls.length, 1);
      assert.equal(b.approvalCalls.length, 1);

      const a2 = await a.run(makeToolCall(REQUEST, "memory-a-2"));
      assert.equal(a2.isError, true);
      assert.equal(a.marker.executions(), 0);
      assert.equal(existsSync(a.marker.markerPath), false);
      assert.equal(a.judgeCalls.length, 1);
      assert.equal(a.approvalCalls.length, 1);
    } finally {
      a?.dispose();
      b?.dispose();
    }
  });
});
