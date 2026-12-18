import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { runChain } from "./sources.ts";

describe("runChain", () => {
  it("falls back to next adapter on failure", async () => {
    const a = { name: "a", available: () => true, search: async () => { throw new Error("boom"); } };
    const b = { name: "b", available: () => true, search: async () => [{ title: "t", url: "https://example.com" }] };
    const { results, failures } = await runChain({ query: "x" }, [a, b] as never);
    assert.equal(results.length, 1);
    assert.equal(failures[0].source, "a");
  });
  it("skips unavailable adapters", async () => {
    const a = { name: "a", available: () => false, search: async () => [{ title: "t" }] };
    const b = { name: "b", available: () => true, search: async () => [{ title: "ok" }] };
    const { results } = await runChain({ query: "x" }, [a, b] as never);
    assert.equal(results[0].title, "ok");
  });
});
