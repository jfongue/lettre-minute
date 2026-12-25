#!/bin/sh
# Runs every minute from /etc/cron.d/lm-watchdog (docs/self-hosting.md,
# « Surveillance »). Docker already restarts a container that exits
# (restart: unless-stopped) but never one that stays unhealthy; this does,
# after three minutes, and mails the owner through Brevo when something
# breaks and again when it heals. It dies with the server: an outside check
# must watch for the server itself going dark.
#
#   lm-watchdog          one pass
#   lm-watchdog --test   sends one test mail, nothing else
set -u
cd /opt/supabase

STATE=/var/lib/lm-watchdog
LOG=/var/log/lm-watchdog.log
TO=fongue.jeremy@gmail.com
FROM=noreply@minute.fongue.net
REMIND_SECONDS=21600
mkdir -p "$STATE"
now=$(date +%s)

envval() { grep -m1 "^$1=" .env | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }

mail() {
  subject=$1; body=$2
  msg=$(mktemp)
  printf 'From: Lettre Minute serveur <%s>\r\nTo: %s\r\nSubject: [db.fongue.net] %s\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n%s\r\n\r\n-- \r\nssh root@89.234.181.125 lm-ops status\r\n' \
    "$FROM" "$TO" "$subject" "$body" > "$msg"
  curl -s --max-time 30 --ssl-reqd "smtp://smtp-relay.brevo.com:587" \
    --mail-from "$FROM" --mail-rcpt "$TO" \
    --user "$(envval SMTP_USER):$(envval SMTP_PASS)" -T "$msg" \
    || echo "$(date '+%F %T') mail failed: $subject" >> "$LOG"
  rm -f "$msg"
}

if [ "${1:-}" = "--test" ]; then
  mail "test du chien de garde" "Ceci est un essai : les alertes du serveur arrivent bien."
  exit 0
fi

# An issue is raised once, recalled every six hours while it lasts, and
# cleared once with a "rétabli" mail.
raise() {
  key=$1; text=$2; f="$STATE/$key.alert"
  if [ ! -f "$f" ] || [ $(( now - $(cat "$f") )) -ge $REMIND_SECONDS ]; then
    echo "$now" > "$f"
    echo "$(date '+%F %T') ALERT $key: $text" >> "$LOG"
    mail "alerte : $key" "$text"
  fi
}
clear_issue() {
  key=$1; f="$STATE/$key.alert"
  if [ -f "$f" ]; then
    rm -f "$f"
    echo "$(date '+%F %T') OK $key" >> "$LOG"
    mail "rétabli : $key" "Le problème « $key » a disparu."
  fi
}
# Counts consecutive failing passes for a key; prints the count.
strike() { f="$STATE/$1.strikes"; n=$(( $(cat "$f" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$f"; echo "$n"; }
unstrike() { rm -f "$STATE/$1.strikes"; }

# Containers: unhealthy three minutes running gets a restart.
docker ps -a --format '{{.Names}} {{.State}} {{.Status}}' | while read -r name state status; do
  key="container-$name"
  case "$status" in
    *unhealthy*) bad="unhealthy" ;;
    *) [ "$state" = running ] && bad="" || bad="$state" ;;
  esac
  if [ -z "$bad" ]; then unstrike "$key"; clear_issue "$key"; clear_issue "$key-stuck"; continue; fi
  n=$(strike "$key")
  if [ "$n" -eq 3 ]; then
    echo "$(date '+%F %T') restarting $name ($bad)" >> "$LOG"
    docker restart "$name" > /dev/null 2>&1
    raise "$key" "$name était $bad depuis 3 minutes : redémarré par le chien de garde."
  elif [ "$n" -eq 10 ]; then
    raise "$key-stuck" "$name est toujours $bad après un redémarrage, 10 minutes. Intervention nécessaire."
  fi
done

# The public API actually serves data, not only a gateway answer.
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 \
  -H "apikey: $(envval ANON_KEY)" "https://db.fongue.net/rest/v1/game_config?select=key&limit=1")
if [ "$code" = 200 ]; then unstrike api; clear_issue api
else
  [ "$(strike api)" -ge 3 ] && raise api "https://db.fongue.net ne sert plus de données depuis 3 minutes (dernier code : $code)."
fi

# Disk.
used=$(df --output=pcent / | tail -n 1 | tr -dc 0-9)
if [ "$used" -ge 85 ]; then raise disk "Disque plein à $used %."; else clear_issue disk; fi

# Last night's backup: a line from today or yesterday that reached R2.
last=$(tail -n 1 /var/log/lm-backup.log 2>/dev/null)
day=$(echo "$last" | sed -n 's/^backup \([0-9-]*\):.*/\1/p')
if [ -z "$day" ]; then
  [ "$(date +%H%M)" -gt 0500 ] && [ -e /var/log/lm-backup.log ] && raise backup "La dernière sauvegarde n'a pas écrit son bilan : $last"
elif [ $(( now - $(date -d "$day" +%s) )) -gt 129600 ]; then
  raise backup "Pas de sauvegarde depuis le $day."
elif ! echo "$last" | grep -q "copied to R2"; then
  raise backup "La sauvegarde du $day n'est pas partie vers R2 : $last"
else
  clear_issue backup
fi

# Continuous backup: every closed WAL segment leaves for R2 within a minute or
# two, onto a physical copy no older than a night. Postgres keeps every segment
# it cannot archive: a stuck archive ends in a full disk.
waiting=$(find volumes/db/wal-archive -type f -mmin +15 2>/dev/null | wc -l)
archived=$(docker exec supabase-db psql -U postgres -tA -c "select coalesce(last_archived_time > now() - interval '15 minutes', false) from pg_stat_archiver" 2>/dev/null)
if [ "$waiting" -gt 0 ]; then raise wal "$waiting segments WAL attendent depuis plus de 15 minutes d'aller sur R2 (/var/log/lm-wal-ship.log)."
elif [ "$archived" = f ]; then
  [ "$(strike wal)" -ge 3 ] && raise wal "Postgres n'archive plus son WAL depuis 15 minutes (pg_stat_archiver)."
elif [ "$archived" = t ]; then unstrike wal; clear_issue wal
fi
base=$(tail -n 1 /var/log/lm-base-backup.log 2>/dev/null)
if echo "$base" | grep -q "copied to R2" && [ -n "$(find /var/log/lm-base-backup.log -mmin -2160)" ]; then clear_issue base-backup
else raise base-backup "La copie physique de la nuit n'est pas partie vers R2 : $base"
fi

# pg_cron: a job that failed in the last fifteen minutes.
failed=$(docker exec supabase-db psql -U postgres -tA -c "select string_agg(distinct j.jobname, ', ')
  from cron.job_run_details d join cron.job j using (jobid)
  where d.status not in ('succeeded', 'running', 'starting') and d.start_time > now() - interval '15 minutes'" 2>/dev/null)
if [ -n "$failed" ]; then raise cron "Tâches pg_cron en échec : $failed"; else clear_issue cron; fi
