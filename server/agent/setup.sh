#!/bin/sh
# On the server, as root, called by install.sh from the Mac: opens (or
# refreshes) the read-only SQL door, checks what it refuses, then prints a new
# token valid a year. Every run draws a new secret, so the older token dies.
#
#   sh /opt/lm-agent/setup.sh            # install, update, or change the token
#   sh /opt/lm-agent/setup.sh --remove   # take everything away
set -eu
umask 077
DIR=$(cd "$(dirname "$0")" && pwd)
CADDYFILE=${CADDYFILE:-/opt/supabase/volumes/proxy/caddy/Caddyfile}
DB=supabase-db
CADDY=supabase-caddy
BEGIN='# >>> lm-agent'
END='# <<< lm-agent'
cd "$DIR"

psql_admin() { docker exec -i "$DB" psql -X -q -U supabase_admin -d postgres "$@"; }

# The Caddyfile is mounted as a single file: written in place, never replaced,
# or the container would keep the old one.
caddy_apply() {
  inside=$(docker inspect -f "{{range .Mounts}}{{if eq .Source \"$CADDYFILE\"}}{{.Destination}}{{end}}{{end}}" "$CADDY")
  [ -n "$inside" ] || inside=/etc/caddy/Caddyfile
  cp "$CADDYFILE" "$DIR/Caddyfile.before"
  cat "$1" > "$CADDYFILE"
  if docker exec "$CADDY" caddy validate --config "$inside" --adapter caddyfile > "$DIR/caddy.log" 2>&1 &&
     docker exec "$CADDY" caddy reload --config "$inside" --adapter caddyfile >> "$DIR/caddy.log" 2>&1; then
    return 0
  fi
  cat "$DIR/Caddyfile.before" > "$CADDYFILE"
  echo "Caddy refused the new file, the old one is back:" >&2
  tail -n 5 "$DIR/caddy.log" >&2
  return 1
}

# Without the blank lines the block leaves at the end, or they would pile up.
without_block() { sed "/^$BEGIN/,/^$END/d" "$CADDYFILE" | awk 'NF { printf "%s", gap; gap = ""; print; next } { gap = gap $0 "\n" }'; }

if [ "${1:-}" = --remove ]; then
  if grep -q "^$BEGIN" "$CADDYFILE"; then
    without_block > "$DIR/Caddyfile.next"
    caddy_apply "$DIR/Caddyfile.next"
  fi
  [ ! -f .env ] || docker compose down --remove-orphans
  psql_admin -v ON_ERROR_STOP=1 <<'SQL'
begin;
drop schema if exists agent cascade;
do $$ begin
  if to_regrole('lm_agent') is not null then
    drop owned by lm_agent;
    drop role lm_agent;
  end if;
  -- As pg_net leaves it.
  if to_regnamespace('net') is not null then
    grant usage on schema net to public;
  end if;
end $$;
commit;
SQL
  rm -f .env Caddyfile.next Caddyfile.before caddy.log
  echo "Removed. The DNS record and the network secret are yours to delete."
  exit 0
fi

echo "==> role"
password=$(openssl rand -hex 32)
secret=$(openssl rand -hex 32)
{ printf "\\\\set pw '%s'\n" "$password"; cat role.sql; } | psql_admin

echo "==> service"
cat > .env <<ENV
REST_IMAGE=$(docker inspect -f '{{.Config.Image}}' supabase-rest)
SUPABASE_NETWORK=$(docker inspect -f '{{range $name, $_ := .NetworkSettings.Networks}}{{println $name}}{{end}}' "$DB" | head -n 1)
DB_PASSWORD=$password
JWT_SECRET=$secret
ENV
# Removed first: one installed when the service was called `rest` is an orphan
# to compose, which would stop on the container name it still holds.
docker compose down --remove-orphans
docker compose up -d

b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
head=$(printf '{"alg":"HS256","typ":"JWT"}' | b64url)
body=$(printf '{"role":"lm_agent","exp":%s}' "$(($(date +%s) + 31536000))" | b64url)
sign=$(printf '%s.%s' "$head" "$body" | openssl dgst -sha256 -hmac "$secret" -binary | b64url)
token=$head.$body.$sign

echo "==> checks"
ip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{println .IPAddress}}{{end}}' lm-agent-rest | head -n 1)
AGENT_URL=http://$ip:3000/rpc/query AGENT_TOKEN=$token sh check.sh

echo "==> address"
{ without_block; echo; cat agent.caddy; } > Caddyfile.next
caddy_apply Caddyfile.next
rm -f Caddyfile.next

echo
echo "Token, valid a year, shown once. Paste it in the network secret of the"
echo "cloud environment (host agent.fongue.net), never in a chat:"
echo
echo "$token"
