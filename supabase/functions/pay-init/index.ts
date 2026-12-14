// MyGarage v4.1 — pay-init. Logic: ../_shared/handlers.ts (payInit)
import { payInit } from '../_shared/handlers.ts';
import { deps } from '../_shared/supa.ts';
const d = deps();
Deno.serve((req) => payInit(req, d));
