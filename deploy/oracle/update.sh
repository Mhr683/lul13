#!/usr/bin/env bash
# Anokha: put new code on the live server without touching its data.
#   sudo /opt/anokha/update.sh /path/to/code.bundle      (bundle made with: git bundle create code.bundle --all)
#   sudo /opt/anokha/update.sh                           (git pull, when the repository has a GitHub remote)
set -euo pipefail
APP=/opt/anokha/app
as_app() { sudo -u anokha -H env PATH=/usr/local/bin:/usr/bin:/bin bash -c "$1"; }
if [ -n "${1:-}" ]; then
  cp "$1" /tmp/anokha-update.bundle && chmod 644 /tmp/anokha-update.bundle
  as_app "cd '$APP' && git fetch /tmp/anokha-update.bundle main && git reset --hard FETCH_HEAD"
  rm /tmp/anokha-update.bundle
else
  as_app "cd '$APP' && git pull --ff-only"
fi
as_app "cd '$APP' && (npm ci --legacy-peer-deps --no-audit --no-fund || npm install --legacy-peer-deps --no-audit --no-fund)"
as_app "cd '$APP' && NODE_ENV=production npx vite build && NODE_ENV=production npx vite build --config ai-marketing/vite.config.ts"
systemctl restart anokha-store anokha-marketing anokha-marketing-worker
sleep 20
curl -fsS -o /dev/null -w "store %{http_code}\n" http://127.0.0.1:3000/ || echo "store NOT ANSWERING (journalctl -u anokha-store -n 50)"
curl -fsS -o /dev/null -w "marketing %{http_code}\n" http://127.0.0.1:3003/api/health || echo "marketing NOT ANSWERING"
