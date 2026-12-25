#!/bin/sh
# Rebuilds the database as it was at a given minute, from the nightly physical
# copy and the WAL on R2, in an isolated container (--network none). Never
# touches the live database.
#
#   lm-pitr-restore                              the last archived minute; checks, then cleans up
#   lm-pitr-restore --at '2026-12-25 19:30+01'   that minute
#   lm-pitr-restore … --keep                     leaves the container up, to dump from it:
#                                                docker exec lm-pitr pg_dump -U supabase_admin -Fc postgres
set -eu

R2=r2:lettre-minute-backups
PASS_FILE=/root/.lm-backup-passphrase
WORK=/var/backups/supabase/.pitr
LOG=/var/log/lm-restore-test.log
C=lm-pitr
AT=""
KEEP=0
while [ $# -gt 0 ]; do
  case "$1" in
    --at) AT=$2; shift 2 ;;
    --keep) KEEP=1; shift ;;
    *) echo "usage: lm-pitr-restore [--at 'YYYY-MM-DD HH:MM+01'] [--keep]" >&2; exit 2 ;;
  esac
done

say() { echo "$(date -u +%FT%TZ) $*" | tee -a "$LOG"; }
cleanup() { docker rm -f "$C" > /dev/null 2>&1 || true; rm -rf "${WORK:?}"; }
fail() { say "FAIL pitr: $*"; docker logs --tail 15 "$C" 2>&1 | cut -c1-200 || true; cleanup; exit 1; }
open_part() { # <file.zst.gpg>, decrypted and decompressed to stdout
  gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$PASS_FILE" -d "$1" | zstd -dq
}

cleanup
mkdir -p "$WORK/in" "$WORK/data" "$WORK/custom" "$WORK/wal"
chmod 700 "$WORK"
[ "$KEEP" = 1 ] || trap cleanup EXIT

limit=$(date -u -d "${AT:-now}" +%Y%m%dT%H%M%SZ)
BASE=$(rclone lsf "$R2/base" --dirs-only --s3-no-check-bucket | tr -d / | sort | awk -v l="$limit" '$0 <= l' | tail -n 1)
[ -n "$BASE" ] || fail "no physical copy before $limit"
since=$(echo "$BASE" | sed -E 's/^(....)(..)(..)T.*/\1-\2-\3/')

rclone copy "$R2/base/$BASE" "$WORK/in/base" --s3-no-check-bucket
open_part "$WORK/in/base/data.tar.zst.gpg" | tar -C "$WORK/data" -xf -
open_part "$WORK/in/base/custom.tar.zst.gpg" | tar -C "$WORK/custom" -xf -
for day in $(rclone lsf "$R2/wal" --dirs-only --s3-no-check-bucket | tr -d / | sort | awk -v s="$since" '$0 >= s'); do
  rclone copy "$R2/wal/$day" "$WORK/in/wal" --transfers 16 --s3-no-check-bucket
done
for f in "$WORK"/in/wal/*.zst.gpg; do
  open_part "$f" > "$WORK/wal/$(basename "$f" .zst.gpg)"
done
touch "$WORK/data/recovery.signal"
chown -R 100:101 "$WORK/data" "$WORK/custom" "$WORK/wal"
chmod 700 "$WORK/data"

IMAGE=$(docker inspect supabase-db --format '{{.Config.Image}}')
set -- -c config_file=/etc/postgresql/postgresql.conf -c archive_mode=off \
  -c "restore_command=cp /wal/%f %p" -c recovery_target_action=promote -c shared_buffers=256MB \
  -c cron.launch_active_jobs=off
[ -z "$AT" ] || set -- "$@" -c "recovery_target_time=$AT"
docker run -d --name "$C" --network none --user postgres --entrypoint postgres \
  -v "$WORK/data:/var/lib/postgresql/data" -v "$WORK/custom:/etc/postgresql-custom" -v "$WORK/wal:/wal:ro" \
  -e PGDATA=/var/lib/postgresql/data "$IMAGE" "$@" > /dev/null

ask() { docker exec "$C" psql -U supabase_admin -d postgres -tAc "$1" 2>/dev/null; }
for _ in $(seq 180); do
  [ "$(ask 'select pg_is_in_recovery()')" = f ] && break
  [ "$(docker inspect -f '{{.State.Running}}' "$C")" = true ] || fail "Postgres stopped"
  sleep 1
done
[ "$(ask 'select pg_is_in_recovery()')" = f ] || fail "still replaying after three minutes"

say "OK pitr base=$BASE at=${AT:-latest} $(ask "select 'runs=' || count(*) || ' last_run=' || to_char(max(created_at) at time zone 'utc', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') from public.runs")"
[ "$KEEP" = 0 ] || echo "container $C is up; remove it and $WORK when done"
