# Talos II

Talos II is a frozen pi 1.10-based distribution with three local capabilities: permission-judge, provider-wizard, and web-search. It is a thin CLI wrapper plus a `talos-pack`; it does not vendor or modify pi's source.

## Repository shape

- `packages/talos-cli` (`@pakiknowledge/talos`): the `talos` launcher. It sets the Talos identity/environment, loads the pack extensions, and delegates to the pi CLI bundled in `@earendil-works/pi-coding-agent@1.10.0`.
- `packages/talos-pack` (`@pakiknowledge/talos-pack`): the three capabilities — permission-judge, provider-wizard, web-search.
- `scripts/dev-start.mjs`: rebuilds the pack and starts the launcher; `--check` performs a no-model smoke check.
- `scripts/install-local.mjs`: copies the current workspace build into the local npm prefix for an unpublished install.

## Run

From this repository:

```bash
pnpm install
node scripts/dev-start.mjs
```

Offline smoke check (no model call):

```bash
node scripts/dev-start.mjs --check
```

## State and updates

- Configuration and session state live under `~/.talos/agent`.
- The bundled pi version is deliberately frozen at `1.10.0`; deliberate upgrades go through the sync workflow documented in `docs/plan.md` and `docs/upstream.md`.
- The current distribution is a wrapper rather than a source fork of pi.

## Scope

In scope: permission judging, BYOK provider setup, and keyed web search. Out of scope: full Talos TUI rework, subagents, and migration of Talos v1 data.
