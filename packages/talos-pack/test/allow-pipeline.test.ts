import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createPermissionHarness, makeToolCall } from "./pi-harness.ts";

const REQUEST = "npm publish";

describe("permission pipeline explicit user allow", () => {
  it("executes the harmless bash tool once after one approval", async () => {
    const harness = await createPermissionHarness({ judgeDecision: "ask", selectResult: "Allow once" });
    try {
      const outcome = await harness.run(makeToolCall(REQUEST));
      assert.equal(outcome.isError, false);
      assert.equal(harness.marker.executions(), 1);
      assert.equal(readFileSync(harness.marker.markerPath, "utf8"), REQUEST);
      assert.equal(harness.judgeCalls.length, 1);
      assert.equal(harness.approvalCalls.length, 1);
      assert.match(harness.approvalCalls[0].title, /Permission required: bash — command/);
      assert.match(harness.approvalCalls[0].title, /Reason: need approval/);
      assert.ok(harness.approvalCalls[0].options.some((option) => option.startsWith("Allow once")));
    } finally {
      harness.dispose();
    }
  });
});
