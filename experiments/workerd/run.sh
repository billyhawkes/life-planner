#!/usr/bin/env bash
# Run from the repository root with Bun, Docker and Node 24.
# Install the repo's locked dependencies first (includes @effect/sql-d1 via Alchemy).
# The compiled Bun app uses its normal wildcard listener. Use a trusted local network.
# Results include local HTTP, Miniflare routing or Docker Desktop, and storage.
# This does not measure Alchemy's distributed pool, cluster or replication.
set -euo pipefail
tools=tmp/workerd-tools
mkdir -p "$tools"
npm install --prefix "$tools" miniflare@4.20260730.0 --no-audit --no-fund
bun run build
docker build -t life-planner:workerd-baseline .
bun check experiments/workerd/render.ts experiments/workerd/worker.ts
NODE_ENV=production TZ=America/New_York bun experiments/workerd/render.ts
bun build experiments/workerd/worker.ts --target=browser --outfile="$tools/worker.mjs"
node experiments/workerd/compare.mjs | tee "$tools/run.log" | grep -E '^([0-9]+,|round,|[a-z]+: checks passed)'
node experiments/workerd/summary.mjs
