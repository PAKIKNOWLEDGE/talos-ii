# Upstream policy

- Baseline: pi `1.10.0` (npm latest as of 2026-12-18). Tag: `talos-base-pi-1.10.0`.
- History: standalone repo cloned from `earendil-works/pi-mono` (not a GitHub fork). `upstream` remote tracks pi.
- Delta: only `packages/coding-agent` brand/dir/update defaults; no API/protocol changes.
- Sync: open `sync/pi-x.y.z` branch, merge uptream, run pack smoke, then merge to `main`.
