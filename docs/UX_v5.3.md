# Robotik MyGarage v5.3: user-experience review response

**Built on:** v5.2.1, the security and beta release (commit 7a34292).

**Covers:** all 9 areas of the review, plus its 6 priority recommendations.

**Kept unchanged:**
- all 31 service modules;
- the Calm and Colour looks and their 50/50 test;
- the database: no SQL changes in v5.3;
- every v5.2.1 security control.

**Restrictions still in force:**
- no live insurance sales;
- no live payments until staging sign-off;
- car hire, leasing and hotels suspended.

**How each change is tested:**
- **Tested (SIMLAB)** means an automated check in `simlab/ui/ux53.py` (78 checks) or another suite. Those checks fail if the behaviour disappears.
- **Real phone** means it still needs checking on staging: `docs/BETA_ACCEPTANCE.md` section H.

## Priority recommendations
| # | Recommendation | What changed | Tested |
|---|---|---|---|
| 1 | Dates in dd/mm/yyyy | `datefield.js` replaces every browser date picker, in the app and on the staff and provider pages. You type dd/mm/yyyy (slashes are added for you) or pick from MyGarage's own calendar, which starts on Monday. The phone's language or region setting makes no difference. Issue dates now start blank instead of today. | SIMLAB: same text on US-English and Nigerian-English phones; 5 typing styles; impossible dates (31/02) refused; keyboard use |
| 2 | Strong first 5 minutes | Saving the first vehicle opens a checklist: the 4 papers, the last service and a backup. Each step is one short form, and the checklist reopens after each one. Until it is finished, a "Finish setting up" card stays on Home. | SIMLAB |
| 3 | Backup impossible to miss | **Back up now** appears in four places: <ul><li>on Home, when records exist only on the phone;</li><li>as the first item in More;</li><li>as the first card in Settings;</li><li>in Needs attention, after 3 days or 3 records with no backup, or 30 days since the last one.</li></ul>A "What is stored where" sheet explains the phone, the backup file, the cloud and what is never sent. | SIMLAB |
| 4 | Real health score | The score is built from 4 parts and starts low for a new vehicle: <ul><li>papers: 40 points;</li><li>service: 30;</li><li>safety checks and incidents: 20;</li><li>mileage kept up to date: 10.</li></ul>Each part shows what would raise it, with a one-tap fix, both on Home ("How to raise the health score") and on the vehicle page. | SIMLAB: new vehicle under 50; everything in order = 100; an expired paper −10 |
| 5 | Mobile navigation and empty-state buttons | The **+** button (now 56 px) appears on every section where you add things: Home, Vehicles, Wallet, Records and Drivers. Its label says what it adds. Pages leave room so the last item is never hidden under it. During setup, the tabs and header buttons that would lead nowhere are hidden. | SIMLAB (positions, sizes, labels); one-hand reach on a real phone |
| 6 | Validation and document view/replace | Errors stop the save and are shown next to the field; warnings only point things out. A paper's photo or PDF shows as a thumbnail with **View**, **Replace** and **Remove**. Photos open inside the app, over the form. | SIMLAB |

## The nine areas
**1. Onboarding.**
- Three numbered steps: About you → Your vehicle → Papers & service.
- Step 2 is a form on the page itself, not a pop-up over the marketing page. It explains that Home, Wallet and Services open as soon as the vehicle is saved.
- Only the plate and odometer are required, and they are marked. A legend explains the *.
- The nickname is optional; if left blank, MyGarage uses the make and model.
- Make, model and year come first. Less common details sit under "More details (optional)".

**2. Dates.** See priority 1. Smart default: when an insurance, licence or roadworthiness issue date is entered, the expiry is filled in one year later, with a note saying so.

**3. Data entry.** The main forms (vehicle, fuel, service, papers, expenses) show the essential fields first; the rest sit under "More details". Inline checks:

| Field | Check | Effect |
|---|---|---|
| Plate | Nigerian ABC 123 DE format; tidied to capitals and spacing | Warning only |
| Year | 1950 to next year | Stops the save |
| Odometer | Up to 2,000,000 km | Stops the save |
| Odometer | Lower than the current reading | Warning |
| Fuel | Litres; price per litre between ₦200 and ₦3,000 | Warning |
| Dates of records | In the future | Stops the save |
| Expiry | Before the issue date | Stops the save |
| Expiry | Already expired, or more than 10 years away | Warning |
| VIN | 17 characters | Warning |
| Amounts | Commas and ₦ accepted (88,500) | — |

**4. Empty states and discovery.**
- The setup card replaces the "add papers" and "record your last service" reminders, so they are not shown twice.
- Once setup is done, "Do more with MyGarage" suggests 2 relevant features: Checkpoint wallet, Compliance centre, Reports, Drivers or Driver's check. Each can be dismissed.

**5. Mobile.** See priority 5.

**6. Backup.** See priority 3. The text "Encrypted on your phone" is now explained in plain words.

**7. Polish.**
- **One banner at a time.** The update notice comes first, then offline, then install. The install banner never shows during setup or on the first day, and stays away for 7 days once closed.
- **Reminders pop-up.** It does not open by itself on the first day.
- **Toasts** sit above the **+** button.
- **Search** is unchanged and still on Home and in the header.

**8. Accessibility.**
- Every pop-up is a proper modal dialog, named by its title, with a Close button. Tab stays inside it, Escape closes it, and focus returns to the button that opened it.
- On phones the keyboard no longer pops up by itself when a form opens.
- The calendar works with arrow keys, Page Up/Down, Enter and Escape.
- Form errors are announced to screen readers and linked to their fields.
- axe-core (WCAG 2.2 A/AA) found no violations on 13 new screens. The existing 96 screens still pass.
- The offline notice says that records are saved on the phone, and announces "Back online".

**9. Trust.**
- The Robotik Fix screen explains, in 3 steps, what happens after you ask. It says exactly what a WhatsApp message contains, and that you see it before sending. It also says nothing is booked or charged until you agree a quotation, and that papers and photos stay on the phone.
- The privacy notice opens with a plain table: "Stays on your phone" next to "Leaves your phone only when you choose".

## Files changed
- **New:** `datefield.js`, `simlab/ui/ux53.py`, `docs/UX_v5.3.md`.
- **Changed:**
  - `app.js`: forms, onboarding, health score, setup, backup, discovery, dialogs, offline notice, trust text;
  - `index.html`: styles and the offline notice;
  - `services.js`: icons, export date;
  - `sw.js`: v5.3 caches;
  - `privacy.html`, `admin.html`, `provider.html`, `portal.html`: asset versions and the date field.
- **Tests adapted:**
  - `simlab/regression/chk.py` types the date as dd/mm/yyyy;
  - `simlab/ui/pwa_upgrade.py` now upgrades from both v5.2 and v5.2.1;
  - `simlab/ui/upgrade_data.py` adds v5.2.1 phone data;
  - `simlab/ui/perf.py` counts `datefield.js` in the size budget.

## Still to check on real phones (BETA_ACCEPTANCE section H)
- Typing dates with the Android and iPhone number keyboards.
- Reaching the + button one-handed on a large phone.
- TalkBack and VoiceOver on the calendar and the setup checklist.
- Whether testers finish the setup checklist (see the beta feedback).
