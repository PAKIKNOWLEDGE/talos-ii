# Upstream policy (Talos II)

## What Talos II is

Talos II is a **thin wrapper distribution over pi**, not a fork. There is no
vendored or modified copy of pi's source in this repo.

- `packages/talos-cli` (`@pakiknowledge/talos`, bin `talos`) is a small
  Node launcher (`bin/talos.mjs`). It sets identity/environment variables,
  registers the pack extensions with pi's `-e` flag, and `spawnSync`s pi's
  own bundled CLI (`dist/bundle/cli.js` inside the installed
  `@earendil-works/pi-coding-agent` package).
- `packages/talos-pack` (`@pakiknowledge/talos-pack`) holds the three
  capabilities as pi extensions: permission-judge, provider-wizard,
  web-search.
- `pi-ai` / `pi-agent-core` / `pi-tui` are consumed from npm via
  `@earendil-works/pi-coding-agent`, never vendored.

## Frozen baseline

- pi version is **frozen at `1.10.0`**. This is pinned in
  `packages/talos-cli/package.json` (`"@earendil-works/pi-coding-agent": "1.10.0"`)
  and mirrored as `peerDependencies` in `packages/talos-pack/package.json`.
  Do not float to a newer pi in normal development.
- The wrapper's extension loading relies on pi's `-e <extension>` CLI flag
  and the bundled `dist/bundle/cli.js` entry; a pi upgrade must re-validate
  both still exist.

## Current git state (as of writing)

Read from the repo itself — do not invent tags or remotes:

```bash
git tag           # (none)
git remote -v     # origin: https://github.com/PAKIKNOWLEDGE/talos-ii.git
                  # upstream: https://github.com/earendil-works/pi-mono.git
```

- No tags exist yet (in particular, no `talos-base-pi-*` tag — that label is
  not in use; the frozen version is recorded in `package.json`).
- `upstream` points at `earendil-works/pi-mono` for reference/sync; `origin`
  is this repo's own remote. Talos II is a standalone repo, not a GitHub fork.

## Upgrade rhythm (periodic review, PR-based)

Talos II does **not** track daily pi releases. Upgrades are deliberate:

1. Open a `sync/pi-x.y.z` branch.
2. Bump the pinned `@earendil-works/pi-coding-agent` version in
   `packages/talos-cli/package.json` (and the `peerDependencies` pin in
   `packages/talos-pack/package.json`) to the target pi version.
3. Re-run the smoke checks (below) and adapt the wrapper only where pi's CLI
   surface changed (env names, `-e` flag, bundled entry path).
4. Merge to `main` only after the checks pass; keep the pack's three
   capabilities working against the new pi.

## Executable checks (no model, no paid API)

```bash
node scripts/dev-start.mjs --check   # talos --version / --help + pack dist present
node packages/talos-cli/bin/talos.mjs --version   # prints the pinned pi version
```

Publishing to npm/GitHub is out of scope for this policy; local install is
`node scripts/install-local.mjs`.
