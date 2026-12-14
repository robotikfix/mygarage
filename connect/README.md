# Robotik Connect — phase 1

One API that MyGarage talks to for vehicle papers. Each outside organisation is an adapter:

| Adapter | Today | Becomes live when |
| --- | --- | --- |
| Robotik Fix renewal desk | Live: staff renew on official portals | — |
| NIID (insurance check) | Link: askniid.org, USSD *565*11# | NIA agrees API access |
| AutoReg / Lagos MVAA | Link: verify.autoreg.ng, portal.autoreg.ng | Courteville/MVAA partnership |
| MyCover.ai, Curacel | Off (501, app falls back to Robotik desk quote) | Partner keys + endpoint mapping in `insuranceQuote()` |
| VerifyMe (plate API) | Off | Paid account + keys |

## The app works without this
MyGarage (v3.7 and later) sends renewal requests on WhatsApp when Robotik Connect is not configured. Switch it on later:

1. In the MyGarage Supabase project (never HQ/Fleet/Partner): new project → `sql/install.sql`; existing v2.x pilot project → `sql/05_connect.sql` only.
2. Deploy: `supabase functions deploy robotik-connect`. Secrets: `MYGARAGE_ORIGIN=https://robotikfix.github.io` (no trailing slash). Partner secrets only after contracts: `MYCOVER_BASE_URL`, `MYCOVER_API_KEY`, `CURACEL_BASE_URL`, `CURACEL_API_KEY`, `VERIFYME_BASE_URL`, `VERIFYME_API_KEY`.
3. In `config.js` add `url`, `key` (publishable/anon only) and `connectUrl: 'https://<project>.supabase.co/functions/v1/robotik-connect'`. Optional `renewFees: { vlicence: 0, roadworthy: 0 }` to show "from ₦…" prices.
4. Staff accounts go in `mg_staff`; staff move requests along with `POST /v1/renewals/{id}/status` — strict order, `amount` required for Quoted, `payment_ref` required for Paid (enforced in the database).

## Testing
The status rules in `sql/05_connect.sql` were tested on PostgreSQL 16 with stubbed auth. No live Supabase deployment yet. Test with two owner accounts and one staff account: owners must not see each other's requests; owners can only cancel; only staff can set Quoted/Paid/Ready/Delivered.
