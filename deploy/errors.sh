#!/usr/bin/env bash
# Shows the latest error reports from players' browsers: ./deploy/errors.sh [how many, default 20]
# Reads errors.jsonl next to the saved tables (DATA_FILE's folder, ~/faromi-data on the Pi).
set -euo pipefail
file="${ERRORS_FILE:-$HOME/faromi-data/errors.jsonl}"
[ -f "$file" ] || { echo "No error reports yet ($file)."; exit 0; }
tail -n "${1:-20}" "$file" | node -e '
const lines = require("fs").readFileSync(0, "utf8").trim().split("\n");
for (const l of lines) {
  const e = JSON.parse(l);
  console.log(`${e.time}  [${e.build}] ${e.view} ${e.lang} ${e.screen}\n  ${e.message}\n  at ${e.where}\n  ${e.agent}`);
  if (e.stack) console.log("  " + e.stack.split("\n").slice(0, 4).join("\n  "));
  console.log();
}'
