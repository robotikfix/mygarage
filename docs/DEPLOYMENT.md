# Robotik MyGarage v4.0 — production deployment

Everything below goes into a **separate MyGarage Supabase project**. Never use the HQ, Fleet Cloud or Partner Cloud projects. Never put the service-role key in `config.js`, the website or a phone.

## 0. What you need
| Item | Where it comes from | Needed for |
|---|---|---|
| Supabase project (Pro plan recommended for backups and pg_cron) | supabase.com | Everything in the cloud |
| Paystack business account, live secret key | dashboard.paystack.com → Settings → API Keys & Webhooks | Payments and refunds |
| Meta WhatsApp Business Platform: Business Manager (verified), WhatsApp Business Account, phone number ID, permanent system-user token, app secret | business.facebook.com, developers.facebook.com | WhatsApp notifications and buttons |
| Supabase CLI and Deno on one computer | `npm i -g supabase` | Deploying functions |

## 1. Database
**New project:** SQL editor → run `sql/install.sql` once (migrations 01–14).
**Existing v3.9 project (has 01–05):** run `sql/upgrade_v4.sql` once (06–14).
Both paths are tested in SIMLAB (78/78 checks each). Take a database backup before upgrading.

Then add Robotik Fix staff and riders (Authentication → Users → add user, then):
```sql
insert into public.mg_staff values ('<staff user id>');
insert into public.mg_riders(user_id, name, phone) values ('<rider user id>', 'Rider name', '2348030000000');
```

## 2. Offline-authorization keys (driver papers, 24–48 h)
```bash
deno run simlab/edge/genkeys.ts
```
Prints `OFFLINE_SIGNING_JWK` (secret, step 3) and `offlinePublicJwk` (public, step 5). Keep the secret one only in Supabase secrets.

## 3. Edge functions
```bash
supabase link --project-ref <PROJECT_REF>
supabase secrets set MYGARAGE_ORIGIN=https://robotikfix.github.io \
  PAYSTACK_SECRET_KEY=sk_live_... PAYSTACK_CALLBACK_PATH=/mygarage/#paid \
  WHATSAPP_PHONE_NUMBER_ID=... WHATSAPP_ACCESS_TOKEN=... WHATSAPP_APP_SECRET=... WHATSAPP_VERIFY_TOKEN=<any long random text> \
  CRON_SECRET=<long random text> OFFLINE_SIGNING_JWK='<from step 2>'
supabase functions deploy pay-init refund offline-auth robotik-connect
supabase functions deploy paystack-webhook wa-webhook wa-send notify-cron reconcile --no-verify-jwt
```
The `--no-verify-jwt` functions are called by Paystack, Meta or the scheduler. They check their own signatures (`x-paystack-signature` HMAC-SHA512, `X-Hub-Signature-256`) or `x-cron-secret`.

## 4. Webhooks and schedules
- **Paystack** → Settings → API Keys & Webhooks → Webhook URL: `https://<PROJECT_REF>.supabase.co/functions/v1/paystack-webhook`
- **Meta** → App → WhatsApp → Configuration → Callback URL `https://<PROJECT_REF>.supabase.co/functions/v1/wa-webhook`, verify token = `WHATSAPP_VERIFY_TOKEN`, subscribe to **messages**.
- **Schedules:** edit and run `sql/90_schedules.example.sql`. This sets up WhatsApp sending every minute, expiry reminders at 07:00 Lagos time, and Paystack reconciliation every hour.

## 5. Apps (GitHub Pages)
Edit `config.js` (keep the existing `email` and `whatsappNumber`):
```js
url: 'https://<PROJECT_REF>.supabase.co', key: '<publishable anon key>', connectUrl: 'https://<PROJECT_REF>.supabase.co/functions/v1/robotik-connect',
offlinePublicJwk: { /* from step 2 */ }
```
Upload all files. The pages are:
- `index.html` — the MyGarage app (owners and drivers)
- `portal.html` — the public portal (anyone)
- `provider.html` — providers sign up, apply and manage their work
- `admin.html` — Robotik Fix staff and riders

Phones already on v3.9 show **Update now**.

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

## 7. Go-live checks
1. Run SIMLAB (`bash simlab/run_all.sh`). Every suite must pass.
2. Paystack **test** keys first: pay ₦100 from a phone. Check `admin.html → Payments` shows *success*, then refund it.
3. Send a test template to your own number (WhatsApp tab in admin shows *sent → delivered → read*).
4. Owner + driver on two real phones: secure invite → accept → driver goes offline → papers still open → after 48 h they lock.
5. Switch Paystack to live keys.

## Rollback
The app keeps working offline without the cloud. To pause the cloud, set `url: ''` in `config.js`. Database changes are additive (new tables and functions). The only change to v3.9 objects is that `rc_check_event` now refuses a typed "Paid". To restore it, re-run `sql/05_connect.sql`, but that brings back finding 06.
