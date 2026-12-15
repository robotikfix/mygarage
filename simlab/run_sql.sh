#!/usr/bin/env bash
# SIMLAB database run. Four paths are tested on fresh PostgreSQL 16 databases with a Supabase stand-in (auth/storage stub):
#   A) new project:      install.sql (01–21)
#   B) v3.9 upgrade:     01–05 (what v3.9 projects have) + upgrade_v4.sql (06–21)
#   C) v4.0 upgrade:     01–14 (what v4.0 projects have) + upgrade_v4_1.sql (15–21)
#   D) v4.1 upgrade:     01–19 (what v4.1 projects have) + upgrade_v5_2.sql (20–21)
# Each path then runs the full assertion suite (simlab/sql/10_tests.sql).
set -euo pipefail
cd "$(dirname "$0")/.."
PGBIN=${PGBIN:-/usr/lib/postgresql/16/bin}; PORT=${PGPORT:-5544}; SOCK=${PGSOCK:-/tmp/pg}
export PGOPTIONS='-c client_min_messages=warning'
PSQL="$PGBIN/psql -h $SOCK -p $PORT -U postgres -v ON_ERROR_STOP=1 -q"
run() { # $1 label, rest = files
  local label=$1; shift; local DB=simlab_$$_$RANDOM
  $PSQL -d postgres -c "create database $DB"
  $PSQL -d $DB -f simlab/sql/00_supabase_stub.sql >/dev/null
  for f in "$@"; do $PSQL -d $DB -f "$f" >/dev/null; done
  echo "=== SIMLAB database — $label ==="
  $PSQL -d $DB -f simlab/sql/10_tests.sql
  [ -n "${KEEP:-}" ] || $PSQL -d postgres -c "drop database $DB"
}
run "path A: fresh install (install.sql)" sql/install.sql
run "path B: v3.9 → v5.2 upgrade (01–05 then upgrade_v4.sql)" sql/01_cloud.sql sql/02_workshop.sql sql/03_ai.sql sql/04_partners_storage.sql sql/05_connect.sql sql/upgrade_v4.sql
run "path C: v4.0 → v5.2 upgrade (01–14 then upgrade_v4_1.sql)" sql/0[1-9]_*.sql sql/1[0-4]_*.sql sql/upgrade_v4_1.sql
run "path D: v4.1 → v5.2 upgrade (01–19 then upgrade_v5_2.sql)" sql/0[1-9]_*.sql sql/1[0-9]_*.sql sql/upgrade_v5_2.sql
