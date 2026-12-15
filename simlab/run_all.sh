#!/usr/bin/env bash
# SIMLAB — one command, all MyGarage v5.0 tests, one report (simlab/results/REPORT.md).
#   1. Database: 00_stub + migrations on PostgreSQL 16 — fresh install, v3.9→v4.1 and v4.0→v4.1 upgrades — assertion suite
#   1b. Concurrency: many real sessions hitting the same rows at once (invites, payments, webhooks, refunds, approvals, backups, delivery codes)
#   2. Edge functions: Deno unit tests with mocked Paystack / Meta
#   3. End-to-end: real DB + gateway + real handler code + apps in headless Chromium (owner, driver, staff, rider, provider, public)
#   4. v3.9 regression: security fixes 01–10, services, incidents, driver checks, driver links, service worker
# Needs: PostgreSQL 16 server binaries, Deno 2, Python 3 with playwright + psycopg2-binary, Chromium for Playwright.
set -uo pipefail
cd "$(dirname "$0")/.."
export PGBIN=${PGBIN:-/usr/lib/postgresql/16/bin} DENO=${DENO:-deno} DENO_NO_UPDATE_CHECK=1
OUT=simlab/results; mkdir -p $OUT
PGRUN=${PGRUN:-"su postgres -c"}      # set PGRUN="bash -c" when already running as the postgres user
if [ ! -d /tmp/pg/data ]; then mkdir -p /tmp/pg && chown postgres /tmp/pg && $PGRUN "$PGBIN/initdb -D /tmp/pg/data -A trust -U postgres" >/dev/null; fi
$PGRUN "$PGBIN/pg_ctl -D /tmp/pg/data -o '-k /tmp/pg -p 5544' -l /tmp/pg/log status" >/dev/null 2>&1 || $PGRUN "$PGBIN/pg_ctl -D /tmp/pg/data -o '-k /tmp/pg -p 5544' -l /tmp/pg/log start" >/dev/null; sleep 2
echo "1/5 database…";  $PGRUN "bash simlab/run_sql.sh" > $OUT/database.txt 2>&1; DB=$?
echo "2/5 concurrency…"; python3 simlab/concurrency.py > $OUT/concurrency.txt 2>&1; CONC=$?
echo "3/5 edge functions…"; $DENO test --no-prompt simlab/edge/handlers_test.ts 2>&1 | sed 's/\x1b\[[0-9;]*m//g' > $OUT/edge.txt; EDGE=${PIPESTATUS[0]}
echo "4/5 end-to-end…"; python3 simlab/e2e.py > $OUT/e2e.txt 2>&1; E2E=$?
echo "5/5 v3.9 regression…"; REG=0
for t in sec svc inc chk link swt search warnlights look; do timeout 300 python3 simlab/regression/$t.py 2>/dev/null | grep -v '^127.0.0.1' > $OUT/regression-$t.txt; grep -q "NO ERRORS\|offline app shell" $OUT/regression-$t.txt || REG=1; done
{
  echo "# SIMLAB results — Robotik MyGarage v5.0"; echo; echo "Run: $(date '+%Y-%m-%d %H:%M %Z') on $(uname -sm), PostgreSQL $($PGBIN/postgres --version | awk '{print $3}'), $($DENO --version | head -1)"; echo
  echo "| Suite | Result |"; echo "|---|---|"
  echo "| 1. Database — fresh install | $(grep -E '^ +[0-9]+ \| +[0-9]+ *$' $OUT/database.txt | sed -n 1p | awk -F'|' '{print $1+0" passed, "$2+0" failed"}') |"
  echo "| 1. Database — v3.9 → v4.1 upgrade | $(grep -E '^ +[0-9]+ \| +[0-9]+ *$' $OUT/database.txt | sed -n 2p | awk -F'|' '{print $1+0" passed, "$2+0" failed"}') |"
  echo "| 1. Database — v4.0 → v4.1 upgrade | $(grep -E '^ +[0-9]+ \| +[0-9]+ *$' $OUT/database.txt | sed -n 3p | awk -F'|' '{print $1+0" passed, "$2+0" failed"}') |"
  echo "| 2. Concurrency (parallel sessions) | $(grep -Eo 'CONCURRENCY: .*' $OUT/concurrency.txt | sed 's/CONCURRENCY: //') |"
  echo "| 3. Edge functions (Deno) | $(grep -Eo '[0-9]+ passed \| [0-9]+ failed' $OUT/edge.txt | tail -1 | sed 's/ | /, /') |"
  echo "| 4. End-to-end (browsers + DB + functions) | $(grep -Eo 'E2E: .*' $OUT/e2e.txt | sed 's/E2E: //') |"
  echo "| 5. App regression (9 suites incl. search, warning lights, Colour/Calm looks) | $([ $REG = 0 ] && echo 'all passed, no JavaScript errors' || echo 'see regression-*.txt') |"
  echo; echo "## End-to-end checks"; echo; grep -E '^(PASS|FAIL) ' $OUT/e2e.txt | sed 's/^/- /'
  echo; echo "## Concurrency checks"; echo; grep -E '^(PASS|FAIL) ' $OUT/concurrency.txt | sed 's/^/- /'
  echo; echo "## Database checks (fresh install)"; echo; sed -n '/path A/,/path B/p' $OUT/database.txt | grep -E '\| (PASS|FAIL)' | awk -F'|' '{gsub(/^ +| +$/,"",$1);gsub(/^ +| +$/,"",$2);gsub(/^ +| +$/,"",$3); print "- "$3" "$1" — "$2}'
  echo; echo "## Edge-function checks"; echo; grep -E ' \.\.\. ok| \.\.\. FAILED' $OUT/edge.txt | sed 's/ \.\.\. / — /; s/ (.*//; s/^/- /'
} > $OUT/REPORT.md
echo "Report: $OUT/REPORT.md"
[ $DB = 0 ] && [ $CONC = 0 ] && [ $EDGE = 0 ] && [ $E2E = 0 ] && [ $REG = 0 ]
