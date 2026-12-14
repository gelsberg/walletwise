#!/usr/bin/env sh
# PostgreSQL logical backup for Walletwise.
#   DATABASE_URL=postgresql://... ./scripts/backup-db.sh [backup-dir]
# Produces a compressed, custom-format dump (restorable with pg_restore) and keeps the
# newest $RETENTION_DAYS days (default 14). Schedule it daily (cron / platform scheduler) and copy
# the files to separate, encrypted storage — backups contain personal financial data.
set -eu
: "${DATABASE_URL:?Set DATABASE_URL}"
DIR="${1:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
mkdir -p "$DIR"
umask 077
FILE="$DIR/salarywise-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --format=custom --no-owner --no-privileges --dbname="$DATABASE_URL" --file="$FILE"
pg_restore --list "$FILE" > /dev/null   # verify the archive is readable
find "$DIR" -name 'salarywise-*.dump' -type f -mtime +"$RETENTION_DAYS" -delete
echo "Backup written: $FILE"
