#!/bin/sh
# Back up the game database to server/backups/ and keep the newest 14 copies.
# Run nightly with cron:  0 4 * * *  /home/deploy/abysmal-dominion/server/backup.sh
# Restore:  gunzip -c backups/FILE.sql.gz | docker compose exec -T postgres psql -U postgres -d nakama
set -e
# Work in the live install (where docker compose finds its .env), not the /opt/new checkout.
LIVE="${LIVE:-/opt/abysmal-dominion}"
if [ -f "$LIVE/server/.env" ]; then cd "$LIVE/server"; else cd "$(dirname "$0")"; fi
[ -f .env ] || { echo "No .env in $(pwd): run this from the live server folder. Nothing was saved."; exit 1; }
mkdir -p backups
STAMP=$(date -u +%Y%m%d-%H%M%S)
docker compose exec -T postgres pg_dump -U postgres -d nakama --clean --if-exists > "backups/nakama-$STAMP.sql"
# An empty or tiny dump means pg_dump did not reach the database: say so instead of keeping a useless file.
if [ "$(wc -c < "backups/nakama-$STAMP.sql")" -lt 1000 ]; then rm -f "backups/nakama-$STAMP.sql"; echo "Backup FAILED: the dump was empty. Nothing was saved."; exit 1; fi
gzip "backups/nakama-$STAMP.sql"
ls -1t backups/nakama-*.sql.gz | tail -n +15 | while read -r old; do rm -f -- "$old"; done
echo "Saved backups/nakama-$STAMP.sql.gz ($(du -h "backups/nakama-$STAMP.sql.gz" | cut -f1))"
