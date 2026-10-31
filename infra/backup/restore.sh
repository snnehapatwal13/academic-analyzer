#!/usr/bin/env bash
# Restore a backup made by backup.sh into an EMPTY database, then check it.
#
#   RESTORE_DATABASE_URL=postgresql://postgres:PASSWORD@host:5432/academic_restored  infra/backup/restore.sh backups/academic-20261031T020000Z.dump
#
# It refuses to touch a database that already has tables. To rehearse (recommended), restore into a fresh scratch database;
# to recover for real, create a new empty database, restore into it, and point the app at it.
# The role that restores needs to create tables and policies: use the database owner or a superuser.
set -euo pipefail

dump="${1:?usage: restore.sh <file.dump>}"
: "${RESTORE_DATABASE_URL:?set RESTORE_DATABASE_URL (libpq form) to an empty database}"

if [ -f "$dump.sha256" ]; then
  ( cd "$(dirname "$dump")" && shasum -a 256 -c "$(basename "$dump").sha256" )
fi

existing="$(psql "$RESTORE_DATABASE_URL" -Atc "select count(*) from information_schema.tables where table_schema = 'public'")"
if [ "$existing" != "0" ]; then
  echo "restore.sh: the target database already has $existing tables; refusing to restore over it" >&2
  exit 1
fi

pg_restore --no-owner --exit-on-error --dbname "$RESTORE_DATABASE_URL" "$dump"

# what came back: row counts per table, and the migration version (must match the code you will run against it)
echo "alembic version: $(psql "$RESTORE_DATABASE_URL" -Atc 'select version_num from alembic_version')"
psql "$RESTORE_DATABASE_URL" -Atc "select relname || ': ' || n_live_tup from pg_stat_user_tables order by relname" | tr '\n' ' '
echo
