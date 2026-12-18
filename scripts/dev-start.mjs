#!/usr/bin/env node
// One-command dev entry: builds the pack, then starts the thin CLI.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { existsSync } from "node:fs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cliBin = join(root, "packages/talos-cli/bin/talos.mjs");

const args = process.argv.slice(2);
const check = args.includes("--check");

if (check) {
  const checks = [];
  const run = (label, cmd, cmdArgs) => {
    const r = spawnSync(cmd, cmdArgs, { stdio: "pipe", encoding: "utf8" });
    const ok = r.status === 0;
    checks.push([label, ok]);
  };
  run("talos --version", process.execPath, [cliBin, "--version"]);
  run("talos --help", process.execPath, [cliBin, "--help"]);
  const packDist = join(root, "packages/talos-pack/dist");
  const packOk =
    existsSync(packDist) &&
    ["permission-judge/index.js", "provider-wizard/index.js", "web-search/index.js"].every((f) =>
      existsSync(join(packDist, f)),
    );
  checks.push(["talos-pack dist built", packOk]);
  let fail = 0;
  for (const [label, ok] of checks) {
    console.log(`${ok ? "✓" : "✗"} ${label}`);
    if (!ok) fail++;
  }
  process.exit(fail ? 1 : 0);
}

const build = spawnSync(process.execPath, [join(root, "scripts/build-pack.mjs")], { stdio: "inherit" });
if (build.status !== 0) process.exit(1);

const child = spawnSync(process.execPath, [cliBin, ...args], { stdio: "inherit" });
process.exit(child.status ?? 1);
