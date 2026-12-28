#!/bin/sh
# Every hour from /etc/cron.d/lm-daily-counts: writes the daily counts of
# lm-daily-counts.sql, encrypted, next to the page that decrypts them in the
# reader's browser (docs/self-hosting.md, « Chiffres du jour en HTTPS »):
#   https://db.fongue.net/ops/daily/
# The reader signs in there from a password vault. The address holds no secret
# and the password never leaves the browser, so no log can carry it.
#   lm-daily-counts --rotate   new password, the old one opens nothing
#   lm-daily-counts --revoke   no password, nothing served, the cron does nothing
set -eu
password_file=${LM_DAILY_PASSWORD:-/etc/lm-daily-password}
root=${LM_DAILY_DIR:-/opt/supabase/ops/daily}
share=${LM_DAILY_SHARE:-/usr/local/share}
state=${LM_DAILY_STATE:-/var/lib/lm-refused-runs.json}

case "${1:-}" in
  --revoke) rm -rf "$password_file" "$root"; echo "revoked"; exit 0 ;;
  # 192 random bits: the encrypted file is public, only this keeps it closed.
  --rotate) rm -rf "$root"; (umask 077; openssl rand -hex 24 > "$password_file") ;;
  "") [ -f "$password_file" ] || exit 0 ;;
  *) echo "usage: lm-daily-counts [--rotate | --revoke]" >&2; exit 2 ;;
esac
[ -s "$password_file" ] || { echo "empty $password_file" >&2; exit 1; }

# A failed read leaves the previous file, whose `genere_le` gives its age.
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
read_db() { docker exec -i supabase-db psql -U postgres -qtAX -v ON_ERROR_STOP=1 < "$share/$1"; }
read_db lm-daily-counts.sql > "$tmp/days"
read_db lm-refused-words.sql > "$tmp/words"
[ -s "$tmp/days" ] && [ -s "$tmp/words" ] || { echo "no day read" >&2; exit 1; }
# The access log is a bonus: without it the counts still go out.
refused=$(docker exec supabase-caddy sh -c 'zcat /data/access-*.gz; cat /data/access.log' | python3 "$share/lm-refused-runs.py" "$state") || refused='{}'
{
  printf '{"genere_le": "%s", "fuseau": "Europe/Brussels", "jours": [\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  sed '$!s/$/,/' "$tmp/days"
  printf '], "envois_refuses": %s, "mots_refuses_30_jours": %s}\n' "$refused" "$(cat "$tmp/words")"
} > "$tmp/jours.json"
# The page derives the same key: change both together.
openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -salt \
  -pass "file:$password_file" -in "$tmp/jours.json" -out "$tmp/jours.enc"

mkdir -p "$root"
cp "$share/lm-daily-counts.html" "$tmp/index.html"
chmod 755 "$root"
chmod 644 "$tmp/jours.enc" "$tmp/index.html"
mv "$tmp/jours.enc" "$tmp/index.html" "$root/"
