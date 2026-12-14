#!/usr/bin/env sh
# Restore a Walletwise backup into the database at DATABASE_URL (DESTRUCTIVE: replaces existing objects).
#   DATABASE_URL=postgresql://... ./scripts/restore-db.sh backups/salarywise-XXXX.dump
set -eu
: "${DATABASE_URL:?Set DATABASE_URL}"
FILE="${1:?Usage: restore-db.sh <dump-file>}"
printf 'This will overwrite data in the target database. Type RESTORE to continue: '
read -r answer
[ "$answer" = "RESTORE" ] || { echo "Aborted"; exit 1; }
pg_restore --clean --if-exists --no-owner --no-privileges --dbname="$DATABASE_URL" "$FILE"
echo "Restore complete. Run 'npx prisma migrate deploy' if the backup predates the current schema."
