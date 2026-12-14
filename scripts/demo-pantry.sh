#!/usr/bin/env bash
# Pantry demo in one command: the CCTV clip plays → "pantry looks empty" text → live Walmart cart →
# "ok to order?" → you reply yes → order placed. Starts the Photon listener (your "yes" arrives through it)
# unless one is already running, and stops it when the job ends.
#   npm run demo:pantry
set -euo pipefail
cd "$(dirname "$0")/.."
export OPEN_LIVE=1
if ! pgrep -f "scripts/photon-stream.ts" >/dev/null; then
  setsid npm run -s photon & listener=$!
  trap 'kill -- -"$listener" 2>/dev/null || true' EXIT
fi
npm run -s pantry
