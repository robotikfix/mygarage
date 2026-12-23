# Robotik MyGarage v5.6.1

A small follow-up to v5.6.0, made before the server copy is updated.

- **"Read with Robotik AI" on fuel photos only appears when the AI server can read photos.** The live server (ai.robotikfix.com) currently runs text only. Before this fix, the button appeared and then failed. The app now asks the server whether its photo model is installed (at most once every 10 minutes) and shows the button only if it is. Everything else is unchanged:
  - the phone's own reader still fills in odometer and pump numbers;
  - the gauge slider still works;
  - "Ask Robotik AI" for the tank size still works, because it uses the text model.
- When the server gets its photo model (more server memory), the button appears by itself; no app update is needed.

**Database:** no change (still 01–24).

**Updating the server copy** (Termius):

```
cd /srv/robotik/mygarage && git pull -q && grep -o "const V = '[^']*'" sw.js
```

It should print `5.6.1`.

**Tests:** the fuel suite now has 40 checks, including the text-only server. The upgrade tests now also cover v5.6.0 → v5.6.1 phones and installed apps.
