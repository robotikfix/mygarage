# Robotik MyGarage v5.5.1 — private beta: deployment and running the test

## v5.5.1: private beta deployment, in order
1. **Staging first** (`docs/STAGING.md`): create a separate MyGarage staging Supabase project, then run `sql/install.sql` (01–24, unchanged since v5.3.2) and deploy the edge functions with staging secrets.
2. **AI server** (optional for the beta; without it Robotik AI gives built-in answers only): `deploy/ai-gateway/README.md`, with `SUPABASE_PROJECTS` set to the **staging** project. Then set `aiServer` in `config.js` and add the address to `connect-src` in `index.html` and `deploy/vps`.
3. **Vehicle pictures:** leave `imaginKey` empty until IMAGIN.studio's licence and a domain-restricted key are in writing.
4. **Acceptance:** complete every v5.5.1 section of `docs/STAGING_ACCEPTANCE_REPORT.md` (AI server, AI documents and consent, Android and iPhone, live isolation and MFA, cloud backup and restore). Have a qualified technician sign off `simlab/ai_cases/cases.json`.
5. **Production:** only after staging is signed off, repeat steps 1–2 on the production project, publish (GitHub Pages or the VPS) and invite testers. Testers must not upload sensitive documents or make real payments. Insurance sales and live payments stay off.
6. **Rollback:** the app has no database change in v5.5.1, so reverting the web files to v5.5.0 is enough. Phones keep their data, and manuals already moved into the encrypted store stay there (v5.5.0 ignores them).


## Knowing who is testing
- **Invite list:** keep your own list of who you invited (name, phone, Android or iPhone).
- **QR scans:** the tracked QR post (code `beta-sq`) shows, in Beta feedback → QR code scans, how many times it opened the app and on how many phones. This needs the cloud project; until then, each phone keeps its count and sends it later.
- **Feedback and sign-ins:** beta reports and sign-ins also show active testers.

## 1. Before you invite anyone
1. **Staging first.** Deploy v5.3.2 to a staging MyGarage project and pass `docs/BETA_ACCEPTANCE.md` (`docs/STAGING.md` has the steps). Only then repeat on the production MyGarage project. Use the separate MyGarage project, never the workshop, HQ or Fleet Cloud ones.

   **Database:**

   | Project has | Run |
   |---|---|
   | nothing (new project) | `sql/install.sql` (01–24) |
   | v3.9 (01–05) | `sql/upgrade_v4.sql` (06–24) |
   | v4.0 (01–14) | `sql/upgrade_v4_1.sql` (15–24) |
   | v4.1 (01–19) | `sql/upgrade_v5_2.sql` (20–24) |
   | first v5.2 package (01–20) | `sql/migration_21_standalone.sql`, then `sql/upgrade_v5_2_1.sql` (22–24). See `docs/MIGRATION_21.md` |
   | v5.2 with security review (01–21) | `sql/upgrade_v5_2_1.sql` (22–24) |
   | v5.2.1 or v5.3 (01–22) | `sql/upgrade_v5_3_1.sql` (23–24) |
   | v5.3.1 (01–23) | `sql/upgrade_v5_3_2.sql` (24, QR scan counter) |

   Migration 20 created the private `feedback` bucket, the `mg_feedback` table, `mg_feedback_submit`, `mg_feedback_update`, the summary view and a 2-year retention rule. Migration 22 (v5.2.1) adds:
   - server-side rate limits, counted atomically (10 an hour per network address when not signed in, 300 an hour for all anonymous reports, 30 an hour per signed-in user);
   - a `contact_consent` column; contact details stored before consent was asked are cleared;
   - `mg_feedback_attach`, so a screenshot kept on the phone while offline is attached later to the same report;
   - partner-callback deduplication (`mg_partner_events`) and allowed status changes for insurance referrals;
   - reviews readable by the public only through `mg_public_reviews` (no owner ids).
2. **Edge functions:** redeploy all functions (the v5.2 and v5.2.1 hardening is in the shared code). **Staff:** each staff member sets up the authenticator app at their first sign-in (migration 23). Make sure `CRON_SECRET` and `OFFLINE_DATA_SECRET` are each at least 32 random characters; shorter values are now refused.
3. **App:** publish the files (GitHub Pages: push to `main`). Phones that already have MyGarage show **Update now**. New testers go through the three setup steps and the setup checklist; ask them in feedback whether it was clear and whether they finished it. Phones holding paper copies without a PIN then ask the tester to set one (**Secure your papers**); nothing is lost. Tell testers to expect this and to choose a PIN they will remember — **a forgotten PIN cannot be recovered**, only the cloud backup (with its own password or recovery code) can bring the records back.
4. **Staff:** give the people who will triage reports the `support` role (More → control centre → Staff & roles; it needs a second admin's approval). Reports appear in the control centre under **Beta feedback**.
5. **Insurance sales stay OFF** (`mg_settings.insurance_sales.enabled = false`). Car hire, leasing and hotels remain suspended.

## 2. Inviting testers
- Send the beta invitation with the link `https://robotikfix.github.io/mygarage/`. Ask testers to:
  - open it in Chrome (Android) or Safari (iPhone);
  - tap **Install** (Android) or **Share → Add to Home Screen** (iPhone);
  - add at least one vehicle and one paper.
- Recommended group: 20–40 testers, mixed between owners and drivers, Android and iPhone, light users and fleet users.

## 3. The look test (A/B)
- On first open, each phone is given the **Restrained** or the **Colour** look at random, 50/50. The choice is saved as `settings.look` and the date as `settings.lookSince`.
- Testers can switch in **More → Settings → Look**. Every report records which look the tester had (`device.look`), so you can compare:

```sql
select device->>'look' as look, kind, count(*) from mg_feedback group by 1, 2 order by 1, 2;
```

- After one or two weeks, also ask each tester three questions: which look they have, how often they open the app, and whether they could find what they needed quickly.

## 4. How testers report problems
- **More → Beta feedback & bug report**, or search "bug" or "feedback".
- They choose a type: Something is broken, Idea or request, Hard to use, or I like this.
- For bugs they also choose a severity: Small annoyance, Gets in my way, I can't do what I need, or Lost data, money or security problem.
- They can attach a screenshot. Screenshots are uploaded only when the tester is signed in, into their own private folder. If the report cannot be uploaded now (offline, or not signed in), the screenshot is kept **encrypted under the tester's PIN** and attached once it is sent.
- Contact details (name and phone) go with the report **only if the tester ticks** "I agree that Robotik Fix may contact me". The box starts unticked.
- Each report automatically includes:
  - app version, look, theme, screen and window size, browser;
  - online or offline, installed or not;
  - the screen they were on;
  - the last JavaScript error.

  It never includes their records, papers or photos. The tester can see exactly what is sent under "Technical details".
- **Offline or no cloud:** the report is kept on the phone and sent automatically when the phone is back online. A **Send on WhatsApp** button goes straight to Robotik Fix.

## 5. Triage routine (support role)
| When | Do |
|---|---|
| Daily | Control centre → Beta feedback → **New**. Set each to Triaged with priority P1–P4 and a note. |
| P1 (lost data, money, security) | Fix or roll back within 24 h. Tell the tester (their phone number is on the report only if they ticked the consent box). |
| Weekly | Review **Open**. Mark Fixed, Won't fix or Duplicate once released. |

Every status change is written to the append-only audit log.

## 6. Checks before widening the beta
- [ ] `simlab/run_all.sh` passes. See `simlab/results/REPORT.md`.
- [ ] `docs/BETA_ACCEPTANCE.md` is signed off on staging, including the two-user isolation run of `simlab/staging/smoke.py`.
- [ ] A test report sent from a real Android phone and a real iPhone appears in the control centre.
- [ ] A screenshot from a signed-in tester opens for staff, and a different user cannot open it.
- [ ] Both looks have been seen on a real low-end Android phone (for example 2 GB RAM, 720p screen).
- [ ] The privacy notice mentions beta reports. `privacy.html` now has a "Beta feedback and bug reports" row and a 2-year retention line. Have it reviewed by your DPO or lawyer.

## 7. Rollback
- **The app** is static files. Re-publish the previous release (git tag or the v5.1 ZIP).
- **The database:** migration 20 only adds objects. To remove them:

```sql
drop function if exists mg_feedback_submit(jsonb), mg_feedback_update(uuid,text,text,text,text), mg_feedback_purge();
drop view if exists mg_feedback_summary;
drop table if exists mg_feedback;
```

  The `feedback` bucket can be emptied and deleted in the Supabase dashboard.
