#!/bin/sh
set -eu

BACKUP_DIR="${BACKUP_DIR:-/backups}"
STORAGE_DIR="${STORAGE_DIR:-/storage-app}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
TMP_SQL="${BACKUP_DIR}/.aybay-${TIMESTAMP}.sql.tmp"
DB_OUT="${BACKUP_DIR}/aybay-db-${TIMESTAMP}.sql.gz"
UPLOADS_OUT="${BACKUP_DIR}/aybay-uploads-${TIMESTAMP}.tar.gz"

mkdir -p "${BACKUP_DIR}"
cleanup() {
    rm -f "${TMP_SQL}" "${DB_OUT}.tmp" "${UPLOADS_OUT}.tmp"
}
trap cleanup EXIT

# Dump to a regular file first so pg_dump errors are never masked by a pipe to gzip
pg_dump --no-owner --no-acl -h "${PGHOST:-db}" -U "${PGUSER:-aybay}" -d "${PGDATABASE:-aybay}" -f "${TMP_SQL}"
if [ ! -s "${TMP_SQL}" ]; then
    echo "[backup] ERROR: pg_dump produced an empty file" >&2
    exit 1
fi

gzip -c "${TMP_SQL}" > "${DB_OUT}.tmp"
mv "${DB_OUT}.tmp" "${DB_OUT}"
rm -f "${TMP_SQL}"

echo "[backup] wrote ${DB_OUT}"

# Back up uploaded files / generated storage if mounted and non-empty
if [ -d "${STORAGE_DIR}" ] && [ -n "$(ls -A "${STORAGE_DIR}" 2>/dev/null || true)" ]; then
    tar -czf "${UPLOADS_OUT}.tmp" -C "${STORAGE_DIR}" .
    if [ ! -s "${UPLOADS_OUT}.tmp" ]; then
        echo "[backup] ERROR: uploads archive is empty" >&2
        exit 1
    fi
    mv "${UPLOADS_OUT}.tmp" "${UPLOADS_OUT}"
    echo "[backup] wrote ${UPLOADS_OUT}"
fi

# Only prune old backups after the new backups succeeded
find "${BACKUP_DIR}" -name 'aybay-db-*.sql.gz' -type f -mtime "+${RETENTION_DAYS}" -delete
find "${BACKUP_DIR}" -name 'aybay-uploads-*.tar.gz' -type f -mtime "+${RETENTION_DAYS}" -delete

if [ -z "${BACKUP_OFFSITE_WARN_DISABLED:-}" ]; then
    echo "[backup] NOTE: Backups are local to ${BACKUP_DIR}. Sync this volume off-server (e.g. rclone/S3/rsync) for disaster recovery."
fi
