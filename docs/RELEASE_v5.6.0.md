# Robotik MyGarage v5.6.0: fuel snaps and partial fill-ups

**Baseline:** v5.5.7, commit 6c87ed4.

**Kept unchanged:** every module, both looks (Calm and Colour), Robotik AI, vehicle pictures, the Care Score and all security controls. No database change: the install and upgrade scripts are the same as in v5.3.2 (01–24).

## What owners and drivers get
**1. Fuel tank size, set once.**
- **From the built-in list:** when the year, make and model are typed, the vehicle form fills in the tank size from a list of vehicles common in Nigeria. The list covers 48 models, by model generation (Camry 2010: 70 L, Camry 2015: 64 L, and so on).
- **Confirmation:** like a suggested expiry date, the size must be confirmed (**"Yes, 70 litres is right"**) or replaced with the owner's own figure before saving.
- **Models not on the list:** **"Ask Robotik AI for the tank size"** sends only the year, make and model. The answer is again a suggestion to confirm.
- **Vehicles that already exist:** the size is asked once, inside the fuel form, the first time a gauge reading needs it.

**2. Three snaps on a fuel record:** odometer, fuel gauge and pump display.
- **Odometer and pump:** the phone's own text reader fills in the numbers it can read (km; litres, amount and price per litre). For the pump, it keeps the three numbers that agree with each other (litres × price = amount). Each filled-in number is marked "Check it".
- **Robotik AI:** **"Read with Robotik AI"** appears under a photo when the online AI is set up and the owner is signed in. It sends that one photo, only when tapped.
- **Gauge:** a gauge photo switches the record to a partial fill-up and shows a **slider from E to F**. The owner lines it up with the needle in the photo; Robotik AI can place it first when tapped. The form shows "About ¼ of the tank: 18 L of 70 L before pumping, about 51 L after".
- **Checks:**
  - a mismatch between litres × price and the amount is pointed out ("Check the pump display");
  - so are more litres than the tank could take at that gauge level.

**3. Fuel economy from partial fill-ups.**
- **How it works:** fuel in the tank = gauge reading × tank size, so km per litre is worked out between any two fills with a known level. Fills without a gauge reading in between are added in.
- **Full tank to full tank:** stays exact, and needs no tank size.
- **Gauge readings:** anything that uses one is shown as **"(estimated)"** in Records → Fuel, on the vehicle page, in Fuel intelligence and in Robotik AI.
- **Misreadings:** a result outside 2–40 km/L is kept out of the average.

## Privacy
- **Where the photos live:** on the phone, in the encrypted file store, and in the full backup.
- **When they leave the phone:** only when the owner taps "Read with Robotik AI".
- **Driver records:** photos are not included when a driver's record is sent to the owner.
- **Deleting:** deleting a fuel record deletes its photos.
- The privacy notice has a new paragraph, **"Fuel photos and tank size"**.

## Limits, stated in the app
- **Gauges are rough.** A needle often stays on F for a long time and is hard to read near E. Partial fill-ups are therefore estimates; a full-tank fill makes the figure exact again.
- **The phone's text reader** reads printed and LCD digits better than the glowing LED digits on many pumps. When it can't read a photo, the owner types the numbers or asks Robotik AI. Nothing is saved without the owner seeing it.
- **The tank list** gives typical figures per model generation; some versions differ. That is why the owner confirms the size.

## Display fixes found while checking v5.6
- **Hidden elements stayed visible.** Some elements the app hides (the "Read with Robotik AI" buttons, the gauge row when "Filled the tank" is ticked) were forced visible by their own style. Hidden now always means hidden.
- **Oversized icon.** The icon on Home's "Back up now" button was drawn far too large. Button icons are now capped at 18 px.

## Tests (SIMLAB)
- **New suite `simlab/ui/fuelsnap.py`, 39 checks:**
  - the maths, including the worked example (¼ + 25 L in a 50 L tank, 320 km later ¼ again → 25 L used, 12.8 km/L);
  - tank sizes and their confirmation;
  - Robotik AI only when tapped (stubbed: SIMLAB has no model server);
  - on-phone reading of an odometer photo and a pump photo;
  - the gauge slider, price check, storage, backup and deletion of photos;
  - axe accessibility on the new forms.
- **Upgrade tests:** now include phones and installed apps on v5.5.7.
- **Not tested here:** real Robotik AI photo reading. It needs the live AI server, and is checked on staging with real photos of Nigerian pumps and dashboards.

## Files
- **New:** `fuelsnap.js`, `simlab/ui/fuelsnap.py`, this file.
- **Changed:**
  - `app.js`: version, photo deletion, labels;
  - `services.js`: photos in backups, stripped from driver records, labels;
  - `ai.js`: label;
  - `index.html`, `sw.js` and the other pages: version 5.6.0, the new script;
  - `privacy.html`;
  - `simlab/run_all.sh`, `simlab/ui/upgrade_data.py`, `simlab/ui/pwa_upgrade.py`.
