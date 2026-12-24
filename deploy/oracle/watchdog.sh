#!/usr/bin/env bash
# Anokha: looks every minute whether the store answers (anokha-watchdog.timer). systemd starts a program again that has
# ended; this one helps when a program still runs but no longer answers. Only restarts are written down:
#   journalctl -t anokha-watchdog
set -u
STATE=/run/anokha-watchdog
mkdir -p "$STATE"
now=$(date +%s)
num() { cat "$STATE/$1" 2>/dev/null || echo 0; }
say() { logger -t anokha-watchdog "$1"; }
answers() { local c; c=$(curl -4 -s -o /dev/null -w '%{http_code}' --max-time "$2" -H 'Cache-Control: no-cache' "$1") || return 1; [ "$c" -ge 200 ] && [ "$c" -lt 400 ]; }

[ -f /opt/anokha/.live ] || exit 0
# After a restart the program gets time to come up
[ "$now" -lt "$(num cool)" ] && exit 0

if ! answers http://127.0.0.1:3000/robots.txt 10; then
  n=$(( $(num local) + 1 )); echo "$n" > "$STATE/local"; echo 0 > "$STATE/public"
  if [ "$n" -ge 3 ]; then
    say "the store did not answer 3 times: restarted"
    systemctl restart anokha-store
    echo 0 > "$STATE/local"; echo $((now + 240)) > "$STATE/cool"
  fi
  exit 0
fi
echo 0 > "$STATE/local"

# Not a page: those come from the shop window's copies while the store is away. The store itself answers this one only
if answers https://anokhashopinghub.shop/api/health 25; then echo 0 > "$STATE/public"; exit 0; fi
# Without internet a new tunnel cannot help
answers https://www.google.com/generate_204 15 || { echo 0 > "$STATE/public"; exit 0; }
n=$(( $(num public) + 1 )); echo "$n" > "$STATE/public"
[ "$n" -ge 3 ] || exit 0
echo 0 > "$STATE/public"
# At most 3 new tunnels an hour: a restart cuts off uploads that are under way
touch "$STATE/tunnels"; awk -v since=$((now - 3600)) '$1 > since' "$STATE/tunnels" > "$STATE/t2"; mv "$STATE/t2" "$STATE/tunnels"
if [ "$(wc -l < "$STATE/tunnels")" -ge 3 ]; then echo $((now + 1200)) > "$STATE/cool"; exit 0; fi
say "the site was not reachable 3 times: tunnel restarted"
systemctl restart anokha-tunnel
echo "$now" >> "$STATE/tunnels"; echo $((now + 300)) > "$STATE/cool"
