import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  createFileSession,
  createPermissionHarness,
  createTempWorkspace,
  makeReadToolCall,
  makeWriteToolCall,
  resultText,
  waitFor,
} from "./pi-harness.ts";
import type { PermissionHarness } from "./pi-harness.ts";

const RULE_TYPE = "talos.permission.session-rules";

describe("approval cancellation, failure, and invalidation", () => {
  it("keeps ordinary reads unmanaged and hard-denies sensitive reads", async () => {
    let harness: PermissionHarness | undefined;
    try {
      harness = await createPermissionHarness({ judgeDecision: "ask", selectResult: "Allow once" });
      const ordinary = await harness.run(makeReadToolCall("src/app.ts", "read-ordinary-1"));
      assert.equal(ordinary.isError, false);
      assert.equal(harness.readMarker.executions(), 1);
      assert.equal(readFileSync(harness.readMarker.markerPath, "utf8"), "src/app.ts");
      assert.equal(harness.approvalCalls.length, 0);
      assert.equal(harness.judgeCalls.length, 0);

      const sensitive = await harness.run(makeReadToolCall("C:/Users/test/.ssh/id_rsa", "read-sensitive-1"));
      assert.equal(sensitive.isError, true);
      assert.match(resultText(sensitive), /sensitive path/);
      assert.equal(harness.readMarker.executions(), 1);
      assert.equal(harness.approvalCalls.length, 0);
    } finally {
      harness?.dispose();
    }
  });

  it("treats cancel as non-denial and asks again on the next call", async () => {
    let choice = "Cancel";
    let harness: PermissionHarness | undefined;
    try {
      harness = await createPermissionHarness({ judgeDecision: "ask", selectResult: () => choice });
      const cancelled = await harness.run(makeWriteToolCall("a.txt", "one", "cancel-1"));
      assert.equal(cancelled.isError, true);
      assert.match(resultText(cancelled), /Approval cancelled/);
      assert.equal(harness.writeMarker.executions(), 0);
      assert.equal(existsSync(harness.writeMarker.markerPath), false);
      await harness.runCommand("session-rules list");
      assert.equal(harness.notifications.at(-1), "No session rules.");

      choice = "Allow once";
      const allowed = await harness.run(makeWriteToolCall("a.txt", "one", "cancel-2"));
      assert.equal(allowed.isError, false);
      assert.equal(harness.writeMarker.executions(), 1);
      assert.equal(readFileSync(harness.writeMarker.markerPath, "utf8"), "one");
      assert.equal(harness.approvalCalls.length, 2);
    } finally {
      harness?.dispose();
    }
  });

  it("fails closed without UI, records no denial, and allows a later interactive session", async () => {
    const workspace = createTempWorkspace();
    let headless: PermissionHarness | undefined;
    let interactive: PermissionHarness | undefined;
    try {
      const session = createFileSession(workspace, "no ui session");
      headless = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Allow once",
        hasUI: false,
        sessionManager: session.manager,
        cwd: workspace.cwd,
      });
      const blocked = await headless.run(makeWriteToolCall("a.txt", "one", "no-ui-1"));
      assert.equal(blocked.isError, true);
      assert.match(resultText(blocked), /no interactive UI/);
      assert.equal(headless.writeMarker.executions(), 0);
      assert.equal(existsSync(headless.writeMarker.markerPath), false);
      assert.equal(headless.selectCalls.length, 0);
      assert.equal(headless.approvalCalls.length, 0);
      headless.dispose();
      headless = undefined;

      interactive = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: "Allow once",
        sessionManager: session.manager,
        cwd: workspace.cwd,
      });
      await interactive.runCommand("session-rules list");
      assert.equal(interactive.notifications.at(-1), "No session rules.");
      const allowed = await interactive.run(makeWriteToolCall("a.txt", "one", "no-ui-2"));
      assert.equal(allowed.isError, false);
      assert.equal(interactive.writeMarker.executions(), 1);
      assert.equal(readFileSync(interactive.writeMarker.markerPath, "utf8"), "one");
      assert.equal(interactive.approvalCalls.length, 1);
    } finally {
      headless?.dispose();
      interactive?.dispose();
      workspace.cleanup();
    }
  });

  it("times out without denial and does not leave a pending approval", async () => {
    let calls = 0;
    const never = Promise.withResolvers<string | undefined>().promise;
    let harness: PermissionHarness | undefined;
    try {
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        approvalTimeoutMs: 30,
        selectResult: () => {
          calls += 1;
          return calls === 1 ? never : "Allow once";
        },
      });
      const timedOut = await harness.run(makeWriteToolCall("a.txt", "one", "timeout-1"));
      assert.equal(timedOut.isError, true);
      assert.match(resultText(timedOut), /timed out/);
      assert.equal(harness.writeMarker.executions(), 0);
      assert.equal(existsSync(harness.writeMarker.markerPath), false);
      await harness.runCommand("session-rules list");
      assert.equal(harness.notifications.at(-1), "No session rules.");
      await harness.runNamedCommand("permissions", "");
      assert.equal(harness.notifications.at(-1), "No pending approvals.");

      const allowed = await harness.run(makeWriteToolCall("a.txt", "one", "timeout-2"));
      assert.equal(allowed.isError, false);
      assert.equal(harness.writeMarker.executions(), 1);
      assert.equal(harness.approvalCalls.length, 2);
    } finally {
      harness?.dispose();
    }
  });

  it("treats a UI exception as cancellation and keeps working afterwards", async () => {
    let calls = 0;
    let harness: PermissionHarness | undefined;
    try {
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: () => {
          calls += 1;
          if (calls === 1) throw new Error("synthetic UI failure");
          return "Allow once";
        },
      });
      const failed = await harness.run(makeWriteToolCall("a.txt", "one", "ui-error-1"));
      assert.equal(failed.isError, true);
      assert.match(resultText(failed), /Approval UI failed/);
      assert.equal(harness.writeMarker.executions(), 0);
      await harness.runCommand("session-rules list");
      assert.equal(harness.notifications.at(-1), "No session rules.");

      const allowed = await harness.run(makeWriteToolCall("a.txt", "one", "ui-error-2"));
      assert.equal(allowed.isError, false);
      assert.equal(harness.writeMarker.executions(), 1);
      assert.equal(harness.approvalCalls.length, 2);
    } finally {
      harness?.dispose();
    }
  });

  it("aborts a pending approval on request signal without executing or saving", async () => {
    const controller = new AbortController();
    const gate = Promise.withResolvers<string | undefined>();
    let calls = 0;
    let harness: PermissionHarness | undefined;
    try {
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        signal: controller.signal,
        selectResult: () => {
          calls += 1;
          return calls === 1 ? gate.promise : "Allow once";
        },
      });
      const pending = harness.run(makeWriteToolCall("a.txt", "one", "abort-1"));
      await waitFor(() => harness!.approvalCalls.length === 1);
      controller.abort();
      const outcome = await pending;
      assert.equal(outcome.isError, true);
      assert.match(resultText(outcome), /abort/i);
      assert.equal(harness.writeMarker.executions(), 0);
      assert.equal(existsSync(harness.writeMarker.markerPath), false);
      await harness.runCommand("session-rules list");
      assert.equal(harness.notifications.at(-1), "No session rules.");
      await harness.runNamedCommand("permissions", "");
      assert.equal(harness.notifications.at(-1), "No pending approvals.");

      harness.setSignal(undefined);
      const allowed = await harness.run(makeWriteToolCall("a.txt", "one", "abort-2"));
      assert.equal(allowed.isError, false);
      assert.equal(harness.writeMarker.executions(), 1);
      assert.equal(harness.approvalCalls.length, 2);
    } finally {
      harness?.dispose();
    }
  });

  it("discards a late approval when the session rules change while waiting", async () => {
    const workspace = createTempWorkspace();
    const gate = Promise.withResolvers<string | undefined>();
    let calls = 0;
    let harness: PermissionHarness | undefined;
    try {
      const session = createFileSession(workspace, "rule change session");
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: () => {
          calls += 1;
          return calls === 1 ? gate.promise : "Allow once";
        },
        sessionManager: session.manager,
        cwd: workspace.cwd,
      });
      const pending = harness.run(makeWriteToolCall("a.txt", "one", "rule-change-1"));
      await waitFor(() => harness!.approvalCalls.length === 1);
      session.manager.appendCustomEntry(RULE_TYPE, { op: "add", tool: "write", prefix: "a.txt" });
      gate.resolve("Allow once");
      const stale = await pending;
      assert.equal(stale.isError, true);
      assert.match(resultText(stale), /user denied this write/);
      assert.equal(harness.writeMarker.executions(), 0);
      assert.equal(existsSync(harness.writeMarker.markerPath), false);

      const retry = await harness.run(makeWriteToolCall("a.txt", "one", "rule-change-2"));
      assert.equal(retry.isError, true);
      assert.match(resultText(retry), /user denied this write/);
      assert.equal(harness.approvalCalls.length, 1);
      assert.equal(harness.writeMarker.executions(), 0);
    } finally {
      harness?.dispose();
      workspace.cleanup();
    }
  });

  it("does not execute a session allow when saving the rule fails", async () => {
    const workspace = createTempWorkspace();
    let nextApproval = "Allow for this session";
    let harness: PermissionHarness | undefined;
    try {
      const session = createFileSession(workspace, "allow save failure session");
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        failAppendEntry: true,
        selectResult: (_callIndex, title) =>
          title.startsWith("Confirm session allow scope") ? "Confirm session allow scope" : nextApproval,
        sessionManager: session.manager,
        cwd: workspace.cwd,
      });
      const failed = await harness.run(makeWriteToolCall("a.txt", "one", "allow-save-fail-1"));
      assert.equal(failed.isError, true);
      assert.match(resultText(failed), /session allow was not saved/);
      assert.equal(harness.writeMarker.executions(), 0);
      assert.equal(existsSync(harness.writeMarker.markerPath), false);
      await harness.runCommand("session-rules list");
      assert.equal(harness.notifications.at(-1), "No session rules.");

      harness.setFailAppendEntry(false);
      nextApproval = "Allow once";
      const allowed = await harness.run(makeWriteToolCall("a.txt", "one", "allow-save-fail-2"));
      assert.equal(allowed.isError, false);
      assert.equal(harness.writeMarker.executions(), 1);
      assert.equal(readFileSync(harness.writeMarker.markerPath, "utf8"), "one");
      assert.equal(harness.approvalCalls.length, 2);
    } finally {
      harness?.dispose();
      workspace.cleanup();
    }
  });

  it("cancels a deny when guidance input is cancelled", async () => {
    let choice = "Deny with guidance";
    let harness: PermissionHarness | undefined;
    try {
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: () => choice,
        inputResult: undefined,
      });
      const cancelled = await harness.run(makeWriteToolCall("a.txt", "one", "guidance-cancel-1"));
      assert.equal(cancelled.isError, true);
      assert.match(resultText(cancelled), /Guidance input cancelled/);
      assert.equal(harness.writeMarker.executions(), 0);
      assert.equal(existsSync(harness.writeMarker.markerPath), false);
      await harness.runCommand("session-rules list");
      assert.equal(harness.notifications.at(-1), "No session rules.");

      choice = "Allow once";
      const allowed = await harness.run(makeWriteToolCall("a.txt", "one", "guidance-cancel-2"));
      assert.equal(allowed.isError, false);
      assert.equal(harness.writeMarker.executions(), 1);
      assert.equal(harness.approvalCalls.length, 2);
      assert.equal(harness.inputCalls.length, 1);
    } finally {
      harness?.dispose();
    }
  });

  it("cancels session allow at the scope preview without saving or executing", async () => {
    let choice = "Allow for this session";
    let previewChoice = "Cancel";
    let harness: PermissionHarness | undefined;
    try {
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: (_callIndex, title) =>
          title.startsWith("Confirm session allow scope") ? previewChoice : choice,
      });
      const cancelled = await harness.run(makeWriteToolCall("a.txt", "one", "preview-cancel-1"));
      assert.equal(cancelled.isError, true);
      assert.match(resultText(cancelled), /Session allow cancelled/);
      assert.equal(harness.writeMarker.executions(), 0);
      assert.equal(existsSync(harness.writeMarker.markerPath), false);
      await harness.runCommand("session-rules list");
      assert.equal(harness.notifications.at(-1), "No session rules.");

      choice = "Allow once";
      const allowed = await harness.run(makeWriteToolCall("a.txt", "one", "preview-cancel-2"));
      assert.equal(allowed.isError, false);
      assert.equal(harness.writeMarker.executions(), 1);
      assert.equal(harness.approvalCalls.length, 2);
    } finally {
      harness?.dispose();
    }
  });
});
