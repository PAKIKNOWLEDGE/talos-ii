import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  createFileSession,
  createPermissionHarness,
  createTempWorkspace,
  makeWriteToolCall,
  resultText,
  waitFor,
} from "./pi-harness.ts";
import type { PermissionHarness } from "./pi-harness.ts";

describe("pending approvals queue and menu", () => {
  it("interleaves two pending requests without mixing answers and removes them when settled", async () => {
    const workspace = createTempWorkspace();
    let harness: PermissionHarness | undefined;
    try {
      const session = createFileSession(workspace, "pending menu session");
      const gates = {
        a: Promise.withResolvers<string | undefined>(),
        b: Promise.withResolvers<string | undefined>(),
      };
      const promptCounts = { a: 0, b: 0 };
      let menuPick = "a.txt";
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: (_callIndex, title, options) => {
          if (title.startsWith("Pending approvals")) {
            return options.find((option) => option.includes(menuPick)) ?? "Cancel";
          }
          if (title.startsWith("Permission required")) {
            const target = title.includes("Target: a.txt") ? "a" : "b";
            promptCounts[target] += 1;
            if (promptCounts[target] === 1) return gates[target].promise;
            return target === "a" ? "Allow once" : "Deny for this session";
          }
          return undefined;
        },
        sessionManager: session.manager,
        cwd: workspace.cwd,
      });

      const pendingA = harness.run(makeWriteToolCall("a.txt", "A", "pending-a-1"));
      const pendingB = harness.run(makeWriteToolCall("b.txt", "B", "pending-b-1"));
      await waitFor(() => harness!.approvalCalls.length === 2);
      assert.ok(harness.statusCalls.some((call) => (call.text ?? "").includes("pending 2")));
      assert.ok(harness.statusCalls.some((call) => (call.text ?? "").includes("human approval (write)")));

      menuPick = "a.txt";
      await harness.runNamedCommand("permissions", "");
      const first = await pendingA;
      assert.equal(first.isError, false);
      assert.equal(harness.writeMarker.executions(), 1);
      assert.equal(readFileSync(harness.writeMarker.markerPath, "utf8"), "A");

      menuPick = "b.txt";
      await harness.runNamedCommand("permissions", "");
      const second = await pendingB;
      assert.equal(second.isError, true);
      assert.match(resultText(second), /user denied this write/);
      assert.equal(harness.writeMarker.executions(), 1);
      assert.equal(readFileSync(harness.writeMarker.markerPath, "utf8"), "A");
      assert.equal(harness.approvalCalls.length, 4);

      await harness.runCommand("session-rules list");
      const list = harness.notifications.at(-1) ?? "";
      assert.match(list, /- write target b\.txt/);
      assert.equal(list.includes("write target a.txt"), false);

      await harness.runNamedCommand("permissions", "");
      assert.equal(harness.notifications.at(-1), "No pending approvals.");
    } finally {
      harness?.dispose();
      workspace.cleanup();
    }
  });

  it("opens a permission menu that separates pending approvals and session rules", async () => {
    let harness: PermissionHarness | undefined;
    try {
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: (_callIndex, title) => {
          if (title === "Permission") return "Pending approvals (0)";
          return undefined;
        },
      });
      await harness.runCommand("");
      assert.ok(harness.selectCalls.length >= 1);
      assert.match(harness.selectCalls[0].options.join("\n"), /Pending approvals \(0\)/);
      assert.match(harness.selectCalls[0].options.join("\n"), /Session rules \(0\)/);
      assert.equal(harness.notifications.at(-1), "No pending approvals.");
    } finally {
      harness?.dispose();
    }
  });

  it("rechecks a queued identical request after the first one is denied", async () => {
    let harness: PermissionHarness | undefined;
    try {
      const gates = [
        Promise.withResolvers<string | undefined>(),
        Promise.withResolvers<string | undefined>(),
      ];
      let calls = 0;
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: () => gates[calls++].promise,
      });
      const first = harness.run(makeWriteToolCall("a.txt", "same", "queued-same-1"));
      const second = harness.run(makeWriteToolCall("a.txt", "same", "queued-same-2"));
      await waitFor(() => harness!.approvalCalls.length === 2);
      gates[0].resolve("Deny for this session");
      const firstOutcome = await first;
      assert.equal(firstOutcome.isError, true);
      gates[1].resolve("Allow once");
      const secondOutcome = await second;
      assert.equal(secondOutcome.isError, true);
      assert.match(resultText(secondOutcome), /user denied this write/);
      assert.equal(harness.writeMarker.executions(), 0);
      assert.equal(harness.approvalCalls.length, 2);
      assert.equal(harness.judgeCalls.length, 0);
      await harness.runCommand("session-rules list");
      assert.equal((harness.notifications.at(-1) ?? "").split("\n").filter(Boolean).length, 1);
    } finally {
      harness?.dispose();
    }
  });

  it("prunes stale pending requests when the active session changes", async () => {
    const workspace = createTempWorkspace();
    const gate = Promise.withResolvers<string | undefined>();
    let harness: PermissionHarness | undefined;
    try {
      const sessionA = createFileSession(workspace, "pending switch A");
      const sessionB = createFileSession(workspace, "pending switch B");
      harness = await createPermissionHarness({
        judgeDecision: "ask",
        selectResult: (callIndex) => (callIndex === 0 ? gate.promise : undefined),
        sessionManager: sessionA.manager,
        cwd: workspace.cwd,
      });
      const pending = harness.run(makeWriteToolCall("a.txt", "A", "pending-switch-1"));
      await waitFor(() => harness!.approvalCalls.length === 1);
      harness.activateSession(sessionB.manager);
      await harness.runNamedCommand("permissions", "");
      assert.equal(harness.notifications.at(-1), "No pending approvals.");
      gate.resolve("Allow once");
      const outcome = await pending;
      assert.equal(outcome.isError, true);
      assert.match(resultText(outcome), /session or branch changed/);
      assert.equal(harness.writeMarker.executions(), 0);
      assert.equal(sessionA.manager.getEntries().some((entry) => entry.type === "custom"), false);
      await harness.runCommand("session-rules list");
      assert.equal(harness.notifications.at(-1), "No session rules.");
    } finally {
      harness?.dispose();
      workspace.cleanup();
    }
  });
});
