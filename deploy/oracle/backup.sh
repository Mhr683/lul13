#!/usr/bin/env bash
# Anokha daily backup (run by anokha-backup.timer at 03:30). Keeps the last 7 days in /opt/anokha/backups.
# Saves what lives on this server (seller uploads (.media), .cache, ID cards (.private), the marketing
# database and its uploads), then a full copy of the Firestore database (see the end).
set -euo pipefail
BASE=/opt/anokha
OUT=$BASE/backups
DAY=$(date +%F)
mkdir -p "$OUT"
chmod 700 "$OUT"
# consistent copy of the marketing database while the app runs
sqlite3 "$BASE/marketing-data/marketing.db" ".backup '$OUT/marketing-$DAY.db'"
tar -czf "$OUT/files-$DAY.tar.gz" -C "$BASE/app" --exclude .cache/video-browser .media .cache .private \
  -C "$BASE/marketing-data" uploads -C "$OUT" "marketing-$DAY.db"
rm -f "$OUT/marketing-$DAY.db"
find "$OUT" -name 'files-*.tar.gz' -mtime +6 -delete
echo "backup $DAY: $(du -h "$OUT/files-$DAY.tar.gz" | cut -f1)"
# Firestore (products, orders, sellers, wallet): full copy in $OUT/firestore, last 7 kept, then read back
cd "$BASE/app"
# The store makes one a day by itself (server/dailyBackup.ts). Only when there is none of the last day: every copy reads the whole database
if [ -z "$(find "$OUT/firestore" -name 'firestore-*.json.gz' -mmin -1440 2>/dev/null | head -n 1)" ]; then
  /usr/local/bin/node --import tsx scripts/firestore-backup.ts backup "$OUT/firestore"
fi
/usr/local/bin/node --import tsx scripts/firestore-backup.ts verify "$(ls -1 "$OUT"/firestore/firestore-*.json.gz | tail -n 1)"
