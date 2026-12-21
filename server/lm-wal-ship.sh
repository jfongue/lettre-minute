#!/bin/sh
# Ships completed Postgres WAL segments from the mounted spool directory to
# Cloudflare R2, encrypted with GPG AES-256 using /root/.lm-backup-passphrase.
# Keeps nothing unencrypted on R2 and deletes a local segment only after a
# successful upload so a transient R2 outage never drops WAL history.
#
# Activation (requires a brief supabase-db restart):
#   1. Mount /opt/supabase/volumes/db/wal-archive:/wal-archive in compose.
#   2. ALTER SYSTEM SET archive_mode = on;
#      ALTER SYSTEM SET archive_command = 'test ! -f /wal-archive/%f && cp %p /wal-archive/%f.tmp && mv /wal-archive/%f.tmp /wal-archive/%f';
#      ALTER SYSTEM SET archive_timeout = '60s';
set -eu

SPOOL=/opt/supabase/volumes/db/wal-archive
OUT_DIR=/var/backups/supabase/.wal-outgoing
R2_PATH="r2:lettre-minute-backups/wal"
PASS_FILE=/root/.lm-backup-passphrase
DAY=$(date -u +%F)
LOCK=/run/lm-wal-ship.lock

[ -d "$SPOOL" ] || exit 0
[ -s "$PASS_FILE" ] || exit 0

exec 9>"$LOCK"
flock -n 9 || exit 0

mkdir -p "$OUT_DIR"
chmod 700 "$OUT_DIR"

count=0
for seg in "$SPOOL"/*; do
  [ -f "$seg" ] || continue
  base=$(basename "$seg")
  # Skip in-flight copies written by archive_command.
  case "$base" in *.tmp) continue ;; esac
  gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-file "$PASS_FILE" \
    --symmetric --cipher-algo AES256 --compress-algo none \
    -o "$OUT_DIR/$base.gpg" "$seg"
  rclone copyto "$OUT_DIR/$base.gpg" "$R2_PATH/$DAY/$base.gpg" --s3-no-check-bucket --s3-no-head
  rm -f "$OUT_DIR/$base.gpg" "$seg"
  count=$((count + 1))
done

if [ "$count" -gt 0 ]; then
  echo "$(date -u +%FT%TZ) shipped $count WAL segment(s) to $R2_PATH/$DAY"
fi
