# Robotik MyGarage v3.9 — security release

Free app for owners of 1–10 vehicles, by Robotik Fix Automobile Services Ltd., 142 Lekki-Epe Expressway, Ikate, Lekki, Lagos · 0803 251 6258.
Live at https://robotikfix.github.io/mygarage/

## Files
| File | Purpose |
| --- | --- |
| `index.html` | App shell, styles, Content Security Policy |
| `security.js` | Profiles, PIN encryption, signed driver links, wallet and backup crypto, import validation, erase |
| `services.js` | 28 service pages (tiles, wallets, smart tools, Robotik Fix shop, renewals, driver checks, incidents, driver links) |
| `app.js` | Core app: vehicles, records, reminders, reports, Robotik Fix tab, settings |
| `config.js` | Optional cloud settings (`url`, publishable `key`, `connectUrl`, `email`, `whatsappNumber`) |
| `sw.js` | Offline support with controlled updates |
| `ocr/` | On-phone text reader for SmartScan (Tesseract.js 5.1.1, Apache-2.0) |
| `manifest.webmanifest`, `rf-*.png`, `logo*.png`, `apple-touch-icon.png` | Install and icons |
| `sql/` | Database scripts (see below) |
| `supabase/functions/robotik-connect/` | Robotik Connect API (edge function) |
| `connect/` | API specification (`openapi.yaml`) and partner notes |

## Deploy
Upload everything to the GitHub Pages repository (robotikfix/mygarage). Phones that already have the app show **"A new version of MyGarage is ready → Update now"**; nothing reloads by itself.

## Security model (audit findings 01–10)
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

## Database (only when switching on the cloud)
Use a **separate** MyGarage Supabase project, never the HQ, Fleet Cloud or Partner Cloud projects.
- New project: run `sql/install.sql` once (this is 01–05 joined).
- Existing v2.x pilot project (already has 01–04): run only `sql/05_connect.sql`.
- Then deploy `supabase/functions/robotik-connect`. Set the secret `MYGARAGE_ORIGIN=https://robotikfix.github.io`, and add partner keys only after contracts are signed.
- In `config.js` set `url`, the publishable `key` (never the service-role key) and `connectUrl`.

## Testing done for v3.9
Done in headless Chromium at phone size, plus PostgreSQL 16 for `05_connect.sql`. Not yet tested: real Android and iPhone devices, and a live Supabase deployment.
