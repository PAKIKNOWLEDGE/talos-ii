// /provider add wizard -> write models.json -> registerProvider.
import { writeProvider } from "./store.js";
import { homedir } from "node:os";
import { join } from "node:path";

type Pi = {
  registerCommand: (name: string, cmd: { description?: string; handler: (args: string, ctx: any) => Promise<void> }) => void;
  registerProvider: (name: string, config: Record<string, unknown>) => void;
};

function agentDirFrom(ctx: any): string {
  if (ctx?.agentDir) return ctx.agentDir;
  const env = process.env.TALOS_CODING_AGENT_DIR ?? process.env.PI_CODING_AGENT_DIR;
  if (env) return env;
  return join(homedir(), ".talos/agent");
}

async function ask(ctx: any, title: string, placeholder: string): Promise<string | undefined> {
  if (!ctx?.ui?.input) return undefined;
  const v = await ctx.ui.input(title, placeholder);
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

async function probe(baseUrl: string, apiKey: string): Promise<{ ok: boolean; models: string[]; note: string }> {
  const url = baseUrl.replace(/\/$/, "") + "/models";
  try {
    const res = await fetch(url, { headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {} });
    if (!res.ok) return { ok: false, models: [], note: `HTTP ${res.status}` };
    const json = (await res.json()) as { data?: Array<{ id?: string }> };
    const models = Array.isArray(json.data) ? json.data.map((m) => m.id).filter(Boolean) as string[] : [];
    return { ok: true, models, note: `found ${models.length}` };
  } catch (e) {
    return { ok: false, models: [], note: String((e as Error).message ?? e) };
  }
}

export async function runProviderWizard(ctx: any, pi: Pi, deps?: { probeFn?: typeof probe }): Promise<boolean> {
  const agentDir = agentDirFrom(ctx);
  const doProbe = deps?.probeFn ?? probe;
  const name = await ask(ctx, "Provider id", "e.g. deepseek");
  if (!name) return false;
  const baseUrl = await ask(ctx, "Base URL", "https://api.example.com/v1");
  if (!baseUrl) return false;
  const api = (await ask(ctx, "API type", "openai-completions")) ?? "openai-completions";
  const apiKey = await ask(ctx, "API key (or $ENV_VAR)", "$MY_API_KEY");
  const wanted = await ask(ctx, "Model ids (comma separated, blank = discover)", "");
  let modelIds = wanted ? wanted.split(",").map((s) => s.trim()).filter(Boolean) : [];

  const p = await doProbe(baseUrl, apiKey ?? "");
  if (p.ok && modelIds.length === 0) modelIds = p.models;
  if (!p.ok) {
    await ctx.ui.notify(`Probe failed: ${p.note}. Continue with manual models.`, "warning");
  }
  if (modelIds.length === 0) {
    await ctx.ui.notify("No models to register; abort.", "error");
    return false;
  }

  const entry: Record<string, unknown> = {
    name,
    baseUrl,
    api,
    ...(apiKey ? { apiKey } : {}),
    models: modelIds.map((id) => ({ id, name: id, input: ["text"] })),
  };
  writeProvider(agentDir, name, entry as never);
  pi.registerProvider(name, entry);
  await ctx.modelRegistry?.refresh?.();
  await ctx.ui?.notify?.(`Provider "${name}" added (${p.ok ? `discovered ${modelIds.length}` : `${modelIds.length} manual`} models). /model will show it after reload.`, "info");
  return true;
}

export function createProviderWizardExtension() {
  return function providerWizardExtension(pi: Pi) {
    pi.registerCommand("provider", {
      description: "Add a custom BYOK provider (writes models.json and registers it)",
      handler: async (args: string, ctx: any) => {
        void args;
        if (!ctx?.ui?.input) {
          await ctx.ui?.notify?.("Provider wizard requires interactive UI.", "error");
          return;
        }
        await runProviderWizard(ctx, pi);
      },
    });
  };
}

export const providerWizardExtension = createProviderWizardExtension();
export default providerWizardExtension;
