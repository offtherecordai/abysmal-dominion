#!/bin/sh
# Back up the game database to server/backups/ and keep the newest 14 copies.
# Run nightly with cron:  0 4 * * *  /home/deploy/abysmal-dominion/server/backup.sh
# Restore:  gunzip -c backups/FILE.sql.gz | docker compose exec -T postgres psql -U postgres -d nakama
set -e
cd "$(dirname "$0")"
mkdir -p backups
STAMP=$(date -u +%Y%m%d-%H%M%S)
docker compose exec -T postgres pg_dump -U postgres -d nakama --clean --if-exists | gzip > "backups/nakama-$STAMP.sql.gz"
ls -1t backups/nakama-*.sql.gz | tail -n +15 | while read -r old; do rm -f -- "$old"; done
echo "Saved backups/nakama-$STAMP.sql.gz ($(du -h "backups/nakama-$STAMP.sql.gz" | cut -f1))"
