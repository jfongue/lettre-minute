#!/bin/sh
# Every minute from /etc/cron.d/lm-ops-publish: writes lm-ops's read-only
# reports where Caddy serves them, https://db.fongue.net/ops/<token>/status.txt
# (token: /etc/lm-ops-token, kept outside the served folder). No logs: they carry players' data.
set -u
dir=/opt/supabase/ops/$(cat /etc/lm-ops-token)
mkdir -p "$dir"
tmp=$(mktemp)
{
  /usr/local/bin/lm-ops status
  echo; echo "== traffic, 15 min"; /usr/local/bin/lm-ops "traffic 15"
  echo; echo "== database"; /usr/local/bin/lm-ops db
  echo; echo "== cron"; /usr/local/bin/lm-ops cron
  echo; echo "== watchdog alerts"; /usr/local/bin/lm-ops alerts | tail -n 20
} > "$tmp" 2>&1
chmod 644 "$tmp"
mv "$tmp" "$dir/status.txt"
