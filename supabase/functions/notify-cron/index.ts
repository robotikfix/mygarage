// MyGarage v4.0 — notify-cron. Logic: ../_shared/handlers.ts (notifyCron)
import { notifyCron } from '../_shared/handlers.ts';
import { deps } from '../_shared/supa.ts';
const d = deps();
Deno.serve((req) => notifyCron(req, d));
