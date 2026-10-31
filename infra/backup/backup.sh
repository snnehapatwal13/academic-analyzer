#!/usr/bin/env bash
# Back up the Academic Analyzer database to a single compressed file.
#
#   BACKUP_DATABASE_URL=postgresql://academic_backup:PASSWORD@host:5432/academic  infra/backup/backup.sh
#
# Use the read-only backup role (see docs/RUNBOOKS.md, "Backups and restore"): the app's own role cannot read other schools' rows
# under row-level security, so a dump taken as the app role fails (or, worse, would be incomplete).
#
# Optional:  BACKUP_DIR (default ./backups)   BACKUP_KEEP_DAYS (default 14)   BACKUP_S3_URI (e.g. s3://bucket/academic/, needs the aws CLI;
# add AWS_ENDPOINT_URL for an S3-compatible store such as Cloudflare R2 or MinIO)
set -euo pipefail

: "${BACKUP_DATABASE_URL:?set BACKUP_DATABASE_URL (libpq form: postgresql://user:pass@host:port/dbname)}"
dir="${BACKUP_DIR:-./backups}"
keep="${BACKUP_KEEP_DAYS:-14}"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
file="$dir/academic-$stamp.dump"

mkdir -p "$dir"
trap 'rm -f "$file.partial"' EXIT

pg_dump --format=custom --no-owner --no-privileges --file "$file.partial" "$BACKUP_DATABASE_URL"

# a dump that cannot be listed is not a backup
pg_restore --list "$file.partial" > /dev/null
tables="$(pg_restore --list "$file.partial" | grep -c ' TABLE DATA ' || true)"
if [ "$tables" -lt 10 ]; then
  echo "backup.sh: only $tables tables in the dump; refusing to keep it" >&2
  exit 1
fi

mv "$file.partial" "$file"
( cd "$dir" && shasum -a 256 "$(basename "$file")" > "$(basename "$file").sha256" )

if [ -n "${BACKUP_S3_URI:-}" ]; then
  aws s3 cp "$file" "${BACKUP_S3_URI%/}/" --only-show-errors
  aws s3 cp "$file.sha256" "${BACKUP_S3_URI%/}/" --only-show-errors
fi

find "$dir" -name 'academic-*.dump*' -mtime +"$keep" -delete

echo "$file ($(du -h "$file" | cut -f1), $tables tables)"
