#!/usr/bin/env bash
# Load the unreleased workerd provider and matching Alchemy packages locally.
set -euo pipefail
cd "${1:-$(dirname "$0")}"
ref=73a701bf102e800fdbae556969da0607b20ab344
repo=${ALCHEMY_SOURCE:-$HOME/.local/share/opencode/repos/github.com/alchemy-run/alchemy@main}
mkdir -p node_modules/@alchemy.run .alchemy
if ! git -C "$repo" cat-file -e "$ref^{commit}" 2>/dev/null; then
  repo=.alchemy/source.git
  git init -q --bare "$repo"
  git -C "$repo" fetch -q --depth=1 https://github.com/alchemy-run/alchemy.git "$ref"
fi
for pkg in alchemy workerd kubernetes docker sql node-utils cloudflare-runtime effect-cluster; do
  dest=node_modules/@alchemy.run/$pkg
  if [[ $pkg == alchemy ]]; then dest=node_modules/alchemy; fi
  mkdir -p "$dest"
  git -C "$repo" archive "$ref" "packages/$pkg" | tar -xf - --strip-components=2 -C "$dest"
done
