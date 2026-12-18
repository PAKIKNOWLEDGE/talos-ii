#!/usr/bin/env node
// Unified offline test entry for @pakiknowledge/talos-pack.
// It clean-builds dist, verifies the three published extension entries import,
// then runs all source tests from an isolated directory plus the pipeline tests.
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const PACK_DIR = resolve(HERE, "..");
const ROOT = resolve(PACK_DIR, "..", "..");
const SRC_DIR = join(PACK_DIR, "src");
const TEST_DIR = join(PACK_DIR, "test");
const DIST_DIR = join(PACK_DIR, "dist");

const require = createRequire(import.meta.url);
const ts = require("typescript");

const EXPECTED_SOURCE_TESTS = [
  "permission-judge/extension.test.ts",
  "permission-judge/judge.test.ts",
  "permission-judge/rules.test.ts",
  "provider-wizard/extension.test.ts",
  "provider-wizard/store.test.ts",
  "web-search/sources.test.ts",
];

function walkTs(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkTs(full, out);
    else if (entry.name.endsWith(".ts")) out.push(full);
  }
  return out;
}

function compileToJs(srcFile, destFile) {
  const src = readFileSync(srcFile, "utf8");
  const out = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      esModuleInterop: true,
      forceConsistentCasingInFileNames: true,
    },
    fileName: srcFile,
  }).outputText;
  mkdirSync(dirname(destFile), { recursive: true });
  writeFileSync(destFile, out);
}

function runBuild() {
  const result = spawnSync(process.execPath, [join(ROOT, "scripts", "build-pack.mjs")], {
    cwd: ROOT,
    stdio: "inherit",
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

async function verifyDistEntries() {
  const entries = [
    ["permission-judge/index.js", "default"],
    ["provider-wizard/index.js", "default"],
    ["web-search/index.js", "default"],
    ["index.js", "named"],
  ];
  for (const [rel, kind] of entries) {
    const file = join(DIST_DIR, rel);
    const url = `${pathToFileURL(file).href}?verify=${Date.now()}-${Math.random()}`;
    const mod = await import(url);
    if (kind === "default" && typeof mod.default !== "function") {
      throw new Error(`Dist entry ${rel} did not export a default extension factory`);
    }
    if (kind === "named") {
      for (const name of ["permissionJudge", "providerWizard", "webSearch"]) {
        if (typeof mod[name] !== "function") {
          throw new Error(`Dist entry ${rel} did not export ${name}`);
        }
      }
    }
    console.log(`[verify] import ${rel} ok`);
  }
}

function prepareIsolatedSourceTests(tempDir) {
  const tempSrc = join(tempDir, "src");
  const sourceFiles = walkTs(SRC_DIR);
  for (const srcFile of sourceFiles) {
    const rel = relative(SRC_DIR, srcFile);
    const dest = join(tempSrc, rel);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(srcFile, dest);
    if (!rel.endsWith(".test.ts")) {
      const jsRel = rel.slice(0, -3) + ".js";
      compileToJs(srcFile, join(tempSrc, jsRel));
    }
  }
  const existingTests = walkTs(tempSrc).filter((file) => file.endsWith(".test.ts"));
  const relativeTests = existingTests.map((file) => relative(tempSrc, file).split("\\").join("/"));
  for (const expected of EXPECTED_SOURCE_TESTS) {
    if (!relativeTests.includes(expected)) {
      throw new Error(`Expected existing test missing from isolated run: ${expected}`);
    }
  }
  return { existingTests };
}

async function main() {
  runBuild();
  await verifyDistEntries();

  let tempDir;
  try {
    tempDir = mkdtempSync(join(PACK_DIR, ".offline-tests-"));
    if (process.env.TALOS_PACK_TEST_FAIL_PREPARE === "1") {
      throw new Error("controlled prepare failure");
    }
    const osTmp = join(tempDir, "os-tmp");
    mkdirSync(osTmp, { recursive: true });
    const prepared = prepareIsolatedSourceTests(tempDir);
    const pipelineTests = walkTs(TEST_DIR).filter((file) => file.endsWith(".test.ts"));
    if (pipelineTests.length === 0) {
      throw new Error("No pipeline tests found under packages/talos-pack/test");
    }
    const testFiles = [...prepared.existingTests, ...pipelineTests];
    console.log(`[test] running ${testFiles.length} test files (${prepared.existingTests.length} source, ${pipelineTests.length} pipeline)`);
    const result = spawnSync(process.execPath, ["--test", ...testFiles], {
      cwd: PACK_DIR,
      stdio: "inherit",
      env: { ...process.env, TEMP: osTmp, TMP: osTmp, TMPDIR: osTmp },
    });
    if (result.status !== 0) process.exitCode = result.status ?? 1;
  } finally {
    if (tempDir) rmSync(tempDir, { recursive: true, force: true });
  }
}

await main();
