import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  createFileSession,
  createPermissionHarness,
  createTempWorkspace,
  makeToolCall,
  reopenFileSession,
} from "./pi-harness.ts";
import type { PermissionHarness } from "./pi-harness.ts";

const REQUEST = "npm publish";

describe("existing session-rules list/delete semantics", () => {
  it("lists and clears only the current branch, and clear survives reopen without auto-allowing", async () => {
    const workspace = createTempWorkspace();
    let first: PermissionHarness | undefined;
    let reopened: PermissionHarness | undefined;
    try {
      const session = createFileSession(workspace, "rules command session");
      first = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: (_callIndex, title) =>
          title.startsWith("Clear all") ? "Clear all session rules" : "Deny for this session",
        sessionManager: session.manager,
        cwd: workspace.cwd,
      });
      const denied = await first.run(makeToolCall(REQUEST, "command-deny-1"));
      assert.equal(denied.isError, true);
      assert.equal(first.marker.executions(), 0);
      await first.runCommand("session-rules list");
      assert.match(first.notifications.at(-1) ?? "", /- bash command prefix #[0-9a-f]{8} \(11 chars\)/);
      assert.equal((first.notifications.at(-1) ?? "").includes("npm publish"), false);

      await first.runCommand("session-rules delete");
      assert.ok(first.selectCalls.some((call) => call.title.startsWith("Clear all")));
      assert.equal(first.notifications.at(-1), "Session rules cleared.");
      await first.runCommand("session-rules list");
      assert.equal(first.notifications.at(-1), "No session rules.");
      first.dispose();
      first = undefined;

      const manager = reopenFileSession(session.file, workspace.sessionDir);
      reopened = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Allow once",
        sessionManager: manager,
        cwd: workspace.cwd,
      });
      await reopened.runCommand("session-rules list");
      assert.equal(reopened.notifications.at(-1), "No session rules.");

      const afterReopen = await reopened.run(makeToolCall(REQUEST, "command-after-reopen-1"));
      assert.equal(afterReopen.isError, false);
      assert.equal(reopened.marker.executions(), 1);
      assert.equal(readFileSync(reopened.marker.markerPath, "utf8"), REQUEST);
      assert.equal(reopened.judgeCalls.length, 1);
      assert.equal(reopened.approvalCalls.length, 1);
    } finally {
      first?.dispose();
      reopened?.dispose();
      workspace.cleanup();
    }
  });
});
