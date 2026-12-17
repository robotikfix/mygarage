# Robotik MyGarage v5.5.1 — AI security, integration and beta readiness

Baseline: v5.5.0. Nothing removed: all service modules, the Calm and Colour looks, vehicle pictures, Vehicle Care Score, QR analytics, Robotik AI and every earlier security control are kept. No new major features and no redesign. Insurance sales stay off, there are no live payments before staging approval, and car hire, leasing and hotels stay suspended.

## Status of the 28 items

**Done** = built and tested in SIMLAB. **Prepared** = scripts, checklists or documents ready, but the action needs the owner, staging or real devices. **External** = waiting on a third party.

| # | Item | Status | Where |
|---|---|---|---|
| 1 | Authenticated AI gateway | Done | `deploy/ai-gateway/gateway.py` v1.1, `ai-core.js` sign-in |
| 2 | No public access to Ollama | Done | `docker-compose.yml` (no Ollama port) |
| 3 | Per-user quotas and rate limits | Done | gateway `USER_LIMIT_*`, `LIMIT_*` |
| 4 | Allowed models, request and answer limits | Done | gateway |
| 5 | Encrypted manual library | Done | `ai.js` store → encrypted profile file store |
| 6 | Account isolation for AI documents | Done | per-profile records and files |
| 7 | Explicit consent before sending | Done | records + per-photo consent, manuals note |
| 8 | AI data in backup, export and deletion | Done | `aiLib` store (security.js, app.js), erase cleanup |
| 9 | Prompt-injection protection | Done | `RAI.guard`, fenced passages |
| 10 | AI server privacy, logging and retention | Done | `deploy/ai-gateway/PRIVACY_AND_RETENTION.md`, privacy notice |
| 11 | Diagnostic safety and escalation | Done | `RAI.safety`, red banner + "Book an inspection" |
| 12 | Multi-word model recognition | Done | `vpics.js` |
| 13 | Image-provider licensing and key restrictions | External | IMAGIN.studio enquiry sent; key stays empty |
| 14 | Offline drawings and own photo first | Done | `vpics.js` |
| 15 | Privacy disclosure for picture requests | Done | `privacy.html` |
| 16 | ai.py and vpics.py in SIMLAB | Done | `simlab/run_all.sh` |
| 17 | Remote AI authentication, consent, quotas, limits | Done | `aigateway.py`, `ai_security.py` |
| 18 | AI document encryption and isolation | Done | `ai_security.py` |
| 19 | Real-model answers against validated cases | Prepared | `simlab/ai_cases` (13 draft cases). Needs the live AI server and a technician's sign-off |
| 20 | Upgrades from v5.3.2, v5.4.0, v5.4.1 and v5.5.0 | Done | `ui/upgrade_data.py`, `ui/pwa_upgrade.py` |
| 21 | Accessibility, performance, security and regression re-run | Done | full SIMLAB run |
| 22 | Complete SIMLAB report | Done | `simlab/results/REPORT.md` |
| 23 | Deployment and acceptance documents | Done | this file, `DEPLOYMENT.md`, `BETA.md`, `STAGING_ACCEPTANCE_REPORT.md`, AI assessment |
| 24 | Separate MyGarage staging database | Prepared | needs a Supabase project (Free plan slots are full) |
| 25 | Android and iPhone tests | Prepared | checklist in the staging report |
| 26 | Live account isolation and staff MFA | Prepared | checklist in the staging report |
| 27 | Cloud backup and restore | Prepared | checklist in the staging report |
| 28 | Versions to v5.5.1 | Done | `app.js`, `sw.js`, all script and cache versions |

## What users notice
- **Robotik AI → Manuals:** the first manual asks for a PIN (the same rule as paper copies). Manuals from v5.4/v5.5 are moved into the encrypted store once a PIN is set.
- **Online AI** (when the server is set up): it needs a MyGarage cloud sign-in, a tick for the vehicle's records, and a separate tick for each photo.
- **A red safety box** with **Book an inspection with Robotik Fix** appears on answers about brakes, steering, tyres, overheating, oil pressure, smoke, fuel leaks or airbags.
- Vehicle pictures recognise more model names.

## Database
No new migration. Install and upgrade scripts are unchanged from v5.3.2 (01–24).
