// MyGarage v4.1 — wa-webhook. Logic: ../_shared/handlers.ts (waWebhook)
import { waWebhook } from '../_shared/handlers.ts';
import { deps } from '../_shared/supa.ts';
const d = deps();
Deno.serve((req) => waWebhook(req, d));
