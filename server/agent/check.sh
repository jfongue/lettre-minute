#!/bin/sh
# What the read-only SQL door must answer, and what it must refuse.
#
#   sh server/agent/check.sh     # from a cloud session: its proxy adds the token
#
# setup.sh runs the same checks on the server, with AGENT_URL and AGENT_TOKEN.
set -u
URL=${AGENT_URL:-https://agent.fongue.net/query}
failed=0

# The token goes through curl's config on stdin, never through its arguments.
ask() {
  { [ -z "${AGENT_TOKEN:-}" ] || printf 'header = "Authorization: Bearer %s"\n' "$AGENT_TOKEN"; } |
    curl -sS -m 30 -K - -X POST -H 'content-type: text/plain' --data-binary "$1" -w '\n%{http_code}' "$URL" 2>&1
}
expect() {
  answer=$(ask "$3")
  if printf '%s' "$answer" | tr '\n' ' ' | grep -Eq "$2"; then
    echo "ok       $1"
  else
    echo "FAILED   $1: $(printf '%s' "$answer" | tr '\n' ' ' | cut -c1-200)"
    failed=1
  fi
}

# The container answers a second or two after it starts.
for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do
  case "$(ask 'select 1')" in *200) break ;; esac
  sleep 1
done

expect 'reads the runs'                  '"n":[0-9]+.* 200$'   'select count(*) as n from public.runs where created_at > now() - interval '"'1 hour'"
expect 'reads the CrazyGames links'      ' 200$'               'select crazygames_id, player_id from public.crazygames_accounts limit 1;'
expect 'refuses the accounts (auth)'     'permission denied'   'select email from auth.users limit 1'
expect 'refuses the pg_net queue'        'permission denied|does not exist' 'select * from net.http_request_queue limit 1'
expect 'refuses the code of a challenge' 'permission denied'   'select code from public.challenges limit 1'
expect 'refuses a table off the list'    'permission denied'   'select * from public.ideas limit 1'
expect 'refuses a write'                 'permission denied|read-only|syntax error' 'delete from public.runs returning id'
expect 'refuses a write after a read'    'permission denied|read-only|not allowed'  'select 1) s) select 1; delete from public.runs; with q as materialized (select * from (select 1'
expect 'stays read-only'                 'read-write mode|read-only' "select set_config('transaction_read_only', 'off', true)"
expect 'refuses another role'            'permission denied'   "select set_config('role', 'postgres', true)"
if [ -n "${AGENT_TOKEN:-}" ]; then
  AGENT_TOKEN=
  expect 'refuses a request without a token' ' 401$'           'select 1'
fi
exit $failed
