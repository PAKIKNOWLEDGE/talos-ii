# Talos II

Thin pi-based distribution. **Fork pi, don't rewrite it; ship your three capabilities as a pack.**

## What it is

- `packages/talos-cli` — thin fork of pi's `coding-agent` entrypoint: brand, default dir, update command.
- `packages/talos-pack` — your capabilities: permission-judge, provider-wizard, web-search.
- `pi-ai` / `pi-agent-core` / `pi-tui` are consumed from npm, not vendored.

## Quick start

```bash
pnpm install
node scripts/dev-start.mjs        # interactive
node scripts/dev-start.mjs --check # smoke
```

## Identity

- CLI: `talos` (bin from `@pakiknowledge/talos`)
- Agent dir: `~/.talos/agent` (env: `TALOS_CODING_AGENT_DIR`)
- pi upstream baseline: `1.10.0` (tag `talos-base-pi-1.10.0`)

## Non-goals (v1)

- No TUI rework. No subagents. No data migration from Talos v1.

See `docs/plan.md` for the full plan and `docs/upstream.md` for the sync policy.
