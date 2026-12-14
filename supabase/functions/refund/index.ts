// MyGarage v4.1 — refund. Logic: ../_shared/handlers.ts (refund)
import { refund } from '../_shared/handlers.ts';
import { deps } from '../_shared/supa.ts';
const d = deps();
Deno.serve((req) => refund(req, d));
