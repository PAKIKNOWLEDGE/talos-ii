import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseJudgeVerdict, renderJudgePrompt } from "./judge.ts";

describe("parseJudgeVerdict", () => {
  it("allow stays allow", () => {
    assert.deepEqual(parseJudgeVerdict('{"decision":"allow","reason":"ok"}'), { decision: "allow", reason: "ok" });
  });
  it("ask stays ask", () => {
    assert.equal(parseJudgeVerdict('{"decision":"ask"}').decision, "ask");
  });
  it("deny/block map to ask", () => {
    assert.equal(parseJudgeVerdict('{"decision":"deny"}').decision, "ask");
    assert.equal(parseJudgeVerdict('{"decision":"block"}').decision, "ask");
  });
  it("invalid JSON fail-closes to ask", () => {
    assert.equal(parseJudgeVerdict("not json").decision, "ask");
  });
});

describe("renderJudgePrompt", () => {
  it("includes tool and target", () => {
    const p = renderJudgePrompt({ tool: "bash", command: "ls", context: "" });
    assert.ok(p.includes("bash"));
    assert.ok(p.includes("ls"));
    assert.ok(p.includes("JSON only"));
  });
});
