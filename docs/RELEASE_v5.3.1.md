# Robotik MyGarage v5.3.1: final beta preparation

**Baseline:** v5.3, commit 7dab8d0, the permanent cumulative baseline.

**Preserved:**
- all 31 service modules;
- the Calm and Colour looks;
- the v5.3 onboarding;
- every security control;
- offline use;
- the database design. The only database change is one added migration (23).

**Restrictions still in force:**
- no live insurance sales;
- no live payments before staging approval;
- car hire, leasing and hotels suspended.

**Status labels used below:**
- **Done, tested:** built, and passed automated tests in SIMLAB, the local test lab.
- **Ready, not run:** everything needed is prepared, but it has to be carried out on real services or real phones.
- **Not done:** blocked; the reason is given.

## The 11 corrections
| # | Correction | Status | What changed | Evidence |
|---|---|---|---|---|
| 1 | Rename to Vehicle Care Score | Done, tested | Home ("Care score"), the breakdown, the vehicle page and Vehicle intelligence. Vehicle intelligence used to calculate its own, different score: it now shows the same Care Score. | `ux531` 1.x |
| 2 | Safety score with no inspection | Done, tested | No driver's check recorded: 0 of 20 (was a free 20). A check older than 30 days: at most 10. Each minor problem: −5. A critical defect: 0. Each open incident: −10. | `ux531` 2.x, `ux53` |
| 3 | No full points for missing mandatory expiry | Done, tested | Insurance, vehicle licence, roadworthiness, hackney and local-government permits must have an expiry date. Without one, the paper:<ul><li>earns 3 of 10 points;</li><li>no longer counts as valid;</li><li>shows "Add expiry" in Wallet and "Expiry date missing" in the Compliance centre;</li><li>raises a reminder and stays unticked in the setup checklist.</li></ul>Proof of ownership has no expiry and still earns 10. | `ux531` 3.x |
| 4 | Prominent warnings for critical defects | Done, tested | A driver's check that reports brakes, brake fluid, tyres, wheel nuts, lights, seat belts or dashboard warning lights triggers a red **Do not drive until fixed** banner. The banner:<ul><li>sits at the top of Home (above everything, and the install banner is suppressed) and on the vehicle page;</li><li>is announced to screen readers.</li></ul>The vehicle card says "Do not drive". The defect is the first, overdue, item in Needs attention and in the bell count, and takes all safety points. **Book the repair** sends the defect to Robotik Fix. **Mark as fixed** asks for confirmation; a later all-OK check also clears it. | `ux531` 4.x |
| 5 | Confirm suggested expiry dates | Done, tested | An expiry filled in automatically (one year after issue, or a renewal pre-fill) is labelled as a suggestion with a **"Yes, the paper says …"** button. It cannot be saved until it is confirmed or replaced by the date on the paper. | `ux531` 5.x |
| 6 | Trusted headers and rate limiting on staging | **Ready, not run** | `smoke.py` now has two more sections, as well as the existing forged-header rate-limit test (`MG_RATE_TEST=1`):<ul><li>a staff MFA section;</li><li>an HTTP-header section (`MG_APP`).</li></ul>With `--report`, it writes the acceptance report. A dry run against SIMLAB passed the rate-limit and MFA sections. **No staging project exists**; see "Blocked" below. | Dry run; SIMLAB DB and concurrency tests |
| 7 | MFA for privileged staff | Done, tested in SIMLAB | **Migration 23:** staff roles count only at `aal2`, i.e. after an authenticator-app code. This applies to every staff function and policy, including those that look up `mg_staff` directly.<br>**Staff page:** `admin.html` sets up the authenticator app at the first sign-in (QR code and key), then asks only for the 6-digit code.<br>**Lost phone:** the procedure is in DEPLOYMENT.md.<br>**Tests:** the SIMLAB gateway now implements real RFC 6238 codes and `aal` sessions. | DB "23 staff MFA" (10 checks on 7 paths); e2e "v5.3.1 staff MFA" (5) |
| 8 | Outdated version references | Done | DEPLOYMENT, BETA, BETA_ACCEPTANCE, STAGING, README and STATUS now refer to v5.3.1, migrations 01–23, 7 upgrade paths and the new upgrade script. | grep: no stale references |
| 9 | Versions to 5.3.1 | Done, tested | `VERSION`, `sw.js` (caches `mygarage-v5.3.1`), and `?v=5.3.1` on every page. | `pwa_upgrade` (v5.2, v5.2.1, v5.3 → v5.3.1) |
| 10 | Repeat all SIMLAB tests | Done | Every suite was re-run: database, concurrency, edge, end-to-end, regression, accessibility, responsive, navigation, performance, phone-data upgrades, PIN, PWA upgrade, headers, v5.3 UX, and the new v5.3.1 suite. | `simlab/results/REPORT.md` |
| 11 | Staging deployment and physical Android/iPhone tests | **Not done** | Needs a staging project and people with phones. The report form is ready: `docs/STAGING_ACCEPTANCE_REPORT.md`. | — |

## Blocked: what is needed to finish items 6 and 11
1. **A staging Supabase project.** The `robotik-fix` organisation is on the Free plan, which allows 2 active projects. Both are in use: *Robotik Fleet Cloud* and the workshop project. Options:
   - upgrade the organisation to Pro (about US$25 a month plus compute);
   - pause *Robotik Fleet Cloud* while staging runs.

   Never pause or use the workshop project for MyGarage. Neither option was taken without the owner's decision.
2. **A VPS address for the staging app**, for the header checks. GitHub Pages cannot send headers.
3. **An Android phone and an iPhone**, and a tester to work through sections B–I of `docs/BETA_ACCEPTANCE.md`.

Then follow `docs/STAGING.md` and fill in `docs/STAGING_ACCEPTANCE_REPORT.md`.

## Residual notes
- **Staff MFA uses TOTP only.** SMS is not offered: in Nigeria it is weaker (SIM swap) and needs a paid SMS provider.
- **Riders and provider-dashboard users** are not privileged staff and are not required to use MFA.
- **"Mark as fixed" is the owner's word.** The record keeps the date, and a new driver's check is recommended (the app says so).
