// MyGarage v4.1 — wa-send. Logic: ../_shared/handlers.ts (waSend)
import { waSend } from '../_shared/handlers.ts';
import { deps } from '../_shared/supa.ts';
const d = deps();
Deno.serve((req) => waSend(req, d));
