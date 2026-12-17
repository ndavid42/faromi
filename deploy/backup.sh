#!/usr/bin/env bash
# Nightly backup of the game data, run by faromi-backup.timer (see deploy/README.md).
# Takes a consistent copy of the SQLite database (accounts, ratings, match history) and the saved
# tables, keeps the last 7 on this machine, and copies each one to BACKUP_TARGET over SSH
# (for example pi@raspi3:faromi-backups), where copies older than 60 days are removed, and/or
# to a Cloudflare R2 bucket when R2_BUCKET is set (credentials: see deploy/README.md).
set -euo pipefail
DATA_DIR=${DATA_DIR:-$HOME/faromi-data}
LOCAL_DIR=${LOCAL_DIR:-$DATA_DIR/backups}
KEEP_LOCAL=${KEEP_LOCAL:-7}
KEEP_REMOTE_DAYS=${KEEP_REMOTE_DAYS:-60}
stamp=$(date +%Y-%m-%d_%H%M)
mkdir -p "$LOCAL_DIR"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# VACUUM INTO writes a clean, consistent copy even while the server is using the database.
node --no-warnings -e '
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(process.argv[1], { readOnly: true });
  db.exec("VACUUM INTO " + JSON.stringify(process.argv[2]).replace(/^"|"$/g, "\x27"));
  db.close();
' "$DATA_DIR/faromi.db" "$tmp/faromi.db"
[ -f "$DATA_DIR/tables.json" ] && cp "$DATA_DIR/tables.json" "$tmp/tables.json"
file="$LOCAL_DIR/faromi-$stamp.tar.gz"
tar -czf "$file" -C "$tmp" .
echo "Saved $file ($(du -h "$file" | cut -f1))"

# Keep only the newest KEEP_LOCAL here.
ls -1t "$LOCAL_DIR"/faromi-*.tar.gz | tail -n +$((KEEP_LOCAL + 1)) | xargs -r rm --

if [ -n "${BACKUP_TARGET:-}" ]; then
  host=${BACKUP_TARGET%%:*}
  dir=${BACKUP_TARGET#*:}
  ssh -o BatchMode=yes "$host" "mkdir -p '$dir'"
  scp -q -o BatchMode=yes "$file" "$BACKUP_TARGET/"
  ssh -o BatchMode=yes "$host" "find '$dir' -name 'faromi-*.tar.gz' -mtime +$KEEP_REMOTE_DAYS -delete"
  echo "Copied to $BACKUP_TARGET"
fi
if [ -n "${R2_BUCKET:-}" ]; then
  node "$(dirname "$0")/r2-upload.mjs" "$file"
fi
if [ -z "${BACKUP_TARGET:-}" ] && [ -z "${R2_BUCKET:-}" ]; then
  echo "No BACKUP_TARGET or R2_BUCKET: kept the local copy only."
fi
