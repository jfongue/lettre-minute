#!/bin/sh
# Restricts HTTP/HTTPS (80, 443) to Cloudflare's official IP ranges only.
# Run ONLY AFTER db.fongue.net is switched to Proxied (orange cloud) in
# Cloudflare DNS with SSL/TLS mode set to "Full (strict)".
#
# Also note: Docker publishes 80/443 via DOCKER-USER iptables chain, bypassing
# ufw INPUT rules, so we enforce Cloudflare CIDRs in DOCKER-USER as well.
set -eu

CF_V4=$(curl -fsS https://www.cloudflare.com/ips-v4)
CF_V6=$(curl -fsS https://www.cloudflare.com/ips-v6)

[ -n "$CF_V4" ] || { echo "ERROR: empty IPv4 list"; exit 1; }
[ -n "$CF_V6" ] || { echo "ERROR: empty IPv6 list"; exit 1; }

# Verify DNS is actually proxied by Cloudflare before locking down!
RESOLVED=$(getent ahostsv4 db.fongue.net | awk '{print $1}' | head -n 1 || true)
if [ "$RESOLVED" = "89.234.181.125" ]; then
  echo "ABORT: db.fongue.net still resolves directly to 89.234.181.125 (DNS only)."
  echo "Enable Cloudflare proxy (orange cloud) with SSL/TLS Full (strict) first."
  exit 1
fi

echo "db.fongue.net resolves to $RESOLVED (proxied). Updating ufw and DOCKER-USER..."

# Update ufw rules for 80/443 (keep SSH limit intact).
ufw delete allow 80/tcp || true
ufw delete allow 443/tcp || true
for cidr in $CF_V4 $CF_V6; do
  ufw allow from "$cidr" to any port 80 proto tcp comment 'cloudflare' >/dev/null
  ufw allow from "$cidr" to any port 443 proto tcp comment 'cloudflare' >/dev/null
done

# Restrict Docker-forwarded 80/443 via DOCKER-USER (IPv4 + IPv6).
# Persisted via /etc/systemd/system/lm-cf-firewall.service if installed.
for ipt in iptables ip6tables; do
  $ipt -N LM-CF 2>/dev/null || $ipt -F LM-CF
  $ipt -A LM-CF -m conntrack --ctstate RELATED,ESTABLISHED -j RETURN
  list="$CF_V4"
  [ "$ipt" = "ip6tables" ] && list="$CF_V6"
  for cidr in $list; do
    $ipt -A LM-CF -s "$cidr" -j RETURN
  done
  $ipt -A LM-CF -j DROP

  # Remove old jump rules before inserting cleanly at the top.
  while $ipt -D DOCKER-USER -p tcp -m multiport --dports 80,443 -j LM-CF 2>/dev/null; do :; done
  $ipt -I DOCKER-USER 1 -p tcp -m multiport --dports 80,443 -j LM-CF
done

echo "Done. Only Cloudflare IPs can now reach ports 80/443."
