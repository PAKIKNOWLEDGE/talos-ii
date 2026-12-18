import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createPermissionHarness, makeToolCall, resultText } from "./pi-harness.ts";

const REQUEST = "npm publish";

describe("permission pipeline denial and retry", () => {
  it("blocks before execution, then reuses the denial without another approval", async () => {
    const harness = await createPermissionHarness({ judgeDecision: "ask", selectResult: "Deny for this session" });
    try {
      const first = await harness.run(makeToolCall(REQUEST, "deny-retry-1"));
      assert.equal(first.isError, true);
      assert.equal(harness.marker.executions(), 0);
      assert.equal(existsSync(harness.marker.markerPath), false);
      assert.equal(harness.judgeCalls.length, 1);
      assert.equal(harness.approvalCalls.length, 1);
      assert.match(resultText(first), /Blocked: user denied/);
      assert.match(resultText(first), /Do not retry/);

      const second = await harness.run(makeToolCall(REQUEST, "deny-retry-2"));
      assert.equal(second.isError, true);
      assert.equal(harness.marker.executions(), 0);
      assert.equal(existsSync(harness.marker.markerPath), false);
      assert.equal(harness.judgeCalls.length, 1);
      assert.equal(harness.approvalCalls.length, 1);
      assert.match(resultText(second), /user denied this command/);
    } finally {
      harness.dispose();
    }
  });
});
