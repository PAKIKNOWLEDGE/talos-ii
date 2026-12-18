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

export interface ProviderForm {
  id: string;
  name?: string;
  baseUrl: string;
  api: string;
  apiKey?: string;
  models: Array<Record<string, unknown>>;
  headers?: Record<string, string>;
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

export function applyProviderForm(agentDir: string, form: ProviderForm): ModelsFile {
  const entry: ProviderEntry = {
    name: form.name ?? form.id,
    baseUrl: form.baseUrl,
    api: form.api,
    ...(form.apiKey ? { apiKey: form.apiKey } : {}),
    ...(form.headers ? { headers: form.headers } : {}),
    models: form.models,
  };
  return writeProvider(agentDir, form.id, entry);
}
