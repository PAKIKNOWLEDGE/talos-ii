import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createMarkerTool, makeToolCall, runNativeToolCall } from "./pi-harness.ts";

const REQUEST = "npm publish";

describe("native pi tool pipeline control", () => {
  it("executes the harmless bash tool once without an approval hook", async () => {
    const dir = mkdtempSync(join(tmpdir(), "talos-perm-native-"));
    try {
      const marker = createMarkerTool("bash", join(dir, "marker.txt"));
      const outcome = await runNativeToolCall(marker.tool, makeToolCall(REQUEST));
      assert.equal(outcome.isError, false);
      assert.equal(marker.executions(), 1);
      assert.equal(readFileSync(marker.markerPath, "utf8"), REQUEST);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
