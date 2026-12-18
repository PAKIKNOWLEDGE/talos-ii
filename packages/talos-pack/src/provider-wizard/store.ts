// models.json store for the provider wizard.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";

export interface ProviderEntry {
  name?: string;
  baseUrl?: string;
  api?: string;
  apiKey?: string;
  headers?: Record<string, string>;
  models?: Array<Record<string, unknown>>;
  [k: string]: unknown;
}

export interface ModelsFile {
  providers?: Record<string, ProviderEntry>;
  [k: string]: unknown;
}

export function modelsPath(agentDir: string): string {
  return join(agentDir, "models.json");
}

export function readModels(agentDir: string): ModelsFile {
  const p = modelsPath(agentDir);
  if (!existsSync(p)) return { providers: {} };
  const raw = readFileSync(p, "utf8");
  const parsed = JSON.parse(raw || "{}") as ModelsFile;
  if (!parsed.providers || typeof parsed.providers !== "object") parsed.providers = {};
  return parsed;
}

export function writeProvider(agentDir: string, id: string, entry: ProviderEntry): ModelsFile {
  const file = readModels(agentDir);
  (file.providers ??= {})[id] = entry;
  mkdirSync(agentDir, { recursive: true });
  const p = modelsPath(agentDir);
  writeFileSync(p, JSON.stringify(file, null, 2) + "\n", "utf8");
  return file;
}
