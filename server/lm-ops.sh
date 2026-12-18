#!/bin/sh
# Read-only window on the server for a monitoring agent (docs/self-hosting.md,
# « Surveillance »). Reached only through the lm-watch SSH key, whose
# authorized_keys line forces this script under sudo: the agent never gets a
# shell, never writes, never reads a secret. Logs carry players' e-mails and
# tokens, masked before they leave.
#
#   ssh -i <key> lm-watch@89.234.181.125 status
#   ssh … logs auth 30        (service, minutes: 1 to 1440)
#   ssh … traffic 15          (minutes)
#   ssh … summary | backup | cron | db | alerts | help
set -euf
cd /opt/supabase

# The forced command passes the agent's whole command line as one argument.
set -- ${1:-help}
cmd=$1
arg2=${2:-}
arg3=${3:-}

minutes() {
  case "${1:-}" in
    ''|*[!0-9]*) echo "${2}" ;;
    *) [ "$1" -ge 1 ] && [ "$1" -le 1440 ] && echo "$1" || echo "${2}" ;;
  esac
}

mask() {
  sed -E \
    -e 's/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/<email>/g' \
    -e 's/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/<jwt>/g' \
    -e 's/(password|secret|token|apikey|authorization)([":= ]+)[^",} ]+/\1\2<masked>/Ig'
}

psql_ro() {
  docker exec supabase-db psql -U postgres -d postgres -tA -F' | ' \
    -c "set default_transaction_read_only = on; set statement_timeout = '10s';" -c "$1"
}

case "$cmd" in
  status)
    echo "== $(date '+%F %T %Z')  $(uptime -p)"
    echo "== load $(cut -d' ' -f1-3 /proc/loadavg)"
    free -h | awk 'NR<=2'
    df -h / | awk 'NR==2 {print "disk " $3 " / " $2 " (" $5 ")"}'
    echo "== containers"
    docker ps -a --format '{{.Names}}\t{{.Status}}' | sort
    echo "== public endpoint"
    curl -s -o /dev/null -w 'https://db.fongue.net/auth/v1/health -> %{http_code} in %{time_total}s\n' \
      --max-time 10 https://db.fongue.net/auth/v1/health || echo "unreachable"
    echo "== last backup"
    tail -n 1 /var/log/lm-backup.log 2>/dev/null || echo "no backup log yet"
    echo "== watchdog"
    tail -n 3 /var/log/lm-watchdog.log 2>/dev/null || echo "no alert logged"
    ;;
  logs)
    case "$arg2" in
      db|auth|rest|realtime|functions|storage|caddy|envoy|pooler|meta) ;;
      *) echo "logs <db|auth|rest|realtime|functions|storage|caddy|envoy|pooler|meta> [minutes]"; exit 2 ;;
    esac
    docker compose logs --no-color --since "$(minutes "$arg3" 15)m" "$arg2" 2>&1 | tail -n 400 | mask
    ;;
  traffic)
    since=$(( $(date +%s) - 60 * $(minutes "$arg2" 15) ))
    docker exec supabase-caddy sh -c 'cat /data/access.log' | python3 -I -c '
import sys, json, collections, statistics
since = int(sys.argv[1]); codes = collections.Counter(); plat = collections.Counter()
slow = collections.defaultdict(list); n = 0
for line in sys.stdin:
    try: d = json.loads(line)
    except ValueError: continue
    if d["ts"] < since: continue
    n += 1; codes[d["status"]] += 1
    info = (d["request"]["headers"].get("X-Client-Info") or ["?"])[0]
    plat[info.split("platform=")[-1].split(";")[0][:12] if "platform=" in info else "?"] += 1
    path = d["request"]["uri"].split("?")[0]
    slow["/ops/…" if path.startswith("/ops/") else path[:60]].append(d["duration"] * 1000)
print(n, "requests; status", dict(sorted(codes.items())))
print("platforms", dict(plat.most_common()))
print("slowest paths (median ms, count):")
for path, v in sorted(slow.items(), key=lambda kv: -statistics.median(kv[1]))[:10]:
    print(f"  {statistics.median(v):7.0f}  {len(v):5d}  {path}")
' "$since"
    ;;
  backup)
    tail -n 20 /var/log/lm-backup.log 2>/dev/null || echo "no backup log yet"
    ls -l /var/backups/supabase 2>/dev/null | tail -n 8 || true
    ;;
  summary)
    # One key=value per line, for a watcher that alerts on rules, not prose.
    # A container without a healthcheck (Caddy) counts as healthy while Up.
    unhealthy=$(docker ps -a --format '{{.Names}} {{.Status}}' | awk '
      $2 == "Up" && $0 !~ /\((unhealthy|health: starting)\)/ { next } { print $1 }' | sort | paste -sd, -)
    failed=$(psql_ro "select string_agg(j.jobname, ',' order by j.jobname) from cron.job j
             join lateral (select status from cron.job_run_details r where r.jobid = j.jobid
                           order by start_time desc limit 1) d on true
             where j.active and d.status = 'failed'" 2>/dev/null | grep -v '^SET$' | tr -d ' ' || true)
    echo "generated_at_utc=$(date -u +%FT%TZ)"
    echo "generated_epoch=$(date +%s)"
    echo "services_total=$(docker ps -a -q | wc -l)"
    echo "services_unhealthy=${unhealthy:-none}"
    echo "http_auth_health=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 https://db.fongue.net/auth/v1/health)  # 401 expected"
    echo "disk_used_pct=$(df --output=pcent / | tail -n 1 | tr -dc '0-9')"
    echo "cron_last_run_failed=${failed:-none}"
    echo "backup_last=$(tail -n 1 /var/log/lm-backup.log 2>/dev/null || echo none)"
    ;;
  cron)
    psql_ro "select j.jobname, j.active, d.status, d.start_time, left(coalesce(d.return_message, ''), 80)
             from cron.job j left join lateral (
               select * from cron.job_run_details r where r.jobid = j.jobid order by start_time desc limit 1
             ) d on true order by j.jobname"
    echo "== failures, last 24 h"
    psql_ro "select j.jobname, count(*) from cron.job_run_details d join cron.job j using (jobid)
             where d.status <> 'succeeded' and d.start_time > now() - interval '24 hours' group by 1"
    ;;
  db)
    psql_ro "select 'size', pg_size_pretty(pg_database_size('postgres'))
             union all select 'connections', count(*)::text from pg_stat_activity
             union all select 'active queries', count(*)::text from pg_stat_activity where state = 'active'
             union all select 'longest query (s)', coalesce(max(extract(epoch from now() - query_start))::int, 0)::text
               from pg_stat_activity where state = 'active' and pid <> pg_backend_pid()
             union all select 'runs last hour', count(*)::text from public.runs where sent_at > now() - interval '1 hour'
             union all select 'new users last hour', count(*)::text from auth.users where created_at > now() - interval '1 hour'"
    ;;
  alerts)
    tail -n 50 /var/log/lm-watchdog.log 2>/dev/null || echo "no alert logged"
    ;;
  *)
    echo "commands: status | logs <service> [minutes] | traffic [minutes] | backup | cron | db | alerts"
    ;;
esac
