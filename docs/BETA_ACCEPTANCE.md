# Robotik MyGarage v5.3.1 — private beta acceptance checklist

Sign off every line on **staging** (`docs/STAGING.md`) before inviting testers. Repeat section A on production before the first invite.

The **SIMLAB** column shows whether the same behaviour already passed in the local test lab:
- ✅ means it passed;
- ⚪ means it can only be shown on real services or real phones.

A ✅ does not replace the staging check: SIMLAB uses a Supabase stand-in, mocked Paystack, WhatsApp and partners, and headless Chromium.

Tick each box, and put the date and initials in Notes.

## A. Release and configuration
| # | Check | SIMLAB | Notes |
|---|---|---|---|
| A1 | `bash simlab/run_all.sh` passes; `simlab/results/REPORT.md` shows no failures | ✅ | |
| A2 | App version is **5.3.1** (desktop Chrome DevTools console: `VERSION`). `sw.js` cache is `mygarage-v5.3.1` | ✅ | |
| A3 | `config.js` holds only the public URL and anon key; no service-role key anywhere in the published files | ✅ (secrets scan) | |
| A4 | Database at migration 23. The `docs/MIGRATION_21.md` verify queries return the expected results | ✅ (7 paths) | |
| A5 | Functions redeployed. `CRON_SECRET` and `OFFLINE_DATA_SECRET` are each at least 32 characters and different | ✅ | |
| A6 | Insurance sales OFF (`mg_settings.insurance_sales.enabled = false`). No partner adapter enabled. Car hire, leasing and hotels not configured | ✅ | |
| A7 | Paystack in **test mode** on staging. Live keys only after this checklist is signed | ⚪ | |

## B. PIN protection (items 2–5 of the brief)
| # | Check | SIMLAB | Notes |
|---|---|---|---|
| B1 | A new user can add a vehicle without a PIN. The moment they attach a paper copy or photo, the app asks for a PIN first | ✅ | |
| B2 | A phone with paper copies from v5.2 or earlier (no PIN) opens on **Secure your papers**. After setting a PIN, every vehicle, paper and photo is still there | ✅ (v3.0–v5.2 data) | |
| B3 | Interrupting the step (closing the app mid-way) and reopening finishes the encryption with the same PIN, and nothing is lost | ✅ (simulated power cut) | |
| B4 | Removing the PIN is refused while papers are on the phone | ✅ | |
| B5 | After being away for the chosen time (1, 2, 5 or 15 minutes), the app is locked when reopened. **Lock now** works | ✅ | |
| B6 | Five wrong PINs → a 30-second wait. Each further miss doubles it, up to 1 hour. The wait survives closing and reopening the app | ✅ (wait); ⚪ (reopen on a real phone) | |
| B7 | Without a PIN, nothing readable is left in browser storage after signing in: no refresh token in localStorage or sessionStorage (check in desktop Chrome DevTools → Application) | ✅ | |
| B8 | With a PIN, the profile in storage is ciphertext only (`{"enc":1…`) | ✅ | |
| B9 | A driver without a PIN is **not** given the owner's papers and is asked to set one. After setting it, the papers open offline | ✅ | |
| B10 | Restoring a cloud backup on a new phone asks for a PIN before the records and the backup key are stored | ✅ | |

## C. Feedback (items 6–8)
| # | Check | SIMLAB | Notes |
|---|---|---|---|
| C1 | The contact consent box starts **unticked**. Unticked → the report in the control centre has no name or phone | ✅ | |
| C2 | Ticked → name and phone appear, with consent recorded | ✅ | |
| C3 | Offline report with a screenshot: kept on the phone (encrypted under the PIN), sent when back online, and the screenshot is attached to the **same** report | ✅ | |
| C4 | The same report sent twice (retry) appears once | ✅ (10 at once) | |
| C5 | Not signed in: the 11th report in an hour from one network is refused with a clear message. Changing browser or user agent does not reset it | ✅ (40 at once → 10) | |
| C5b | On staging: `MG_RATE_TEST=1 python3 simlab/staging/smoke.py` — 12 anonymous reports with forged `X-Forwarded-For` / `CF-Connecting-IP` headers: some are refused | ⚪ | |
| C6 | Real phones on mobile data (carrier NAT): normal testers are not blocked. Watch for "Too many reports" complaints during the first week | ⚪ | |

## D. Partners and webhooks (item 9)
| # | Check | SIMLAB | Notes |
|---|---|---|---|
| D1 | A signed partner callback without `event_id` → 400 | ✅ | |
| D2 | The same `event_id` sent 10 times at once → applied once, 9 duplicates, 1 audit entry | ✅ | |
| D3 | A forbidden status change (for example *cancelled → active*) → `rejected_transition`, nothing changed, audit entry written | ✅ | |
| D4 | The partner's **sandbox** sends real callbacks in this format (only once an agreement exists) | ⚪ | |

## E. Two-user isolation (item 14)
| # | Check | SIMLAB | Notes |
|---|---|---|---|
| E1 | `simlab/staging/smoke.py` with `MG_EMAIL_B` set: all isolation checks pass (B sees none of A's rows in 20 tables, cannot change or delete A's report, list A's files or attach to A's report) | ✅ (database suite, 6 checks per path) | |
| E2 | On two real phones signed in as A and B: B's app never shows A's vehicles, papers, bookings or reports | ⚪ | |
| E3 | A driver sees only the vehicle and papers of the owner who invited them, and loses them on revocation and on sign-out | ✅ | |

## F. Installed app upgrade and headers (items 1, 10, 12)
| # | Check | SIMLAB | Notes |
|---|---|---|---|
| F1 | Android phone with an earlier version **installed** (v5.2, v5.2.1 or v5.3): **Update now** appears → after tapping, the app runs 5.3.1, asks to secure papers if needed, and opens offline | ✅ (headless Chromium) | |
| F2 | Same on an iPhone (home-screen app) | ⚪ | |
| F3 | Old caches removed (desktop Chrome DevTools → Application → Cache storage: only `mygarage-v5.3.1` and `mygarage-public-v5.3.1`) | ✅ | |
| F4 | VPS: response headers include the CSP with `frame-ancestors 'none'`, HSTS, nosniff and X-Frame-Options DENY. Another site cannot frame any page | ✅ (local server with the same headers) | |
| F5 | GitHub Pages (until the VPS): the frame-buster keeps the app out of other sites' frames | ✅ | |

## G. Regression — nothing else changed
| # | Check | SIMLAB | Notes |
|---|---|---|---|
| G1 | All 31 service modules open; search, warning lights and both looks (Calm and Colour, 50/50) work | ✅ | |
| G2 | Backup, restore, recovery code and the two-phone merge work | ✅ | |
| G3 | Paystack **test** card payment, refund (second staff member approves) and settlement import match the Paystack test dashboard | ⚪ | |
| G4 | WhatsApp test template delivered; reply, STOP and delivery status recorded | ⚪ | |
| G5 | Accessibility spot check with TalkBack (Android) and VoiceOver (iPhone) on Home, Add paper, PIN and Feedback | ⚪ | |

## H. v5.3 user experience (real phones)
| # | Check | SIMLAB | Notes |
|---|---|---|---|
| H1 | A new tester on a phone they have never used MyGarage on gets through About you → Vehicle → Setup checklist without help | ✅ (flow) / ⚪ (real person) | |
| H2 | Dates: typing 15032027 on the Android and the iPhone number keyboard gives 15/03/2027. The calendar opens, and the right date is chosen with one thumb | ✅ / ⚪ | |
| H3 | A phone set to English (US) still shows dd/mm/yyyy everywhere, including the staff and provider pages | ✅ | |
| H4 | The + button can be reached one-handed on a large phone (6.5 inch or more), and nothing important is hidden under it | ✅ (position) / ⚪ (hand) | |
| H5 | Vehicle Care Score: a new vehicle starts low, rises as papers and the service are added, and "How to raise it" opens the right form | ✅ | |
| H6 | Back up now is on Home (when needed), in More and in Settings. The backup file restores on a second phone | ✅ / ⚪ (second phone) | |
| H7 | Airplane mode: the offline notice appears, records still save, and "Back online" shows when the connection returns | ✅ / ⚪ | |
| H8 | TalkBack (Android) and VoiceOver (iPhone): setup checklist, calendar, a form error and the document preview are read out sensibly | ⚪ | |
| H9 | Robotik Fix: the WhatsApp message opens exactly as described in "What happens when you ask" | ✅ (text) / ⚪ (WhatsApp) | |

## I. v5.3.1 final corrections
| # | Check | SIMLAB | Notes |
|---|---|---|---|
| I1 | Everywhere says **Vehicle Care Score** / **Care score**; nothing says Health score | ✅ | |
| I2 | A vehicle with no driver's check gets 0 of 20 safety points; after an all-OK check, 20 | ✅ | |
| I3 | Insurance, licence or roadworthiness without an expiry date: "Add expiry" in Wallet, "Expiry date missing" in Compliance, a reminder, and only 3 of 10 points | ✅ | |
| I4 | A driver's check that reports brakes, tyres, wheel nuts, lights, seat belts, brake fluid or dashboard warning lights shows a red **Do not drive until fixed** banner on Home and the vehicle page. Book the repair and Mark as fixed both work | ✅ | |
| I5 | An expiry filled in automatically (one year after issue, or on renewal) cannot be saved until it is confirmed or replaced by the date on the paper | ✅ | |
| I6 | **Staff MFA:** a staff account with only a password sees the set-up screen, not the control centre; after scanning the QR code and entering the code, the control centre opens; the next sign-in asks only for the code | ✅ (simulated auth) | |
| I7 | **Staff MFA on staging:** `smoke.py` with `MG_STAFF_EMAIL` shows no roles and no privileged data for a password-only session | ⚪ | |
| I8 | **Trusted headers on staging:** `smoke.py` with `MG_RATE_TEST=1`: reports with forged `X-Forwarded-For` / `CF-Connecting-IP` are still limited | ⚪ | |
| I9 | Lost-phone procedure tried once: an administrator deletes the staff member's factor in the dashboard, and the staff member sets it up again | ⚪ | |

## Sign-off
| Role | Name | Date | Signature |
|---|---|---|---|
| Owner (Robotik Fix) | | | |
| Second reviewer | | | |

The beta may start when every row is ticked, or has a written, accepted exception.
