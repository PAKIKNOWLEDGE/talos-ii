import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createPermissionHarness, makeToolCall } from "./pi-harness.ts";

const REQUEST = "npm publish";

describe("permission pipeline judge allow", () => {
  it("executes the harmless bash tool once without asking the user", async () => {
    const harness = await createPermissionHarness({ judgeDecision: "allow", selectResult: "Allow once" });
    try {
      const outcome = await harness.run(makeToolCall(REQUEST));
      assert.equal(outcome.isError, false);
      assert.equal(harness.marker.executions(), 1);
      assert.equal(readFileSync(harness.marker.markerPath, "utf8"), REQUEST);
      assert.equal(harness.judgeCalls.length, 1);
      assert.equal(harness.approvalCalls.length, 0);
    } finally {
      harness.dispose();
    }
  });
});
