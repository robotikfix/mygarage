// Robotik Connect API — phase 1 (Supabase Edge Function).
// One API for MyGarage; each outside organisation is an "adapter". Adapters without a signed
// partnership stay in "manual" mode: requests go to the Robotik Fix desk and staff complete them
// on the official portal. Real partner calls are added inside the adapter once their docs/keys arrive.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

type Adapter = { id: string; name: string; covers: string[]; mode: 'manual' | 'link' | 'api'; links?: Record<string, string>; configured: () => boolean };
const env = (k: string) => Deno.env.get(k) || '';
const ADAPTERS: Adapter[] = [
  { id: 'robotik_desk', name: 'Robotik Fix renewal desk', covers: ['vehicle_licence', 'roadworthiness', 'insurance', 'hackney', 'proof_of_ownership', 'change_of_ownership', 'drivers_licence'], mode: 'manual', configured: () => true },
  { id: 'niid', name: 'NIID (Nigerian Insurers Association)', covers: ['verify_insurance'], mode: 'link', links: { verify: 'https://askniid.org/', ussd: '*565*11#' }, configured: () => true },
  { id: 'autoreg', name: 'AutoReg (Courteville) / Lagos MVAA', covers: ['verify_plate', 'vehicle_licence'], mode: 'link', links: { verify: 'https://verify.autoreg.ng/', renew: 'https://portal.autoreg.ng/' }, configured: () => true },
  // Partner adapters — switch on by setting secrets after onboarding. Endpoint mapping is done from the partner's own API docs.
  { id: 'mycover', name: 'MyCover.ai', covers: ['insurance_quote', 'insurance_purchase'], mode: 'api', configured: () => !!(env('MYCOVER_BASE_URL') && env('MYCOVER_API_KEY')) },
  { id: 'curacel', name: 'Curacel Grow', covers: ['insurance_quote', 'insurance_purchase', 'claims'], mode: 'api', configured: () => !!(env('CURACEL_BASE_URL') && env('CURACEL_API_KEY')) },
  { id: 'verifyme', name: 'VerifyMe (plate verification)', covers: ['verify_plate'], mode: 'api', configured: () => !!(env('VERIFYME_BASE_URL') && env('VERIFYME_API_KEY')) },
];

async function insuranceQuote(adapter: Adapter, _vehicle: unknown): Promise<unknown> {
  // TODO(partner onboarding): map to the partner's quote endpoint per their documentation, e.g.
  //   const r = await fetch(env('MYCOVER_BASE_URL') + '<quote path from docs>', { headers: { Authorization: 'Bearer ' + env('MYCOVER_API_KEY') }, body: ... })
  // Until then, report that the adapter is not live; the app falls back to a Robotik desk quote.
  throw Object.assign(new Error(`${adapter.name} is not connected yet`), { status: 501 });
}

const ORIGIN = env('MYGARAGE_ORIGIN');
Deno.serve(async (req) => {
  const headers = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Content-Type': 'application/json', Vary: 'Origin' };
  const reply = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers });
  if (!ORIGIN || req.headers.get('origin') !== ORIGIN) return reply({ error: 'Origin not allowed' }, 403);
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  const auth = req.headers.get('authorization') || '';
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } } });
  const { data: u, error: ue } = await db.auth.getUser(auth.replace(/^Bearer /i, ''));
  if (ue || !u.user) return reply({ error: 'Sign in required' }, 401);
  const path = new URL(req.url).pathname.replace(/^.*\/robotik-connect/, '') || '/';
  try {
    const body = req.method === 'POST' ? JSON.parse((await req.text()).slice(0, 20000) || '{}') : {};
    // GET /v1/providers — what is live and how
    if (req.method === 'GET' && path === '/v1/providers')
      return reply({ providers: ADAPTERS.map(a => ({ id: a.id, name: a.name, covers: a.covers, mode: a.mode, live: a.configured(), links: a.links || null })) });
    // POST /v1/renewals — owner asks Robotik Fix to renew papers (manual desk for now)
    if (req.method === 'POST' && path === '/v1/renewals') {
      const v = body.vehicle || {}; const items = Array.isArray(body.items) ? body.items.slice(0, 10).map(String) : [];
      if (!v.plate && !v.name) return reply({ error: 'Vehicle required' }, 400);
      if (!items.length) return reply({ error: 'Choose at least one item' }, 400);
      const { data, error } = await db.from('rc_requests').insert({ kind: 'renewal', vehicle: { name: v.name, make: v.make, model: v.model, year: v.year, plate: v.plate }, items, delivery: String(body.delivery || '').slice(0, 100), needed_by: body.needed_by || null, notes: String(body.notes || '').slice(0, 2000), provider: 'robotik_desk' }).select('id,status,created_at').single();
      if (error) throw error; return reply(data, 201);
    }
    // GET /v1/renewals — the signed-in owner's requests with history (staff see all)
    if (req.method === 'GET' && path === '/v1/renewals') {
      const { data, error } = await db.from('rc_requests').select('*, rc_events(status,note,amount,created_at)').order('created_at', { ascending: false }).limit(100);
      if (error) throw error; return reply({ requests: data });
    }
    // POST /v1/renewals/{id}/status — staff move a request along (RLS enforces staff-only, owner may cancel)
    const m = path.match(/^\/v1\/renewals\/([0-9a-f-]{36})\/status$/);
    if (req.method === 'POST' && m) {
      const { error } = await db.from('rc_events').insert({ request_id: m[1], status: String(body.status), note: body.note ? String(body.note).slice(0, 2000) : null, amount: typeof body.amount === 'number' ? body.amount : null, payment_ref: body.payment_ref ? String(body.payment_ref).slice(0, 120) : null });
      if (error) return reply({ error: error.message.includes('payment') || error.message.includes('Invalid status') || error.message.includes('quote') ? error.message : 'Not allowed' }, 403); return reply({ ok: true });
    }
    // POST /v1/verify/insurance  and  /v1/verify/plate — links now, API when a partner is live
    if (req.method === 'POST' && (path === '/v1/verify/insurance' || path === '/v1/verify/plate')) {
      const a = ADAPTERS.find(x => x.id === (path.endsWith('insurance') ? 'niid' : 'autoreg'))!;
      return reply({ mode: 'link', provider: a.id, links: a.links, note: 'Open the official checker and enter the plate or policy number.' });
    }
    // POST /v1/quotes/motor — first live insurance adapter wins; otherwise 501 and the app asks the Robotik desk
    if (req.method === 'POST' && path === '/v1/quotes/motor') {
      const live = ADAPTERS.filter(a => a.covers.includes('insurance_quote') && a.configured());
      if (!live.length) return reply({ error: 'No insurance partner connected yet', fallback: 'robotik_desk' }, 501);
      return reply({ quotes: await Promise.all(live.map(a => insuranceQuote(a, body.vehicle))) });
    }
    return reply({ error: 'Not found' }, 404);
  } catch (e) { const s = (e as { status?: number }).status || 400; return reply({ error: s === 501 ? (e as Error).message : 'Request failed' }, s); }
});
