# Data directory (Talos II)

## Rule
All Talos II state lives under one directory: `~/.talos/agent`.
No state is written to the npm prefix, the workspace repo, or `~/.pi` by the distribution.

## Layout (populated by pi itself)
- `~/.talos/agent/models.json` — BYOK provider entries (wizard target)
- `~/.talos/agent/settings.json` — pi settings (model, thinking, defaultTools)
- `~/.talos/agent/auth.json` — credentials
- `~/.talos/agent/sessions/` — session JSONL
- `~/.talos/agent/extensions/` — discovered project/global extensions

## Identity plumbing
- `talos` sets `TALOS_CODING_AGENT_DIR` (defaults to `~/.talos/agent`) before delegating to pi.
- For direct `pi` invocation compatibility, `PI_CODING_AGENT_DIR` is mirrored to the same directory.
- Version check and telemetry are off by default (`PI_SKIP_VERSION_CHECK=1`, `PI_TELEMETRY=0`).
- Self-update reinstalls `@pakiknowledge/talos` only.

## Old Talos footprint (kept, read-only)
- Workspace repo `C:/DEV/develop/Talos-CLI` — left untouched as reference.
- Home dir `~/.talos` — v1 data (config.yaml, permission.json, etc.). Not migrated; v1 wins on collision only if the user copies it manually. Talos II reads its own `agent/` subtree and ignores v1 files by default.
- Do not delete v1 home data in this repo’s code; user may still want history.
