#!/bin/sh
# Copies the hosted Supabase project's database onto the self-hosted server,
# replacing what the server holds (docs/self-hosting.md). Run from the repo
# root on the Mac, where the Supabase CLI is linked to the hosted project:
#
#   sh server/copy-from-hosted.sh            # rehearsal: the live project keeps running
#   sh server/copy-from-hosted.sh --cutover  # same copy, then switches on the three
#                                            # cron jobs that send pushes and mails
#
# The dumps hold every player's e-mail: they live in a private temporary
# folder on the Mac and in /root/restore on the server, and both are deleted
# at the end, whatever happens.
set -eu

HOST=root@89.234.181.125
KEY="$HOME/.ssh/lettre-minute"
SSH="ssh -i $KEY -o BatchMode=yes -o ControlMaster=auto -o ControlPath=/tmp/lm-%r@%h -o ControlPersist=120"
CUTOVER=0
[ "${1:-}" = "--cutover" ] && CUTOVER=1

: "${SUPABASE_HOME:=$PWD/.cache/supabase-home}"
export SUPABASE_HOME

WORK=$(mktemp -d)
chmod 700 "$WORK"
cleanup() {
  rm -rf "$WORK"
  $SSH "$HOST" 'rm -rf /root/restore' 2>/dev/null || true
}
trap cleanup EXIT

# The CLI's temporary login role sometimes loses a race, and a long dump can
# drop its connection: three tries each.
dump() {
  out="$1"; shift
  for try in 1 2 3; do
    if supabase db dump --linked "$@" -f "$WORK/$out" > "$WORK/dump.log" 2>&1; then
      return 0
    fi
    echo "dump $out failed (try $try), retrying" >&2
    sleep 10
  done
  grep -iE "error" "$WORK/dump.log" | grep -viE "postgres(ql)?://[^ ]*:[^ ]*@" >&2
  exit 1
}

echo "==> dumping the hosted project"
dump roles.sql --role-only
dump schema.sql
dump data.sql --data-only --use-copy
dump migrations.sql --schema supabase_migrations
dump migrations-data.sql --schema supabase_migrations --data-only --use-copy
ls -l "$WORK"/*.sql

echo "==> sending to the server"
$SSH "$HOST" 'install -d -m 700 /root/restore'
scp -q -i "$KEY" -o BatchMode=yes -o ControlPath=/tmp/lm-%r@%h "$WORK"/*.sql server/after-restore.sql "$HOST":/root/restore/

echo "==> restoring on a fresh database"
$SSH "$HOST" CUTOVER=$CUTOVER sh -s <<'REMOTE'
set -eu
cd /opt/supabase
docker compose down
rm -rf volumes/db/data
# Auth, Storage and Realtime create their own schemas and roles on their
# first start, and the dump expects them: start everything once, then keep
# only the database up while it is filled.
docker compose up -d --wait
docker compose stop $(docker compose config --services | grep -vx db)
DB=$(docker compose ps -q db)
docker cp /root/restore/. "$DB":/tmp/restore/ > /dev/null
docker exec "$DB" psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 --single-transaction -q \
  -f /tmp/restore/roles.sql \
  -f /tmp/restore/schema.sql \
  -f /tmp/restore/migrations.sql \
  -c 'SET session_replication_role = replica' \
  -f /tmp/restore/data.sql \
  -f /tmp/restore/migrations-data.sql \
  -c 'SET session_replication_role = origin' \
  -f /tmp/restore/after-restore.sql > /root/restore.log 2>&1
if [ "$CUTOVER" = 1 ]; then
  docker exec "$DB" psql -U supabase_admin -d postgres -qc \
    "update cron.job set active = true where jobname in ('push-challenges', 'ideas-digest', 'invites-retry')"
fi
docker exec "$DB" rm -rf /tmp/restore
docker compose up -d --wait
docker exec "$DB" psql -U supabase_admin -d postgres -tA -F' ' -c "
  select 'users', count(*) from auth.users
  union all select 'runs', count(*) from public.runs
  union all select 'run_words', count(*) from public.run_words
  union all select 'duel_moves', count(*) from public.duel_moves
  union all select 'migrations', count(*) from supabase_migrations.schema_migrations
  union all select 'realtime_policies', count(*) from pg_policies where schemaname = 'realtime'
  union all select 'cron_active', count(*) from cron.job where active"
REMOTE

echo "==> the same counts on the hosted project"
supabase db query --linked "select (select count(*) from auth.users) users, (select count(*) from public.runs) runs, (select count(*) from public.run_words) run_words, (select count(*) from public.duel_moves) duel_moves, (select count(*) from supabase_migrations.schema_migrations) migrations" 2>/dev/null \
  | grep -E '^\s+"[a-z_]+": [0-9]+'
