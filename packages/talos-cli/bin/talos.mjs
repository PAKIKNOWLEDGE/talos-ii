#!/usr/bin/env node
// Talos II thin CLI: sets Talos identity envs, then delegates to pi's bundled CLI.
// Extension discovery is pointed at the pack entries.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { homedir } from "node:os";

const __dirname = dirname(fileURLToPath(import.meta.url));

process.env.TALOS_CODING_AGENT_DIR ??= process.env.PI_CODING_AGENT_DIR ?? join(homedir(), ".talos/agent");
process.env.TALOS_CODING_AGENT_SESSION_DIR ??= process.env.PI_CODING_AGENT_SESSION_DIR ?? join(homedir(), ".talos/agent/sessions");

process.env.PI_CODING_AGENT_DIR ??= process.env.TALOS_CODING_AGENT_DIR;
process.env.PI_CODING_AGENT_SESSION_DIR ??= process.env.TALOS_CODING_AGENT_SESSION_DIR;

process.env.PI_SKIP_VERSION_CHECK ??= "1";
process.env.PI_TELEMETRY ??= "0";
process.env.PI_SELF_UPDATE_COMMAND ??= "npm install -g @pakiknowledge/talos@latest";

const packDist = join(__dirname, "..", "..", "talos-pack", "dist");
const extensions = [
  join(packDist, "permission-judge/index.js"),
  join(packDist, "provider-wizard/index.js"),
  join(packDist, "web-search/index.js"),
];

const piPkgDir = join(__dirname, "..", "node_modules", "@earendil-works/pi-coding-agent");
const cliEntry = join(piPkgDir, "dist/bundle/cli.js");
const args = [];
for (const ext of extensions) args.push("-e", ext);
args.push(...process.argv.slice(2));

const result = spawnSync(process.execPath, [cliEntry, ...args], { stdio: "inherit", env: process.env });
process.exit(result.status ?? 1);
