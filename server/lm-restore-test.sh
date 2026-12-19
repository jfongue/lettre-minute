#!/bin/sh
# Downloads the latest encrypted backup from R2, decrypts it with
# /root/.lm-backup-passphrase, verifies pg_restore --list, and restores it
# into an isolated transient Postgres container (--network none) to prove
# the backup actually yields readable game data. Never touches production DB.
set -eu

R2_PATH="r2:lettre-minute-backups"
PASS_FILE=/root/.lm-backup-passphrase
WORK=/var/backups/supabase/.restore-test
LOG=/var/log/lm-restore-test.log
CONTAINER=lm-restore-verify

cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

log() {
  echo "$(date -u +%FT%TZ) $*" | tee -a "$LOG"
}

[ -s "$PASS_FILE" ] || { log "FAIL: missing $PASS_FILE"; exit 1; }

LATEST=$(rclone lsf "$R2_PATH" --dirs-only --s3-no-check-bucket | grep -E '^[0-9]{4}-[0-9]{2}-[0-9]{2}/$' | sort | tail -n 1 | tr -d '/')
[ -n "$LATEST" ] || { log "FAIL: no dated backup folder found on R2"; exit 1; }

rm -rf "$WORK"
mkdir -p "$WORK"
chmod 700 "$WORK"

log "START verifying R2 backup $LATEST"
rclone copyto "$R2_PATH/$LATEST/postgres.dump.gpg" "$WORK/postgres.dump.gpg" --s3-no-check-bucket --s3-no-head
rclone copyto "$R2_PATH/$LATEST/globals.sql.gpg" "$WORK/globals.sql.gpg" --s3-no-check-bucket --s3-no-head

gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-file "$PASS_FILE" \
  -d "$WORK/postgres.dump.gpg" > "$WORK/postgres.dump"
gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-file "$PASS_FILE" \
  -d "$WORK/globals.sql.gpg" > "$WORK/globals.sql"

IMAGE=$(docker inspect supabase-db --format '{{.Config.Image}}')
docker rm -f "$CONTAINER" >/dev/null 2>&1 || true

# Check archive table of contents first.
TOC_LINES=$(docker run --rm --network none -i "$IMAGE" pg_restore --list < "$WORK/postgres.dump" | wc -l)
[ "$TOC_LINES" -gt 50 ] || { log "FAIL: pg_restore --list returned only $TOC_LINES lines"; exit 1; }

# Spin up an isolated Postgres instance using the exact Supabase DB image.
TEST_PW=$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9')
docker run -d --name "$CONTAINER" --network none \
  -e POSTGRES_PASSWORD="$TEST_PW" \
  "$IMAGE" >/dev/null

# Wait until the final Postgres server is up (the entrypoint runs a temporary
# init server first; require two consecutive healthy queries to avoid it).
ready=0
ok=0
for _ in $(seq 1 60); do
  if docker exec "$CONTAINER" psql -U supabase_admin -d postgres -tAc "select 1" >/dev/null 2>&1; then
    ok=$((ok + 1))
    if [ "$ok" -ge 3 ]; then
      ready=1
      break
    fi
  else
    ok=0
  fi
  sleep 1
done
[ "$ready" -eq 1 ] || { log "FAIL: scratch postgres did not become ready"; exit 1; }

# Restore globals (ignore already-existing role errors) and the main dump into
# a fresh database so Supabase's pre-seeded schemas in `postgres` do not collide.
docker exec -i "$CONTAINER" psql -U supabase_admin -d postgres < "$WORK/globals.sql" >/dev/null 2>&1 || true
docker exec "$CONTAINER" createdb -U supabase_admin verify
docker exec -i "$CONTAINER" pg_restore -U supabase_admin -d verify --no-owner --no-acl < "$WORK/postgres.dump" >/dev/null 2>&1 || true

COUNTS=$(docker exec "$CONTAINER" psql -U supabase_admin -d verify -tA -c "
  select 'profiles=' || (select count(*) from public.profiles)
      || ' runs=' || (select count(*) from public.runs)
      || ' duel_ratings=' || (select count(*) from public.duel_ratings);
")

log "OK backup=$LATEST toc_lines=$TOC_LINES $COUNTS"
