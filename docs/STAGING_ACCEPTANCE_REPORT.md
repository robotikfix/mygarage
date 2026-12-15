# Robotik MyGarage v5.3.1: staging acceptance report

| | |
|---|---|
| Release | v5.3.1 (see the git commit on `main`) |
| Report status | **NOT COMPLETED. Staging has not been deployed and no physical-device tests have been run.** |
| Reason | No staging Supabase project exists. The organisation is on the Free plan with both project slots in use (Robotik Fleet Cloud and the workshop project). Creating one needs the owner's decision: Pro plan, or pausing Fleet Cloud. Physical tests need a tester with an Android phone and an iPhone. |
| Prepared by | Claude (automated preparation and SIMLAB testing) |
| Date prepared | 2026-12-16 |

Nothing in this report is marked as passed unless it was actually run. The SIMLAB results show what has been proven in the local test lab; they do not replace this report.

## 1. What has been proven in SIMLAB (not staging)
See `simlab/results/REPORT.md` for the full run. Summary:
- **Database:** 7 install and upgrade paths, 196 checks each, including staff MFA, isolation, rate limits and partner callbacks.
- **Concurrency:** 40 anonymous reports at once from one address: exactly 10 accepted.
- **End-to-end** in browsers, including staff MFA set-up, a wrong code refused, and the code-only next sign-in.
- **UX suites:** v5.3 (78 checks) and v5.3.1 (33 checks).
- **Phone-data upgrades:** 8 scenarios from 7 earlier releases (v3.0 to v5.3), with and without a PIN.
- **Installed-app upgrades** from v5.2, v5.2.1 and v5.3.

## 2. Staging deployment
| Step (`docs/STAGING.md`) | Done by | Date | Result |
|---|---|---|---|
| Staging Supabase project created (not the workshop, Fleet Cloud or production project) | | | ☐ |
| `sql/install.sql` (01–23) run; `docs/MIGRATION_21.md` verify queries OK | | | ☐ |
| Production upgrade path rehearsed (`upgrade_v5_3_1.sql` or the right script) | | | ☐ |
| Edge functions deployed with new staging secrets; partner adapters off | | | ☐ |
| Paystack in test mode; WhatsApp test number | | | ☐ |
| Staging app on the VPS with the generated Caddy/nginx headers | | | ☐ |
| Staff test account created; TOTP enabled in Authentication → MFA | | | ☐ |

## 3. Automated staging checks (item 6, and isolation)
Run:

```bash
MG_RATE_TEST=1 MG_STAFF_EMAIL=… MG_APP=https://… python3 simlab/staging/smoke.py --report simlab/results/staging-acceptance.md
```

Then paste the result here.

| Section | Result |
|---|---|
| Anonymous access, privileged functions, edge-function secrets and signatures | ☐ not run |
| Trusted network headers: reports with forged `X-Forwarded-For` / `CF-Connecting-IP` still limited | ☐ not run |
| Two-user isolation (20 tables, 5 buckets) | ☐ not run |
| Staff MFA: password-only staff session gets no roles and no privileged data | ☐ not run |
| VPS headers: CSP `frame-ancestors 'none'`, HSTS, X-Frame-Options, nosniff, Referrer-Policy | ☐ not run |
| Paystack test checkout and idempotency | ☐ not run |

## 4. Physical device tests (item 11)
Work through `docs/BETA_ACCEPTANCE.md` sections B–I on both phones.

| Device | Model / OS / browser | Tester | Date | Sections passed | Problems found |
|---|---|---|---|---|---|
| Android | | | | | |
| iPhone | | | | | |

Key items only a real phone proves:
- PIN set, auto-lock and the wrong-PIN wait;
- **Update now** on an installed app;
- dates typed on the number keyboard;
- one-handed reach of the + button;
- offline use and "Back online";
- the WhatsApp hand-off to Robotik Fix;
- TalkBack and VoiceOver;
- the staff authenticator set-up on a real phone;
- the "Do not drive" banner after a real driver's check.

## 5. Decision
| Role | Name | Decision (approve beta / approve with exceptions / reject) | Date | Signature |
|---|---|---|---|---|
| Owner (Robotik Fix) | | | | |
| Second reviewer | | | | |

Live payments stay off until this report is approved.
