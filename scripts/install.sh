#!/usr/bin/env bash
set -euo pipefail

# Temporary source bootstrap for the gap between the GitHub and npm releases.
# Consumers of the published package always resolve the normal npm dependency.
if npm view dot-agents-cli@1.0.0 version --prefer-online --fetch-retries=1 2>/dev/null | grep -qx '1.0.0'; then
  exec npm ci
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
echo 'Building the pinned dot-agents v1.0.0 SDK for local development.' >&2
git -c advice.detachedHead=false clone --quiet --depth 1 --branch v1.0.0 https://github.com/hidsp/dot-agents.git "$work/sdk"
test "$(git -C "$work/sdk" rev-parse HEAD)" = 32d0db50ad062696ebe8cd561214d75add124a43
(
  cd "$work/sdk"
  npm ci --ignore-scripts --no-audit --no-fund
  npm run build
  npm pack --ignore-scripts --silent --pack-destination "$work"
)
npm install --ignore-scripts --no-save --no-audit --no-fund "$work/dot-agents-cli-1.0.0.tgz"
