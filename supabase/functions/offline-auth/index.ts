// MyGarage v4.1 — offline-auth. Logic: ../_shared/handlers.ts (offlineAuth)
import { offlineAuth } from '../_shared/handlers.ts';
import { deps } from '../_shared/supa.ts';
const d = deps();
Deno.serve((req) => offlineAuth(req, d));
