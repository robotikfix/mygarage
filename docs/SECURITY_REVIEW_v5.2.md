# Robotik MyGarage v5.2 — security review

> **Update (v5.2.1):** findings 13 and 15 are now addressed — see `docs/SECURITY_ASSESSMENT_v5.2.1.md`. The text below is the original v5.2 review.

Scope: the six areas requested on 15 Dec 2026. Method: static review of every client, edge-function and SQL file, automated scans, and new SIMLAB tests for each fix.

**Severity:**
- **High:** exploitable now with a realistic impact.
- **Medium:** exploitable under some conditions, or weakens a key control.
- **Low:** defence in depth or hygiene.

**Status:**
- **Fixed:** changed and covered by a test.
- **Action:** needs a person or an external system.
- **Accepted:** a known, documented trade-off.

## Summary
| # | Area | Finding | Severity | Status |
|---|---|---|---|---|
| 1 | Secrets | No live keys, tokens or private keys in the repository, its history or the ZIP. `config.js` holds only public values. SIMLAB uses fake local values. | — | Clean |
| 2 | Database | 56 privileged (SECURITY DEFINER) functions were executable by **anonymous** callers by default. Each checks the caller inside, so none was exploitable in testing, but any future check mistake would be open to the whole internet. | Medium | **Fixed** (21) |
| 3 | Database | SECURITY DEFINER functions used `search_path = public`. Without `pg_temp` listed last, a temporary table could shadow a real one if an attacker ever got raw SQL. | Low | **Fixed** (21) |
| 4 | Database | The money ledger (`mg_ledger`) relied only on row-level security: the database owner or service role could edit or delete entries. The audit log and earnings could be emptied with TRUNCATE. | Medium | **Fixed** (21): append-only triggers, no truncate |
| 5 | Database | `mg_setting()` was readable without signing in (non-secret values). | Low | **Fixed** (21) |
| 6 | Edge | The cron secret was compared with `===` and had no minimum length. | Low | **Fixed**: constant-time compare, at least 32 characters |
| 7 | Edge | Unexpected errors (SQL text, constraint and table names) were returned to callers. | Medium | **Fixed**: only messages raised on purpose are shown; the rest is logged and replaced with a generic message |
| 8 | Edge | Partner callbacks had an HMAC but no timestamp, so a captured "cancelled" callback could be **replayed**. | Medium | **Fixed**: the timestamp is signed and must be within 5 minutes |
| 9 | Edge | Invalid JSON in the Paystack, WhatsApp and partner webhooks threw an unhandled error. | Low | **Fixed**: plain 400 |
| 10 | Edge | If `OFFLINE_DATA_SECRET` was missing, the drivers' paper key was derived from the **signing key** (key reuse). | Medium | **Fixed**: fails closed and requires its own secret of at least 32 characters |
| 11 | Edge | The WhatsApp verify token was compared with `===`. | Low | **Fixed** |
| 12 | Client | Signing out kept the owner's offline papers on a driver's phone until they expired (up to 48 h). | Medium | **Fixed**: signing out wipes them and the grant |
| 13 | Client | The app and dashboards could be framed by another site (clickjacking). GitHub Pages cannot send `frame-ancestors`. | Medium | **Fixed**: frame-buster in the app and web pages. *Action:* send `frame-ancestors 'none'` as a header once on the VPS. |
| 14 | Client | Beta reports imported from a backup file were not shape-checked. | Low | **Fixed** |
| 15 | Client | **Without a PIN**, records, the cloud refresh token and a driver's paper key are stored unencrypted in browser storage on the phone. Anyone with the unlocked phone, or code injected into the page, could read them. | Medium | **Action**: see below |
| 16 | Client | The Content Security Policy allows `'unsafe-inline'` styles and `blob:` scripts (needed by the OCR worker). There is no inline script, and every interpolation found in the review is escaped. | Low | Accepted |
| 17 | Edge | Paystack webhook: there is no timestamp in Paystack's signature, so replays are possible. They are harmless: every charge is re-verified with Paystack and recorded once (unique reference); refunds follow a state machine. | Low | Accepted. Optional: Paystack IP allow-list at the proxy. |
| 18 | Edge | Function origin checks use the `Origin` header, which non-browser clients can fake. Real access control is the signed-in JWT plus row-level security; the origin check only blocks other websites' browsers. | Info | Accepted |

**Recommended action for #15:**
- Require a PIN before a driver can keep owner papers offline.
- Offer "Lock with PIN" during onboarding.
- Never store the refresh token when no PIN is set (sign in again each session).

This changes the user experience, so it needs your decision. It is not done yet.

## 1. Secrets and credentials
- Searched every tracked file, the full git history and the v5.2 ZIP for: Paystack keys (`sk_/pk_ live/test`), JWTs, service-role keys, Meta tokens (`EAA…`), private keys (PEM, JWK `"d"`), AWS and GitHub tokens, and `.env` files. **None found.**
- `docs/DEPLOYMENT.md` shows only placeholders (`sk_live_...`).
- `config.js` holds the workshop email, the WhatsApp number and an empty Supabase URL and key. Even when filled, these are the publishable anon key and public URL by design. The service-role key and secrets exist only as edge-function secrets.
- SIMLAB values (`sk_test_simlab`, `Simlab-pass-123`, the cron and offline test secrets) are fake and only work against the local SIMLAB database. **Never reuse them anywhere real.**
- `simlab/edge/genkeys.ts` *generates* keys at run time; it contains none.

## 2. Client-side security and caching
- **Encryption:**
  - With a PIN: AES-GCM with a PBKDF2 key (310,000 rounds) for records and every attachment.
  - Cloud backup: sealed on the phone before upload, with a recovery code.
  - Driver papers: encrypted with a per-device key from the server and wiped on expiry, revocation, unassignment and (now) sign-out. The phone is locked if the clock is turned back.
  - See finding 15 for the no-PIN case.
- **XSS:**
  - All dynamic values reviewed in `app.js`, `services.js`, `cloud.js`, `search.js` and `web/*.js` pass through `esc()`. Raw ones go only into WhatsApp text, `prompt()` or `confirm()`.
  - IDs used in attributes are validated (`ID_RE`) on import.
  - The CSP blocks inline and remote scripts, framing (`frame-src 'none'`), plugins and form posts.
- **Caching:**
  - The service worker never handles cross-origin requests (Supabase, Paystack).
  - The control-centre and provider pages are network-only and removed from old caches (end-to-end test: "admin and provider pages are never stored").
  - Public pages are network-first.
- **Wipe:** "Erase everything", profile deletion (typed confirmation), driver revocation, grant expiry and sign-out all clear local copies (SIMLAB sec and e2e suites; the sign-out wipe has its own new end-to-end check).

## 3. Edge functions and webhooks
- **Browser functions:** exact-origin check, POST only, signed-in user required, 20 KB body limit, database permissions enforced as the caller (RLS).
- **Cron functions:** secret of at least 32 characters, constant-time compare.
- **Paystack:** HMAC-SHA512 over the raw body (constant time). Each charge is re-fetched from Paystack and recorded once. Refunds are sent only after maker-checker approval.
- **WhatsApp:** `X-Hub-Signature-256` HMAC (constant time). The verify token is compared in constant time.
- **Partners:** HMAC-SHA256 over `timestamp.body`, with a 5-minute window. Checkout links must be `https://`. Insurance stays referral-only and switched off.
- **Errors:** generic outside; details only in the function logs.

## 4. Database (`sql/install.sql`, `upgrade_v5_2.sql`)
- Row-level security is **on for every table** (a test fails if any table lacks it).
- **108 SECURITY DEFINER functions:** all now have a fixed `search_path` ending in `pg_temp` (tested).
- **Not signed in:** only `mg_feedback_submit` and 7 read-only helpers used inside RLS policies remain callable (tested against an allow-list).
- **Immutability:** the audit log, document history, delivery history, approvals, earnings and the ledger reject UPDATE and DELETE (and TRUNCATE where it applies), even by the database owner (tested). The NDPA erasure path is the only exception: a transaction-local flag that only the privacy executor sets.
- Maker-checker, role separation and insurance-off are unchanged and re-tested (164 checks on each of 4 install and upgrade paths).

## 5. Real data and live services
**Done here:**
- **Phone data, the real history:** customers' records live on their phones, so the upgrade that matters is old app → new app on the same phone. The new SIMLAB suite `simlab/ui/upgrade_data.py`:
  - runs the **real code of v3.0, v3.9, v4.4 and v5.1**;
  - fills each with a realistic 2-year history: 661 records, 19 photos and paper copies, Yoruba and Pidgin characters, quotes and `<b>` in names, 1,500-character notes, drivers, settings, and a PIN-locked profile from v3.9 on;
  - opens v5.2 on the same storage and checks that every record, field and file is intact, with no duplicates or errors.
- **Database upgrades:** all four paths are tested, but on the test suite's own data. There is **no production MyGarage database yet**: the project was never created because of the Supabase plan limit. So there is no historical server data to migrate today.

**Not possible from here (needs real accounts and keys):**
- **Live Paystack, WhatsApp Cloud API and partner calls.** SIMLAB mocks them.
- `simlab/staging/smoke.py` (new) checks a **staging** deployment from the outside with only the anon key and a normal test user:
  - anonymous access denied;
  - privileged functions closed;
  - cron and webhook signatures enforced;
  - errors clean;
  - insurance off;
  - Paystack **test-mode** checkout plus idempotency.

**Staging checklist before production:**
1. Create a separate staging Supabase project and run `install.sql`.
2. Deploy the functions with Paystack **test** keys and the WhatsApp **test phone number** (Meta gives one free, for up to 5 recipients).
3. Run `python3 simlab/staging/smoke.py`.
4. Make one Paystack test-card payment, one test refund (approved by a second staff member) and one settlement import, then compare with the Paystack test dashboard.
5. Send each WhatsApp template and receive a reply, a "STOP" and a delivery status.
6. When a partner agreement exists, run their sandbox with the timestamped signature.
7. On two real phones (Android and iPhone), install, back up, restore, invite a driver, go offline for 24 h and revoke the driver.

## 6. SIMLAB logs
- `REPORT.md`, `database.txt`, `edge.txt`, `e2e.txt`, `concurrency.txt`, `regression-*.txt` and `ui-*.txt` contain **no skipped checks, no warnings and no errors**. The only "skip" text is in test names, for example "rider cannot skip Picked up".
- **Caveats** (what the green results do not prove):
  - **Database:** PostgreSQL 16 with a *Supabase stand-in* for `auth` and `storage`, not real Supabase. Tests switch roles (`anon` and `authenticated` are real non-superuser roles, so RLS applies). Migration output is discarded, but `ON_ERROR_STOP` fails the run on any error, and only messages below WARNING are hidden.
  - **Edge functions:** run against a fake database and a mocked `fetch`. The end-to-end suite runs them on Deno against the real test database through a local gateway that imitates Supabase.
  - **Lighthouse:** uses a local server with gzip that imitates GitHub Pages, not the live site.
  - **Accessibility:** automated (axe-core). It does not replace testing with TalkBack and VoiceOver.
- `run_sql.sh` had out-of-date header comments (paths A–C, "v4.1"). They are corrected.
