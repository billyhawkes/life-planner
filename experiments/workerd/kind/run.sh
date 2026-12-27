#!/usr/bin/env bash
# From repo root after bun install --frozen-lockfile. Requires Docker Desktop,
# kind, kubectl and Node 24. source.sh uses $ALCHEMY_SOURCE or fetches the pinned revision.
set -euo pipefail
lab=experiments/workerd/kind
tools=tmp/workerd-tools
mkdir -p "$tools"
bash "$lab/source.sh"
bun check --project "$lab/tsconfig.json" --no-follow-imports "$lab/alchemy.run.ts"
bun check experiments/workerd/worker.ts "$lab/postgres.ts"
bun run build:client
NODE_ENV=production TZ=America/New_York bun experiments/workerd/render.ts
bun build experiments/workerd/worker.ts --target=browser --outfile="$tools/worker.mjs"
bun build "$lab/postgres.ts" --target=browser --external 'node:*' --outfile="$tools/postgres.mjs"
docker build -t life-planner:workerd-baseline .
PLANNER_LAB_ASSETS=0 PLANNER_LAB_PG=0 bash "$lab/deploy.sh"
node "$lab/bench.mjs" | tee "$tools/kind.csv"
node experiments/workerd/summary.mjs "$tools/kind.csv"
node "$lab/bench.mjs" --expanded | tee "$tools/expanded.csv"
node experiments/workerd/summary.mjs "$tools/expanded.csv"
PLANNER_LAB_ASSETS=0 PLANNER_LAB_PG=1 bash "$lab/deploy.sh"
node "$lab/bench.mjs" --postgres | tee "$tools/postgres.csv"
node experiments/workerd/summary.mjs "$tools/postgres.csv"
PLANNER_LAB_ASSETS=1 PLANNER_LAB_PG=0 bash "$lab/deploy.sh"
curl -fsS --retry 5 --retry-connrefused http://127.0.0.1:30688/planner-ui.js | cmp dist/client/planner-ui.js -
# Keep the disposable cluster available for inspection. To remove it:
# bash experiments/workerd/kind/deploy.sh destroy
