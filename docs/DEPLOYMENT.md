# Robotik MyGarage v5.3.2 — production deployment

v5.3.2 adds migration 24, an anonymous **QR scan counter** (see below). v5.3.1 is the final beta preparation. It adds migration 23: **staff MFA**, so staff roles work only after an authenticator-app code. It also corrects the Vehicle Care Score. v5.3 added the user-experience changes and needed no database change. v5.2.1 was the security and beta release. It adds migration 22 (feedback rate limits by network address, contact consent, partner-callback deduplication and status rules), mandatory PIN protection for papers on the phone, and the VPS security headers. Deploy to **staging first** (`docs/STAGING.md`) and pass `docs/BETA_ACCEPTANCE.md` before production. v5.2 added the redesigned interface and migration 20 (beta feedback). For the private beta, follow `docs/BETA.md`; the design rules are in `docs/DESIGN.md`.

Everything below goes into a **separate MyGarage Supabase project**. Never use the HQ, Fleet Cloud or Partner Cloud projects. Never put the service-role key in `config.js`, the website or a phone.

## 0. What you need
| Item | Where it comes from | Needed for |
|---|---|---|
| Supabase project (Pro plan recommended for backups and pg_cron) | supabase.com | Everything in the cloud |
| Paystack business account, live secret key | dashboard.paystack.com → Settings → API Keys & Webhooks | Payments and refunds |
| Meta WhatsApp Business Platform: Business Manager (verified), WhatsApp Business Account, phone number ID, permanent system-user token, app secret | business.facebook.com, developers.facebook.com | WhatsApp notifications and buttons |
| Supabase CLI and Deno on one computer | `npm i -g supabase` | Deploying functions |

## 1. Database
| Project has | Run once |
|---|---|
| nothing (new project) | `sql/install.sql` (01–24) |
| v3.9 (01–05) | `sql/upgrade_v4.sql` (06–24) |
| v4.0 (01–14) | `sql/upgrade_v4_1.sql` (15–24) |
| v4.1 (01–19) | `sql/upgrade_v5_2.sql` (20–24) |
| first v5.2 package (01–20) | `sql/migration_21_standalone.sql`, then `sql/upgrade_v5_2_1.sql` (22–24). See `docs/MIGRATION_21.md` |
| v5.2 with security review (01–21) | `sql/upgrade_v5_2_1.sql` (22–24) |
| v5.2.1 or v5.3 (01–22) | `sql/upgrade_v5_3_1.sql` (23–24) |
| v5.3.1 (01–23) | `sql/upgrade_v5_3_2.sql` (24, QR scan counter) |

All eight paths are tested in SIMLAB (206/206 checks each, PostgreSQL 16 with a Supabase stand-in). Take a database backup before upgrading.

Migration 22 clears any contact details already stored on beta reports, because those were collected before consent was asked. The reports themselves are kept.

### Staff, roles and the two-person rule (v4.1)
Every sensitive action needs **two different people**. One person requests it (the maker) and another approves it (the checker). The checker needs the role shown below.

| Role | Can do | Approves |
|---|---|---|
| `admin` | staff roles, insurance-sales switch, insurance partners, commission rates | role changes, insurance, commission |
| `operations` | renewals, dispatch, bookings, WhatsApp log | — |
| `finance` | refund requests, cash/transfer receipts, payouts | refunds, cash payments, payouts |
| `verification` | licence checks, provider verification requests | provider status, provider bank accounts |
| `support` | complaints, disputes, review moderation (can request a refund for a dispute) | — |
| `privacy` | data-subject requests, incidents, retention | account erasure |

Bootstrap the first two admins once in the SQL editor (after that, change roles in **admin.html → Staff & roles**, which needs a second admin to approve):
```sql
insert into public.mg_staff(user_id, roles) values
  ('<person A user id>', '{admin,finance,verification,support,privacy,operations}'),
  ('<person B user id>', '{admin,finance,verification,support,privacy,operations}');
insert into public.mg_riders(user_id, name, phone) values ('<rider user id>', 'Rider name', '2348030000000');
```
After the v4.0 → v4.1 upgrade, existing staff have `{admin,operations}`. Grant finance, verification, support and privacy explicitly.

## 2. Offline-authorization keys (driver papers, 24–48 h)
```bash
deno run simlab/edge/genkeys.ts
```
Prints `OFFLINE_SIGNING_JWK` (secret, step 3) and the public key (step 5). Give the pair a key id, e.g. `k1`. To rotate a key:
1. Generate a new pair with id `k2`.
2. Add `k2` to `offlineKeys` in `config.js` next to `k1`.
3. Set `OFFLINE_KID=k2` and the new `OFFLINE_SIGNING_JWK`.
4. After 48 hours, remove `k1` from `config.js`.

Also set `OFFLINE_DATA_SECRET`: **required, at least 32 random characters, different from every other secret**. It derives the key that encrypts the papers on each driver's phone. Since v5.2 `offline-auth` refuses to run without it; it no longer falls back to the signing key. Generate it with `openssl rand -base64 48`.

## 3. Edge functions
```bash
supabase link --project-ref <PROJECT_REF>
supabase secrets set MYGARAGE_ORIGIN=https://robotikfix.github.io \
  PAYSTACK_SECRET_KEY=sk_live_... PAYSTACK_CALLBACK_PATH=/mygarage/#paid \
  WHATSAPP_PHONE_NUMBER_ID=... WHATSAPP_ACCESS_TOKEN=... WHATSAPP_APP_SECRET=... WHATSAPP_VERIFY_TOKEN=<any long random text> \
  CRON_SECRET=<at least 32 random characters — shorter values are refused> OFFLINE_SIGNING_JWK='<from step 2>' OFFLINE_KID=k1 OFFLINE_DATA_SECRET=<long random text>
supabase functions deploy pay-init refund offline-auth robotik-connect insurance-checkout partner-verify
supabase functions deploy paystack-webhook wa-webhook wa-send notify-cron reconcile privacy-worker partner-webhook --no-verify-jwt
```
The `--no-verify-jwt` functions are called by Paystack, Meta or the scheduler. They check their own signatures (`x-paystack-signature` HMAC-SHA512, `X-Hub-Signature-256`) or `x-cron-secret`.

## 4. Webhooks and schedules
- **Paystack** → Settings → API Keys & Webhooks → Webhook URL: `https://<PROJECT_REF>.supabase.co/functions/v1/paystack-webhook`
- **Meta** → App → WhatsApp → Configuration → Callback URL `https://<PROJECT_REF>.supabase.co/functions/v1/wa-webhook`, verify token = `WHATSAPP_VERIFY_TOKEN`, subscribe to **messages**.
- **Schedules:** edit and run `sql/90_schedules.example.sql`. It sets up:
  - WhatsApp sending every minute
  - the daily 07:00 job: expiry reminders, licence expiry and the retention schedule
  - Paystack reconciliation every hour, which also sends approved and duplicate refunds
  - the privacy worker every 10 minutes, which deletes erased users' files and anonymises their logins

## 5. Apps (GitHub Pages)
Edit `config.js` (keep the existing `email` and `whatsappNumber`):
```js
url: 'https://<PROJECT_REF>.supabase.co', key: '<publishable anon key>', connectUrl: 'https://<PROJECT_REF>.supabase.co/functions/v1/robotik-connect',
offlineKeys: { k1: { /* public key from step 2 */ } }
```
Upload all files. The pages are:
- `index.html` — the MyGarage app (owners and drivers)
- `portal.html` — the public portal (anyone)
- `provider.html` — providers sign up, apply and manage their work
- `admin.html` — Robotik Fix staff and riders
- `privacy.html` — privacy notice (v5.2 adds beta reports). **Have it reviewed by your DPO or lawyer before go-live.**

All five pages share the same design system (introduced in v5.2) (`fonts/` must be uploaded too). The app works the same on phones, tablets and desktops; at 900 px and wider the bottom bar becomes a side rail.

Phones already on v3.9 show **Update now**. Since v5.2.1, a phone that already holds paper copies without a PIN opens on a short **Secure your papers** step: the owner picks a PIN and every record and file is encrypted on the phone, with nothing lost (tested from v3.0, v3.9, v4.4, v5.1 and v5.2 data).

### 5b. Moving to the VPS (security headers)
GitHub Pages cannot send HTTP headers, so the page-level frame-buster stays as a fallback. On the VPS, send the real headers:
1. Edit `deploy/vps/security-headers.json` only if needed: it is the single source for the CSP (with `frame-ancestors 'none'`), HSTS, nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy, COOP/CORP and the cache rules.
2. Generate the server file: `python3 deploy/vps/gen.py mygarage.robotikfix.com.ng <PROJECT_REF>.supabase.co`. This writes `deploy/vps/Caddyfile.mygarage` and `deploy/vps/nginx-mygarage.conf`.
3. Install one of them (Caddy gets HTTPS certificates by itself; for nginx use certbot), reload, then check with `curl -sI https://<domain>/ | grep -i -E 'content-security|frame|strict'`.
4. Set `MYGARAGE_ORIGIN` on the functions to the new domain, and add the domain to Supabase Auth redirect URLs.

SIMLAB serves the app with exactly these headers and checks that another website cannot frame any page (`simlab/ui/headers.py`).

## 6. WhatsApp message templates (create in WhatsApp Manager, language English)
Names and the order of `{{n}}` must match exactly. Suggested wording:

| Template | Category | Body (parameters) | Buttons |
|---|---|---|---|
| `mg_doc_expiry` | Utility | Your {{1}} for {{2}} expires on {{3}} ({{4}} days). Renew in MyGarage. | — |
| `mg_driver_incident` | Utility | 🚨 Your driver reported: {{2}} with {{1}} at {{3}}. Open MyGarage for photos and details. | — |
| `mg_check_issues` | Utility | Your driver's daily check on {{1}} found problems. Open MyGarage to see them. | — |
| `mg_renewal_status` | Utility | Renewal for {{1}} is now: {{2}}. | — |
| `mg_quote_ready` | Utility | {{1}} sent you a quotation of ₦{{2}}, valid until {{3}}. | Quick reply: **Accept**, **Decline** |
| `mg_payment_receipt` | Utility | Payment received: ₦{{1}}. Reference {{2}}. Thank you. | — |
| `mg_refund_processed` | Utility | Refund of ₦{{1}} processed for payment {{2}}. | — |
| `mg_booking_update` | Utility | Your booking with {{1}} on {{2}} is now: {{3}}. | — |
| `mg_delivery_update` | Utility | Delivery of "{{1}}": {{2}}. | — |
| `mg_delivery_otp` | **Authentication** | {{1}} is your verification code. (Meta's fixed authentication format) | Copy code |
| `mg_provider_status` | Utility | {{1}}: your MyGarage listing is now {{2}}. {{3}} | — |

Messages go only to people who ticked **I agree to receive these WhatsApp messages** (Cloud tab). Delivery codes are the exception: they go only to the receiver named on the delivery. A reply of **STOP** withdraws consent.

## 6b. Insurance (regulatory)
Insurance sales are **off** by default and MyGarage never collects premiums:
- The database refuses to quote or take payment for insurance items.
- Customers are sent to the licensed insurer's own checkout.

To switch sales on:
1. Get written clearance from NAICOM (or confirmation from counsel that the referral model needs none).
2. Add each partner in **admin.html → Insurance** with its NAICOM licence number. A different admin approves it.
3. An admin requests **activation** with the clearance reference, and a second admin approves.

Partner API adapters (`<ID>_ENABLED=true`, `<ID>_BASE_URL`, `<ID>_API_KEY`, `<ID>_WEBHOOK_SECRET`, `<ID>_PATH_*`) are switched on only after the partnership agreement. IDs: `MYCOVER`, `CURACEL`, `AUTOREG`, `INSPECTION`.

**Partner callbacks (v5.2).** Partners must send `x-partner-timestamp` (Unix seconds) and `x-partner-signature` = HMAC-SHA256 hex of `"<timestamp>.<raw body>"` using `<ID>_WEBHOOK_SECRET`. Callbacks older than 5 minutes, or signed without the timestamp, are refused, so a captured callback cannot be replayed. Give partners this format in the integration agreement.

**Paystack webhook.** The signature is checked and every charge is re-fetched from Paystack before it is recorded once (unique reference). Optionally, also restrict the webhook to Paystack's published IP addresses at your proxy or gateway.

**Partner callbacks (v5.2.1).** Every callback body must also carry a unique `event_id` (callbacks without one get 400). A repeated `event_id` is acknowledged as a duplicate and changes nothing, and status changes must follow the allowed order (for example a *cancelled* referral cannot become *active* again). Rejected changes are answered `rejected_transition` and written to the audit log.

**Beta feedback limits (v5.2.1).** The database itself limits reports: 10 an hour per network address for people not signed in (the address is stored only as a hash), 300 an hour across all anonymous reports, and 30 an hour per signed-in user. The count is atomic, so many reports at once cannot slip past it. Contact details are kept only when the tester ticks the consent box.

**QR scan counter (24, v5.3.2).**
- **How it works:** a QR code that opens `…/mygarage/?src=<code>` is counted per code and day, as opens and first-time phones. The app removes `?src=` from the address straight away, so bookmarks and the installed app never count again.
- **What is stored:** nothing about the person or phone; a network can add at most 30 an hour.
- **Before the cloud is on:** the phone keeps the count and sends it once the cloud is switched on.
- **Reading the counts:** the control centre, **Beta feedback → QR code scans**.
- **New codes:** use lower-case letters, digits and `-`, up to 32 characters, e.g. `beta-sq`, `flyer-lekki`, `stand-expo`.

**Staff MFA (23, v5.3.1).** A staff account's roles only work when the session was completed with a second factor: an authenticator-app code (TOTP), recorded by Supabase as `aal2`. With a password alone the account has no staff access at all; the database enforces this, not only the page.
1. In the Supabase dashboard, check **Authentication → Multi-Factor (MFA)**: TOTP must be enabled. It is on by default.
2. Each staff member signs in at `admin.html`, scans the QR code with Google Authenticator, Microsoft Authenticator or Authy, and types the 6-digit code. From then on, every sign-in asks for a code.
3. **Lost phone:** an administrator removes the person's authenticator in the dashboard (**Authentication → Users → the user → MFA factors → delete**); the person then sets it up again. Do this only after confirming who is asking, by phone or in person.
4. Riders, providers and customers are not affected.

**Database hardening (21).** All privileged functions refuse callers who are not signed in, except the beta-feedback form. Every SECURITY DEFINER function searches `pg_temp` last. The ledger, earnings and audit log cannot be edited, deleted or truncated.

## 6c. Data protection
- Confirm the retention periods in `mg_retention_policies` with your DPO.
- Register with, and file audits to, the NDPC as your data volume requires.
- Any staff member can report an incident in **admin.html**. The privacy team must notify the NDPC within 72 hours of detecting a personal-data breach. The dashboard counts down, and the incident cannot be closed until the notification is recorded.

## 7. Go-live checks
1. Run SIMLAB (`bash simlab/run_all.sh`). Every suite must pass. Then deploy to staging and run `simlab/staging/smoke.py --report …` with two test users and a staff test account (`docs/STAGING.md`). Attach the report to `docs/STAGING_ACCEPTANCE_REPORT.md`.
2. Paystack **test** keys first: pay ₦100 from a phone. Check `admin.html → Payments` shows *success*, then refund it.
3. Send a test template to your own number (WhatsApp tab in admin shows *sent → delivered → read*).
4. Owner + driver on two real phones: secure invite → accept → driver sets a PIN → driver goes offline → papers still open → after 48 h they lock.
5. Work through `docs/BETA_ACCEPTANCE.md`.
6. Switch Paystack to live keys **only after the staging verification is signed off**. Insurance sales stay off; car hire, leasing and hotel integration stay suspended.

## Rollback
The app keeps working offline without the cloud. To pause the cloud, set `url: ''` in `config.js`. Database changes are additive (new tables and functions); 22 also clears beta-report contact details stored without consent, which is not reversed. Migration 23 can be undone only by re-running the helper functions from 15 and the staff policy from 15, which removes the MFA requirement; do not do this in production. Rolling the app back to an earlier version after phones have run a newer one has **not been tested**; prefer fixing forward, and if you must roll back, try it on a staging phone first. The only change to v3.9 objects is that `rc_check_event` now refuses a typed "Paid". To restore it, re-run `sql/05_connect.sql`, but that brings back finding 06.
