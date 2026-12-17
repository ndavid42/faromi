#!/usr/bin/env bash
# Run every few minutes by faromi-autodeploy.timer (see deploy/README.md).
# When GitHub has a newer main, it rebuilds; the service then restarts the game server.
# While people are connected to a table it waits, for at most MAX_WAIT seconds.
set -euo pipefail
cd "$(dirname "$0")/.."
MAX_WAIT=${MAX_WAIT:-10800}
PORT=${PORT:-2567}
waiting=.deploy-waiting-since

git fetch -q origin main
target=$(git rev-parse origin/main)
deployed=$(cat release/COMMIT 2>/dev/null || true)
if [ "$target" = "$deployed" ]; then
  rm -f "$waiting"
  exit 0
fi

# A server that is down counts as nobody playing.
players=$(curl -fsS "http://localhost:$PORT/health" 2>/dev/null | sed -n 's/.*"players":\([0-9]*\).*/\1/p' || true)
if [ "${players:-0}" -gt 0 ]; then
  [ -f "$waiting" ] || date +%s > "$waiting"
  since=$(cat "$waiting")
  if [ $(( $(date +%s) - since )) -lt "$MAX_WAIT" ]; then
    echo "New version ${target:0:7} is waiting: $players player(s) connected."
    exit 0
  fi
  echo "Waited long enough; updating although $players player(s) are connected (their tables are saved)."
fi
rm -f "$waiting"

echo "Updating to ${target:0:7}..."
git merge -q --ff-only origin/main
npm ci --no-audit --no-fund --loglevel=error
npm run release --silent
echo "$target" > release/COMMIT
touch .deploy-restart
echo "Built ${target:0:7}; the server restarts next."
