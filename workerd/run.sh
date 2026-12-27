#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
bash experiments/workerd/kind/source.sh workerd
action=${1:-deploy}
case "$action" in
  deploy|plan)
    mkdir -p tmp/workerd-tools
    bun check -p workerd/tsconfig.json --no-follow-imports workerd/*.ts
    bun run build:client
    TZ=America/New_York NODE_ENV=production bun experiments/workerd/render.ts
    ;;
  destroy) ;;
  *) exit 2 ;;
esac
cd workerd
export KUBECONFIG="$PWD/.alchemy/preview.yaml"
if [[ $action == plan ]]; then
  exec bun node_modules/alchemy/bin/cli.js plan --stage local
fi
if [[ $action == deploy ]]; then
  # The migration client runs outside kind. Forward only the admin socket,
  # whose port is derived by Alchemy from the explicit pool name.
  (
    until [[ -s "$KUBECONFIG" ]] && kubectl config current-context 2>/dev/null | grep -qx kind-life-planner-preview; do
      sleep 1
    done
    kubectl wait --for=create deployment/planner-preview-nodes --timeout=3m
    kubectl rollout status deployment/planner-preview-nodes --timeout=120s
    exec kubectl port-forward service/planner-preview-nodes-workers 36955:36955
  ) &
  forward=$!
  trap 'kill "$forward" 2>/dev/null || true' EXIT
fi
bun node_modules/alchemy/bin/cli.js "$action" --stage local --yes
if [[ $action == deploy ]]; then
  kubectl rollout status deployment/planner-preview-nodes --timeout=120s
  cd ..
  node workerd/smoke.mjs
fi
