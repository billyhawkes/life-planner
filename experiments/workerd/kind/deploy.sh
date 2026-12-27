#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export KUBECONFIG="$PWD/.alchemy/kind.yaml"
alchemy() { bun node_modules/alchemy/bin/cli.js "$@" --stage bench --yes; }
if [[ ${1:-} == destroy ]]; then
  alchemy destroy
  exit
fi
if ! kind get clusters | grep -Fxq planner-workerd-lab; then
  PLANNER_LAB_BOOTSTRAP=1 alchemy deploy
fi
[[ $(kubectl config current-context) == kind-planner-workerd-lab ]]
arch=$(docker exec planner-workerd-lab-control-plane uname -m)
case "$arch" in
  aarch64) platform=linux/arm64 ;;
  x86_64) platform=linux/amd64 ;;
  *) exit 1 ;;
esac
image=life-planner:workerd-baseline
if [[ $(docker inspect --format '{{.Id}}' "$image") != "$(docker exec planner-workerd-lab-control-plane crictl inspecti -o go-template --template '{{.status.id}}' "$image" 2>/dev/null || true)" ]]; then
  docker save --platform "$platform" "$image" |
    docker exec -i planner-workerd-lab-control-plane ctr -n k8s.io images import --platform "$platform" -
fi
# Alchemy's D1 migrator runs on the host. Forward the pool's deterministic
# admin port only while deploying; Kubernetes DNS is private to kind.
(
  kubectl wait --for=create service/plannerlab-bench-plannernodes-workers --timeout=2m
  exec kubectl port-forward --pod-running-timeout=2m service/plannerlab-bench-plannernodes-workers 21821:21821
) &
forward=$!
trap 'kill "$forward" 2>/dev/null || true' EXIT
alchemy deploy
kubectl rollout status deployment/plannerlab-bench-plannernodes --timeout=120s
