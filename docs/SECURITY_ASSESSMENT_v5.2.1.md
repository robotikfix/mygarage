# Robotik MyGarage v5.2.1 — security assessment

**Scope:**
- The 14 mandatory corrections of the V5.2.1 Security and Beta Release brief.
- A re-check of the open items from `docs/SECURITY_REVIEW_v5.2.md`, which remains the full v5.2 review.

**Baseline:** Robotik-MyGarage-v5.2-security (commit 7fe10e4).

**Restrictions kept:**
- No new major functionality and no interface redesign.
- All 31 service modules, both looks (Calm and Colour, 50/50) and the database architecture preserved.
- No live insurance sales, and no live commercial payments until staging verification.
- Car hire, leasing and hotels still suspended.

## 1. How each item was verified
Every item below is marked with one of three labels:
- **Tested (SIMLAB):** independently tested here, on PostgreSQL 16, Deno and headless Chromium, with automated checks that fail if the behaviour is missing.
- **Simulated:** tested against a stand-in for an outside service (Supabase auth/storage stub, mocked Paystack, Meta or partners). The logic is real; the outside service is not.
- **External:** depends on a real account, server or phone. Not provable here; listed in `docs/BETA_ACCEPTANCE.md` for staging.

## 2. The 14 corrections
| # | Correction | What was done | Evidence | Verification |
|---|---|---|---|---|
| 1 | Versions to 5.2.1 | `VERSION`, `sw.js` (`V = '5.2.1'` → caches `mygarage-v5.2.1`, `mygarage-public-v5.2.1`), `?v=5.2.1` on every page's assets | `pwa_upgrade.py`, `upgrade_data.py` | Tested |
| 2 | Mandatory PIN before keeping sensitive documents | Any paper copy, photo, driver offline papers, cloud restore, backup key, driver invite or join asks for a PIN first. Refusing keeps no copy. The PIN cannot be removed while papers are kept | `pinsec.py` (4 checks), `e2e.py`, `sec.py` | Tested |
| 3 | Secure migration of unprotected profiles | A phone holding papers without a PIN opens on **Secure your papers**. Re-encryption is crash-safe: records are staged under the new key, files re-sealed, then committed, and an interrupted run resumes with the same PIN | `pinsec.py` (simulated power cut), `upgrade_data.py` (real v3.0, v3.9, v4.4, v5.1, v5.2 and v5.2+PIN code with 2-year histories), `e2e.py` | Tested |
| 4 | No persistent unprotected refresh tokens or keys | Without a PIN the refresh token is never written (not in localStorage, not in sessionStorage); the user signs in again each session. With a PIN it lives only inside the encrypted profile. Driver paper keys and the backup key need a PIN | `pinsec.py`, `e2e.py` | Tested |
| 5 | Auto-lock and failed-PIN throttling | Locks after 1, 2, 5 (default) or 15 idle minutes, or on return from the background. After 5 wrong PINs: 30 s, doubling to a 1-hour cap, kept in storage so reloading does not reset it; even the right PIN waits | `pinsec.py` | Tested |
| 6 | Server-controlled anonymous feedback rate limit, atomic | `mg_rate_hit` (single-statement upsert). Per network address hash: 10/h anonymous; 300/h all anonymous; 30/h per signed-in user. The address comes from proxy headers on the server; the user agent and client fields are ignored | DB suite (6 paths); `concurrency.py`: 40 parallel → exactly 10 accepted | Tested; real Supabase proxy headers **Simulated** |
| 7 | Offline screenshots kept securely until sent | Stored in the encrypted file store under the PIN, survives restart, attached to the same report with `mg_feedback_attach` (own folder, 14 days, rate-limited), deleted after upload | `pinsec.py`, DB suite | Tested; storage upload **Simulated** |
| 8 | Explicit consent for contact details | Unticked checkbox; contact is sent and stored only with `contact_consent = true`; 22 clears contact details stored before consent existed | `pinsec.py`, DB suite, `e2e.py` | Tested |
| 9 | Partner webhook deduplication and valid transitions | `event_id` required in the signed body; `mg_partner_events` claim with `on conflict do nothing`; `mg_referral_transition_ok` state machine; outcomes applied / duplicate / rejected_transition / unknown_referral, each audited | Deno edge tests (23), DB suite, `concurrency.py` (10 parallel → 1 applied) | Tested; partner systems **External** |
| 10 | VPS HTTP security headers with CSP frame-ancestors | `deploy/vps/security-headers.json` → `gen.py` → Caddy and nginx configs: CSP with `frame-ancestors 'none'`, HSTS, nosniff, XFO DENY, Referrer-Policy, Permissions-Policy, COOP, CORP, cache rules | `headers.py` (12 checks: served with these headers, framing from another origin refused) | Tested locally; the VPS itself is **External** |
| 11 | Standalone migration 21 documented | `sql/migration_21_standalone.sql` + `docs/MIGRATION_21.md` (check, run, verify, rollback) | DB path F | Tested |
| 12 | Direct v5.2 → v5.2.1 upgrade tests incl. installed PWA cache | Installed v5.2 service worker → **Update now** → v5.2.1; old caches removed; secure step; app shell offline. DB paths E and F | `pwa_upgrade.py` (8), DB suite | Tested (Chromium); iPhone Safari **External** |
| 13 | All SIMLAB tests + new security tests | Every earlier suite re-run; new suites `pinsec`, `pwa_upgrade`, `headers`; new DB blocks "22 isolation" and "22 v5.2.1 beta security"; 3 new concurrency scenarios | `simlab/results/REPORT.md` | Tested |
| 14 | Staging deployment and two-user isolation | `docs/STAGING.md`; `simlab/staging/smoke.py` section 5 (user B vs user A across 20 tables, 5 buckets, edits, deletes, screenshot attach); in SIMLAB the same isolation runs on every DB path | DB suite "22 isolation" | Logic **Tested**; the staging run itself is **External** |

## 3. Status of the v5.2 review findings
- **#13 Clickjacking:** the frame-buster remains on GitHub Pages; the real `frame-ancestors 'none'` header is ready for the VPS (item 10). **Fixed (pending VPS move).**
- **#15 Unencrypted records, refresh token and driver key without a PIN:** **Fixed** by items 2–5. Records that hold no papers may still be kept unencrypted when the owner chooses no PIN (vehicles, fuel, trips). They contain no documents, tokens or keys.
- **New in this release:** the isolation tests found that `mg_reviews.owner` was readable by other users and anonymous callers. **Fixed** in 22: public reads go only through `mg_public_reviews`, which has no owner column.
- **#16–18:** unchanged, still accepted (inline styles for OCR, Paystack has no signed timestamp but every charge is re-verified, `Origin` header is not access control).

## 4. Residual risks and decisions
| Risk | Level | Note |
|---|---|---|
| A forgotten PIN cannot be recovered on the phone | Product | By design (no back door). Recovery is the encrypted cloud backup with its password or recovery code. Tell testers before they set a PIN. |
| A 6-digit PIN can be brute-forced offline if someone copies the browser storage | Low | PBKDF2 with 310,000 rounds and the online wait make guessing slow on the phone. A copied profile can be attacked offline. Passphrases are accepted for anyone who wants more. |
| Network-address rate limits and carrier NAT | Low | Many Nigerian mobile users share addresses. 10 an hour per address for **anonymous** reports only; signed-in users have their own limit. Watch during the beta (acceptance C6). |
| Client address depends on proxy headers | Medium until staging | The function prefers `cf-connecting-ip`, which Supabase's Cloudflare front end sets and overwrites, then `x-forwarded-for`, then `x-real-ip`. If none is present, all such callers share one `unknown` bucket (fails closed, never open). Whether a forged header can get through on real Supabase can only be proven there: run `smoke.py` with `MG_RATE_TEST=1` (acceptance C5b). |
| Malicious code injected into the page could read data while the app is unlocked | Low | The CSP blocks inline and remote scripts. This is no worse than any web app; the PIN protects data at rest, not a compromised page. |
| Rolling back to v5.2 after phones ran v5.2.1 | Untested | Fix forward; try any rollback on a staging phone first. |

## 5. Independently tested vs simulated vs external
**Independently tested (SIMLAB, this release):**
- Database:
  - 186 checks on each of 6 install and upgrade paths;
  - RLS on every table;
  - privileged-function allow-list;
  - rate limits;
  - consent;
  - partner deduplication and transitions;
  - two-user isolation.
- Concurrency: 11 scenarios with real parallel sessions.
- Edge functions: 23 Deno tests.
- Browser:
  - end-to-end across 6 roles;
  - regression suites;
  - PIN security;
  - installed-PWA upgrade;
  - security headers;
  - accessibility, responsive, navigation and performance;
  - phone-data upgrades from 6 earlier releases.

**Simulated (real code, stand-in service):**
- Supabase Auth, Storage and API gateway (local stub and gateway);
- Paystack charge, verify, refund and settlement;
- WhatsApp Cloud API;
- partner insurance and inspection APIs;
- Lighthouse on a local server imitating GitHub Pages.

**External dependencies (prove on staging, `docs/BETA_ACCEPTANCE.md`):**
- a real Supabase staging project and its proxy headers;
- Paystack test mode;
- the WhatsApp test number;
- partner sandboxes (only after agreements);
- the VPS and its TLS;
- real Android and iPhone devices (PIN, auto-lock, Update now, offline);
- TalkBack and VoiceOver;
- the DPO review of `privacy.html`.

## Addendum: v5.3.1 staff MFA (migration 23)
| Item | What changed | Verification |
|---|---|---|
| Privileged staff MFA | Staff roles (`mg_is_staff`, `mg_has_role`, `mg_my_roles`) only count when the token's `aal` is `aal2`, i.e. after an authenticator-app code. The staff-table policy needs `aal2` too, so the older policies that look `mg_staff` up directly (01, 02, 05) are covered. `admin.html` sets up TOTP at the first sign-in, then asks for the code each time. | **Tested (SIMLAB):** DB checks on all 7 paths; end-to-end against a simulated Supabase Auth with real RFC 6238 codes. **External:** Supabase Auth MFA on the staging project, run with `smoke.py` and `MG_STAFF_EMAIL`. |
| Residual | TOTP only, no SMS (SIM-swap risk). Lost phone means an administrator deletes the factor in the dashboard after confirming identity. Riders and provider users are not privileged staff and are not required to use MFA. | Documented in DEPLOYMENT.md. |
