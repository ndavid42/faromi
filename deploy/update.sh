#!/usr/bin/env bash
# Pulls the newest code, rebuilds and restarts the server. Run on the Pi from the repo folder.
set -euo pipefail
cd "$(dirname "$0")/.."
git pull --ff-only
npm ci
npm run release
git rev-parse HEAD > release/COMMIT
sudo systemctl restart faromi
sleep 1
curl -fsS http://localhost:2567/health && echo
