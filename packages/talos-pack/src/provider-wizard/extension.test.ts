import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runProviderWizard } from "./extension.ts";
import { readModels } from "./store.ts";

describe("runProviderWizard", () => {
  it("writes models.json and registers provider on manual models", async () => {
    const dir = mkdtempSync(join(tmpdir(), "talos-wizard-"));
    try {
      const answers = ["mygw", "https://gw.example/v1", "openai-completions", "$GW_KEY", "a-model,b-model"];
      let i = 0;
      const notes = [];
      const registered = [];
      const ctx = {
        agentDir: dir,
        ui: {
          input: async () => answers[i++],
          notify: async (msg) => { notes.push(String(msg)); },
        },
        modelRegistry: { refresh: async () => ({ ok: true }) },
      };
      const pi = { registerProvider: (name, config) => { registered.push([name, config]); }, registerCommand: () => {} };
      const ok = await runProviderWizard(ctx, pi as never, {
        probeFn: async () => ({ ok: false, models: [], note: "offline in test" }),
      });
      assert.equal(ok, true);
      assert.equal(registered.length, 1);
      assert.equal(registered[0][0], "mygw");
      const file = readModels(dir);
      assert.equal(file.providers?.mygw?.baseUrl, "https://gw.example/v1");
      const raw = JSON.parse(readFileSync(join(dir, "models.json"), "utf8"));
      assert.deepEqual((raw.providers.mygw.models ?? []).map((m) => m.id), ["a-model", "b-model"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("discovers models when manual list is blank", async () => {
    const dir = mkdtempSync(join(tmpdir(), "talos-wizard-"));
    try {
      const answers = ["disc", "https://gw.example/v1", "openai-completions", "$KEY", ""];
      let i = 0;
      const ctx = {
        agentDir: dir,
        ui: { input: async () => answers[i++], notify: async () => undefined },
        modelRegistry: { refresh: async () => ({}) },
      };
      const pi = { registerProvider: () => {}, registerCommand: () => {} };
      const ok = await runProviderWizard(ctx, pi as never, {
        probeFn: async () => ({ ok: true, models: ["m1"], note: "found 1" }),
      });
      assert.equal(ok, true);
      const file = readModels(dir);
      assert.deepEqual((file.providers?.disc?.models ?? []).map((m) => m.id), ["m1"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
