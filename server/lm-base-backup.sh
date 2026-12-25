#!/bin/sh
# The physical copy of the database that archived WAL replays onto, every night
# after lm-backup (/etc/cron.d/lm-base-backup), compressed and encrypted to R2.
# The game keeps running: Postgres is told a copy starts, the files are read as
# they are, and replaying the WAL written meanwhile makes them consistent.
#
# Not pg_basebackup: the image's pg_hba.conf, lost at each recreate, lets no
# one open a replication connection.
set -eu

DATA=/opt/supabase/volumes/db/data
CUSTOM=/var/lib/docker/volumes/supabase_db-config/_data
WORK=/var/backups/supabase/.base-outgoing
R2=r2:lettre-minute-backups
PASS_FILE=/root/.lm-backup-passphrase
KEEP=8d
STAMP=$(date -u +%Y%m%dT%H%M%SZ)

exec 9>/run/lm-base-backup.lock
flock -n 9 || exit 0
[ -s "$PASS_FILE" ] || { echo "base $STAMP: FAIL, no $PASS_FILE"; exit 1; }

rm -rf "${WORK:?}"
mkdir -p "$WORK/label"
chmod 700 "$WORK"
trap 'rm -rf "${WORK:?}"' EXIT

# One session must stay open from pg_backup_start to pg_backup_stop.
mkfifo "$WORK/sql"
docker exec -i supabase-db psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -qtA < "$WORK/sql" > "$WORK/out" 2>&1 &
PSQL=$!
exec 3> "$WORK/sql"
said() { # waits for a line of the session, two minutes at most
  for _ in $(seq 240); do
    grep -q "^$1\$" "$WORK/out" && return 0
    kill -0 "$PSQL" 2>/dev/null || break
    sleep 0.5
  done
  echo "base $STAMP: FAIL, $(tr '\n' ' ' < "$WORK/out" | cut -c1-200)"
  exit 1
}

# A NOTICE among the label's lines would make the copy unrestorable.
printf "set client_min_messages = warning;\nselect pg_backup_start('lm-base', fast => true);\n\\\\echo STARTED\n" >&3
said STARTED

# 1 is « a file changed as we read it », which is the point.
rc=0
tar -C "$DATA" --warning=no-file-changed --warning=no-file-removed \
  --exclude='./pg_wal/*' --exclude='./pg_replslot/*' --exclude='./pg_dynshmem/*' \
  --exclude='./pg_notify/*' --exclude='./pg_serial/*' --exclude='./pg_snapshots/*' \
  --exclude='./pg_stat_tmp/*' --exclude='./pg_subtrans/*' --exclude='pgsql_tmp*' \
  --exclude='pg_internal.init' --exclude='./postmaster.pid' --exclude='./postmaster.opts' \
  -cf "$WORK/data.tar" . || rc=$?
[ "$rc" -le 1 ] || { echo "base $STAMP: FAIL, tar $rc"; exit 1; }

# Waits until the last segment the copy needs is in the archive.
printf "\\\\echo LABEL\nselect labelfile from pg_backup_stop(wait_for_archive => true);\n\\\\echo STOPPED\n" >&3
said STOPPED
exec 3>&-
wait "$PSQL"
sed -n '/^LABEL$/,/^STOPPED$/p' "$WORK/out" | sed '1d;$d' | sed '/^$/d' > "$WORK/label/backup_label"
head -n 1 "$WORK/label/backup_label" | grep -q '^START WAL LOCATION' || { echo "base $STAMP: FAIL, no backup label"; exit 1; }
chown 100:101 "$WORK/label/backup_label"
tar -C "$WORK/label" -rf "$WORK/data.tar" ./backup_label
# The key that opens Vault's secrets lives beside the data, in no other backup.
tar -C "$CUSTOM" -cf "$WORK/custom.tar" .

for part in data custom; do
  zstd -q -T2 --rm "$WORK/$part.tar"
  gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-file "$PASS_FILE" \
    --symmetric --cipher-algo AES256 --compress-algo none -o "$WORK/$part.tar.zst.gpg" "$WORK/$part.tar.zst"
  rclone copyto "$WORK/$part.tar.zst.gpg" "$R2/base/$STAMP/$part.tar.zst.gpg" --s3-no-check-bucket --s3-no-head
done
SIZE=$(du -h "$WORK/data.tar.zst.gpg" | cut -f1)

# A segment is worth nothing without a copy older than it: both go together.
rclone delete "$R2/wal" --min-age "$KEEP" --s3-no-check-bucket
rclone delete "$R2/base" --min-age "$KEEP" --s3-no-check-bucket
echo "base $STAMP: $SIZE, copied to R2 (encrypted)"
