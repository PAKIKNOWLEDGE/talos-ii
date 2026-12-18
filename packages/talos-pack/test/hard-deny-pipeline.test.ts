import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createPermissionHarness, makeToolCall, resultText } from "./pi-harness.ts";

describe("permission pipeline hard deny", () => {
  it("blocks before execution even when the judge would allow", async () => {
    const harness = await createPermissionHarness({ judgeDecision: "allow", selectResult: "Allow once" });
    try {
      const outcome = await harness.run(makeToolCall("del /f C:\\important.txt"));
      assert.equal(outcome.isError, true);
      assert.equal(harness.marker.executions(), 0);
      assert.equal(existsSync(harness.marker.markerPath), false);
      assert.equal(harness.judgeCalls.length, 0);
      assert.equal(harness.approvalCalls.length, 0);
      assert.match(resultText(outcome), /Windows CLI delete/);
    } finally {
      harness.dispose();
    }
  });
});
