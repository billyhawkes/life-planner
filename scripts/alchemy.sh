#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# The workerd provider is not published yet. Keep matching Alchemy sources
# isolated from the packages managed by bun install.
ref=73a701bf102e800fdbae556969da0607b20ab344
export ALCHEMY_DIR=.alchemy/planner
if [[ ! -f .alchemy/$ref ]]; then
  repo=${ALCHEMY_SOURCE:-$HOME/.local/share/opencode/repos/github.com/alchemy-run/alchemy@main}
  if ! git -C "$repo" cat-file -e "$ref^{commit}" 2>/dev/null; then
    repo=.alchemy/source.git
    git init -q --bare "$repo"
    git -C "$repo" fetch -q --depth=1 https://github.com/alchemy-run/alchemy.git "$ref"
  fi
  for pkg in alchemy workerd kubernetes docker sql node-utils cloudflare-runtime; do
    dest=.alchemy/node_modules/@alchemy.run/$pkg
    if [[ $pkg == alchemy ]]; then dest=.alchemy/node_modules/alchemy; fi
    mkdir -p "$dest"
    git -C "$repo" archive "$ref" "packages/$pkg" | tar -xf - --strip-components=2 -C "$dest"
  done
  touch ".alchemy/$ref"
fi
action=${1:-deploy}
stage=${2:-local}
case "$action" in
  deploy|plan|check)
    bun check -p tsconfig.alchemy.json --no-follow-imports alchemy.run.ts infra/*.ts
    if [[ $action == check ]]; then exit 0; fi
    ;;
  destroy) ;;
  *) exit 2 ;;
esac
export NODE_ENV=production
case "$stage" in
  local)
    export KUBECONFIG="$PWD/.alchemy/preview.yaml"
    target=(kubectl --context kind-life-planner-preview)
    pool=planner-preview-nodes
    ;;
  production)
    [[ $action == deploy || $action == plan ]] || exit 2
    target=(kubectl --context desktop-02 -n life-planner)
    pool=life-planner
    ;;
  *) exit 2 ;;
esac
cli=(bun --tsconfig-override ./tsconfig.alchemy.json .alchemy/node_modules/alchemy/bin/cli.js)
if [[ $action == plan ]]; then
  exec "${cli[@]}" plan --stage "$stage"
fi
if [[ $action == deploy ]]; then
  # Use the same port calculation as the pinned workerd provider.
  admin=$(bun --tsconfig-override ./tsconfig.alchemy.json -e '
    import { Effect } from "effect";
    import { portOf } from "./.alchemy/node_modules/@alchemy.run/workerd/src/internal/Naming.ts";
    console.log(Effect.runSync(portOf(process.argv[1] + "-alchemy-admin")));
  ' "$pool")
  (
    if [[ $stage == local ]]; then
      until kubectl config get-contexts kind-life-planner-preview -o name 2>/dev/null | grep -qx kind-life-planner-preview; do
        if (( SECONDS > 180 )); then exit 1; fi
        sleep 1
      done
    fi
    "${target[@]}" wait --for=create "deployment/$pool" --timeout=3m
    "${target[@]}" rollout status "deployment/$pool" --timeout=120s
    exec "${target[@]}" port-forward "service/$pool-workers" "$admin:$admin"
  ) &
  forward=$!
  trap 'kill "$forward" 2>/dev/null || true' EXIT
fi
"${cli[@]}" "$action" --stage "$stage" --yes
if [[ $action == deploy ]]; then
  "${target[@]}" rollout status "deployment/$pool" --timeout=120s
  # DeploymentPool has no probe option. Check each replica before declaring success.
  pods=$("${target[@]}" get pods -l "app.kubernetes.io/name=$pool" \
    -o go-template='{{range .items}}{{if not .metadata.deletionTimestamp}}{{.metadata.name}}{{"\n"}}{{end}}{{end}}')
  [[ -n $pods ]]
  for pod in $pods; do
    log=$(mktemp)
    "${target[@]}" port-forward --address 127.0.0.1 "pod/$pod" :3000 >"$log" &
    probe=$!
    trap 'kill "$forward" "$probe" 2>/dev/null || true; rm -f "$log"' EXIT
    deadline=$((SECONDS + 15))
    until grep -q 'Forwarding from' "$log"; do
      kill -0 "$probe" && (( SECONDS < deadline )) || exit 1
      sleep 0.1
    done
    base="http://$(awk '/Forwarding from/{print $3;exit}' "$log")"
    curl --max-time 5 --retry 5 --retry-delay 1 -fsS "$base/api/health/ready"
    # A router that captured the readiness GET will reject JSON POSTs with 415.
    status=$(curl --max-time 5 -sS -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' \
      -d '{' "$base/api/notes")
    if [[ $status != 400 ]]; then
      echo "Expected 400 for malformed note JSON, got $status" >&2
      exit 1
    fi
    kill "$probe"
    wait "$probe" || true
    rm -f "$log"
    echo " $pod ready"
    trap 'kill "$forward" 2>/dev/null || true' EXIT
  done
fi
