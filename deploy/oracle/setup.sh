#!/usr/bin/env bash
# Anokha on a fresh Ubuntu 24.04 server (Oracle Cloud Always Free, ARM or x86).
# Run from the folder made by pack-laptop.ps1, after copying it to the server:
#   sudo bash setup.sh            install and build everything, but START NOTHING: while the laptop still
#                                 runs, a second copy would post the daily video and Autopilot twice
#   sudo bash setup.sh --go-live  move day: run pack-laptop.ps1 -Final on the laptop first (it stops the
#                                 laptop), copy the new folder here, then this loads that final data and
#                                 starts the store, marketing, worker and Cloudflare tunnel on this server
# Safe to run again. Until the first go-live the data and keys are taken from the folder each time;
# after it they are never overwritten (the server's own data is newer).
# No port is opened to the internet: visitors arrive through the Cloudflare tunnel.
set -euo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)"
BASE=/opt/anokha
APP=$BASE/app
NODE_VERSION=24.22.0
PLAYWRIGHT=1.49.1
GO_LIVE=0; [ "${1:-}" = "--go-live" ] && GO_LIVE=1
[ "$(id -u)" = 0 ] || { echo "Run with sudo"; exit 1; }
as_app() { sudo -u anokha -H env PATH=/usr/local/bin:/usr/bin:/bin bash -c "cd '$BASE' && $1"; }

echo "== System packages"
timedatectl set-timezone Asia/Karachi || true
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
# ffmpeg: the browser here cannot record H.264, the daily video needs it (server/videoJoin.ts)
apt-get install -y git curl ca-certificates xz-utils sqlite3 tar fonts-noto-core fonts-noto-color-emoji fontconfig ffmpeg
# A small server gets a swap file: the build and the daily video need more than 2 GB for a moment
if [ "$(awk '/MemTotal/{print $2}' /proc/meminfo)" -lt 4000000 ] && [ -z "$(swapon --show --noheadings)" ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
id anokha >/dev/null 2>&1 || useradd --system --create-home --home-dir "$BASE" --shell /usr/sbin/nologin anokha
mkdir -p "$BASE" && chown anokha:anokha "$BASE"

echo "== Node.js $NODE_VERSION"
case "$(uname -m)" in aarch64|arm64) NARCH=arm64; CARCH=arm64 ;; x86_64) NARCH=x64; CARCH=amd64 ;; *) echo "Unknown CPU"; exit 1 ;; esac
if [ "$(/usr/local/bin/node -v 2>/dev/null || true)" != "v$NODE_VERSION" ]; then
  curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-$NARCH.tar.xz" -o /tmp/node.tar.xz
  rm -rf /usr/local/lib/nodejs && mkdir -p /usr/local/lib/nodejs
  tar -xJf /tmp/node.tar.xz -C /usr/local/lib/nodejs --strip-components=1 && rm /tmp/node.tar.xz
  for b in node npm npx; do ln -sf "/usr/local/lib/nodejs/bin/$b" "/usr/local/bin/$b"; done
fi

echo "== Code"
if [ -f "$SRC/code.bundle" ]; then
  # copied to /tmp first: the anokha user cannot read the home folder it was uploaded to
  cp "$SRC/code.bundle" /tmp/anokha.bundle && chmod 644 /tmp/anokha.bundle
  if [ -d "$APP/.git" ]; then
    as_app "cd '$APP' && git fetch /tmp/anokha.bundle main && git reset --hard FETCH_HEAD"
  else
    as_app "git clone -b main /tmp/anokha.bundle '$APP'"
  fi
  rm -f /tmp/anokha.bundle
fi
[ -f "$SRC/package-lock.json" ] && install -o anokha -g anokha -m 644 "$SRC/package-lock.json" "$APP/package-lock.json"

LIVE=0; [ -f "$BASE/.live" ] && LIVE=1
mkdir -p "$BASE/marketing-data"
if [ $LIVE = 0 ]; then
  echo "== Data from the laptop"
  if [ -f "$SRC/data.tar.gz" ]; then rm -rf "$APP/.media" "$APP/.cache" "$APP/.private"; tar -xzf "$SRC/data.tar.gz" -C "$APP"; fi
  if [ -f "$SRC/marketing-data.tar.gz" ]; then rm -rf "$BASE/marketing-data"/*; tar -xzf "$SRC/marketing-data.tar.gz" -C "$BASE/marketing-data"; fi
else
  echo "== Data: kept (this server is live; its data is newer than the laptop's)"
fi

echo "== Keys"
install -d -m 700 -o anokha -g anokha "$BASE/secrets"
if [ -d "$SRC/secrets" ]; then
  install -m 600 -o anokha -g anokha "$SRC/secrets/firebase.json" "$BASE/secrets/firebase.json"
  if [ $LIVE = 0 ] || [ ! -f "$APP/.env" ]; then install -m 600 -o anokha -g anokha "$SRC/secrets/store.env" "$APP/.env"; fi
  if [ $LIVE = 0 ] || [ ! -f "$APP/ai-marketing/.env" ]; then install -m 600 -o anokha -g anokha "$SRC/secrets/marketing.env" "$APP/ai-marketing/.env"; fi
  install -m 600 -o anokha -g anokha "$SRC/secrets/tunnel-credentials.json" "$BASE/secrets/tunnel-credentials.json"
  install -m 644 "$SRC/secrets/tunnel-id.txt" "$BASE/secrets/tunnel-id.txt"
fi
chown -R anokha:anokha "$BASE"
# Files packed on Windows come with every right for everyone
for d in "$APP/.private" "$BASE/marketing-data" "$BASE/secrets"; do if [ -d "$d" ]; then chmod -R u=rwX,go= "$d"; fi; done
for d in "$APP/.media" "$APP/.cache"; do if [ -d "$d" ]; then chmod -R u=rwX,go=rX "$d"; fi; done

echo "== Install packages and build the apps"
as_app "cd '$APP' && (npm ci --legacy-peer-deps --no-audit --no-fund || npm install --legacy-peer-deps --no-audit --no-fund)"
as_app "cd '$APP' && NODE_ENV=production npx vite build && NODE_ENV=production npx vite build --config ai-marketing/vite.config.ts"

echo "== Browser for the daily video (Chromium)"
npx -y "playwright@$PLAYWRIGHT" install-deps chromium
as_app "npx -y 'playwright@$PLAYWRIGHT' install chromium"
CHROME="$(find "$BASE/.cache/ms-playwright" -path '*chrome-linux/chrome' -type f | sort | tail -1)"
[ -n "$CHROME" ] || { echo "Chromium was not installed"; exit 1; }
# Ubuntu 24.04 blocks the browser's own sandbox unless the browser has an AppArmor profile; this keeps the sandbox on
cat > /etc/apparmor.d/anokha-chromium <<EOF
abi <abi/4.0>,
include <tunables/global>
profile anokha-chromium $CHROME flags=(unconfined) {
  userns,
  include if exists <local/anokha-chromium>
}
EOF
apparmor_parser -r /etc/apparmor.d/anokha-chromium || true
if grep -q '^VIDEO_BROWSER=' "$APP/.env"; then sed -i "s#^VIDEO_BROWSER=.*#VIDEO_BROWSER=$CHROME#" "$APP/.env"; else echo "VIDEO_BROWSER=$CHROME" >> "$APP/.env"; fi

echo "== Cloudflare tunnel"
if ! command -v cloudflared >/dev/null; then
  curl -fsSL "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-$CARCH.deb" -o /tmp/cloudflared.deb
  dpkg -i /tmp/cloudflared.deb && rm /tmp/cloudflared.deb
fi
if [ -f "$BASE/secrets/tunnel-id.txt" ]; then
  TID="$(tr -d '[:space:]' < "$BASE/secrets/tunnel-id.txt")"
  cat > "$BASE/cloudflared.yml" <<EOF
tunnel: $TID
credentials-file: $BASE/secrets/tunnel-credentials.json
ingress:
  - hostname: anokhashopinghub.shop
    service: http://localhost:3000
  - hostname: www.anokhashopinghub.shop
    service: http://localhost:3000
  - hostname: seller.anokhashopinghub.shop
    service: http://localhost:3000
  - hostname: admin.anokhashopinghub.shop
    service: http://localhost:3000
  - hostname: marketing.anokhashopinghub.shop
    service: http://localhost:3003
  - service: http_status:404
EOF
  chown anokha:anokha "$BASE/cloudflared.yml"
fi

echo "== Services (restart by themselves after a crash or a reboot)"
unit() { # name, description, command
  cat > "/etc/systemd/system/$1.service" <<EOF
[Unit]
Description=$2
After=network-online.target
Wants=network-online.target

[Service]
User=anokha
WorkingDirectory=$APP
Environment=NODE_ENV=production
ExecStart=$3
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
}
unit anokha-store "Anokha store, Seller Center and Admin (port 3000)" "/usr/local/bin/node --dns-result-order=ipv4first --import tsx server.ts"
unit anokha-marketing "Anokha AI Marketing web (port 3003)" "/usr/local/bin/node --dns-result-order=ipv4first --import tsx ai-marketing/server/index.ts"
unit anokha-marketing-worker "Anokha AI Marketing worker" "/usr/local/bin/node --dns-result-order=ipv4first --import tsx ai-marketing/server/worker.ts"
unit anokha-tunnel "Cloudflare tunnel for anokhashopinghub.shop" "/usr/bin/cloudflared tunnel --no-autoupdate --config $BASE/cloudflared.yml run"

echo "== Daily backup (03:30, last 7 kept in $BASE/backups)"
install -m 755 "$SRC/backup.sh" "$BASE/backup.sh"
[ -f "$SRC/update.sh" ] && install -m 755 "$SRC/update.sh" "$BASE/update.sh"
install -m 755 "$SRC/watchdog.sh" "$BASE/watchdog.sh"
cat > /etc/systemd/system/anokha-watchdog.service <<EOF
[Unit]
Description=Anokha: does the store still answer?
[Service]
Type=oneshot
ExecStart=/bin/bash $BASE/watchdog.sh
EOF
cat > /etc/systemd/system/anokha-watchdog.timer <<EOF
[Unit]
Description=Anokha: look every minute
[Timer]
OnBootSec=3min
OnUnitActiveSec=60
AccuracySec=5
[Install]
WantedBy=timers.target
EOF
cat > /etc/systemd/system/anokha-backup.service <<EOF
[Unit]
Description=Anokha daily backup
[Service]
Type=oneshot
User=anokha
ExecStart=$BASE/backup.sh
EOF
cat > /etc/systemd/system/anokha-backup.timer <<EOF
[Unit]
Description=Anokha daily backup
[Timer]
OnCalendar=*-*-* 03:30:00
Persistent=true
[Install]
WantedBy=timers.target
EOF

systemctl daemon-reload
SERVICES="anokha-store anokha-marketing anokha-marketing-worker anokha-tunnel"
if [ $GO_LIVE = 1 ] || [ $LIVE = 1 ]; then
  systemctl enable --now anokha-backup.timer anokha-watchdog.timer
  systemctl enable $SERVICES
  systemctl restart $SERVICES
  touch "$BASE/.live"
  echo "== Check"
  sleep 25
  curl -fsS -o /dev/null -w "store     %{http_code}\n" http://127.0.0.1:3000/ || echo "store     NOT ANSWERING (journalctl -u anokha-store -n 50)"
  curl -fsS -o /dev/null -w "marketing %{http_code}\n" http://127.0.0.1:3003/api/health || echo "marketing NOT ANSWERING (journalctl -u anokha-marketing -n 50)"
  for s in anokha-marketing-worker anokha-tunnel; do echo "$s: $(systemctl is-active $s)"; done
  curl -fsS -o /dev/null -w "public    %{http_code}\n" https://anokhashopinghub.shop/ || echo "public    NOT ANSWERING yet (the tunnel can take a minute)"
else
  echo "== Ready. Nothing started: the laptop still runs the site."
  echo "   Move day: on the laptop run pack-laptop.ps1 -Final, copy the folder here, then: sudo bash setup.sh --go-live"
fi
