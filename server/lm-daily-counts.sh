#!/bin/sh
# Every hour from /etc/cron.d/lm-daily-counts: writes the daily counts of
# lm-daily-counts.sql where Caddy serves them, for a dashboard that can only
# open a URL (docs/self-hosting.md, « Chiffres du jour en HTTPS »):
#   https://db.fongue.net/ops/daily/<token>/jours.json        every day
#   https://db.fongue.net/ops/daily/<token>/2026-12-27.json   one day
# The token (/etc/lm-daily-token) is not lm-ops's: either is revoked alone.
#   lm-daily-counts --rotate   new token, the old URL is dead at once
#   lm-daily-counts --revoke   no token, nothing served, the cron does nothing
set -eu
token_file=${LM_DAILY_TOKEN:-/etc/lm-daily-token}
root=${LM_DAILY_DIR:-/opt/supabase/ops/daily}
sql=${LM_DAILY_SQL:-/usr/local/share/lm-daily-counts.sql}

case "${1:-}" in
  --revoke) rm -rf "$token_file" "$root"; echo "revoked"; exit 0 ;;
  --rotate) (umask 077; openssl rand -hex 24 > "$token_file") ;;
  "") [ -f "$token_file" ] || exit 0 ;;
  *) echo "usage: lm-daily-counts [--rotate | --revoke]" >&2; exit 2 ;;
esac

token=$(cat "$token_file")
case "$token" in *[!0-9a-f]* | "") echo "bad $token_file" >&2; exit 1 ;; esac
dir=$root/$token
mkdir -p "$dir"
find "$root" -mindepth 1 -maxdepth 1 ! -name "$token" -exec rm -rf {} +

# A failed read leaves the previous files, whose `genere_le` gives their age.
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
docker exec -i supabase-db psql -U postgres -qtAX -v ON_ERROR_STOP=1 < "$sql" > "$tmp/days"
[ -s "$tmp/days" ] || { echo "no day read" >&2; exit 1; }

now=$(date -u +%Y-%m-%dT%H:%M:%SZ)
while IFS= read -r line; do
  day=$(printf '%s' "$line" | sed -n 's/.*"jour": "\([0-9-]\{10\}\)".*/\1/p')
  [ -n "$day" ] || { echo "a line without its day" >&2; exit 1; }
  printf '{"genere_le": "%s", "fuseau": "Europe/Brussels", "chiffres": %s}\n' "$now" "$line" > "$tmp/$day.json"
done < "$tmp/days"
{
  printf '{"genere_le": "%s", "fuseau": "Europe/Brussels", "jours": [\n' "$now"
  sed '$!s/$/,/' "$tmp/days"
  printf ']}\n'
} > "$tmp/jours.json"
chmod 644 "$tmp"/*.json
mv "$tmp"/*.json "$dir/"
