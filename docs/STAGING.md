# Robotik MyGarage v5.3.1 — staging deployment

Staging is a **separate, throw-away copy** of MyGarage. It has its own Supabase project, Paystack in **test mode** and the WhatsApp **test number**. Everything in `docs/BETA_ACCEPTANCE.md` is checked here before anything touches production.

**Never** use these for staging:
- the workshop app project ("robotikfix@gmail.com's Project");
- the HQ, Fleet Cloud or Partner Cloud projects;
- the production MyGarage project.

The SIMLAB test passwords and secrets are fake. Do not reuse them on staging either: generate new ones.

## 0. What it costs
A new Supabase project needs a free slot or a paid plan. The free plan allows two active projects per organisation. Pro costs about $25 a month per organisation, plus compute. **Decide this before creating the project.**

Paystack test mode and the Meta WhatsApp test number are free.

## 1. Supabase staging project
1. In supabase.com, create a new project, `mygarage-staging`, in the region nearest Lagos (for example eu-west). Save the database password in your password manager.
2. **SQL editor:** paste and run `sql/install.sql` (migrations 01–23).
3. **Rehearse the real upgrade too.** In a second staging project, or after a reset, recreate what production has and run its upgrade script from `docs/DEPLOYMENT.md` § 1. For the first v5.2 package (01–20), that is `migration_21_standalone.sql` and then `upgrade_v5_2_1.sql`, with the verify queries in `docs/MIGRATION_21.md`.
4. **Auth → URL configuration:**
   - Site URL: the staging app address (step 4).
   - Redirect URLs: the same address.
5. **Auth → Providers → Email:** keep "Confirm email" on.
6. Create the test users with **real inboxes you control**. For example, Gmail `+` addresses: `you+a@gmail.com`, `you+b@gmail.com`, `you+driver@gmail.com`, `you+staff1@gmail.com`, `you+staff2@gmail.com`.
7. Bootstrap two staff members (two different people, or two of your test logins), as in `docs/DEPLOYMENT.md` § 1.

## 2. Edge-function secrets (test values only)
```bash
supabase link --project-ref <STAGING_REF>
deno run simlab/edge/genkeys.ts      # new OFFLINE_SIGNING_JWK + public key just for staging
supabase secrets set MYGARAGE_ORIGIN=https://<staging app origin> \
  PAYSTACK_SECRET_KEY=sk_test_... PAYSTACK_CALLBACK_PATH=/#paid \
  WHATSAPP_PHONE_NUMBER_ID=<test number id> WHATSAPP_ACCESS_TOKEN=<temporary or system-user token> \
  WHATSAPP_APP_SECRET=... WHATSAPP_VERIFY_TOKEN=<long random> \
  CRON_SECRET=<32+ random> OFFLINE_SIGNING_JWK='<from genkeys>' OFFLINE_KID=s1 OFFLINE_DATA_SECRET=<32+ random, different>
supabase functions deploy pay-init refund offline-auth robotik-connect insurance-checkout partner-verify
supabase functions deploy paystack-webhook wa-webhook wa-send notify-cron reconcile privacy-worker partner-webhook --no-verify-jwt
```

**Partner adapters stay off.** Do not set any `<ID>_ENABLED`. **Insurance sales stay off.** Car hire, leasing and hotel integration stay suspended. Do not configure them.

## 3. Webhooks and schedules (staging)
- **Paystack:**
  1. Switch the dashboard to **Test mode**.
  2. Set the test webhook URL to `https://<STAGING_REF>.supabase.co/functions/v1/paystack-webhook`.
- **Meta:**
  1. In the developer app, open **WhatsApp → API setup** and use the **test phone number**.
  2. Add up to 5 recipient numbers.
  3. Set the callback URL to `…/functions/v1/wa-webhook`.
- **Schedules:** run `sql/90_schedules.example.sql` with the staging URL and the staging `CRON_SECRET`.

## 4. Staging app
Choose one option.

**Option A — VPS (recommended; it also tests the real headers):**
1. Copy the repository files to `/srv/mygarage-staging`.
2. Run `python3 deploy/vps/gen.py staging.mygarage.robotikfix.com.ng <STAGING_REF>.supabase.co`.
3. Use the generated Caddy or nginx file. Change its `root` to `/srv/mygarage-staging`.

**Option B — a second GitHub Pages repository** (for example `robotikfix/mygarage-staging`). GitHub Pages cannot send headers, so VPS header checks stay open until option A.

In either case, edit that copy's `config.js`:
- `url: 'https://<STAGING_REF>.supabase.co'`
- `key: '<staging publishable anon key>'`
- `connectUrl`
- `offlineKeys: { s1: <public key from genkeys> }`

Keep `config.js` out of git, as in production.

## 5. Automated checks against staging
Run these from any computer with Python 3, using the standard library only:

```bash
export MG_URL=https://<STAGING_REF>.supabase.co MG_ANON=<staging anon key> MG_ORIGIN=https://<staging app origin>
export MG_EMAIL=you+a@gmail.com MG_PASSWORD=...         # user A
export MG_EMAIL_B=you+b@gmail.com MG_PASSWORD_B=...     # user B (two-user isolation)
export MG_QUOTE=<accepted test quotation id of user A>  # optional: Paystack test checkout
export MG_RATE_TEST=1                                   # anonymous report limit with forged headers (blocks your network's anonymous reports for 1 h)
export MG_STAFF_EMAIL=you+staff1@gmail.com MG_STAFF_PASSWORD=...   # a staff test account: proves a password alone gives no staff access
export MG_APP=https://<staging app address>             # the VPS: proves the security headers are sent
python3 simlab/staging/smoke.py --report simlab/results/staging-acceptance.md
```

The report file is the automated part of `docs/STAGING_ACCEPTANCE_REPORT.md`: attach it there.

**Before running it,** use the staging app as **user A**:
1. Add a vehicle and an insurance paper with a photo.
2. Set a PIN.
3. Sign in and turn on backup.
4. Send one beta report.

Then the isolation section has real data to protect. It checks that user B:
- sees none of A's rows in 20 tables;
- cannot change or delete A's report;
- cannot list A's files in any bucket;
- cannot attach a screenshot to A's report.

It also re-checks:
- anonymous access;
- privileged functions;
- cron and webhook signatures;
- clean errors;
- insurance being off.

**With the VPS (option A):**

```bash
curl -sI https://<staging domain>/ | grep -i -E 'content-security-policy|x-frame-options|strict-transport|x-content-type'
```

The CSP must contain `frame-ancestors 'none'`. Then open `https://<staging domain>/index.html` inside an `<iframe>` on any other site; the browser must refuse to show it.

## 6. Manual checks on real phones
Use one Android phone (Chrome) and one iPhone (Safari), both installed to the home screen. Follow `docs/BETA_ACCEPTANCE.md` sections B–F.

The ones only a real phone can prove:
- PIN set, auto-lock after the chosen minutes, and the wrong-PIN wait;
- upgrading an installed earlier version (v5.2, v5.2.1 or v5.3) to v5.3.1 with **Update now**;
- an offline screenshot report that is sent later;
- driver papers offline for 24 hours.

## 7. Tear-down
After sign-off, either keep staging for the next release (pause it from the dashboard to save compute) or delete it. Either way:
- delete the Paystack test webhook;
- revoke the temporary WhatsApp token.
