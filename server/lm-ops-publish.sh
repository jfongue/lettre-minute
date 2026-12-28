#!/bin/sh
# Every minute from /etc/cron.d/lm-ops-publish: writes lm-ops's read-only
# reports where Caddy serves them, https://db.fongue.net/ops/<token>/status.txt
# (token: /etc/lm-ops-token, kept outside the served folder). No logs: they carry players' data.
# The summary block leads, machine-readable; generated_epoch dates the report.
# New token, old URL dead at the next minute: lm-ops-publish --rotate
set -u
[ "${1:-}" = --rotate ] && (umask 077; openssl rand -hex 24 > /etc/lm-ops-token)
token=$(cat /etc/lm-ops-token)
case "$token" in *[!0-9a-f]* | "") echo "bad /etc/lm-ops-token" >&2; exit 1 ;; esac
dir=/opt/supabase/ops/$token
mkdir -p "$dir"
# Only the current token's folder is served: a rotated one is gone for good.
# `daily` belongs to lm-daily-counts, which has a token of its own.
find /opt/supabase/ops -mindepth 1 -maxdepth 1 ! -name "$token" ! -name daily -exec rm -rf {} +
tmp=$(mktemp)
{
  echo "== summary"; /usr/local/bin/lm-ops summary
  echo; /usr/local/bin/lm-ops status
  echo; echo "== traffic, 15 min"; /usr/local/bin/lm-ops "traffic 15"
  echo; echo "== database"; /usr/local/bin/lm-ops db
  echo; echo "== cron"; /usr/local/bin/lm-ops cron
  echo; echo "== watchdog alerts"; /usr/local/bin/lm-ops alerts | tail -n 20
} > "$tmp" 2>&1
chmod 644 "$tmp"
mv "$tmp" "$dir/status.txt"
