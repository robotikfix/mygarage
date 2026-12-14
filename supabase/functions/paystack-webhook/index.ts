// MyGarage v4.1 — paystack-webhook. Logic: ../_shared/handlers.ts (paystackWebhook)
import { paystackWebhook } from '../_shared/handlers.ts';
import { deps } from '../_shared/supa.ts';
const d = deps();
Deno.serve((req) => paystackWebhook(req, d));
