// MyGarage v4.1 — partner-webhook. Logic: ../_shared/handlers.ts (partnerWebhook)
import { partnerWebhook } from '../_shared/handlers.ts';
import { deps } from '../_shared/supa.ts';
const d = deps();
Deno.serve((req) => partnerWebhook(req, d));
