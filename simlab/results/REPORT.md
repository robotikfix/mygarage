# SIMLAB results — Robotik MyGarage v4.0

Run: 2026-12-14 21:43 WAT on Linux x86_64, PostgreSQL 16.15, deno 2.9.9 (stable, release, x86_64-unknown-linux-gnu)

| Suite | Result |
|---|---|
| 1. Database — fresh install | 78 passed, 0 failed |
| 1. Database — v3.9 → v4.0 upgrade | 78 passed, 0 failed |
| 2. Edge functions (Deno) | 17 passed, 0 failed |
| 3. End-to-end (browsers + DB + functions) | 47 passed, 0 failed |
| 4. v3.9 regression (6 suites) | all passed, no JavaScript errors |

## End-to-end checks

- PASS baseline — v3.9 records, 29 original service tiles and 3D interface intact
- PASS auth — owner signs in; session refresh token kept
- PASS 5 whatsapp — owner opts in to WhatsApp alerts (consent stored with time)
- PASS 1 backup — backup on: snapshot + original attachment uploaded and indexed
- PASS 1 backup — cloud copy is ciphertext (no readable records)
- PASS 1 backup — only the password-wrapped key is stored on the server
- PASS 1 backup — automatic: a change is backed up without pressing anything
- PASS 3 registry — insurance paper registered (version 1) with file in the private bucket
- PASS 3 registry — renewed paper becomes version 2; version 1 kept unchanged
- PASS 2 invites — owner sends a server-issued invite on WhatsApp; only its hash is stored
- PASS 2 invites — driver creates account and accepts → server assignment
- PASS 2 invites — same link refused on a second phone (globally single-use)
- PASS 4 offline — driver receives signed 48 h offline grant and the verified paper file
- PASS 4 offline — papers open offline from the Vehicle Wallet
- PASS 4 offline — tampered grant is rejected by the public key check
- PASS 4 offline — expired grant hides the papers until renewed
- PASS 4 offline — grant renews automatically when online
- PASS 4 sync — driver records reach the server automatically (owner/vehicle set by server)
- PASS 4 sync — owner receives fuel + incident from Musa and acknowledges
- PASS 4 sync — driver's phone shows them as received by the owner
- PASS 5 whatsapp — daily job queues the 7-day insurance expiry reminder
- PASS 5 whatsapp — wa-send delivers approved templates via the Cloud API (incident alert, expiry reminder)
- PASS 5 whatsapp — read receipt from Meta updates the message status
- PASS 5 whatsapp — forged webhook rejected
- PASS 6 delivery — owner requests delivery of the registered paper
- PASS 6 delivery — wrong code refused
- PASS 6 delivery — code from receiver's WhatsApp + photo → Delivered with proof
- PASS 6 delivery — owner sees the tracking trail
- PASS 7 portal — unverified applicant is not public
- PASS 7 portal — staff cannot verify without CAC/ID on file
- PASS 7 portal — staff verifies after reviewing the CAC certificate
- PASS 7 portal — verified provider and price appear on the public portal (no sign-in)
- PASS 9 commerce — owner books the verified provider
- PASS 9 commerce — quotation totals computed by server: ₦25,000 + 7.5% VAT = ₦26,875
- PASS 5 whatsapp — quotation sent on WhatsApp with Accept/Decline quick-reply buttons
- PASS 9 commerce — owner accepts the quotation in the app
- PASS 9 commerce — Pay opens Paystack checkout for the server amount (2,687,500 kobo)
- PASS 9 commerce — signed Paystack webhook (re-verified with Paystack) marks paid; ledger + receipt
- PASS 9 commerce — back from checkout the app opens Bookings & pay with the paid status
- PASS 9 commerce — forged Paystack webhook rejected
- PASS 9 commerce — staff refund ₦5,000 sent to Paystack and recorded
- PASS 9 commerce — refund webhook → partially refunded; ledger net ₦21,875
- PASS 9 commerce — reconciliation view flags the payment as awaiting Paystack settlement
- PASS 9 commerce — hourly reconcile job runs (settlement import)
- PASS 2 invites — owner ends access → driver cannot renew; papers locked
- PASS 1 backup — new phone: records and original photo restored from the encrypted cloud backup
- PASS quality — no JavaScript errors in any browser

## Database checks (fresh install)

- PASS 07 backup — owner cannot write into another owner's backup folder
- PASS 07 backup — other owner sees no backup keys, index rows or files
- PASS 07 backup — invalid object id rejected
- PASS 08 invites — token is random and only its hash is stored
- PASS 08 invites — owner cannot accept own invite
- PASS 08 invites — other owner cannot invite to a vehicle they do not own
- PASS 08 invites — signed-in driver accepts invite → server creates assignment
- PASS 08 invites — same invite cannot be used again by anyone (global single use)
- PASS 08 invites — unknown token rejected
- PASS 08 invites — expired invite rejected
- PASS 08 invites — driver not assigned cannot send records
- PASS 08 records — owner and vehicle are set by the server, not the phone
- PASS 08 records — driver can see the assigned vehicle
- PASS 08 records — owner receives the driver's record and can acknowledge it
- PASS 11 notify — driver incident queues a WhatsApp alert to the owner
- PASS 09 registry — version must use the server's storage path
- PASS 09 registry — version 1 added
- PASS 09 registry — version 2 added (renewal)
- PASS 09 registry — exact retry of version 2 is idempotent (no duplicate version)
- PASS 09 registry — versions cannot be edited
- PASS 09 registry — assigned driver sees the current document and can read its file
- PASS 10 sync — driver manifest lists the assignment and the document
- PASS 09 registry — another owner sees nothing
- PASS 09 registry — cancelling needs a reason
- PASS 09 registry — cancelled document takes no new versions
- PASS 09 registry — driver loses access to a cancelled document and its file
- PASS 09 registry — audit trail: created, 2 versions, cancelled, reinstated
- PASS 09 registry — audit trail cannot be edited even by direct SQL
- PASS 11 notify — apps cannot queue arbitrary WhatsApp messages
- PASS 11 notify — apps cannot run the expiry job
- PASS 11 notify — daily job queues expiry reminder 7 days before
- PASS 11 notify — reminder is not duplicated when the job runs twice
- PASS 11 notify — delivery receipts move sent → delivered → read and never backwards
- PASS 11 notify — owner without WhatsApp consent is skipped, not messaged
- PASS 12 delivery — owner cannot dispatch
- PASS 12 delivery — rider cannot skip Picked up
- PASS 12 delivery — code goes to the recipient on WhatsApp; only its hash is stored
- PASS 12 delivery — proof photo is required
- PASS 12 delivery — wrong code is refused
- PASS 12 delivery — right code + photo + name → Delivered
- PASS 12 delivery — owner sees full tracking trail
- PASS 12 delivery — document history records the delivery
- PASS 13 portal — pending provider is not on the public portal
- PASS 13 portal — provider cannot verify itself
- PASS 13 portal — verification needs CAC or ID on file
- PASS 13 portal — verified provider appears publicly without private fields
- PASS 14 catalog — public portal can read a verified provider's price list without signing in
- PASS 14 bookings — owner cannot mark own booking completed
- PASS 14 quotes — provider cannot send a quote to someone without a booking
- PASS 14 quotes — quote must match the booking's customer
- PASS 14 quotes — server computes subtotal, 7.5% VAT and total
- PASS 14 quotes — customer cannot see a draft
- PASS 14 quotes — sent quotation is locked (edit changes nothing)
- PASS 14 quotes — quote alert has Accept/Decline WhatsApp buttons
- PASS 14 quotes — WhatsApp button from an unknown number does nothing
- PASS 14 quotes — Accept button from the owner's opted-in number accepts the quote
- PASS 14 quotes — replayed webhook is ignored
- PASS 14 payments — customer cannot insert a payment directly
- PASS 14 payments — amount comes from the server (₦26,877.15 = 2,687,715 kobo)
- PASS 14 payments — customer cannot confirm a payment
- PASS 14 payments — webhook with the wrong amount is rejected
- PASS 14 payments — verified webhook marks paid
- PASS 14 payments — duplicate webhook is idempotent
- PASS 14 payments — quotation Paid, ledger charge written, receipt queued
- PASS 14 refunds — refund larger than payment refused
- PASS 14 refunds — refund webhook with nothing open is ignored
- PASS 14 refunds — partial refund → partially_refunded, ledger net ₦21,877.15
- PASS 14 reconciliation — settled payment reconciles ok
- PASS 05 renewals — staff can no longer type Paid
- PASS 05 renewals — verified Paystack payment moves the renewal to Paid
- PASS 11 notify — renewal status changes notify the owner
- PASS 05 renewals — paid renewal cannot be cancelled by the owner (refund instead)
- PASS 08 revoke — revoked driver can no longer send records
- PASS 08 revoke — revoked driver gets an empty manifest (offline authorization cannot be renewed)
- PASS 06 audit — audit log rejects edits
- PASS 06 audit — audit log rejects deletes
- PASS 11 notify — STOP on WhatsApp withdraws consent
- PASS 11 notify — no messages after STOP

## Edge-function checks

- util: Nigerian phone numbers normalised for WhatsApp — ok
- pay-init: wrong origin and signed-out callers are refused — ok
- pay-init: amount comes from the database, not the phone — ok
- paystack-webhook: forged signature rejected, nothing written — ok
- paystack-webhook: valid signature → re-verified with Paystack → mg_payment_verified — ok
- paystack-webhook: refund.processed → mg_refund_webhook — ok
- refund: staff request recorded, Paystack refund sent, failure marked failed — ok
- refund: non-staff refused by the database — ok
- reconcile: cron secret required; stale checkout confirmed; settlement imported — ok
- whatsapp: template message carries parameters and quick-reply buttons — ok
- whatsapp: delivery code uses the authentication template format
- wa-send: not configured → 503; sends claimed rows and records results — ok
- wa-webhook: Meta verification handshake — ok
- wa-webhook: receipts, Accept button and STOP handled; forged call rejected — ok
- whatsapp: interactive button replies parsed too — ok
- notify-cron: needs the cron secret, then queues reminders — ok
- offline-auth: signed 24–48 h grant; tampering and expiry detected — ok
