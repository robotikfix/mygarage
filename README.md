# Robotik MyGarage v3.0 — personal fleet manager (1–10 vehicles)

A clean rebuild of MyGarage for individual vehicle owners. Works fully offline on the phone; the Robotik Fix workshop inbox switches on when config.js is filled in.

## Modules
- Vehicles: 1 minimum, 10 maximum; photo, plate, VIN, tyre size, service schedule (km / months), papers status, history, printable service history.
- Drivers: licence number and expiry, assigned vehicle, guarantor, call/WhatsApp, trips, km and fuel per driver.
- Fuel: litres, amount, price per litre, odometer, full/partial fill -> real km per litre.
- Maintenance & repair: type, what was done, cost, workshop, receipt photo/PDF, next due date/km.
- Insurance & licences: insurance, vehicle licence, roadworthiness, proof of ownership, hackney permit and more, with copies attached.
- Trips: from/to, purpose, driver, start/end odometer (auto-fills, updates mileage), tolls, income.
- Expenses: tolls, parking, wash, fines, towing, accessories.
- Reports: spend by category, 12-month chart, cost per km, km/L, by vehicle, by driver, CSV export, print/PDF.
- Robotik Fix tab: Call / WhatsApp / Email / Map; Ask (quick answers for common faults, WhatsApp with vehicle details, workshop inbox and AI when connected); Documents (job cards, quotations, invoices, reports — approve/decline, mark paid, add to service history); Requests; Inbox sign-in and cloud backup.
- Reminder applets: swipeable cards on Home, a pop-up summary once a day when the app opens, bell badge, snooze / handled, phone notification when the app opens (if allowed), and "Add to calendar" (.ics with alarms 7 days and 1 day before) so reminders fire even when the app is closed.
- Road & trip info: 112 / FRSC 122, papers checklist, pre-trip checklist, roadside help via WhatsApp.
- Settings: reminder lead time, dark mode, JSON backup/restore, import of earlier MyGarage (v2.x) records on the same browser.

## Deploy
Upload index.html, app.js, config.js, sw.js, manifest.webmanifest, icon-192.png, icon-512.png to an HTTPS host (e.g. GitHub Pages).
It replaces the v2.8.7.1 files; earlier local records are offered for import on first open.

## Workshop inbox (optional)
Uses the SAME MyGarage Supabase project and tables as v1.1–v2.8 (cloud.sql + workshop.sql; ai.sql + ask-robotik function for AI). No new SQL.
Put the public URL and anon key in config.js. Staff still issue documents from the existing workshop console (mg_staff account).
Cloud backup uses mg_garages with records = {format:'mygarage-v3', Vehicles:[...], data:{...}} — passes the existing <=10 vehicles check.

## Limits (be honest with customers)
- Records, photos and files stay on the phone (photos/files are not in backups). Encourage regular backups.
- No background push server: reminders appear when the app opens, plus calendar alarms. Real push needs the ops/push worker from v2.3.
- Quick answers are rule-based guidance, not a diagnosis. Quotation approval done offline is recorded on the phone and confirmed via WhatsApp.
- Tested: headless Chrome at phone size (onboarding, all modules, reminders, reports, 10-vehicle limit, dark mode). Not yet tested: real iPhone/Android devices, live Supabase inbox.
