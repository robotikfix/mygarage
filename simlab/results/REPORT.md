# SIMLAB results — Robotik MyGarage v5.2.1

Run: 2026-12-15 16:17 WAT on Linux x86_64, PostgreSQL 16.15, deno 2.9.9 (stable, release, x86_64-unknown-linux-gnu)

| Suite | Result |
|---|---|
| 1. Database — fresh install | 186 passed, 0 failed |
| 1. Database — v3.9 → v5.2.1 upgrade | 186 passed, 0 failed |
| 1. Database — v4.0 → v5.2.1 upgrade | 186 passed, 0 failed |
| 1. Database — v4.1 → v5.2.1 upgrade | 186 passed, 0 failed |
| 1. Database — v5.2 → v5.2.1 upgrade | 186 passed, 0 failed |
| 1. Database — first v5.2 package (01–20) → migration 21 → v5.2.1 | 186 passed, 0 failed |
| 2. Concurrency (parallel sessions) | 11 passed, 0 failed |
| 3. Edge functions (Deno) | 23 passed, 0 failed |
| 4. End-to-end (browsers + DB + functions) | 81 passed, 0 failed |
| 5. App regression (9 suites incl. search, warning lights, Colour/Calm looks) | all passed, no JavaScript errors |
| 6. Accessibility (axe-core, WCAG 2.2 A/AA) | 96 of 96 screens with no WCAG 2.2 A/AA violations (axe-core rules) |
| 6. Responsive (8 screen sizes) | 8 of 8 sizes passed |
| 6. Navigation | 22 of 22 checks passed |
| 6. Performance (Lighthouse + size budget) | all targets met |
| 6. Phone data: v3.0 / v3.9 / v4.4 / v5.1 / v5.2 / v5.2+PIN → v5.2.1 | all 6 releases upgraded without loss |
| 7. v5.2.1 PIN, auto-lock, migration, tokens, feedback | 17 of 17 checks passed |
| 7. v5.2.1 installed PWA: v5.2 → v5.2.1 cache replacement | 8 of 8 checks passed |
| 7. v5.2.1 VPS security headers (CSP frame-ancestors) | 12 of 12 checks passed |

## v5.2.1 security controls

- PASS 2_pin_asked_before_copy_is_kept
- PASS 2_refusing_keeps_no_copy
- PASS 2_copy_kept_encrypted_after_pin
- PASS 2_pin_cannot_be_removed_while_papers_are_kept
- PASS 4_with_pin_refresh_token_only_inside_encrypted_profile
- PASS 4_without_pin_refresh_token_never_written
- PASS 3_legacy_key_without_pin_forces_secure_step
- PASS 3_interrupted_migration_detected
- PASS 3_wrong_pin_cannot_finish
- PASS 3_resumed_with_no_loss
- PASS 5_auto_lock_after_inactivity
- PASS 5_backoff_after_5_wrong_pins_even_the_right_pin_waits
- PASS 5_unlocks_after_the_wait
- PASS 8_contact_consent_unticked_by_default
- PASS 8_no_contact_without_consent
- PASS 7_screenshot_kept_encrypted_until_sent
- PASS 7_screenshot_survives_restart
- PASS v5.2 installed and controlled by its service worker
- PASS "Update now" offered
- PASS running v5.2.1 after the update
- PASS all v5.2 caches deleted, v5.2.1 caches in place
- PASS unprotected paper copy → required "Secure your papers" step
- PASS data kept and now encrypted
- PASS offline after update: the NEW app shell opens
- PASS offline unlock shows the records
- PASS app_has_all_security_headers
- PASS app_works_under_header_csp
- PASS portal.html_headers
- PASS provider.html_headers
- PASS admin.html_headers
- PASS privacy.html_headers
- PASS web_pages_work_under_header_csp
- PASS framing_blocked/index.html
- PASS framing_blocked/admin.html
- PASS framing_blocked/portal.html
- PASS cache_rules
- PASS generated_configs_match_the_source

## Phone-data upgrades (real earlier releases, realistic 2-year history)

- PASS v3.0 → v5.2.1: 661 records, 19 photos/copies, unprotected papers secured with a new PIN and encrypted, all kept
- PASS v3.9 → v5.2.1: 661 records, 19 photos/copies, PIN-locked profile unlocked with the same PIN, all kept
- PASS v4.4 → v5.2.1: 661 records, 19 photos/copies, PIN-locked profile unlocked with the same PIN, all kept
- PASS v5.1 → v5.2.1: 661 records, 19 photos/copies, PIN-locked profile unlocked with the same PIN, all kept
- PASS v5.2 → v5.2.1: 661 records, 19 photos/copies, unprotected papers secured with a new PIN and encrypted, all kept
- PASS v5.2 (PIN) → v5.2.1: 661 records, 19 photos/copies, PIN-locked profile unlocked with the same PIN, all kept

## Performance

- PASS Home (restrained look): performance 100, accessibility 100, best practices 100 (largest paint 0.8 s, layout shift 0.005)
- PASS Home (Colour look): performance 100, accessibility 100, best practices 100 (largest paint 0.8 s, layout shift 0.007)
- PASS First-run welcome: performance 98, accessibility 100, best practices 100 (largest paint 2.3 s, layout shift 0.005)
- PASS Public portal: performance 100, accessibility 100, best practices 100 (largest paint 1.8 s, layout shift 0.001)
- PASS first open downloads 247 KB (JavaScript 137 KB gzip) — budget 400 KB

## Responsive

- PASS small Android 320x640: 22 screens
- PASS Android 360x780: 22 screens
- PASS iPhone 390x844: 22 screens
- PASS large phone 430x932: 22 screens
- PASS tablet portrait 768x1024: 22 screens
- PASS tablet landscape 1024x768: 22 screens
- PASS laptop 1280x800: 22 screens
- PASS desktop 1440x900: 22 screens

## Navigation

- PASS five_tabs 
- PASS tabs_click_and_mark_current 
- PASS papers_card_opens_wallet 
- PASS all_service_tiles_open 
- PASS tiles_opened 24
- PASS no_service_lost 
- PASS wallet_lists_papers 
- PASS wallet_tools_open 
- PASS wallet_row_opens_paper 
- PASS home_needs_attention_max3 
- PASS notification_centre_grouped 
- PASS switch_vehicle_sets_focus 
- PASS documents_card_opens_wallet 
- PASS search_vehicle 
- PASS search_record 
- PASS search_paper 
- PASS search_service 
- PASS search_wallet_action 
- PASS keyboard_activates_tab 
- PASS focus_ring_visible 
- PASS feedback_saved_when_offline 
- PASS feedback_whatsapp_fallback 

## Accessibility (screen by screen)

- PASS calm/light home
- PASS calm/light vehicles
- PASS calm/light vehicle
- PASS calm/light wallet
- PASS calm/light services
- PASS calm/light group
- PASS calm/light more
- PASS calm/light records
- PASS calm/light reports
- PASS calm/light settings
- PASS calm/light drivers
- PASS calm/light fix
- PASS calm/light svc-roadside
- PASS calm/light svc-wallet
- PASS calm/light svc-renew
- PASS calm/light svc-checks
- PASS calm/light notifications
- PASS calm/light switcher
- PASS calm/light feedback
- PASS calm/light form-vehicle
- PASS calm/light form-fuel
- PASS calm/light search
- PASS calm/dark home
- PASS calm/dark vehicles
- PASS calm/dark vehicle
- PASS calm/dark wallet
- PASS calm/dark services
- PASS calm/dark group
- PASS calm/dark more
- PASS calm/dark records
- PASS calm/dark reports
- PASS calm/dark settings
- PASS calm/dark drivers
- PASS calm/dark fix
- PASS calm/dark svc-roadside
- PASS calm/dark svc-wallet
- PASS calm/dark svc-renew
- PASS calm/dark svc-checks
- PASS calm/dark notifications
- PASS calm/dark switcher
- PASS calm/dark feedback
- PASS calm/dark form-vehicle
- PASS calm/dark form-fuel
- PASS calm/dark search
- PASS colour/light home
- PASS colour/light vehicles
- PASS colour/light vehicle
- PASS colour/light wallet
- PASS colour/light services
- PASS colour/light group
- PASS colour/light more
- PASS colour/light records
- PASS colour/light reports
- PASS colour/light settings
- PASS colour/light drivers
- PASS colour/light fix
- PASS colour/light svc-roadside
- PASS colour/light svc-wallet
- PASS colour/light svc-renew
- PASS colour/light svc-checks
- PASS colour/light notifications
- PASS colour/light switcher
- PASS colour/light feedback
- PASS colour/light form-vehicle
- PASS colour/light form-fuel
- PASS colour/light search
- PASS colour/dark home
- PASS colour/dark vehicles
- PASS colour/dark vehicle
- PASS colour/dark wallet
- PASS colour/dark services
- PASS colour/dark group
- PASS colour/dark more
- PASS colour/dark records
- PASS colour/dark reports
- PASS colour/dark settings
- PASS colour/dark drivers
- PASS colour/dark fix
- PASS colour/dark svc-roadside
- PASS colour/dark svc-wallet
- PASS colour/dark svc-renew
- PASS colour/dark svc-checks
- PASS colour/dark notifications
- PASS colour/dark switcher
- PASS colour/dark feedback
- PASS colour/dark form-vehicle
- PASS colour/dark form-fuel
- PASS colour/dark search
- PASS web/light portal.html
- PASS web/dark portal.html
- PASS web/light privacy.html
- PASS web/dark privacy.html
- PASS web/light provider.html
- PASS web/dark provider.html
- PASS web/light admin.html
- PASS web/dark admin.html

## End-to-end checks

- PASS v5.2.1 pin — old records holding a paper copy without a PIN open on the required "Secure your papers" step
- PASS v5.2.1 pin — after securing: records encrypted on the phone, nothing lost
- PASS baseline — v3.9 records, all 31 service tiles intact (v5: flat icons, 6 groups)
- PASS auth — owner signs in; refresh token kept only inside the PIN-encrypted profile
- PASS whatsapp — owner opts in to WhatsApp alerts (consent stored with time)
- PASS backup — one-time recovery code shown (key recovery without Robotik Fix)
- PASS backup — backup on: version 1 + original attachment uploaded and indexed
- PASS backup — cloud copy is ciphertext (no readable records)
- PASS backup — only password- and recovery-wrapped keys are stored on the server
- PASS backup — automatic: a change becomes a new backup version without pressing anything
- PASS registry — insurance paper registered (version 1) with file in the private bucket
- PASS registry — renewed paper becomes version 2; version 1 kept unchanged
- PASS invites — owner sends a server-issued invite on WhatsApp; only its hash is stored
- PASS v5.2.1 pin — driver without a PIN is not given the owner's papers (asked to set a PIN instead)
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
- PASS offline — signing out wipes the owner's papers and their key from the phone (v5.2)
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
- PASS v5.2.1 pin — restoring a backup that holds papers and the backup key asks for a PIN first
- PASS backup — new phone: records and original photo restored from the encrypted cloud backup
- PASS backup — two phones back up from the same version → conflict detected, records joined, nothing lost
- PASS backup — damaged photo in the cloud → restore refused and the phone left untouched (atomic)
- PASS backup — recovery code reset the forgotten password (key re-wrapped, version 2)
- PASS backup — with the new password the full backup restores (records + photo)
- PASS v5.2 feedback — signed-in report reaches the database with app version and is marked sent on the phone
- PASS v5.2 feedback — a tester who never signed in can still send a report (no screenshot, no account)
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
- PASS 9 feedback: 40 simultaneous anonymous reports from one address → exactly 10 accepted, 30 refused, no errors
- PASS 9 feedback: the same report sent 10 times at once is stored once
- PASS 10 partner: the same callback 10 times at once → applied once, 9 duplicates, one audit entry

## Database checks (fresh install; the same suite runs on every upgrade path)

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
- PASS feedback — anyone (not signed in) can send a report
- PASS feedback — retry of the same report returns the same id (no duplicates)
- PASS feedback — empty reports are refused
- PASS feedback — unknown report kinds are refused
- PASS feedback — anonymous visitors cannot read reports
- PASS feedback — severity only kept for bugs; screenshot from someone else's folder dropped
- PASS feedback — a signed-in user sees only their own reports
- PASS feedback — users cannot change report status
- PASS feedback — no direct writes to the table
- PASS feedback — staff see all reports and the summary
- PASS feedback — triage updates status, priority and note; audited
- PASS feedback — rate limit: at most 10 anonymous reports an hour from one network address
- PASS hardening — every SECURITY DEFINER function has a fixed search_path with pg_temp last (or empty)
- PASS hardening — every table in public has row-level security on
- PASS hardening — ledger rows cannot be edited, even by the database owner
- PASS hardening — ledger rows cannot be deleted, even by the database owner
- PASS hardening — ledger cannot be emptied with TRUNCATE
- PASS hardening — audit log cannot be emptied with TRUNCATE
- PASS hardening — internal settings reader is not callable from outside
- PASS hardening — not-signed-in callers cannot reach privileged functions (e.g. create a payment)
- PASS hardening — only the feedback form and RLS helpers remain callable without signing in
- PASS hardening — signed-in users cannot call it either
- PASS isolation — owner A really has data in many tables (so the isolation checks mean something)
- PASS isolation — another owner (B) sees none of owner A's rows in any table
- PASS isolation — an unassigned driver (E) sees none of owner A's rows
- PASS isolation — owner A sees none of owner B's rows
- PASS isolation — a visitor who is not signed in sees no one's rows
- PASS isolation — published reviews stay public through the view, without account ids
- PASS rate limit — a different network address has its own allowance
- PASS rate limit — changing the phone's user-agent does not reset the limit (server decides the bucket)
- PASS consent — contact details are dropped without explicit consent
- PASS consent — contact details are kept only with explicit consent
- PASS rate limit — network addresses are stored only as hashes
- PASS attach — screenshots cannot be attached without signing in
- PASS attach — a screenshot path outside the user's own folder is refused
- PASS attach — a screenshot kept on the phone is attached later to the anonymous report it belongs to
- PASS attach — it cannot be attached twice or to someone else's report
- PASS partner — a signed callback is applied once
- PASS partner — the same event delivered again is ignored (deduplicated)
- PASS partner — policy issued moves forward
- PASS partner — an out-of-order "quoted" after the policy is rejected, not applied
- PASS partner — a cancelled policy cannot come back
- PASS partner — the direct update path enforces the same rules
- PASS partner — every event and its outcome is recorded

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
- partner-webhook: signed, fresh callback updates the referral; unsigned, unstamped or replayed refused — ok
- partner-verify: official links until AutoReg / inspection partners are connected — ok
- hardening: short cron secret refused; unexpected errors are hidden; bad JSON is a 400 — ok
