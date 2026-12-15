# SIMLAB results — Robotik MyGarage v5.0

Run: 2026-12-15 10:06 WAT on Linux x86_64, PostgreSQL 16.15, deno 2.9.9 (stable, release, x86_64-unknown-linux-gnu)

| Suite | Result |
|---|---|
| 1. Database — fresh install | 142 passed, 0 failed |
| 1. Database — v3.9 → v4.1 upgrade | 142 passed, 0 failed |
| 1. Database — v4.0 → v4.1 upgrade | 142 passed, 0 failed |
| 2. Concurrency (parallel sessions) | 8 passed, 0 failed |
| 3. Edge functions (Deno) | 22 passed, 0 failed |
| 4. End-to-end (browsers + DB + functions) | 74 passed, 0 failed |
| 5. App regression (8 suites incl. search, warning lights) | all passed, no JavaScript errors |

## End-to-end checks

- PASS baseline — v3.9 records, all 31 service tiles intact (v5: flat icons, 6 groups)
- PASS auth — owner signs in; session refresh token kept
- PASS whatsapp — owner opts in to WhatsApp alerts (consent stored with time)
- PASS backup — one-time recovery code shown (key recovery without Robotik Fix)
- PASS backup — backup on: version 1 + original attachment uploaded and indexed
- PASS backup — cloud copy is ciphertext (no readable records)
- PASS backup — only password- and recovery-wrapped keys are stored on the server
- PASS backup — automatic: a change becomes a new backup version without pressing anything
- PASS registry — insurance paper registered (version 1) with file in the private bucket
- PASS registry — renewed paper becomes version 2; version 1 kept unchanged
- PASS invites — owner sends a server-issued invite on WhatsApp; only its hash is stored
- PASS invites — driver creates account and accepts → server assignment
- PASS invites — same link refused on a second phone (globally single-use)
- PASS offline — driver receives a device-bound signed 48 h grant and the paper, encrypted on the phone
- PASS offline — grant registered on the server for audit and revocation
- PASS offline — same token refused on another phone (device binding)
- PASS offline — clock turned back → papers locked
- PASS offline — papers open offline from the Vehicle Wallet
- PASS offline — tampered grant is rejected by the public key check
- PASS offline — expired grant locks AND wipes the papers and their key
- PASS offline — grant renews automatically when online
- PASS sync — driver records reach the server automatically (owner/vehicle set by server)
- PASS sync — owner receives fuel + incident from Musa and acknowledges
- PASS sync — driver's phone shows them as received by the owner
- PASS whatsapp — daily job queues the 7-day insurance expiry reminder
- PASS whatsapp — wa-send delivers approved templates via the Cloud API (incident alert, expiry reminder)
- PASS whatsapp — read receipt from Meta updates the message status
- PASS whatsapp — forged webhook rejected
- PASS delivery — owner requests delivery of the registered paper
- PASS delivery — wrong code refused
- PASS delivery — code from receiver's WhatsApp + photo → Delivered with proof
- PASS delivery — owner sees the tracking trail
- PASS portal — unverified applicant is not public
- PASS portal — staff cannot verify without CAC/ID on file
- PASS maker-checker — verification is only a request until a second officer approves
- PASS maker-checker — the requester sees no Approve button on their own request
- PASS portal — a second officer approves → provider verified
- PASS roles — operations staff get operations tabs only (no payments, providers, privacy, staff)
- PASS portal — verified provider and price appear on the public portal (no sign-in)
- PASS commerce — owner books the verified provider
- PASS commerce — quotation totals computed by server: ₦25,000 + 7.5% VAT = ₦26,875
- PASS whatsapp — quotation sent on WhatsApp with Accept/Decline quick-reply buttons
- PASS commerce — owner accepts the quotation in the app
- PASS commerce — Pay opens Paystack checkout for the server amount (2,687,500 kobo)
- PASS commerce — signed Paystack webhook (re-verified with Paystack) marks paid; ledger + receipt
- PASS commerce — back from checkout the app opens Bookings & pay with the paid status
- PASS commerce — forged Paystack webhook rejected
- PASS commerce — refund request waits for a second finance officer — nothing sent yet
- PASS commerce — approved refund ₦5,000 sent to Paystack and recorded
- PASS commerce — refund webhook → partially refunded; ledger net ₦21,875
- PASS commerce — reconciliation view flags the payment as awaiting Paystack settlement
- PASS commerce — hourly reconcile job runs (settlement import)
- PASS complaints — customer reports a problem on the booking (7-day answer deadline)
- PASS complaints — provider answers in its dashboard
- PASS complaints — support decides; customer sees the outcome in the app
- PASS reviews — verified-customer rating appears on the public portal
- PASS commission — 10% commission on the pre-VAT price; provider share recorded
- PASS payouts — provider bank account only usable after Robotik Fix approves it
- PASS payouts — payout = provider share after the refund, approved by a second person, marked paid
- PASS controls — all financial controls show 0 exceptions
- PASS insurance — app explains insurance is only via licensed insurers after regulatory clearance
- PASS payments — only one Paystack transaction was ever opened for the quotation
- PASS privacy — customer downloads all their data (server + phone) in one file
- PASS privacy — approved erasure: login anonymised by the privacy worker, request completed
- PASS invites — owner ends access → driver cannot renew; papers locked and wiped
- PASS offline — server marks the driver's live grant revoked
- PASS backup — new phone: records and original photo restored from the encrypted cloud backup
- PASS backup — two phones back up from the same version → conflict detected, records joined, nothing lost
- PASS backup — damaged photo in the cloud → restore refused and the phone left untouched (atomic)
- PASS backup — recovery code reset the forgotten password (key re-wrapped, version 2)
- PASS backup — with the new password the full backup restores (records + photo)
- PASS caching — admin and provider pages are never stored on the device
- PASS caching — offline: admin shows "never stored", portal shows last copy, app shell still works
- PASS quality — no JavaScript errors in any browser

## Concurrency checks

- PASS invite: 10 simultaneous accepts → exactly 1 succeeds
- PASS payments: 20 simultaneous taps → 1 payment, 1 reference
- PASS webhook: 10 simultaneous deliveries → processed once
- PASS duplicates: two checkouts paid simultaneously → 1 ok + 1 duplicate auto-refunded
- PASS refunds: 8 simultaneous ₦10,000 requests on ₦25,000 → at most 2 accepted
- PASS approvals: double approval → executed once
- PASS backups: 6 phones commit on top of v1 at once → 1 new version, 5 conflicts
- PASS delivery code: brute force in parallel is capped — even the right code is refused after 5 failures

## Database checks (fresh install)

- PASS backup — owner cannot write into another owner's backup folder
- PASS backup — other owner sees no backup keys, index rows or files
- PASS backup — invalid object id rejected
- PASS invites — token is random and only its hash is stored
- PASS invites — owner cannot accept own invite
- PASS invites — other owner cannot invite to a vehicle they do not own
- PASS invites — signed-in driver accepts invite → server creates assignment
- PASS invites — same invite cannot be used again by anyone (global single use)
- PASS invites — unknown token rejected
- PASS invites — expired invite rejected
- PASS invites — driver not assigned cannot send records
- PASS records — owner and vehicle are set by the server, not the phone
- PASS records — driver can see the assigned vehicle
- PASS records — owner receives the driver's record and can acknowledge it
- PASS notify — driver incident queues a WhatsApp alert to the owner
- PASS registry — version must use the server's storage path
- PASS registry — version 1 added
- PASS registry — version 2 added (renewal)
- PASS registry — exact retry of version 2 is idempotent (no duplicate version)
- PASS registry — versions cannot be edited
- PASS registry — assigned driver sees the current document and can read its file
- PASS sync — driver manifest lists the assignment and the document
- PASS registry — another owner sees nothing
- PASS registry — cancelling needs a reason
- PASS registry — cancelled document takes no new versions
- PASS registry — driver loses access to a cancelled document and its file
- PASS registry — audit trail: created, 2 versions, cancelled, reinstated
- PASS registry — audit trail cannot be edited even by direct SQL
- PASS notify — apps cannot queue arbitrary WhatsApp messages
- PASS notify — apps cannot run the expiry job
- PASS notify — daily job queues expiry reminder 7 days before
- PASS notify — reminder is not duplicated when the job runs twice
- PASS notify — delivery receipts move sent → delivered → read and never backwards
- PASS notify — owner without WhatsApp consent is skipped, not messaged
- PASS delivery — owner cannot dispatch
- PASS delivery — rider cannot skip Picked up
- PASS delivery — code goes to the recipient on WhatsApp; only its hash is stored
- PASS delivery — proof photo is required
- PASS delivery — wrong code is refused
- PASS delivery — right code + photo + name → Delivered
- PASS delivery — owner sees full tracking trail
- PASS delivery — document history records the delivery
- PASS portal — pending provider is not on the public portal
- PASS portal — provider cannot verify itself
- PASS portal — verification needs CAC or ID on file
- PASS maker-checker — maker cannot approve their own provider verification
- PASS maker-checker — requested verification has no effect until approved
- PASS portal — verified provider appears publicly without private fields
- PASS catalog — public portal can read a verified provider's price list without signing in
- PASS bookings — owner cannot mark own booking completed
- PASS quotes — provider cannot send a quote to someone without a booking
- PASS quotes — quote must match the booking's customer
- PASS quotes — server computes subtotal, 7.5% VAT and total
- PASS quotes — customer cannot see a draft
- PASS quotes — sent quotation is locked (edit changes nothing)
- PASS quotes — quote alert has Accept/Decline WhatsApp buttons
- PASS quotes — WhatsApp button from an unknown number does nothing
- PASS quotes — Accept button from the owner's opted-in number accepts the quote
- PASS quotes — replayed webhook is ignored
- PASS payments — customer cannot insert a payment directly
- PASS idempotency — second tap / second tab reuses the open checkout (one payment)
- PASS idempotency — same idempotency key returns the same payment
- PASS payments — amount comes from the server (₦26,877.15 = 2,687,715 kobo)
- PASS payments — customer cannot confirm a payment
- PASS payments — webhook with the wrong amount is rejected
- PASS payments — verified webhook marks paid
- PASS payments — duplicate webhook is idempotent
- PASS payments — quotation Paid, ledger charge written, receipt queued
- PASS refunds — refund larger than payment refused
- PASS maker-checker — refund waits for a second person
- PASS maker-checker — finance maker cannot approve own refund
- PASS roles — operations staff cannot request refunds
- PASS roles — operations staff cannot approve a refund
- PASS maker-checker — approved refund goes to Paystack queue
- PASS refunds — refund webhook with nothing open is ignored
- PASS refunds — partial refund → partially_refunded, ledger net ₦21,877.15
- PASS reconciliation — settled payment reconciles ok
- PASS renewals — staff can no longer type Paid
- PASS renewals — verified Paystack payment moves the renewal to Paid
- PASS notify — renewal status changes notify the owner
- PASS renewals — paid renewal cannot be cancelled by the owner (refund instead)
- PASS offline — server refuses an offline authorization longer than 48 h
- PASS offline — driver's phone sees its grant as valid
- PASS revoke — revoked driver can no longer send records
- PASS revoke — revoked driver gets an empty manifest (offline authorization cannot be renewed)
- PASS audit — audit log rejects edits
- PASS audit — audit log rejects deletes
- PASS notify — STOP on WhatsApp withdraws consent
- PASS notify — no messages after STOP
- PASS offline — ending the driver's access revokes the live offline authorization at once
- PASS offline — another user cannot query someone else's grant
- PASS backup — first version committed
- PASS backup — phone A continues from version 1 → version 2
- PASS backup — phone B still on version 1 gets a conflict, not an overwrite
- PASS backup — snapshot path must be inside the owner's folder
- PASS backup — last 10 versions kept; older files queued for deletion
- PASS backup — another owner sees none of these versions
- PASS duplicates — stale checkout is superseded by the new one
- PASS duplicates — customer completes the OLD checkout → accepted as the payment
- PASS duplicates — then the NEW checkout too → flagged duplicate
- PASS duplicates — duplicate gets an automatic full refund; order paid once
- PASS controls — finance control flags the duplicate until it is refunded
- PASS controls — after the refund all finance controls are clean
- PASS idempotency — a paid order cannot be paid again
- PASS insurance — staff cannot quote an insurance premium (no premium collection)
- PASS insurance — insurance checkout refused while sales are not cleared
- PASS insurance — activation needs the regulator's clearance reference
- PASS insurance — the same admin cannot switch insurance sales on alone
- PASS insurance — after clearance + approved partner: customer goes to the insurer's own checkout
- PASS insurance — insurance premium still cannot be paid through MyGarage
- PASS licences — insurance agent cannot be verified without a NAICOM licence
- PASS licences — provider cannot mark its own licence verified
- PASS licences — licensed agent listed after licence check and second approval
- PASS licences — expired licence → provider disappears from the portal automatically
- PASS commission — 10% commission on the pre-VAT price; earnings balance
- PASS commission — refund reverses provider earning and commission proportionally
- PASS complaints — provider sees and answers the complaint
- PASS payouts — payout account needs approval (bank-change fraud control)
- PASS payouts — earnings under an open complaint are held
- PASS disputes — dispute decided with a refund approved by finance (two people)
- PASS payouts — payout = provider share after both refunds
- PASS payouts — nothing can be paid out twice
- PASS controls — finance controls clean after payout
- PASS payouts — provider sees its statement and payout
- PASS reviews — no review before the job is completed
- PASS reviews — one review per booking
- PASS reviews — rating shows on the public portal
- PASS roles — nobody can change their own roles
- PASS roles — the staff member concerned cannot approve their own promotion
- PASS roles — role change applied after second admin approves
- PASS approvals — decided approvals cannot be altered, even directly
- PASS privacy — consent history recorded (opt-in and STOP)
- PASS privacy — customer can export all their server data
- PASS privacy — one open erasure request at a time
- PASS privacy — staff without the privacy role cannot approve erasure
- PASS privacy — erasure removes profile and queues login + files for removal
- PASS privacy — request completed once files and login are removed
- PASS retention — retention job runs and reports each category
- PASS retention — records past retention removed; recent ones kept
- PASS incidents — 72-hour regulator deadline tracked (overdue shown)
- PASS incidents — personal-data breach cannot be closed before regulator notification
- PASS incidents — closed after notification recorded

## Edge-function checks

- util: Nigerian phone numbers normalised for WhatsApp — ok
- pay-init: wrong origin and signed-out callers are refused — ok
- pay-init: amount comes from the database, not the phone — ok
- pay-init: repeated tap with the same idempotency key reuses the checkout — no second Paystack call — ok
- paystack-webhook: forged signature rejected, nothing written — ok
- paystack-webhook: valid signature → re-verified with Paystack → mg_payment_verified — ok
- paystack-webhook: refund.processed → mg_refund_webhook — ok
- refund: only finance staff can send; only APPROVED refunds go to Paystack — ok
- refund: Paystack failure marks the refund failed — ok
- reconcile: cron secret required; stale checkout confirmed; settlement imported — ok
- whatsapp: template message carries parameters and quick-reply buttons — ok
- whatsapp: delivery code uses the authentication template format
- wa-send: not configured → 503; sends claimed rows and records results — ok
- wa-webhook: Meta verification handshake — ok
- wa-webhook: receipts, Accept button and STOP handled; forged call rejected — ok
- whatsapp: interactive button replies parsed too — ok
- notify-cron: needs the cron secret, then queues reminders — ok
- offline-auth: device-bound signed grant registered on the server; every tampering rejected — ok
- privacy-worker: removes queued files and anonymises the login, reports each item — ok
- insurance: checkout refused by the database until regulatory clearance; then partner-hosted — ok
- partner-webhook: signed callback updates the referral; unsigned refused — ok
- partner-verify: official links until AutoReg / inspection partners are connected — ok

## v5.0 interface checks

- Lighthouse 12 (mobile, simulated slow 4G), Home with a vehicle: Performance 100, Accessibility 100, Best practices 100 (first paint 0.7 s, largest paint 0.8 s, layout shift 0.011)
- Lighthouse 12, first-run welcome screen: Performance 98, Accessibility 100, Best practices 100
- Screens checked at 390 px and 320 px wide (Home, Services, a group, Vehicle, Account, Records, reminders, dark mode): nothing cut off, no JavaScript errors
