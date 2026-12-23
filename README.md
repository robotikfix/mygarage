# Robotik MyGarage v5.6.0

v5.6.0 adds **fuel snaps and partial fill-ups**:
- **Tank size:** filled in from year, make and model (48 common models, or Robotik AI), and confirmed by the owner once.
- **Three photos per fuel record:** odometer, fuel gauge and pump display. The numbers are read on the phone, or by Robotik AI only when the owner taps; the gauge is set with an E–F slider against the photo.
- **km per litre without a full tank:** worked out from gauge readings and marked "estimated"; full-to-full stays exact.

Read: [docs/RELEASE_v5.6.0.md](docs/RELEASE_v5.6.0.md).

---

## v5.5.1

v5.5.1 is the AI security, integration and beta-readiness release (no new features, nothing removed):
- **Robotik AI gateway v1.1** (`deploy/ai-gateway`): signed-in accounts only, per-account and per-address quotas, allowed models and size limits, Ollama never public, no content logging (`PRIVACY_AND_RETENTION.md`);
- **manuals** are now PIN-encrypted, kept per profile, and included in backup, export and erase. Old manuals are migrated;
- **consent** for records and for each photo before anything goes to the AI server; prompt-injection filtering of documents; a fixed **safety box** with "Book an inspection with Robotik Fix";
- **vehicle pictures** recognise multi-word model names; privacy notice updated for picture requests;
- **SIMLAB:** 4 new suites (vpics, ai, ai_security, aigateway), upgrades from v5.3.2, v5.4.0, v5.4.1 and v5.5.0, and real-model cases ready in `simlab/ai_cases`.

Read: [docs/RELEASE_v5.5.1.md](docs/RELEASE_v5.5.1.md) · [docs/AI_SECURITY_ASSESSMENT_v5.5.1.md](docs/AI_SECURITY_ASSESSMENT_v5.5.1.md) · [docs/STAGING_ACCEPTANCE_REPORT.md](docs/STAGING_ACCEPTANCE_REPORT.md) (staging and phones still to do) · [simlab/results/REPORT.md](simlab/results/REPORT.md).

---

## v5.5.0

v5.5.0 adds **automatic vehicle pictures**. A vehicle with no photo of its own gets a small picture made from its year, make, model and colour, on Home, in the vehicle list, on the vehicle page and live in the vehicle form:
- **built-in drawing**: the right body shape (saloon, hatchback, SUV, pickup, van/bus or coupe, worked out from the model, or chosen under More details → Picture shape), painted in the colour typed (including "ash", "wine", "champagne"…). Works offline and nothing is uploaded;
- **real studio picture (optional)**: put an IMAGIN.studio customer key in `config.js` (`imaginKey`). The app then shows the studio render of that make, model, year and colour, falling back to the drawing when offline or when the studio has no picture;
- the owner's own photo always comes first. Colour now sits next to make, model and year in the form. Test: `python3 simlab/regression/vpics.py`.

---

## v5.4.1

v5.4.1 makes Robotik AI ready for the Robotik AI server: set `aiServer` in config.js (and the security policy) and every phone can use it. Until then it uses built-in answers or Ollama on the same computer.

v5.4.0 adds **Robotik AI** (Services → Robotik AI, also on Home). Nothing is removed and the database is unchanged:
- **built-in answers** from the phone's own records: what is due, papers, maintenance, spending, fuel economy, safety, accidents, and any dashboard warning light (English and Pidgin). Works offline and nothing leaves the phone;
- **local AI (optional)**: Ollama on the same computer (`http://localhost:11434` only, added to the app's security policy). The owner ticks consent each session;
- **photo check** (warning lights, tyres, leaks, damage) on a local vision model;
- **manuals**: owner's manuals (text PDFs or .txt) kept on the device, with answers that cite the page;
- **accident report / insurance claim letter** drafted from an Accidents & Incidents report. It is a built-in template, or written up by the local AI. It is always a draft that the owner sends themselves;
- **read aloud** with the phone's own voice.

Models: phi4-mini (MIT), qwen2.5vl:7b and nomic-embed-text (Apache 2.0). PDF reading: Mozilla pdf.js (Apache 2.0), in `pdfjs/`. Ideas adapted from the open-source awesome-llm-apps collection. Test: `python3 simlab/regression/ai.py`.

---

## v5.3.2

v5.3.2 adds an anonymous **QR scan counter**:
- `?src=<code>` on the app address is counted per code and day (opens and first-time phones);
- nothing about the person or the phone is stored;
- staff see the counts in the control centre (migration 24).

Everything else is as in v5.3.1, described below.

## v5.3.1 — final beta preparation

v5.3.1 builds on v5.3 and adds:
- the **Vehicle Care Score** (renamed and corrected: no free safety points without a driver's check; no full points for papers missing a required expiry date);
- red **Do not drive until fixed** warnings for critical defects;
- confirmation of suggested expiry dates;
- **MFA for Robotik Fix staff**, enforced by the database (migration 23).

The database design is unchanged apart from migration 23. Read these first:
- [docs/RELEASE_v5.3.1.md](docs/RELEASE_v5.3.1.md): status of the 11 corrections;
- [docs/STAGING_ACCEPTANCE_REPORT.md](docs/STAGING_ACCEPTANCE_REPORT.md): **staging and physical-device tests are still to be done**.

---

## v5.3 — user-experience release

v5.3 answers the user-experience review (all 9 areas) on top of the v5.2.1 security and beta release. Nothing was removed and the database is unchanged. Main changes:
- **dates in dd/mm/yyyy on every phone**, with MyGarage's own calendar;
- **guided first five minutes**: three setup steps, then a checklist for the 4 papers, the last service and a backup;
- **inline checks** (plate, odometer, dates, fuel price) and **document View / Replace / Remove**;
- a **health score that is earned**: papers, service, safety and mileage;
- **Back up now** on Home, at the top of More and Settings, and in reminders, with "What is stored where";
- the same **+** button on every main section; one banner at a time; an offline notice; accessible dialogs; clearer Robotik Fix and privacy text.

See [docs/UX_v5.3.md](docs/UX_v5.3.md) for what changed and how each item was tested.

---

## v5.2.1 — security and beta release

A free app for owners of 1–10 vehicles, by Robotik Fix Automobile Services Ltd., 142 Lekki-Epe Expressway, Ikate, Lekki, Lagos · 0803 251 6258.
Live at https://robotikfix.github.io/mygarage/

v5.2.1 changes no screens and removes nothing. All 31 service modules, both looks (Calm and Colour, 50/50) and the database design are kept. It adds:
- a **mandatory PIN** before paper copies, photos, driver papers, backup keys or restored data are kept on the phone, with a crash-safe **Secure your papers** step for existing phones;
- no stored refresh token without a PIN; auto-lock (1–15 min) and a growing wait after wrong PINs;
- server-side, atomic rate limits for beta reports, consent before contact details are sent, and encrypted offline screenshots;
- partner-callback deduplication and allowed status changes;
- VPS security headers (CSP `frame-ancestors 'none'`) generated from one file;
- migration 22, a standalone migration 21, and two new upgrade scripts.

Insurance sales stay off. No live payments until staging is signed off. Car hire, leasing and hotels stay suspended.

| Document | For |
|---|---|
| [docs/SECURITY_ASSESSMENT_v5.2.1.md](docs/SECURITY_ASSESSMENT_v5.2.1.md) | The 14 corrections, evidence, residual risks; tested vs simulated vs external |
| [docs/STAGING.md](docs/STAGING.md) | Staging deployment and the two-user isolation test |
| [docs/BETA_ACCEPTANCE.md](docs/BETA_ACCEPTANCE.md) | Private beta acceptance checklist |
| [docs/MIGRATION_21.md](docs/MIGRATION_21.md) | Standalone migration 21 for databases from the first v5.2 package |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Production deployment, upgrade scripts, VPS headers |
| [docs/BETA.md](docs/BETA.md) | Running the private beta |
| [simlab/results/REPORT.md](simlab/results/REPORT.md) | Test results — rerun with `bash simlab/run_all.sh` |

---

## Earlier: v4.1 — corrective release

A free app for owners of 1–10 vehicles, by Robotik Fix Automobile Services Ltd., 142 Lekki-Epe Expressway, Ikate, Lekki, Lagos · 0803 251 6258.
Live at https://robotikfix.github.io/mygarage/

v4.1 builds on v4.0, which stays the permanent baseline; nothing was rebuilt. All 30 service tiles, the 3D interface, offline OCR, the cloud, the portal, the dashboards, WhatsApp and delivery are kept.

v4.1 adds:
- insurance regulatory controls (sales **off** until clearance; premiums never collected)
- versioned backups with conflict merge, recovery code and atomic restore
- hardened offline papers
- payment idempotency and duplicate refunds
- roles with two-person approvals
- commissions, earnings and payouts
- provider licences
- reviews, complaints and disputes
- separated caching
- NDPA data-protection controls
- partner adapters

The Cloud tile gains **Complaints** and **Privacy** tabs.

- **What's implemented, what needs outside partners, what is not built:** [docs/STATUS.md](docs/STATUS.md)
- **How to deploy:** [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- **Test results:** [simlab/results/REPORT.md](simlab/results/REPORT.md). Run them again with `bash simlab/run_all.sh`.


## v5.2 security review

See `docs/SECURITY_REVIEW_v5.2.md`. It added migration 21 (database hardening), hardened the edge functions and the sign-out wipe, and two new test tools: `simlab/ui/upgrade_data.py` (real v3.0–v5.1 phone data → v5.2) and `simlab/staging/smoke.py` (outside-in checks of a staging deployment with real services).

## v5.2 — UI/UX transformation (private beta)

- **Five sections:** Home · Vehicles · Wallet · Services · More (side rail on tablets and desktops).
- **Vehicle-first Home** (after the reviewer's reference):
  - vehicle card with photo, health score and status;
  - "Switch vehicle";
  - documents and spending cards;
  - up to 3 items that need attention;
  - quick actions: Log fuel, Expense, Book service, Scan.
- **Wallet:** every paper per vehicle (valid, expiring or expired) plus checkpoint wallet, renewals, compliance, driver documents, glovebox and scanning.
- **Restrained design system:** navy `#142C45` and teal, contrast-corrected for WCAG 2.2 AA; Inter; outline icons. The Colour look stays as the 50/50 beta alternative. Light and dark modes.
- **Notification centre**, redesigned onboarding, login and account pages, and the same design language on the portal, provider and control-centre pages.
- **Beta Feedback & Bug Reporting:** in the app, plus `sql/20_beta_feedback.sql` and triage in the control centre.
- **SIMLAB adds accessibility, responsive, navigation and performance suites.** See `docs/DESIGN.md`, `docs/BETA.md`, `docs/STATUS.md` and `simlab/results/REPORT.md`.

## v5.1 — Colour look and beta test

- Two looks on the same short v5 layout: **Colour** (Robotik colours: each service group has its own colour, bright vehicle card, colourful header and reminder cards) and **Calm** (navy and grey).
- Beta test: each phone is given one look at random (50/50) the first time it opens v5.1; anyone can switch in Account → Settings → Look.
- SIMLAB adds a "looks" suite; Lighthouse 100/100/100 on Home in both looks.

## v5.0 — redesign

- Calm, flat look: one accent colour (Robotik orange) for actions, navy for brand, Inter typeface, line icons; no 3D, gradients or heavy shadows; dark mode kept.
- Home is vehicle-first: a card per vehicle (health score, next service, insurance, fuel economy), one "needs attention" line, four quick actions, three recent records.
- Four tabs: Home · Vehicles · Services · Account. Services are grouped into six: Maintenance, Papers & insurance, Fuel & costs, Vehicles & drivers, Emergency, Robotik Fix & parts. Every earlier service is still there.
- Reminders live behind the bell; the automatic daily pop-up now appears only for overdue items.
- All data, security, cloud, offline and payment features are unchanged. SIMLAB: all suites pass; Lighthouse 100/100/100 on Home.

## Files
| File | Purpose |
| --- | --- |
| `index.html`, `app.js`, `services.js`, `security.js` | The MyGarage app (v3.9 code, plus session refresh in `app.js`) |
| `cloud.js` | Cloud layer: versioned encrypted backup (recovery code, conflict merge, atomic restore), secure driver invites, owner↔driver sync, device-bound offline papers, Document Registry, delivery, bookings, idempotent Paystack, licensed-insurer referral, reviews, complaints, privacy centre |
| `portal.html`, `provider.html`, `admin.html`, `privacy.html`, `web/` | Public portal (ratings) · provider dashboard (licences, earnings, reviews) · role-based control centre with approvals · privacy notice |
| `config.js` | Cloud settings: `url`, publishable `key`, `connectUrl`, `offlinePublicJwk`, `email`, `whatsappNumber` |
| `sw.js` | Offline support with controlled updates |
| `ocr/` | On-phone text reader for SmartScan (Tesseract.js 5.1.1, Apache-2.0) |
| `sql/01–05` | v3.9 database |
| `sql/06–14` | v4.0: platform core, backup, invites, registry, sync, WhatsApp, delivery, providers, commerce |
| `sql/15–19` | v4.1: roles and approvals · payments and marketplace · backup versions and offline grants · licences, insurance, reviews, complaints · data protection |
| `sql/install.sql` | New project: 01–19 |
| `sql/upgrade_v4.sql` | Existing v3.9 project: 06–19 |
| `sql/upgrade_v4_1.sql` | Existing v4.0 project: 15–19 |
| `sql/90_schedules.example.sql` | Scheduled jobs (WhatsApp sending, reminders, reconciliation) |
| `supabase/functions/` | `robotik-connect`, `pay-init`, `paystack-webhook`, `refund`, `reconcile`, `wa-send`, `wa-webhook`, `notify-cron`, `offline-auth`, `privacy-worker`, `insurance-checkout`, `partner-webhook`, `partner-verify`. Logic lives in `_shared/` |
| `simlab/` | Automated tests: database (3 install paths), concurrency, edge functions, end-to-end, v3.9 regression |
| `connect/` | Robotik Connect API specification |

## Deploy the app
Upload everything to the GitHub Pages repository (robotikfix/mygarage). Phones that already have the app show **"A new version of MyGarage is ready → Update now"**. Until `config.js` has a cloud `url`, the app keeps working fully offline as in v3.9.

## Security model (audit findings 01–10, v3.9 — still in force)
| # | Finding | What v3.9 does | Still needs the cloud |
| --- | --- | --- | --- |
| 01 | Shared storage | Each profile has its own storage key and attachment database. An optional 6–12 digit PIN **encrypts** that profile's records and files (AES-GCM, key from PBKDF2-SHA256 with 310,000 rounds). Wrong-PIN back-off, auto-lock after 5 minutes in the background. Cloud sign-out clears the cached workshop inbox; a profile is bound to one cloud account. | — |
| 02 | Unsigned driver links | Per-driver secret. Invites expire after 72 h and are single-use on each phone. Driver updates and owner receipts are HMAC-SHA256 signed, checked against replay, and accepted only for the vehicle assigned to that driver. **Revoke** rotates the key, so old links and wallets stop working. | Proving *who sent an invite* needs a server identity (Fleet Cloud). Expiry is enforced by the app. |
| 03 | Wallet regression | Owner sends an encrypted wallet file (24 or 48 h, versioned). Only the linked driver's phone can open it. Older versions are refused, and revocation stops new wallets. | Instant remote wipe of a wallet already opened needs a server; today it lapses at expiry. |
| 04 | Incomplete backups | **Full backup** = one encrypted `.mgbak` file with records **and** photos, receipts and PDFs (password-protected). Restore puts every file back. The app reminds you after 30 days without one. | Automatic cloud sync needs the private storage bucket in `04_partners_storage.sql` switched on. |
| 05 | Incomplete erase | **Erase this profile** removes its storage, attachment database, wallet and session. **Erase everything** also removes old v2 data, every MyGarage database, cached app files and the service worker. | — |
| 06 | Renewal integrity | Customers can no longer mark Paid, Ready or Delivered. Their notes are labelled as notes; confirmed status only comes from Robotik Fix through Connect. The database enforces the order Requested → Quoted (amount required) → Paid (payment reference required) → In progress → Ready → Delivered. Owners can only cancel while Requested or Quoted, with no amount. Tested on PostgreSQL 16. | Verified online payment (Paystack/Flutterwave webhook) before Paid. |
| 07 | HTML injection | Everything imported (backups, v2 data, driver updates, invites, cloud restore) and everything loaded is schema-cleaned: ids must match `[A-Za-z0-9_-]{1,64}` or are dropped, text is length-capped and dates/types are checked. A Content Security Policy blocks inline and foreign scripts. | — |
| 08 | Delivery confirmation | Driver records go pending → awaiting owner's receipt → received. The owner's app offers a signed receipt after importing, and the driver can resend anything not yet confirmed. | — |
| 09 | Service worker | Only successful same-origin responses are cached. Only page loads fall back to the cached app; other files fail cleanly. New versions wait for **Update now**. | — |
| 10 | Docs and migration | This README, the consolidated SQL package, and idempotent legacy import (re-running it doesn't duplicate records). v3.0–3.8 data moves automatically into profile "My garage" on first open. | — |

**Important:** if a PIN is forgotten, the profile can only be erased. Make a full backup first.

## Database
See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). In short: use a **separate** MyGarage Supabase project. Run `sql/install.sql` on a new project, `sql/upgrade_v4.sql` on a v3.9 project, or `sql/upgrade_v4_1.sql` on a v4.0 project. Never put the service-role key in `config.js`.

## Third-party icons
Dashboard warning-light icons: [Material Design Icons](https://pictogrammers.com/library/mdi/) by Pictogrammers, Apache License 2.0 (`icons/LICENSE-MaterialDesignIcons.txt`). A few signs with no open-source icon use Robotik Fix's own drawings.

## Credits

- Inter typeface by Rasmus Andersson, SIL Open Font License 1.1 (fonts/LICENSE-Inter-OFL.txt).
