#!/bin/sh
# Ships the Postgres WAL segments archive_command leaves in the spool to R2,
# every minute (/etc/cron.d/lm-wal-ship), compressed then encrypted with
# /root/.lm-backup-passphrase. A segment leaves the disk only once uploaded: an
# R2 outage loses nothing, it only fills the spool, which lm-watchdog watches.
#
# Segments alone restore nothing: they replay onto the physical copy that
# lm-base-backup takes each night (docs/self-hosting.md, « Sauvegarde continue »).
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

for seg in "$SPOOL"/*; do
  [ -f "$seg" ] || continue
  base=$(basename "$seg")
  # Skip in-flight copies written by archive_command.
  case "$base" in *.tmp) continue ;; esac
  # archive_timeout closes a segment a minute, mostly zeros: 16 MB each,
  # 23 GB a day, if it were not compressed first.
  zstd -q -f -o "$OUT_DIR/$base.zst" "$seg"
  gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-file "$PASS_FILE" \
    --symmetric --cipher-algo AES256 --compress-algo none \
    -o "$OUT_DIR/$base.zst.gpg" "$OUT_DIR/$base.zst"
  rclone copyto "$OUT_DIR/$base.zst.gpg" "$R2_PATH/$DAY/$base.zst.gpg" --s3-no-check-bucket --s3-no-head
  rm -f "${OUT_DIR:?}/${base:?}.zst" "${OUT_DIR:?}/${base:?}.zst.gpg" "${SPOOL:?}/${base:?}"
done
