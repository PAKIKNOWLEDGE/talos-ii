#!/usr/bin/env node
// Install the local workspace build into the npm global prefix, replacing the
// old talos shim. This is the "npm装" path without publishing.
//   node scripts/install-local.mjs          # installs
//   node scripts/install-local.mjs --verify # checks
import { spawnSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const npmRoot = process.platform === "win32" ? join(process.env.APPDATA ?? "", "npm", "node_modules") : null;
const cliPkg = join(root, "packages/talos-cli");
const packPkg = join(root, "packages/talos-pack");
const destScope = join(npmRoot ?? "", "@pakiknowledge");
const destCli = join(destScope, "talos");
const destPack = join(destScope, "talos-pack");

if (process.argv.includes("--verify")) {
  const ok = existsSync(destCli) && existsSync(destPack);
  console.log(ok ? "✓ talos installed" : "✗ talos not installed");
  process.exit(ok ? 0 : 1);
}

for (const d of [destCli, destPack]) {
  if (existsSync(d)) rmSync(d, { recursive: true, force: true });
}
const log = (m) => console.log(`[install-local] ${m}`);
log(`cli -> ${destCli}`);
log(`pack -> ${destPack}`);
// Copy built packages into the global prefix paths pnpm would create.
for (const [src, dest, name] of [
  [cliPkg, destCli, "@pakiknowledge/talos"],
  [packPkg, destPack, "@pakiknowledge/talos-pack"],
]) {
  const cp = spawnSync(process.platform === "win32" ? "cmd" : "cp", process.platform === "win32" ? ["/c", "xcopy", src, dest, "/E", "/I", "/Q"] : ["-R", src, dest], { stdio: "inherit" });
  if (cp.status !== 0) { console.error(`failed to copy ${name}`); process.exit(1); }
}
log("done — run `talos --version`");
