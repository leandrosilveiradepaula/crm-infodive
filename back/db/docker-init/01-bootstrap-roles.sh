#!/usr/bin/env sh
set -eu

psql -X -v ON_ERROR_STOP=1 \
    --username "$POSTGRES_USER" \
    --dbname "$POSTGRES_DB" \
    -v crm_migrator_password="$CRM_MIGRATOR_PASSWORD" \
    -v crm_app_password="$CRM_APP_PASSWORD" \
    -v crm_public_password="$CRM_PUBLIC_PASSWORD" \
    -v crm_ops_password="$CRM_OPS_PASSWORD" \
    -v crm_backup_password="$CRM_BACKUP_PASSWORD" \
    -f /bootstrap/bootstrap-roles.sql
