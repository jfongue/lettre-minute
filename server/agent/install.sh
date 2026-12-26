#!/bin/sh
# Opens https://agent.fongue.net, the read-only SQL door of a cloud session
# (docs/self-hosting.md). Run from the repo root on the Mac, the only place
# that holds the server's key:
#
#   sh server/agent/install.sh            # install, update, or change the token
#   sh server/agent/install.sh --remove   # take everything away
#
# First, in Cloudflare: an A record `agent` → 89.234.181.125, « DNS only » like `db`.
set -eu
HOST=root@89.234.181.125
KEY="$HOME/.ssh/lettre-minute"
SSH="ssh -i $KEY -o BatchMode=yes"
case "${1:-}" in '' | --remove) ;; *) echo "usage: install.sh [--remove]" >&2; exit 2 ;; esac
cd "$(dirname "$0")/.."

# The block of the address has one source, server/Caddyfile.
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
cp agent/role.sql agent/docker-compose.yml agent/setup.sh agent/check.sh "$WORK/"
sed -n '/^# >>> lm-agent/,/^# <<< lm-agent/p' Caddyfile > "$WORK/agent.caddy"
[ -s "$WORK/agent.caddy" ] || { echo "no lm-agent block in server/Caddyfile" >&2; exit 1; }

# COPYFILE_DISABLE: no macOS « ._ » files in the archive.
COPYFILE_DISABLE=1 tar -C "$WORK" -cf - role.sql docker-compose.yml setup.sh check.sh agent.caddy |
  $SSH "$HOST" 'install -d -m 700 /opt/lm-agent && tar -C /opt/lm-agent --no-same-owner -xf -'
$SSH "$HOST" "sh /opt/lm-agent/setup.sh ${1:-}"
