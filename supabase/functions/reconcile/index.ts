// MyGarage v4.1 — reconcile. Logic: ../_shared/handlers.ts (reconcile)
import { reconcile } from '../_shared/handlers.ts';
import { deps } from '../_shared/supa.ts';
const d = deps();
Deno.serve((req) => reconcile(req, d));
