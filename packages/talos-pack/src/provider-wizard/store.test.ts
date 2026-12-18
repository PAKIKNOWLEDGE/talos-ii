import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { readModels, writeProvider } from "./store.ts";

describe("models store", () => {
  it("merges without clobbering other providers", () => {
    const dir = mkdtempSync(join(tmpdir(), "talos-models-"));
    writeProvider(dir, "deepseek", { name: "deepseek", baseUrl: "https://api.deepseek.com/v1" });
    writeProvider(dir, "minimax", { name: "minimax", baseUrl: "https://api.minimax.io/v1" });
    const file = readModels(dir);
    assert.deepEqual(Object.keys(file.providers ?? {}).sort(), ["deepseek", "minimax"]);
    const raw = JSON.parse(readFileSync(join(dir, "models.json"), "utf8"));
    assert.equal(raw.providers.deepseek.baseUrl, "https://api.deepseek.com/v1");
  });
});
