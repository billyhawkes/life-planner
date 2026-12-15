#!/bin/sh
set -eu

# Leave dry runs and custom deployment scopes entirely to Alchemy.
for arg in "$@"; do
  case "$arg" in
    --yes|-y|--no-input) ;;
    *) exec alchemy deploy alchemy.run.ts --stage production "$@" ;;
  esac
done

alchemy deploy alchemy.run.ts --stage production "$@"

# Alchemy's Deployment resource does not expose Deployment annotations.
planner() {
  kubectl --context "${LIFE_PLANNER_KUBE_CONTEXT:-desktop-02}" -n life-planner "$@"
}

image=$(planner get deployment/life-planner-app \
  -o 'jsonpath={.spec.template.spec.containers[?(@.name=="life-planner-app")].image}')

if [ "$image" = ghcr.io/billyhawkes/life-planner:main ]; then
  planner annotate deployment/life-planner-app --overwrite \
    keel.sh/policy=force keel.sh/trigger=poll keel.sh/match-tag=true \
    keel.sh/pollSchedule='@every 2m'
else
  planner annotate deployment/life-planner-app --overwrite keel.sh/policy=never
fi
