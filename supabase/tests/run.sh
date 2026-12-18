#!/usr/bin/env bash
# Applies the migrations to a throwaway database and runs the SQL tests.
# Usage: bash supabase/tests/run.sh   (needs psql + a local Postgres 15+)
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
DB="${MFB_TEST_DB:-mfb_test}"
PSQL=(psql -v ON_ERROR_STOP=1 -q -X -t -o /dev/null)
"${PSQL[@]}" -d postgres -c "drop database if exists $DB" -c "create database $DB"
"${PSQL[@]}" -d "$DB" -f "$DIR/supabase_shim.sql"
for f in "$DIR"/../migrations/*.sql; do "${PSQL[@]}" -d "$DB" -f "$f"; done
for t in "$DIR"/*.test.sql; do
  echo "== $(basename "$t")"
  "${PSQL[@]}" -d "$DB" -f "$t"
done
echo "All database tests passed."
