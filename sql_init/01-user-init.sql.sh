#!/usr/bin/env bash

# user definition

export PGPASSWORD=${POSTGRES_PASSWORD}
if ! psql -U postgres -tAc "SELECT 1 FROM pg_roles WHERE rolname = '${DB_USERNAME}'" | grep -q 1; then
    psql -U postgres -c "CREATE USER ${DB_USERNAME} WITH PASSWORD '${DB_PASSWORD}';"
fi
