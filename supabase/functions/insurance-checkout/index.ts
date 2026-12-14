// MyGarage v4.1 — insurance-checkout. Logic: ../_shared/handlers.ts (insuranceCheckout)
import { insuranceCheckout } from '../_shared/handlers.ts';
import { deps } from '../_shared/supa.ts';
const d = deps();
Deno.serve((req) => insuranceCheckout(req, d));
