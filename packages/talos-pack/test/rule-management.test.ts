import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  createFileSession,
  createForkedSessionFile,
  createPermissionHarness,
  createTempWorkspace,
  makeToolCall,
  makeWriteToolCall,
  reopenFileSession,
  resultText,
} from "./pi-harness.ts";
import type { PermissionHarness } from "./pi-harness.ts";

const RULE_TYPE = "talos.permission.session-rules";

function ruleRecords(harness: PermissionHarness) {
  return harness.sessionManager
    .getEntries()
    .filter((entry) => entry.type === "custom" && entry.customType === RULE_TYPE)
    .map((entry) => ({ entry, data: entry.data as Record<string, unknown> }));
}

describe("session rule management", () => {
  it("filters and revokes one rule by stable ID, keeps the other, and survives reopen and rollback", async () => {
    const workspace = createTempWorkspace();
    let harness: PermissionHarness | undefined;
    let reopened: PermissionHarness | undefined;
    try {
      const session = createFileSession(workspace, "rule management session");
      let approvalChoice = "Deny for this session";
      let selectedRuleId = "";
      let clearChoice = "Cancel";
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: (_callIndex, title, options) => {
          if (title.startsWith("Permission required")) return approvalChoice;
          if (title.startsWith("Session rules: filter by behavior")) return "Deny only";
          if (title.startsWith("Session rules: filter by source")) return "User";
          if (title === "Select a session rule") return options.find((option) => option.includes(selectedRuleId)) ?? "Cancel";
          if (title.startsWith("Session rule\n")) return "Revoke this rule";
          if (title.startsWith("Revoke this rule?")) return "Revoke rule";
          if (title.startsWith("Clear all")) return clearChoice;
          return undefined;
        },
        sessionManager: session.manager,
        cwd: workspace.cwd,
      });

      const denyA = await harness.run(makeWriteToolCall("a.txt", "A", "manage-deny-a"));
      assert.equal(denyA.isError, true);
      const denyB = await harness.run(makeWriteToolCall("b.txt", "B", "manage-deny-b"));
      assert.equal(denyB.isError, true);
      assert.equal(harness.writeMarker.executions(), 0);
      const beforeRevokeLeaf = session.manager.getLeafId();
      assert.ok(beforeRevokeLeaf);

      const records = ruleRecords(harness);
      const idA = String(records.find((item) => item.data.targetLabel === "a.txt")?.data.id);
      const idB = String(records.find((item) => item.data.targetLabel === "b.txt")?.data.id);
      assert.ok(idA && idB && idA !== idB);

      selectedRuleId = idA;
      await harness.runNamedCommand("rules", "");
      assert.equal(harness.notifications.at(-1), "Rule revoked.");
      const detailTitle = harness.selectCalls.map((call) => call.title).find((title) => title.startsWith("Session rule\n"));
      assert.ok(detailTitle);
      for (const field of ["Behavior: deny", "Source: user", "Action: write (target)", "Target: write target a.txt", "Scope: session exact target", "Reason:", "Effective:", `ID: ${idA}`]) {
        assert.equal(detailTitle.includes(field), true, `detail missing ${field}`);
      }
      const afterRevokeLeaf = session.manager.getLeafId();
      assert.ok(afterRevokeLeaf);
      await harness.runCommand("session-rules list");
      const afterRevokeList = harness.notifications.at(-1) ?? "";
      assert.match(afterRevokeList, /- write target b\.txt/);
      assert.equal(afterRevokeList.includes("write target a.txt"), false);

      approvalChoice = "Allow once";
      const aAllowed = await harness.run(makeWriteToolCall("a.txt", "A", "manage-after-revoke-a"));
      assert.equal(aAllowed.isError, false);
      assert.equal(harness.writeMarker.executions(), 1);
      assert.equal(readFileSync(harness.writeMarker.markerPath, "utf8"), "A");

      const bStillDenied = await harness.run(makeWriteToolCall("b.txt", "B", "manage-after-revoke-b"));
      assert.equal(bStillDenied.isError, true);
      assert.equal(harness.writeMarker.executions(), 1);
      const bText = resultText(bStillDenied);
      assert.match(bText, /user denied this write/);
      assert.match(bText, new RegExp(`Rule ${idB.slice(0, 8)} \\(user; session exact target\\)`));

      reopened = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Allow once",
        sessionManager: reopenFileSession(session.file, workspace.sessionDir),
        cwd: workspace.cwd,
      });
      await reopened.runCommand("session-rules list");
      assert.match(reopened.notifications.at(-1) ?? "", /- write target b\.txt/);
      const reopenA = await reopened.run(makeWriteToolCall("a.txt", "A", "manage-reopen-a"));
      assert.equal(reopenA.isError, false);
      assert.equal(reopened.writeMarker.executions(), 1);
      const reopenB = await reopened.run(makeWriteToolCall("b.txt", "B", "manage-reopen-b"));
      assert.equal(reopenB.isError, true);
      assert.equal(reopened.writeMarker.executions(), 1);
      reopened.dispose();
      reopened = undefined;

      session.manager.branch(beforeRevokeLeaf);
      await harness.runCommand("session-rules list");
      const rollbackList = harness.notifications.at(-1) ?? "";
      assert.match(rollbackList, /- write target a\.txt/);
      assert.match(rollbackList, /- write target b\.txt/);
      const rollbackA = await harness.run(makeWriteToolCall("a.txt", "A", "manage-rollback-a"));
      assert.equal(rollbackA.isError, true);
      assert.equal(harness.writeMarker.executions(), 1);

      session.manager.branch(afterRevokeLeaf);
      harness.setFailAppendEntry(true);
      selectedRuleId = idB;
      await harness.runNamedCommand("rules", "");
      assert.equal(harness.notifications.at(-1), "Failed to revoke rule: not saved.");
      await harness.runCommand("session-rules list");
      assert.match(harness.notifications.at(-1) ?? "", /- write target b\.txt/);
      const bAfterFailedRevoke = await harness.run(makeWriteToolCall("b.txt", "B", "manage-failed-revoke-b"));
      assert.equal(bAfterFailedRevoke.isError, true);
      assert.equal(harness.writeMarker.executions(), 1);

      harness.setFailAppendEntry(false);
      clearChoice = "Cancel";
      await harness.runCommand("session-rules delete");
      assert.equal(harness.notifications.at(-1), "Clear cancelled; session rules unchanged.");
      await harness.runCommand("session-rules list");
      assert.match(harness.notifications.at(-1) ?? "", /- write target b\.txt/);
      const bAfterClearCancel = await harness.run(makeWriteToolCall("b.txt", "B", "manage-clear-cancel-b"));
      assert.equal(bAfterClearCancel.isError, true);
      assert.equal(harness.writeMarker.executions(), 1);

      clearChoice = "Clear all session rules";
      await harness.runCommand("session-rules delete");
      assert.equal(harness.notifications.at(-1), "Session rules cleared.");
      await harness.runCommand("session-rules list");
      assert.equal(harness.notifications.at(-1), "No session rules.");
      const bAfterClear = await harness.run(makeWriteToolCall("b.txt", "B", "manage-after-clear-b"));
      assert.equal(bAfterClear.isError, false);
      assert.equal(harness.writeMarker.executions(), 2);
      assert.equal(readFileSync(harness.writeMarker.markerPath, "utf8"), "B");
    } finally {
      harness?.dispose();
      reopened?.dispose();
      workspace.cleanup();
    }
  });

  it("uses stable IDs rather than labels when duplicate legacy rules exist", async () => {
    const workspace = createTempWorkspace();
    let harness: PermissionHarness | undefined;
    try {
      const session = createFileSession(workspace, "duplicate labels session");
      const legacyPrefix = "legacy-dup --token SYNTHETIC_DUP_SECRET";
      session.manager.appendCustomEntry(RULE_TYPE, { op: "add", tool: "bash", prefix: legacyPrefix });
      session.manager.appendCustomEntry(RULE_TYPE, { op: "add", tool: "bash", prefix: legacyPrefix });
      const customEntries = session.manager
        .getEntries()
        .filter((entry) => entry.type === "custom" && entry.customType === RULE_TYPE);
      const firstId = String(customEntries[0].id);
      const secondId = String(customEntries[1].id);
      assert.notEqual(firstId, secondId);

      let selectedRuleId = firstId;
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: (_callIndex, title, options) => {
          if (title.startsWith("Session rules: filter by behavior")) return "Deny only";
          if (title.startsWith("Session rules: filter by source")) return "Legacy";
          if (title === "Select a session rule") return options.find((option) => option.includes(selectedRuleId)) ?? "Cancel";
          if (title.startsWith("Session rule\n")) return "Revoke this rule";
          if (title.startsWith("Revoke this rule?")) return "Revoke rule";
          return undefined;
        },
        sessionManager: session.manager,
        cwd: workspace.cwd,
      });
      await harness.runCommand("session-rules list");
      const beforeList = harness.notifications.at(-1) ?? "";
      assert.equal(beforeList.split("\n").length, 2);
      assert.equal(beforeList.includes("SYNTHETIC_DUP_SECRET"), false);
      await harness.runNamedCommand("rules", "");
      assert.equal(harness.notifications.at(-1), "Rule revoked.");
      const legacyDetail = harness.selectCalls.map((call) => call.title).find((title) => title.startsWith("Session rule\n"));
      assert.ok(legacyDetail);
      assert.match(legacyDetail, /Source: legacy/);
      assert.match(legacyDetail, /Scope: session command prefix/);
      await harness.runCommand("session-rules list");
      const afterList = harness.notifications.at(-1) ?? "";
      assert.equal(afterList.split("\n").length, 1);
      const blocked = await harness.run(makeToolCall(`${legacyPrefix} --extra`, "duplicate-revoke-1"));
      assert.equal(blocked.isError, true);
      assert.match(resultText(blocked), new RegExp(`Rule ${secondId.slice(0, 8)}`));
      assert.equal(harness.marker.executions(), 0);
    } finally {
      harness?.dispose();
      workspace.cleanup();
    }
  });

  it("filters and revokes an allow rule so the next request is approved again", async () => {
    const workspace = createTempWorkspace();
    let harness: PermissionHarness | undefined;
    try {
      const session = createFileSession(workspace, "allow revoke session");
      let approvalChoice = "Allow for this session";
      let allowRuleId = "";
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: (_callIndex, title, options) => {
          if (title.startsWith("Permission required")) return approvalChoice;
          if (title.startsWith("Confirm session allow scope")) return "Confirm session allow scope";
          if (title.startsWith("Session rules: filter by behavior")) return "Allow only";
          if (title.startsWith("Session rules: filter by source")) return "User";
          if (title === "Select a session rule") return options.find((option) => option.includes(allowRuleId)) ?? "Cancel";
          if (title.startsWith("Session rule\n")) return "Revoke this rule";
          if (title.startsWith("Revoke this rule?")) return "Revoke rule";
          return undefined;
        },
        sessionManager: session.manager,
        cwd: workspace.cwd,
      });
      const first = await harness.run(makeWriteToolCall("a.txt", "one", "allow-revoke-1"));
      assert.equal(first.isError, false);
      assert.equal(harness.writeMarker.executions(), 1);
      const allowEntry = ruleRecords(harness).find((item) => item.data.op === "allow");
      assert.ok(allowEntry);
      allowRuleId = String(allowEntry.data.id);
      assert.ok(allowRuleId);

      await harness.runNamedCommand("rules", "");
      assert.equal(harness.notifications.at(-1), "Rule revoked.");
      approvalChoice = "Allow once";
      const afterRevoke = await harness.run(makeWriteToolCall("a.txt", "one", "allow-revoke-2"));
      assert.equal(afterRevoke.isError, false);
      assert.equal(harness.writeMarker.executions(), 2);
      assert.equal(harness.approvalCalls.length, 2);
    } finally {
      harness?.dispose();
      workspace.cleanup();
    }
  });

  it("keeps revoke and new rules independent across an independent file fork", async () => {
    const workspace = createTempWorkspace();
    const harnesses: PermissionHarness[] = [];
    try {
      const parent = createFileSession(workspace, "fork rule management parent");
      let parentApproval = "Deny for this session";
      let selectedRuleId = "";
      const parentHarness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: (_callIndex, title, options) => {
          if (title.startsWith("Permission required")) return parentApproval;
          if (title.startsWith("Session rules: filter by behavior")) return "Deny only";
          if (title.startsWith("Session rules: filter by source")) return "User";
          if (title === "Select a session rule") return options.find((option) => option.includes(selectedRuleId)) ?? "Cancel";
          if (title.startsWith("Session rule\n")) return "Revoke this rule";
          if (title.startsWith("Revoke this rule?")) return "Revoke rule";
          return undefined;
        },
        sessionManager: parent.manager,
        cwd: workspace.cwd,
      });
      harnesses.push(parentHarness);
      await parentHarness.run(makeWriteToolCall("a.txt", "A", "fork-rule-parent-a"));
      await parentHarness.run(makeWriteToolCall("b.txt", "B", "fork-rule-parent-b"));
      const forkPoint = parent.manager.getLeafId();
      assert.ok(forkPoint);
      const records = ruleRecords(parentHarness);
      const idA = String(records.find((item) => item.data.targetLabel === "a.txt")?.data.id);
      const idB = String(records.find((item) => item.data.targetLabel === "b.txt")?.data.id);

      const forked = createForkedSessionFile(parent.file, workspace.sessionDir, forkPoint, workspace.cwd);
      assert.notEqual(forked.file, parent.file);
      assert.notEqual(forked.manager.getSessionId(), parent.manager.getSessionId());

      let childApproval = "Allow once";
      let childSelectedRuleId = "";
      const childHarness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: (_callIndex, title, options) => {
          if (title.startsWith("Permission required")) return childApproval;
          if (title.startsWith("Session rules: filter by behavior")) return "Deny only";
          if (title.startsWith("Session rules: filter by source")) return "User";
          if (title === "Select a session rule") return options.find((option) => option.includes(childSelectedRuleId)) ?? "Cancel";
          if (title.startsWith("Session rule\n")) return "Revoke this rule";
          if (title.startsWith("Revoke this rule?")) return "Revoke rule";
          return undefined;
        },
        sessionManager: forked.manager,
        cwd: workspace.cwd,
      });
      harnesses.push(childHarness);

      selectedRuleId = idA;
      await parentHarness.runNamedCommand("rules", "");
      assert.equal(parentHarness.notifications.at(-1), "Rule revoked.");
      const parentB = await parentHarness.run(makeWriteToolCall("b.txt", "B", "fork-rule-parent-after-revoke-b"));
      assert.equal(parentB.isError, true);
      parentApproval = "Allow once";
      const parentA = await parentHarness.run(makeWriteToolCall("a.txt", "A", "fork-rule-parent-after-revoke-a"));
      assert.equal(parentA.isError, false);
      assert.equal(parentHarness.writeMarker.executions(), 1);

      const childAInherited = await childHarness.run(makeWriteToolCall("a.txt", "A", "fork-rule-child-inherited-a"));
      assert.equal(childAInherited.isError, true);
      childSelectedRuleId = idB;
      await childHarness.runNamedCommand("rules", "");
      assert.equal(childHarness.notifications.at(-1), "Rule revoked.");
      const childB = await childHarness.run(makeWriteToolCall("b.txt", "B", "fork-rule-child-after-revoke-b"));
      assert.equal(childB.isError, false);
      assert.equal(childHarness.writeMarker.executions(), 1);
      assert.equal(readFileSync(childHarness.writeMarker.markerPath, "utf8"), "B");

      await parentHarness.runCommand("session-rules list");
      assert.match(parentHarness.notifications.at(-1) ?? "", /- write target b\.txt/);
      await childHarness.runCommand("session-rules list");
      assert.match(childHarness.notifications.at(-1) ?? "", /- write target a\.txt/);

      const parentReopen = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Allow once",
        sessionManager: reopenFileSession(parent.file, workspace.sessionDir),
        cwd: workspace.cwd,
      });
      harnesses.push(parentReopen);
      const childReopen = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Allow once",
        sessionManager: reopenFileSession(forked.file, workspace.sessionDir),
        cwd: workspace.cwd,
      });
      harnesses.push(childReopen);
      assert.equal((await parentReopen.run(makeWriteToolCall("b.txt", "B", "fork-rule-parent-reopen-b"))).isError, true);
      assert.equal((await parentReopen.run(makeWriteToolCall("a.txt", "A", "fork-rule-parent-reopen-a"))).isError, false);
      assert.equal((await childReopen.run(makeWriteToolCall("a.txt", "A", "fork-rule-child-reopen-a"))).isError, true);
      assert.equal((await childReopen.run(makeWriteToolCall("b.txt", "B", "fork-rule-child-reopen-b"))).isError, false);
      assert.equal(existsSync(parentReopen.writeMarker.markerPath), true);
      assert.equal(existsSync(childReopen.writeMarker.markerPath), true);
    } finally {
      for (const harness of harnesses) harness.dispose();
      workspace.cleanup();
    }
  });
});
