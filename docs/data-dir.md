# Data directory (Talos II)

## Rule

The default root for Talos configuration and sessions is `~/.talos/agent`.
This is a distribution default, not a filesystem sandbox. Existing overrides
can redirect state; verify both config and session paths when testing isolation.

## Runtime paths: purpose and writer

| Path | Purpose | Writer |
|---|---|---|
| `~/.talos/agent/models.json` | BYOK provider catalog (providers, baseUrl, api, apiKey, models) | **talos-pack** (`provider-wizard/store.ts` → `writeProvider`); read back by pi on startup |
| `~/.talos/agent/sessions/` | Session JSONL history | pi itself (upstream `pi-coding-agent`), location steered by `TALOS_CODING_AGENT_SESSION_DIR` |
| `~/.talos/agent/settings.json` | User settings (model, thinking, default tools) | pi itself |
| `~/.talos/agent/auth.json` | Stored credentials | pi itself |
| `~/.talos/agent/extensions/` | User/project-discovered extensions | pi itself |

Only `models.json` is written by Talos-owned code. Everything else in the
directory is pi's own state, relocated by environment variables (below) — the
file names and formats come from upstream pi, not from this repo.

## How the wrapper steers pi there

`packages/talos-cli/bin/talos.mjs` sets these before delegating to pi's
bundled CLI (`dist/bundle/cli.js` inside `@earendil-works/pi-coding-agent`),
all with `??=` so a user-set value always wins:

```js
TALOS_CODING_AGENT_DIR        ??= PI_CODING_AGENT_DIR        ?? ~/.talos/agent
TALOS_CODING_AGENT_SESSION_DIR ??= PI_CODING_AGENT_SESSION_DIR ?? ~/.talos/agent/sessions
PI_CODING_AGENT_DIR          ??= TALOS_CODING_AGENT_DIR
PI_CODING_AGENT_SESSION_DIR  ??= TALOS_CODING_AGENT_SESSION_DIR
PI_SKIP_VERSION_CHECK        ??= "1"
PI_TELEMETRY                 ??= "0"
PI_SELF_UPDATE_COMMAND       ??= "npm install -g @pakiknowledge/talos@latest"
```

Notes:

- In practice pi reads the `PI_CODING_AGENT_DIR` / `PI_CODING_AGENT_SESSION_DIR`
  names; the `TALOS_*` names are the documented primary interface for Talos
  users, and the wizard (`provider-wizard/extension.ts`) resolves its agent
  dir as `ctx.agentDir` → `TALOS_CODING_AGENT_DIR` → `PI_CODING_AGENT_DIR` →
  `~/.talos/agent`, in that order.
- Version check and telemetry are off by default; self-update (if pi's update
  path is invoked) reinstalls the Talos package, not `pi`.
- Config and session directories have independent defaults. Setting only the
  config root does not relocate sessions. Conflicting `TALOS_*` and `PI_*`
  values may send the wizard and pi to different locations.
- No v1 data migration. The old Talos-CLI source repository is read-only
  reference material, not a data directory or a cleanup target.

## Repo-side paths (not runtime state)

| Path | Purpose | Writer |
|---|---|---|
| `packages/talos-pack/dist/` | Compiled pack extensions loaded by the wrapper | `scripts/build-pack.mjs` (TypeScript transpile) |
| npm global prefix `@pakiknowledge/talos{,-pack}` | Local install target | `scripts/install-local.mjs` (copy, no publish) |

## Executable check

```bash
node scripts/dev-start.mjs --check   # talos --version, talos --help, pack dist present
```

No model call, no paid API, no network required for this check.
