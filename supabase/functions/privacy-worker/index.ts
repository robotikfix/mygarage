// MyGarage v4.1 — privacy-worker. Logic: ../_shared/handlers.ts (privacyWorker)
import { privacyWorker } from '../_shared/handlers.ts';
import { deps } from '../_shared/supa.ts';
const d = deps();
Deno.serve((req) => privacyWorker(req, d));
