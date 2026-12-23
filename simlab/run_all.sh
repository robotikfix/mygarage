#!/usr/bin/env bash
# SIMLAB — one command, all MyGarage v5.6.0 tests, one report (simlab/results/REPORT.md).
#   1. Database: 00_stub + migrations on PostgreSQL 16 — fresh install and 5 upgrade paths (v3.9, v4.0, v4.1, v5.2, first v5.2 package) — assertion suite
#   1b. Concurrency: many real sessions hitting the same rows at once (invites, payments, webhooks, refunds, approvals, backups, delivery codes)
#   2. Edge functions: Deno unit tests with mocked Paystack / Meta
#   3. End-to-end: real DB + gateway + real handler code + apps in headless Chromium (owner, driver, staff, rider, provider, public)
#   4. Regression: security fixes, services, incidents, driver checks, driver links, service worker, search, warning lights, looks
#   5. UI/UX + v5.2.1 + v5.3: accessibility, responsive, navigation, performance, phone-data upgrades, PIN security, installed-PWA upgrade, VPS headers
# Needs: PostgreSQL 16 server binaries, Deno 2, Python 3 with playwright + psycopg2-binary, Chromium for Playwright.
set -uo pipefail
cd "$(dirname "$0")/.."
export PGBIN=${PGBIN:-/usr/lib/postgresql/16/bin} DENO=${DENO:-deno} DENO_NO_UPDATE_CHECK=1
OUT=simlab/results; mkdir -p $OUT
PGRUN=${PGRUN:-"su postgres -c"}      # set PGRUN="bash -c" when already running as the postgres user
if [ ! -d /tmp/pg/data ]; then mkdir -p /tmp/pg && chown postgres /tmp/pg && $PGRUN "$PGBIN/initdb -D /tmp/pg/data -A trust -U postgres" >/dev/null; fi
$PGRUN "$PGBIN/pg_ctl -D /tmp/pg/data -o '-k /tmp/pg -p 5544' -l /tmp/pg/log status" >/dev/null 2>&1 || $PGRUN "$PGBIN/pg_ctl -D /tmp/pg/data -o '-k /tmp/pg -p 5544' -l /tmp/pg/log start" >/dev/null; sleep 2
echo "1/6 database…";  $PGRUN "bash simlab/run_sql.sh" > $OUT/database.txt 2>&1; DB=$?
echo "2/6 concurrency…"; python3 simlab/concurrency.py > $OUT/concurrency.txt 2>&1; CONC=$?
echo "3/6 edge functions…"; $DENO test --no-prompt simlab/edge/handlers_test.ts 2>&1 | sed 's/\x1b\[[0-9;]*m//g' > $OUT/edge.txt; EDGE=${PIPESTATUS[0]}
echo "4/6 end-to-end…"; python3 simlab/e2e.py > $OUT/e2e.txt 2>&1; E2E=$?
echo "5/6 app regression…"; REG=0
for t in sec svc inc chk link swt search warnlights look vpics ai ai_security aigateway; do timeout 300 python3 simlab/regression/$t.py 2>/dev/null | grep -v '^127.0.0.1' > $OUT/regression-$t.txt; grep -q "NO ERRORS\|offline app shell" $OUT/regression-$t.txt || REG=1; done
if [ -n "${AI_SERVER:-}" ]; then echo "5b/6 real-model automotive cases…"; python3 simlab/ai_cases/run_cases.py > $OUT/ai-cases.txt 2>&1; else echo "Real-model cases skipped: set AI_SERVER and AI_TOKEN to run them against the Robotik AI server." > $OUT/ai-cases.txt; fi
echo "6/6 UI/UX + security: accessibility, responsive, navigation, performance, phone-data upgrades, PIN, PWA upgrade, headers, v5.3 review…"; UI=0
for t in a11y responsive nav perf upgrade_data pinsec pwa_upgrade headers ux53 ux531 fuelsnap; do (cd simlab/ui && timeout 590 python3 $t.py 2>/dev/null) > $OUT/ui-$t.txt; grep -q "NO ERRORS" $OUT/ui-$t.txt || UI=1; done
{
  echo "# SIMLAB results — Robotik MyGarage v5.6.1"; echo; echo "Run: $(date '+%Y-%m-%d %H:%M %Z') on $(uname -sm), PostgreSQL $($PGBIN/postgres --version | awk '{print $3}'), $($DENO --version | head -1)"; echo
  echo "| Suite | Result |"; echo "|---|---|"
  echo "| 1. Database — fresh install (01–24; the database is unchanged since v5.3.2) | $(grep -E '^ +[0-9]+ \| +[0-9]+ *$' $OUT/database.txt | sed -n 1p | awk -F'|' '{print $1+0" passed, "$2+0" failed"}') |"
  echo "| 1. Database — v3.9 → v5.3.2 upgrade | $(grep -E '^ +[0-9]+ \| +[0-9]+ *$' $OUT/database.txt | sed -n 2p | awk -F'|' '{print $1+0" passed, "$2+0" failed"}') |"
  echo "| 1. Database — v4.0 → v5.3.2 upgrade | $(grep -E '^ +[0-9]+ \| +[0-9]+ *$' $OUT/database.txt | sed -n 3p | awk -F'|' '{print $1+0" passed, "$2+0" failed"}') |"
  echo "| 1. Database — v4.1 → v5.3.2 upgrade | $(grep -E '^ +[0-9]+ \| +[0-9]+ *$' $OUT/database.txt | sed -n 4p | awk -F'|' '{print $1+0" passed, "$2+0" failed"}') |"
  echo "| 1. Database — v5.2 → v5.3.2 upgrade | $(grep -E '^ +[0-9]+ \| +[0-9]+ *$' $OUT/database.txt | sed -n 5p | awk -F'|' '{print $1+0" passed, "$2+0" failed"}') |"
  echo "| 1. Database — first v5.2 package (01–20) → migration 21 → v5.3.2 | $(grep -E '^ +[0-9]+ \| +[0-9]+ *$' $OUT/database.txt | sed -n 6p | awk -F'|' '{print $1+0" passed, "$2+0" failed"}') |"
  echo "| 1. Database — v5.2.1 / v5.3 → v5.3.2 | $(grep -E '^ +[0-9]+ \| +[0-9]+ *$' $OUT/database.txt | sed -n 7p | awk -F'|' '{print $1+0" passed, "$2+0" failed"}') |"
  echo "| 1. Database — v5.3.1 → v5.3.2 (QR scan counter) | $(grep -E '^ +[0-9]+ \| +[0-9]+ *$' $OUT/database.txt | sed -n 8p | awk -F'|' '{print $1+0" passed, "$2+0" failed"}') |"
  echo "| 2. Concurrency (parallel sessions) | $(grep -Eo 'CONCURRENCY: .*' $OUT/concurrency.txt | sed 's/CONCURRENCY: //') |"
  echo "| 3. Edge functions (Deno) | $(grep -Eo '[0-9]+ passed \| [0-9]+ failed' $OUT/edge.txt | tail -1 | sed 's/ | /, /') |"
  echo "| 4. End-to-end (browsers + DB + functions) | $(grep -Eo 'E2E: .*' $OUT/e2e.txt | sed 's/E2E: //') |"
  echo "| 5. App regression (13 suites incl. search, warning lights, looks, vehicle pictures, Robotik AI, AI security, AI gateway) | $([ $REG = 0 ] && echo 'all passed, no JavaScript errors' || echo 'see regression-*.txt') |"
  echo "| 5b. Real-model automotive cases | $(grep -Eo 'AI-CASES: .*' $OUT/ai-cases.txt | sed 's/AI-CASES: //' || true)$(grep -q skipped $OUT/ai-cases.txt && echo 'not run here (needs the live AI server)') |"
  echo "| 6. Accessibility (axe-core, WCAG 2.2 A/AA) | $(grep -Eo 'A11Y: .*' $OUT/ui-a11y.txt | sed 's/A11Y: //') |"
  echo "| 6. Responsive (8 screen sizes) | $(grep -c '^PASS' $OUT/ui-responsive.txt) of 8 sizes passed |"
  echo "| 6. Navigation | $(grep -Eo 'NAVIGATION: .*' $OUT/ui-nav.txt | sed 's/NAVIGATION: //') |"
  echo "| 6. Performance (Lighthouse + size budget) | $(grep -Eo 'PERF: .*' $OUT/ui-perf.txt | sed 's/PERF: //') |"
  echo "| 6. Phone data: v3.0 / v3.9 / v4.4 / v5.1 / v5.2 / v5.2+PIN / v5.2.1 / v5.3 / v5.3.1 / v5.3.2 / v5.4.0 / v5.4.1 / v5.5.0 / v5.5.7 / v5.6.0 → v5.6.1 | $(grep -Eo 'UPGRADE-DATA: .*' $OUT/ui-upgrade_data.txt | sed 's/UPGRADE-DATA: //') |"
  echo "| 7. v5.2.1 PIN, auto-lock, migration, tokens, feedback | $(grep -Eo 'PIN-SECURITY: .*' $OUT/ui-pinsec.txt | sed 's/PIN-SECURITY: //') |"
  echo "| 7. Installed PWA: v5.2, v5.2.1, v5.3, v5.3.1, v5.3.2, v5.4.0, v5.4.1, v5.5.0, v5.5.7 and v5.6.0 → v5.6.1 cache replacement | $(grep -Eo 'PWA-UPGRADE: .*' $OUT/ui-pwa_upgrade.txt | sed 's/PWA-UPGRADE: //') |"
  echo "| 7. v5.2.1 VPS security headers (CSP frame-ancestors) | $(grep -Eo 'HEADERS: .*' $OUT/ui-headers.txt | sed 's/HEADERS: //') |"
  echo "| 8. v5.3 user-experience review (9 areas, axe on new screens) | $(grep -Eo 'UX-5.3: .*' $OUT/ui-ux53.txt | sed 's/UX-5.3: //') |"
  echo "| 10. v5.6 fuel snaps, tank sizes and partial fill-ups | $(grep -Eo 'FUEL-SNAPS: .*' $OUT/ui-fuelsnap.txt | sed 's/FUEL-SNAPS: //') |"
  echo "| 9. v5.3.1 corrections 1–5 (Care Score, safety, expiry, defects, confirmation) | $(grep -Eo 'UX-5.3.1: .*' $OUT/ui-ux531.txt | sed 's/UX-5.3.1: //') |"
  echo; echo "## v5.6 fuel snaps, tank sizes and partial fill-ups"; echo; grep -E '^(PASS|FAIL) ' $OUT/ui-fuelsnap.txt | sed 's/^/- /'
  echo; echo "## v5.3.1 corrections 1–5"; echo; grep -E '^(PASS|FAIL) ' $OUT/ui-ux531.txt | sed 's/^/- /'
  echo; echo "## v5.3.1 staff MFA and v5.3.2 scan counter (end-to-end)"; echo; grep -E '^(PASS|FAIL) v5.3.[12]' $OUT/e2e.txt | sed 's/^/- /'
  echo; echo "## v5.3 user-experience review"; echo; grep -E '^(PASS|FAIL) ' $OUT/ui-ux53.txt | sed 's/^/- /'
  echo; echo "## v5.5.1 Robotik AI security, AI gateway and vehicle pictures"; echo; for t in ai_security aigateway ai vpics; do echo "**$t**"; echo; grep -E ' => ' $OUT/regression-$t.txt | sed 's/^/- /'; echo; done
  echo; echo "## v5.2.1 security controls"; echo; for t in pinsec pwa_upgrade headers; do grep -E '^(PASS|FAIL) ' $OUT/ui-$t.txt | sed 's/^/- /'; done
  echo; echo "## Phone-data upgrades (real earlier releases, realistic 2-year history)"; echo; grep -E '^(PASS|FAIL) ' $OUT/ui-upgrade_data.txt | sed 's/^/- /'
  echo; echo "## Performance"; echo; grep -E '^(PASS|FAIL|SKIP) ' $OUT/ui-perf.txt | sed 's/^/- /'
  echo; echo "## Responsive"; echo; grep -E '^(PASS|FAIL) ' $OUT/ui-responsive.txt | sed 's/^/- /'
  echo; echo "## Navigation"; echo; grep -E '^(PASS|FAIL) ' $OUT/ui-nav.txt | sed 's/^/- /'
  echo; echo "## Accessibility (screen by screen)"; echo; grep -E '^(PASS|FAIL) ' $OUT/ui-a11y.txt | sed 's/^/- /'
  echo; echo "## End-to-end checks"; echo; grep -E '^(PASS|FAIL) ' $OUT/e2e.txt | sed 's/^/- /'
  echo; echo "## Concurrency checks"; echo; grep -E '^(PASS|FAIL) ' $OUT/concurrency.txt | sed 's/^/- /'
  echo; echo "## Database checks (fresh install; the same suite runs on every upgrade path)"; echo; sed -n '/path A/,/path B/p' $OUT/database.txt | grep -E '\| (PASS|FAIL)' | awk -F'|' '{gsub(/^ +| +$/,"",$1);gsub(/^ +| +$/,"",$2);gsub(/^ +| +$/,"",$3); print "- "$3" "$1" — "$2}'
  echo; echo "## Edge-function checks"; echo; grep -E ' \.\.\. ok| \.\.\. FAILED' $OUT/edge.txt | sed 's/ \.\.\. / — /; s/ (.*//; s/^/- /'
} > $OUT/REPORT.md
echo "Report: $OUT/REPORT.md"
[ $DB = 0 ] && [ $CONC = 0 ] && [ $EDGE = 0 ] && [ $E2E = 0 ] && [ $REG = 0 ] && [ $UI = 0 ]
