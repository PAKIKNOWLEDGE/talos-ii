import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import {
  appendToolResultMessage,
  appendUserMessage,
  createFileSession,
  createPermissionHarness,
  createTempWorkspace,
  makeToolCall,
} from "./pi-harness.ts";
import type { PermissionHarness } from "./pi-harness.ts";

const REQUEST = "npm publish";

describe("session rule branch cache sample", () => {
  it("counts getBranch calls and traversed entries for fixed leaf and normal append groups", async () => {
    const workspace = createTempWorkspace();
    let harness: PermissionHarness | undefined;
    try {
      const session = createFileSession(workspace, "cache sample session");
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Deny for this session",
        sessionManager: session.manager,
        cwd: workspace.cwd,
      });
      const denied = await harness.run(makeToolCall(REQUEST, "cache-deny-1"));
      assert.equal(denied.isError, true);
      assert.equal(harness.judgeCalls.length, 1);
      assert.equal(harness.approvalCalls.length, 1);
      assert.equal(session.manager.getBranch().length, 2);

      const manager = session.manager;
      const originalGetBranch = manager.getBranch.bind(manager);
      let branchCalls = 0;
      let traversedEntries = 0;
      manager.getBranch = (leafId?: string) => {
        const branch = originalGetBranch(leafId);
        branchCalls += 1;
        traversedEntries += branch.length;
        return branch;
      };

      for (let i = 0; i < 5; i += 1) {
        const blocked = await harness.run(makeToolCall(REQUEST, `cache-fixed-${i}`));
        assert.equal(blocked.isError, true);
        assert.equal(harness.marker.executions(), 0);
        assert.equal(existsSync(harness.marker.markerPath), false);
      }
      assert.equal(branchCalls, 1);
      assert.equal(traversedEntries, 2);

      appendUserMessage(manager, "normal user message");
      assert.equal(originalGetBranch().length, 3);
      for (let i = 0; i < 3; i += 1) {
        const blocked = await harness.run(makeToolCall(REQUEST, `cache-after-message-${i}`));
        assert.equal(blocked.isError, true);
        assert.equal(harness.marker.executions(), 0);
      }
      assert.equal(branchCalls, 2);
      assert.equal(traversedEntries, 5);

      appendToolResultMessage(manager, "normal tool result");
      assert.equal(originalGetBranch().length, 4);
      for (let i = 0; i < 3; i += 1) {
        const blocked = await harness.run(makeToolCall(REQUEST, `cache-after-tool-${i}`));
        assert.equal(blocked.isError, true);
        assert.equal(harness.marker.executions(), 0);
      }
      assert.equal(branchCalls, 3);
      assert.equal(traversedEntries, 9);
      assert.equal(harness.judgeCalls.length, 1);
      assert.equal(harness.approvalCalls.length, 1);
    } finally {
      harness?.dispose();
      workspace.cleanup();
    }
  });
});
