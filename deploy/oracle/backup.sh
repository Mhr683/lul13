#!/usr/bin/env bash
# Anokha daily backup (run by anokha-backup.timer at 03:30). Keeps the last 7 days in /opt/anokha/backups.
# Firestore (the main database) is Google's and is not part of this; this saves what lives on this server:
# seller uploads (.media), .cache, ID cards (.private), the marketing database and its uploads.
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
