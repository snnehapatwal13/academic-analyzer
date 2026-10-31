#!/bin/sh
# Runs once, the first time the database volume is created.
#
# POSTGRES_USER is a superuser: it owns the tables and runs migrations. The API, worker and scheduler must NOT connect as it,
# because superusers ignore row-level security. They connect as academic_app, an ordinary role, so the policies apply.
# academic_backup is the read-only role that infra/backup/backup.sh uses (BYPASSRLS, because pg_dump must read every school).
set -eu
: "${APP_DB_PASSWORD:?set APP_DB_PASSWORD}" "${BACKUP_DB_PASSWORD:?set BACKUP_DB_PASSWORD}"
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v app_pw="$APP_DB_PASSWORD" -v backup_pw="$BACKUP_DB_PASSWORD" -v owner="$POSTGRES_USER" -v db="$POSTGRES_DB" <<'SQL'
CREATE ROLE academic_app LOGIN PASSWORD :'app_pw' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
CREATE ROLE academic_backup LOGIN PASSWORD :'backup_pw' NOSUPERUSER BYPASSRLS;
GRANT pg_read_all_data TO academic_backup;
GRANT CONNECT ON DATABASE :"db" TO academic_app, academic_backup;
GRANT USAGE ON SCHEMA public TO academic_app;
-- tables the owner creates later (by migrations) are usable by the app role
ALTER DEFAULT PRIVILEGES FOR ROLE :"owner" IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO academic_app;
ALTER DEFAULT PRIVILEGES FOR ROLE :"owner" IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO academic_app;
SQL
