// MyGarage v4.1 — partner-verify. Logic: ../_shared/handlers.ts (partnerVerify)
import { partnerVerify } from '../_shared/handlers.ts';
import { deps } from '../_shared/supa.ts';
const d = deps();
Deno.serve((req) => partnerVerify(req, d));
