#!/usr/bin/env bash
# يشغّل الـ migrations والبذور والاختبارات على PostgreSQL محلي فارغ (بدون Supabase).
# الاستخدام: PGHOST=/tmp PGPORT=54329 PGUSER=postgres ./supabase/tests/run_local.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB="${TEST_DB:-retaj_test}"
P="psql -v ON_ERROR_STOP=1 -q"
$P -d postgres -c "drop database if exists $DB" -c "create database $DB"
$P -d "$DB" -f tests/harness/supabase_stubs.sql 2>&1 | grep -v -e 'wal_level' -e 'HINT' || true
for f in migrations/*.sql; do
  $P -d "$DB" -f "$f"
done
$P -d "$DB" -f seed.sql
psql -v ON_ERROR_STOP=1 -d "$DB" -f tests/database/retaj_test.sql
