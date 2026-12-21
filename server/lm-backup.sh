#!/bin/sh
# Nightly backup of the Lettre Minute database (self-hosted Supabase).
# Writes /var/backups/supabase/<date>/{globals.sql,postgres.dump}, keeps
# seven nights on the disk, and copies each night to R2, encrypted, when
# rclone has an "r2" remote (rclone config); without one, the copy is skipped,
# not failed. The copy is encrypted with the passphrase in $PASS_FILE, which
# must also live outside the server: without it R2 holds nothing readable.
set -eu

DIR=/var/backups/supabase
DAY=$(date +%F)
OUT="$DIR/$DAY"
KEEP_DAYS=7
R2_PATH="r2:lettre-minute-backups"
PASS_FILE=/root/.lm-backup-passphrase

cd /opt/supabase
mkdir -p "$OUT"
chmod 700 "$DIR"

DB=$(docker compose ps -q db)
docker exec "$DB" pg_dumpall -U supabase_admin --globals-only --no-role-passwords > "$OUT/globals.sql.tmp"
docker exec "$DB" pg_dump -U supabase_admin -d postgres -Fc -Z 6 > "$OUT/postgres.dump.tmp"
mv "$OUT/globals.sql.tmp" "$OUT/globals.sql"
mv "$OUT/postgres.dump.tmp" "$OUT/postgres.dump"

# A dump that pg_restore cannot list is not a backup.
docker exec -i "$DB" pg_restore --list < "$OUT/postgres.dump" > /dev/null
chmod 600 "$OUT"/*

find "$DIR" -mindepth 1 -maxdepth 1 -type d -mtime +"$KEEP_DAYS" -exec rm -rf {} +

if ! rclone listremotes 2>/dev/null | grep -qx 'r2:'; then
  echo "backup $DAY: $(du -sh "$OUT" | cut -f1), R2 not configured"
elif [ ! -s "$PASS_FILE" ]; then
  # The watchdog alerts on a night without "copied to R2".
  echo "backup $DAY: $(du -sh "$OUT" | cut -f1), R2 skipped: no $PASS_FILE"
else
  # Players' e-mails are in the dump: R2 only ever sees ciphertext.
  # Restore: gpg --batch --pinentry-mode loopback --passphrase-file <file> -d postgres.dump.gpg > postgres.dump
  SEND="$DIR/.outgoing"
  rm -rf "$SEND"
  mkdir -p "$SEND"
  for f in globals.sql postgres.dump; do
    gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-file "$PASS_FILE" \
      --symmetric --cipher-algo AES256 --compress-algo none \
      -o "$SEND/$f.gpg" "$OUT/$f"
  done
  # --s3-no-head avoids rclone 1.60's post-PUT HEAD ?versionId=..., which
  # Cloudflare R2 rejects with 501 NotImplemented (causing a spurious retry).
  rclone copy "$SEND" "$R2_PATH/$DAY" --s3-no-check-bucket --s3-no-head
  rm -rf "$SEND"
  echo "backup $DAY: $(du -sh "$OUT" | cut -f1), copied to R2 (encrypted)"
fi
