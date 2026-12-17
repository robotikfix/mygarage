# Robotik MyGarage v5.5.1 — Robotik AI security assessment

| | |
|---|---|
| Release | v5.5.1 (baseline v5.5.0; nothing removed) |
| Scope | Robotik AI in MyGarage, the Robotik AI gateway (`deploy/ai-gateway`), automatic vehicle pictures |
| Prepared by | Claude (implementation and SIMLAB testing), 17 December 2026 |
| Status | Controls 1–12, 14 and 15 are implemented and tested in SIMLAB. Item 13 needs the IMAGIN.studio contract. Real-model answers (item 19) and live checks need the production AI server and staging (see `STAGING_ACCEPTANCE_REPORT.md`). |

**Status words:** **Tested** = proven by an automated SIMLAB check (suite named). **Policy** = written rule, nothing to test in code. **External** = needs something outside this repository.

## Phase 1 — AI security

| # | Requirement | What was done | Status |
|---|---|---|---|
| 1 | Authenticated gateway | The gateway (v1.1) accepts only a Supabase access token from a listed project (`SUPABASE_PROJECTS`). The token is checked against that project's `/auth/v1/user` and cached for at most 5 minutes, as a SHA-256 hash only. The app sends the signed-in account's token, refreshed before expiry. Without a sign-in the online AI is not used. | Tested: `aigateway` (forged, expired and other-project tokens refused); `ai_security` (no sign-in → nothing sent; bearer token sent) |
| 2 | No direct public access to Ollama | Ollama has no published port in `docker-compose.yml`; only the gateway reaches it on the private network. Caddy exposes only the gateway over HTTPS. Model download, delete, copy, push and other Ollama endpoints are not reachable. | Tested: `aigateway` (`/api/pull` refused); deployment check in `deploy/ai-gateway/README.md` |
| 3 | Per-user quotas and rate limits | Per account: 10 a minute and 100 a day by default. Per network address: 30 a minute and 600 a day. At most 2 answers at a time. Accounts are charged only for valid requests. | Tested: `aigateway` (quota hit; a second account unaffected) |
| 4 | Models, sizes and answer lengths | Only allowed models (others refused and hidden from the model list). At most 6 MB per request, 20 messages, 3 photos, 32 embedding inputs of 4,000 characters. Output limited to 900 tokens and 6,000 characters. Streaming is forced off. | Tested: `aigateway` |
| 5 | Manual library encrypted | Manuals moved from a plain browser database into MyGarage's per-profile file store (AES-GCM 256, PBKDF2-SHA256 310,000 rounds). A PIN is required before the first manual is kept, the same rule as copies of papers. | Tested: `ai_security` (stored record is encrypted and contains no readable text; PIN asked first) |
| 6 | Account isolation for AI documents | Manuals belong to the profile: index in that profile's records, content in that profile's encrypted file store. Another profile on the same phone sees none of them. Cloud copies sit in the owner's own backup under the existing database rules. | Tested: `ai_security` (second profile sees nothing) |
| 7 | Explicit consent before sending | Online AI: a consent box for the vehicle's records (each session); a separate tick for each photo; a note that only matching manual passages are sent. The time of the last consent is kept on the phone. Nothing is sent before consent. | Tested: `ai_security` |
| 8 | Backup, export and deletion | Manuals are listed as attachments of `aiLib` records, so they are in the full encrypted backup, restore, cloud backup and data export. Profile erase and "erase everything" remove them, plus any old v5.4/v5.5 library. A profile with manuals keeps its PIN on. | Tested: `ai_security` (in backup; PIN required to stay); erase is covered by the existing `sec` suite and the added cleanup |
| 9 | Prompt injection from documents | Instruction-like sentences ("ignore previous instructions", "you are now", "system prompt", role tags, requests to send PINs, keys or data) are removed from passages before sending, and the number removed is shown. Passages are fenced (`<<<PASSAGE n … <<<END PASSAGE n>>>`), and every system prompt says fenced text is data. Free text in records is cleaned the same way. | Tested: `ai_security` (planted instruction removed, real content kept). Residual risk below. |
| 10 | Privacy, logging and retention | `deploy/ai-gateway/PRIVACY_AND_RETENTION.md`: no request, answer, photo or token is stored or logged. The gateway and Caddy logs are off for content, and only counts are kept in memory, lost on restart. The privacy notice has a Robotik AI section. | Tested: `aigateway` (log contains no question, answer or token) · Policy |
| 11 | Diagnostic safety and escalation | A fixed warning from the app (not the model) appears when a question or answer touches brakes, steering, tyres, overheating, oil pressure, smoke or fire, fuel leaks, airbags or red warnings. It has a **Book an inspection with Robotik Fix** button. Built-in answers get the same warning. The workshop apps and AC Gauge Doctor add the same text. | Tested: `ai_security` (banner on brake questions, built-in and online; none on a fuel-economy question) |

## Phase 2 — Vehicle pictures

| # | Requirement | What was done | Status |
|---|---|---|---|
| 12 | Multi-word models | Model names are normalised ("Land Cruiser Prado", "Range Rover Sport", "CRV", "Rav-4", "X-Trail", "C300", "E 350", "4Runner"). Body-shape rules use word boundaries, so "Hi-Lux" is no longer read as an SUV. | Tested: `vpics` |
| 13 | Image-provider licensing and key restrictions | **Not verifiable yet.** IMAGIN.studio pricing and licence terms are only given with a customer key (enquiry drafted 17 Dec 2026). Before switching it on: get the written licence for display in a free consumer app, ask for a key restricted to the app's domain(s), and confirm there is no per-view charge or a ceiling on it. Until then `imaginKey` stays empty and no request is made. | External |
| 14 | Offline drawings and own photo first | Unchanged and re-tested. Without a key the app never contacts IMAGIN.studio. | Tested: `vpics` |
| 15 | Privacy disclosure | The privacy notice has a "Vehicle pictures" section: only make, model, year and colour would be sent, never the plate or name, and the provider sees the phone's internet address. | Policy |

## Residual risks
1. **Prompt injection cannot be removed completely.** The filter catches common patterns, not every wording or language. Mitigations: the model cannot act (no tools, no sending, no saving), answers are drafts, the safety warning is fixed in the app, and sources are listed.
2. **Model accuracy.** A 3.8B-parameter text model and a 7B vision model can be wrong. The app labels answers "check before you act", always offers professional inspection for safety topics, and the real-model cases (`simlab/ai_cases`) must be signed off by a qualified Robotik Fix technician before the beta.
3. **Token check depends on Supabase availability.** If the auth server cannot be reached, the gateway refuses, so it fails closed.
4. **Per-address limits behind shared networks.** Many users behind one mobile carrier address share the per-address limit (set generously at 30/600). Per-account limits are the main control.
5. **Workshop apps.** The workshop, Partner, Garage Manager and Fleet apps send the team account's token. The stand-alone AC Gauge Doctor has no account, so it can use only Ollama on the same computer, never the server.
6. **The CPU server is slow.** Photo checks may take minutes. The 3-minute timeout in the app and 2 parallel answers protect the server, not response time.

## SQL
No database change: manuals travel inside the existing encrypted backups and records (`aiLib`). The gateway reads accounts only through Supabase Auth with the public key; it holds no service-role key.
