#!/bin/sh
# Nightly backup of the Lettre Minute database (self-hosted Supabase).
# Writes /var/backups/supabase/<date>/{globals.sql,postgres.dump}, keeps
# seven nights on the disk, and copies each night to R2 when rclone has an
# "r2" remote (rclone config); without one, the copy is skipped, not failed.
set -eu

DIR=/var/backups/supabase
DAY=$(date +%F)
OUT="$DIR/$DAY"
KEEP_DAYS=7
R2_PATH="r2:lettre-minute-backups"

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

if rclone listremotes 2>/dev/null | grep -qx 'r2:'; then
  rclone copy "$OUT" "$R2_PATH/$DAY" --s3-no-check-bucket
  echo "backup $DAY: $(du -sh "$OUT" | cut -f1), copied to R2"
else
  echo "backup $DAY: $(du -sh "$OUT" | cut -f1), R2 not configured"
fi
