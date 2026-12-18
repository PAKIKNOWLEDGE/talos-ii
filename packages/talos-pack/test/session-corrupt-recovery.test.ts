import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync } from "node:fs";
import type { SessionManager } from "@earendil-works/pi-coding-agent";
import {
  createFileSession,
  createPermissionHarness,
  createTempWorkspace,
  makeToolCall,
  reopenFileSession,
  resultText,
} from "./pi-harness.ts";
import type { PermissionHarness } from "./pi-harness.ts";

const RULE_TYPE = "talos.permission.session-rules";
const REQUEST = "npm publish";
const SAFE_LABEL = /^- bash command prefix #[0-9a-f]{8} \(\d+ chars\)$/;

function customRuleEntries(manager: SessionManager) {
  return manager.getEntries().filter((entry) => entry.type === "custom" && entry.customType === RULE_TYPE);
}

describe("corrupt session rule recovery", () => {
  it("blocks on corruption with zero valid rules, then recovers via explicit clear and survives reopen", async () => {
    const workspace = createTempWorkspace();
    let harness: PermissionHarness | undefined;
    let reopened: PermissionHarness | undefined;
    try {
      const session = createFileSession(workspace, "corrupt zero rules");
      session.manager.appendCustomEntry(RULE_TYPE, { op: "add", tool: "bash" });
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: (_callIndex, title) =>
          title.startsWith("Clear all") ? "Clear all session rules" : "Allow once",
        sessionManager: session.manager,
        cwd: workspace.cwd,
      });

      const blocked = await harness.run(makeToolCall(REQUEST, "corrupt-zero-1"));
      assert.equal(blocked.isError, true);
      assert.equal(harness.marker.executions(), 0);
      assert.equal(existsSync(harness.marker.markerPath), false);
      assert.equal(harness.judgeCalls.length, 0);
      assert.equal(harness.approvalCalls.length, 0);
      assert.match(resultText(blocked), /could not be restored/);
      await harness.runCommand("session-rules list");
      assert.equal(harness.notifications.at(-1), "Session rules could not be restored.");

      await harness.runCommand("session-rules delete");
      assert.equal(harness.notifications.at(-1), "Session rules cleared.");
      const entriesAfterClear = customRuleEntries(session.manager);
      assert.equal((entriesAfterClear.at(-1)?.data as { op?: unknown } | undefined)?.op, "clear");
      await harness.runCommand("session-rules list");
      assert.equal(harness.notifications.at(-1), "No session rules.");

      const recovered = await harness.run(makeToolCall(REQUEST, "corrupt-zero-2"));
      assert.equal(recovered.isError, false);
      assert.equal(harness.marker.executions(), 1);
      assert.equal(readFileSync(harness.marker.markerPath, "utf8"), REQUEST);
      assert.equal(harness.judgeCalls.length, 1);
      assert.equal(harness.approvalCalls.length, 1);
      harness.dispose();
      harness = undefined;

      reopened = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Allow once",
        sessionManager: reopenFileSession(session.file, workspace.sessionDir),
        cwd: workspace.cwd,
      });
      await reopened.runCommand("session-rules list");
      assert.equal(reopened.notifications.at(-1), "No session rules.");
      const afterReopen = await reopened.run(makeToolCall(REQUEST, "corrupt-zero-3"));
      assert.equal(afterReopen.isError, false);
      assert.equal(reopened.marker.executions(), 1);
      assert.equal(readFileSync(reopened.marker.markerPath, "utf8"), REQUEST);
      assert.equal(reopened.judgeCalls.length, 1);
      assert.equal(reopened.approvalCalls.length, 1);
    } finally {
      harness?.dispose();
      reopened?.dispose();
      workspace.cleanup();
    }
  });

  it("keeps corruption after a valid rule fail-closed until clear succeeds; other branch stays intact", async () => {
    const workspace = createTempWorkspace();
    let harness: PermissionHarness | undefined;
    let reopened: PermissionHarness | undefined;
    try {
      const session = createFileSession(workspace, "corrupt after valid rule");
      let nextSelect = "Deny for this session";
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: (_callIndex, title) =>
          title.startsWith("Clear all") ? "Clear all session rules" : nextSelect,
        sessionManager: session.manager,
        cwd: workspace.cwd,
      });
      const denied = await harness.run(makeToolCall(REQUEST, "corrupt-valid-1"));
      assert.equal(denied.isError, true);
      assert.equal(harness.marker.executions(), 0);
      assert.equal(harness.judgeCalls.length, 1);
      assert.equal(harness.approvalCalls.length, 1);
      const validRuleLeaf = session.manager.getLeafId();
      assert.ok(validRuleLeaf);

      session.manager.appendCustomEntry(RULE_TYPE, { op: "add", tool: "bash" });
      const corruptLeaf = session.manager.getLeafId();
      assert.ok(corruptLeaf && corruptLeaf !== validRuleLeaf);
      const corruptBlocked = await harness.run(makeToolCall(REQUEST, "corrupt-valid-2"));
      assert.equal(corruptBlocked.isError, true);
      assert.equal(harness.marker.executions(), 0);
      assert.equal(existsSync(harness.marker.markerPath), false);
      assert.equal(harness.judgeCalls.length, 1);
      assert.equal(harness.approvalCalls.length, 1);
      assert.match(resultText(corruptBlocked), /could not be restored/);
      await harness.runCommand("session-rules list");
      assert.equal(harness.notifications.at(-1), "Session rules could not be restored.");

      // The branch that does not contain the corrupt entry is unaffected.
      session.manager.branch(validRuleLeaf);
      await harness.runCommand("session-rules list");
      assert.match(harness.notifications.at(-1) ?? "", SAFE_LABEL);
      const otherBranch = await harness.run(makeToolCall(REQUEST, "corrupt-valid-other-branch"));
      assert.equal(otherBranch.isError, true);
      assert.equal(harness.marker.executions(), 0);
      assert.equal(harness.judgeCalls.length, 1);
      assert.equal(harness.approvalCalls.length, 1);
      assert.match(resultText(otherBranch), /user denied this command/);

      session.manager.branch(corruptLeaf);
      harness.setFailAppendEntry(true);
      await harness.runCommand("session-rules delete");
      assert.equal(harness.notifications.at(-1), "Failed to clear session rules: not saved.");
      await harness.runCommand("session-rules list");
      assert.equal(harness.notifications.at(-1), "Session rules could not be restored.");
      const stillBlocked = await harness.run(makeToolCall(REQUEST, "corrupt-valid-3"));
      assert.equal(stillBlocked.isError, true);
      assert.equal(harness.marker.executions(), 0);
      assert.equal(harness.judgeCalls.length, 1);
      assert.equal(harness.approvalCalls.length, 1);
      assert.match(resultText(stillBlocked), /could not be restored/);

      harness.setFailAppendEntry(false);
      await harness.runCommand("session-rules delete");
      assert.equal(harness.notifications.at(-1), "Session rules cleared.");
      await harness.runCommand("session-rules list");
      assert.equal(harness.notifications.at(-1), "No session rules.");

      nextSelect = "Allow once";
      const recovered = await harness.run(makeToolCall(REQUEST, "corrupt-valid-4"));
      assert.equal(recovered.isError, false);
      assert.equal(harness.marker.executions(), 1);
      assert.equal(readFileSync(harness.marker.markerPath, "utf8"), REQUEST);
      assert.equal(harness.judgeCalls.length, 2);
      assert.equal(harness.approvalCalls.length, 2);

      // Clearing the corrupt child does not alter the parent branch before the corrupt entry.
      session.manager.branch(validRuleLeaf);
      await harness.runCommand("session-rules list");
      assert.match(harness.notifications.at(-1) ?? "", SAFE_LABEL);
      rmSync(harness.marker.markerPath, { force: true });
      const parentStillDenied = await harness.run(makeToolCall(REQUEST, "corrupt-valid-5"));
      assert.equal(parentStillDenied.isError, true);
      assert.equal(harness.marker.executions(), 1);
      assert.equal(existsSync(harness.marker.markerPath), false);
      assert.equal(harness.judgeCalls.length, 2);
      assert.equal(harness.approvalCalls.length, 2);
      harness.dispose();
      harness = undefined;

      reopened = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Allow once",
        sessionManager: reopenFileSession(session.file, workspace.sessionDir),
        cwd: workspace.cwd,
      });
      await reopened.runCommand("session-rules list");
      assert.equal(reopened.notifications.at(-1), "No session rules.");
      const afterReopen = await reopened.run(makeToolCall(REQUEST, "corrupt-valid-6"));
      assert.equal(afterReopen.isError, false);
      assert.equal(reopened.marker.executions(), 1);
      assert.equal(readFileSync(reopened.marker.markerPath, "utf8"), REQUEST);
      assert.equal(reopened.judgeCalls.length, 1);
      assert.equal(reopened.approvalCalls.length, 1);
    } finally {
      harness?.dispose();
      reopened?.dispose();
      workspace.cleanup();
    }
  });

  it("blocks again when corruption is appended after a valid clear", async () => {
    const workspace = createTempWorkspace();
    let harness: PermissionHarness | undefined;
    let reopened: PermissionHarness | undefined;
    try {
      const session = createFileSession(workspace, "corrupt after clear");
      let nextSelect = "Deny for this session";
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: (_callIndex, title) =>
          title.startsWith("Clear all") ? "Clear all session rules" : nextSelect,
        sessionManager: session.manager,
        cwd: workspace.cwd,
      });
      const denied = await harness.run(makeToolCall(REQUEST, "corrupt-after-clear-1"));
      assert.equal(denied.isError, true);
      assert.equal(harness.judgeCalls.length, 1);
      assert.equal(harness.approvalCalls.length, 1);
      await harness.runCommand("session-rules delete");
      assert.equal(harness.notifications.at(-1), "Session rules cleared.");

      session.manager.appendCustomEntry(RULE_TYPE, { op: "add", tool: "bash" });
      await harness.runCommand("session-rules list");
      assert.equal(harness.notifications.at(-1), "Session rules could not be restored.");
      const blockedAgain = await harness.run(makeToolCall(REQUEST, "corrupt-after-clear-2"));
      assert.equal(blockedAgain.isError, true);
      assert.equal(harness.marker.executions(), 0);
      assert.equal(existsSync(harness.marker.markerPath), false);
      assert.equal(harness.judgeCalls.length, 1);
      assert.equal(harness.approvalCalls.length, 1);
      assert.match(resultText(blockedAgain), /could not be restored/);

      await harness.runCommand("session-rules delete");
      assert.equal(harness.notifications.at(-1), "Session rules cleared.");
      await harness.runCommand("session-rules list");
      assert.equal(harness.notifications.at(-1), "No session rules.");
      nextSelect = "Allow once";
      const recovered = await harness.run(makeToolCall(REQUEST, "corrupt-after-clear-3"));
      assert.equal(recovered.isError, false);
      assert.equal(harness.marker.executions(), 1);
      assert.equal(readFileSync(harness.marker.markerPath, "utf8"), REQUEST);
      assert.equal(harness.judgeCalls.length, 2);
      assert.equal(harness.approvalCalls.length, 2);
      harness.dispose();
      harness = undefined;

      reopened = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Allow once",
        sessionManager: reopenFileSession(session.file, workspace.sessionDir),
        cwd: workspace.cwd,
      });
      await reopened.runCommand("session-rules list");
      assert.equal(reopened.notifications.at(-1), "No session rules.");
      const afterReopen = await reopened.run(makeToolCall(REQUEST, "corrupt-after-clear-4"));
      assert.equal(afterReopen.isError, false);
      assert.equal(reopened.marker.executions(), 1);
      assert.equal(readFileSync(reopened.marker.markerPath, "utf8"), REQUEST);
      assert.equal(reopened.judgeCalls.length, 1);
      assert.equal(reopened.approvalCalls.length, 1);
    } finally {
      harness?.dispose();
      reopened?.dispose();
      workspace.cleanup();
    }
  });
});
