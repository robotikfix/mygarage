# Robotik MyGarage v5.3.1 — final beta preparation: status

| # | Correction | Status |
|---|---|---|
| 1 | Vehicle Care Score (renamed) | Implemented, tested |
| 2 | Safety scoring with no inspection | Implemented, tested |
| 3 | No full points for missing mandatory expiry | Implemented, tested |
| 4 | Critical defect warnings | Implemented, tested |
| 5 | Suggested expiry must be confirmed | Implemented, tested |
| 6 | Trusted headers and rate limit on staging | Script ready; **not run: no staging project** |
| 7 | Staff MFA | Implemented (migration 23 and `admin.html`), tested in SIMLAB |
| 8 | Outdated version references in docs | Corrected |
| 9 | Versions 5.3.1 | Done |
| 10 | All SIMLAB tests repeated | Done: `simlab/results/REPORT.md` |
| 11 | Staging and physical Android/iPhone tests | **Not done**: needs a staging project and testers with phones |

Details: `docs/RELEASE_v5.3.1.md`.

---

## v5.3 — user-experience review: status

| # | Area | Status | Where |
|---|---|---|---|
| 1 | Onboarding and first run | Implemented | `renderWelcome`, `setupSheet`, `setupCardHTML` |
| 2 | Dates dd/mm/yyyy | Implemented (app, staff and provider pages) | `datefield.js` |
| 3 | Data entry, validation, document view/replace | Implemented | `openForm`, `formChecks`, `fileFieldHTML`, `openAttachment` |
| 4 | Empty states and discovery | Implemented | `discoverHTML`, setup card |
| 5 | Mobile primary action and navigation | Implemented, one-hand reach to confirm on real phones | `render` (FAB), `index.html` |
| 6 | Backup prominence and explanation | Implemented | `backupNow`, `backupInfo`, `backupRisk` |
| 7 | Polish: banners, health score, search | Implemented | `installBanner`, `netBanner`, `vHealthParts` |
| 8 | Accessibility and offline messaging | Implemented, TalkBack and VoiceOver to confirm | `sheet`, `datefield.js`, `#net` |
| 9 | Trust: Robotik Fix value and privacy | Implemented, privacy text for DPO review | `fixAsk`, `privacy.html` |

Details: `docs/UX_v5.3.md`. Tests: `simlab/ui/ux53.py` and `simlab/results/REPORT.md`.

---

## v5.2.1 — security and beta release: status

| # | Correction | Status | Where |
|---|---|---|---|
| 1 | Version 5.2.1 everywhere (app, service worker, caches, asset versions) | Implemented | `app.js`, `sw.js`, `*.html` |
| 2 | Mandatory PIN before sensitive documents are kept | Implemented | `app.js` (`requirePin`, `renderSecure`), `services.js`, `cloud.js` |
| 3 | Secure migration of unprotected profiles, no data loss | Implemented | `security.js` (`setPin`, `resumePin`) |
| 4 | No stored unprotected refresh tokens or keys | Implemented | `app.js` (`setSession`, `save`) |
| 5 | Auto-lock and wrong-PIN throttling | Implemented | `app.js`, `services.js` |
| 6 | Server-side atomic anonymous feedback limit | Implemented | `sql/22_beta_security.sql` |
| 7 | Offline screenshots kept encrypted until sent | Implemented | `app.js` (`fbFlush`), `mg_feedback_attach` |
| 8 | Explicit consent for contact details | Implemented | `app.js`, `sql/22` |
| 9 | Partner webhook deduplication and valid transitions | Implemented | `sql/22`, `supabase/functions/_shared` |
| 10 | VPS HTTP security headers | Prepared — goes live with the VPS | `deploy/vps/` |
| 11 | Standalone migration 21 documented | Done | `sql/migration_21_standalone.sql`, `docs/MIGRATION_21.md` |
| 12 | Direct v5.2 → v5.2.1 upgrade tests incl. installed PWA | Done | `simlab/ui/pwa_upgrade.py`, DB paths E and F |
| 13 | All SIMLAB tests + new security tests | Done | `simlab/results/REPORT.md` |
| 14 | Staging deployment and two-user isolation | Prepared — needs a staging project | `docs/STAGING.md`, `simlab/staging/smoke.py` |

External dependencies and what remains to prove on staging: `docs/SECURITY_ASSESSMENT_v5.2.1.md` § 5 and `docs/BETA_ACCEPTANCE.md`.

---

## Earlier: Robotik MyGarage v5.2 — UI/UX transformation: status of the 20 requirements

v5.2 is built on v4.1, v5.0 and v5.1. No v4.1 database table, security control, API integration, payment rule or customer record was changed. The only database change is one added migration (20, beta feedback). **Insurance sales stay OFF. Car hire, leasing and hotels remain suspended.**

| # | Requirement | Status | Where | Notes / external dependency |
|---|---|---|---|---|
| 1 | Comprehensive UI/UX redesign | Implemented | `index.html` (design system), `app.js`, `services.js`, `web/web.css` | Restrained look (default design) plus the Colour look in a 50/50 beta test, at the owner's request |
| 2 | Vehicle-centric dashboard | Implemented | `renderHome` | Vehicle card with photo, health score and status; documents and spending cards; up to 3 attention items; 4 quick actions |
| 3 | Five navigation sections | Implemented | `TABS` | Home, Vehicles, Wallet, Services, More. Bottom bar on phones, side rail at 900 px and wider. |
| 4 | Modules reorganised, nothing removed | Implemented | `SVC_GROUPS`, `renderWallet`, `renderAccount` | Services in 6 groups, papers in Wallet, account items in More. The navigation test checks that every one of the 31 services is still reachable. |
| 5 | Restrained design system | Implemented | `docs/DESIGN.md` | Reviewer's palette, contrast-corrected (teal text `#0F766E`) |
| 6 | Consistent icons, type, spacing, buttons, cards | Implemented | `G3` icons, Inter, tokens | Emoji removed from tabs, lists, reminders and search |
| 7 | Prioritise condition, maintenance, expiry, essential actions | Implemented | Home, Wallet | Health score, expiry tags, overdue first |
| 8 | Compact notification centre, less scrolling | Implemented | `popupReminders(true)` | Grouped and compact. The automatic pop-up appears only for overdue items. Home is about 1.4 phone screens (v4.4 was 3.5). |
| 9 | Vehicle selection, registration, onboarding, login, account | Implemented | `vehicleSwitcher`, `renderWelcome`, `renderLock`, cloud sign-in, `renderAccount` | |
| 10 | Forms, reports, charts, wallets, booking interfaces | Implemented | shared form, chip and chart styles | Charts use the palette; forms have 46 px fields and focus rings |
| 11 | Portal, provider and admin dashboards in the same language | Implemented | `web/web.css`, `web/*.js` | Light and dark follow the device setting; tables scroll inside their cards |
| 12 | Global search: vehicles, records, documents, services | Implemented | `search.js` | Plus actions: open Wallet, Switch vehicle, Send feedback |
| 13 | Responsive: Android, iPhone, tablets, laptops, desktops | Implemented | CSS breakpoints | Tested at 8 sizes from 320 to 1440 px |
| 14 | Light and dark modes | Implemented | Settings → Dark mode | In both looks |
| 15 | WCAG 2.2 AA | Implemented (automated) | `simlab/ui/a11y.py` | 96 of 96 screens pass the axe-core WCAG 2.0/2.1/2.2 A/AA rules. A manual check with TalkBack and VoiceOver by a screen-reader user is still recommended. |
| 16 | Speed, rendering, images, JavaScript | Implemented | `simlab/ui/perf.py` | Lighthouse 100/100/100 on Home; logo reduced from 161 KB to 44 KB; first open is 243 KB |
| 17 | Beta Feedback and Bug Reporting module | Implemented | `feedbackForm`, `sql/20_beta_feedback.sql`, control centre → Beta feedback | Works for testers who are not signed in; offline queue; WhatsApp fallback; triage for staff with the support role; audited |
| 18 | Preserve v4.1 schemas, security, APIs, payment rules, records | Implemented | — | All v4.1 suites re-run unchanged (database, concurrency, edge functions, end-to-end) |
| 19 | Live insurance sales disabled | Implemented | `mg_settings.insurance_sales` | Unchanged since v4.1 |
| 20 | SIMLAB regression plus new UI/UX tests | Implemented | `simlab/run_all.sh` → `simlab/results/REPORT.md` | New suites: accessibility, responsive, navigation, performance, looks |

**Security review (15 Dec 2026):** 18 items: secrets clean, 13 fixed in code (`sql/21_security_hardening.sql`, edge-function and app changes), 3 accepted trade-offs, 1 needing your decision (PIN for offline papers). See `docs/SECURITY_REVIEW_v5.2.md`.

**Still to do by people:**
- test on real low-end Android phones and iPhones;
- a screen-reader walkthrough;
- legal review of the updated privacy notice;
- run `upgrade_v5_2.sql` on the live MyGarage project. That project is not created yet: it needs a Supabase plan with room for a third project.

---

## Earlier: Robotik MyGarage v4.1 — implemented features, external dependencies and placeholders

v4.1 is built on v4.0, which stays as the cumulative baseline. All 30 tiles, the 3D interface, offline OCR, the cloud, the public portal, the provider and admin dashboards, WhatsApp and document delivery are kept. **Car hire, leasing and hotels remain suspended. Insurance sales are OFF.**

How to read the table:
- **Implemented** means the code is written and passes SIMLAB:
  - PostgreSQL 16 with the real migrations (142 checks on each of 3 install paths)
  - 8 concurrency scenarios
  - 22 edge-function tests
  - 74 end-to-end browser checks
  - the 6 v3.9 regression suites
- **External dependency** means the feature is implemented, but it works live only after an account, approval or agreement with someone outside Robotik Fix.
- **Placeholder** means the feature is not built in v4.1.

| # | Instruction | Implemented (tested) | External dependency | Placeholder / not in v4.1 |
|---|---|---|---|---|
| 1 | Insurance regulatory controls | The database refuses to quote or take payment for insurance items, renewals or insurance-agent providers. A master switch stays OFF until an admin enters a **regulatory clearance reference** and a second admin approves. A partner registry records NAICOM licence and expiry, and each partner needs approval. The customer is referred to the **insurer's own checkout**, so the premium never passes through Robotik Fix. Signed partner callbacks record the policy number. | **NAICOM clearance** (or counsel's written opinion). Agreements with licensed insurers or insurtech platforms. | Commission on insurance referrals (only after counsel confirms it is permitted). |
| 2 | Cloud backup integrity | Every backup is a new **version** (last 10 kept, older files purged). The server detects a **conflict** when two phones back up from the same version; the phone joins the other phone's records and commits on top, so nothing is overwritten. A one-time **recovery code** wraps the key separately, so a forgotten password can be reset without Robotik Fix. You can change the password, roll back to any version, and **restore atomically**: everything is downloaded, hash-checked and decrypted first, and nothing changes if any part fails. | — | Field-level merge of the *same* record edited on two phones (this phone's copy wins; both are kept in version history). |
| 3 | Offline document security | Grant v2: ECDSA P-256 signature, **key id** (rotation), audience, subject and **device binding**, not-before, hard 48-hour maximum. Each grant is registered on the server and revoked when access ends. The phone checks for revocation at each check-in. Papers are stored **encrypted** with a per-device key that is released only with a valid grant. On expiry, revocation or clock rollback the papers lock and are **wiped**, and each paper's SHA-256 is checked before it opens. | — | Hardware-backed key storage (not available to web apps). |
| 4 | Payment security | **Idempotency keys** (a second tap or retry returns the same checkout, with no second Paystack transaction). The order is row-locked, so one open checkout is reused across tabs. A database **unique rule allows one successful payment per order**. If two checkouts are both paid, the second is marked duplicate and **refunded automatically**. Webhooks are processed exactly once (10 simultaneous deliveries tested). | Paystack account and live keys | — |
| 5 | Role-based access and maker-checker | Six roles (admin, operations, finance, verification, support, privacy). Approvals queue: the maker can never approve; the checker needs the role; a decided approval can't be changed; a double approval runs once. It covers refunds, cash receipts, payouts, provider status, provider bank accounts, commission rates, staff roles, insurance partners, the insurance switch and account erasure. The admin pages show only the tabs for your roles. | — | Single sign-on and 2-factor login for staff (needs the Supabase MFA setting). |
| 6 | Marketplace commercial engine | Commission by category (default 10% of the pre-VAT price; changes need approval). Provider earnings ledger (immutable), reversed proportionally on refunds. Holding period. Earnings are frozen while a complaint is open. Approved payout accounts (bank-change fraud control), payouts with maker-checker, "mark paid" with bank reference. A financial-controls view (5 checks) and provider statements. | Bank transfers are made by Robotik Fix's bank (manual) | Automatic payouts (Paystack Transfers / split settlement). VAT and WHT filing. |
| 7 | Provider regulatory verification | Licence requirements per category: NAICOM (insurance agents), FRSC DSSP (driving schools), state MVAA accreditation (papers agents), towing permits, plus recommended trade certificates. Providers upload licences, staff verify them, and verification is blocked until required licences are valid. Expired licences hide the provider automatically (daily job) and notify them. | Confirm the licence list per category with counsel | Live checks against regulator registers (no public APIs). |
| 8 | Customer protection | Ratings and reviews only from **completed** bookings (one per booking, 60-day window), provider public reply, support moderation, rating on the portal. Complaints with a 7-day answer deadline, three-way messages (customer, provider, support), escalation to dispute, and a support decision. Refund outcomes go through finance approval. Earnings are held during disputes. | — | External arbitration. |
| 9 | PWA and caching | Three separate strategies. **App:** versioned cache-first. **Public** (portal, privacy): network-first, own cache. **Private** (admin, provider): network-only, `no-store`, never cached, own offline message. Old private entries are purged on update. | — | — |
| 10 | Data protection (NDPA 2023) | Privacy notice. Consent log (WhatsApp, backup), append-only. Data-subject requests with a 30-day deadline. **Instant data export** (server plus phone). Erasure through maker-checker: personal data removed, financial records kept but anonymised, files and login removed by the privacy worker. Retention schedule applied daily. Security incident register with a **72-hour NDPC deadline**; a breach can't be closed until the notification is recorded. | DPO / counsel review of the notice and retention periods. NDPC registration and audit filing. | Cookie banner (the apps set no tracking cookies). |
| 11 | External provider integration | Adapter framework for MyCover.ai, Curacel, AutoReg and vehicle inspection. Each is off until `<ID>_ENABLED` is set; base URL, key, endpoint paths and webhook secret come from settings. Insurer-hosted checkout, plate verification, inspection booking and HMAC-signed partner callbacks are all tested against a simulated partner. Official links are the fallback (askniid.org, verify.autoreg.ng). | **Signed partnerships and API documentation/keys** from each partner, plus insurance clearance (item 1) | Exact field mapping for each partner (set at onboarding from their docs). |
| 12 | Production SIMLAB | `simlab/run_all.sh` runs all five suites and writes `simlab/results/REPORT.md`. Includes concurrency, duplicate payments, backup recovery (conflict, recovery code, corrupted file, rollback) and security (RBAC, maker-checker, forged webhooks, token tampering, device binding, clock rollback, caching). | — | Load testing at scale; penetration test by an independent firm (recommended before launch). |

## Not yet tested
- Real Android and iPhone devices on mobile data.
- A live Supabase project. SIMLAB uses PostgreSQL 16 with a stand-in for Supabase Auth, Storage and the REST layer; RLS, triggers and every SQL function are the real ones.
- Live Paystack, Meta and partner servers. They are simulated from their published formats.

The supabase-js admin calls in `_shared/supa.ts` (Storage delete, Auth soft-delete) are not exercised by SIMLAB. Check them once on the live project: request an account erasure for a test user and confirm their files and login are removed.
