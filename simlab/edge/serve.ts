// SIMLAB: runs the REAL edge-function handlers (supabase/functions/_shared/handlers.ts) against the SIMLAB gateway.
// Only the outside world is simulated: Paystack and Meta WhatsApp calls are answered here and recorded.
import * as H from '../../supabase/functions/_shared/handlers.ts';
import type { Deps } from '../../supabase/functions/_shared/handlers.ts';
const GW = Deno.env.get('SIMLAB_GATEWAY') || 'http://127.0.0.1:8090';
const SERVICE = 'simlab-service-key', ANON = 'simlab-anon-key';
const env = (k: string) => Deno.env.get(k) || '';
const state = { paystack: [] as any[], whatsapp: [] as any[], amounts: {} as Record<string, number> };
const rpcVia = (token: string) => ({
  rpc: async (fn: string, args?: Record<string, unknown>) => {
    const r = await fetch(`${GW}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}) });
    const t = await r.text(); const d = t ? JSON.parse(t) : null;
    return r.ok ? { data: d, error: null } : { data: null, error: { message: d?.message || 'error ' + r.status } };
  },
});
const realFetch = globalThis.fetch;
const outside: typeof fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input); const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  if (url.startsWith('https://api.paystack.co')) {
    state.paystack.push({ url, body });
    const ok = (data: unknown) => new Response(JSON.stringify({ status: true, data }), { status: 200 });
    if (url.endsWith('/transaction/initialize')) { state.amounts[body.reference] = body.amount; return ok({ authorization_url: `${GW}/simlab/checkout?reference=${body.reference}`, access_code: 'ac_' + body.reference, reference: body.reference }); }
    const v = /\/transaction\/verify\/(.+)$/.exec(url);
    if (v) { const ref = decodeURIComponent(v[1]); return ok({ id: 1000 + state.paystack.length, status: state.amounts[ref] ? 'success' : 'abandoned', reference: ref, amount: state.amounts[ref] || 0, paid_at: new Date().toISOString(), channel: 'card', fees: 1500 }); }
    if (url.endsWith('/refund')) return ok({ id: 7000 + state.paystack.length, status: 'pending' });
    if (url.includes('/settlement')) return ok([]);
    return new Response('{}', { status: 404 });
  }
  if (url.startsWith('https://graph.facebook.com')) { state.whatsapp.push(body); return new Response(JSON.stringify({ messages: [{ id: 'wamid.SIM' + state.whatsapp.length }] }), { status: 200 }); }
  return realFetch(input, init);
};
const adminCall = async (op: string, body: unknown) => {
  const r = await realFetch(`${GW}/simlab/admin/${op}`, { method: 'POST', headers: { apikey: SERVICE, Authorization: 'Bearer ' + SERVICE, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('admin ' + op + ' failed'); return r.json();
};
const deps: Deps = {
  env, fetch: outside, service: rpcVia(SERVICE),
  admin: {
    removePrefix: async (bucket, prefix) => (await adminCall('remove-prefix', { bucket, prefix })).removed,
    removeObject: async (bucket, path) => { await adminCall('remove-object', { bucket, path }); },
    softDeleteUser: async (id) => { await adminCall('soft-delete', { id }); },
  },
  user: async (authorization) => {
    const token = authorization.replace(/^Bearer\s+/i, '');
    const r = await realFetch(`${GW}/auth/v1/user`, { headers: { apikey: ANON, Authorization: 'Bearer ' + token } });
    if (!r.ok) return null; const u = await r.json(); return { id: u.id, email: u.email, db: rpcVia(token) };
  },
};
const ROUTES: Record<string, (req: Request, d: Deps) => Promise<Response>> = {
  'pay-init': H.payInit, 'paystack-webhook': H.paystackWebhook, refund: H.refund, reconcile: (r, d) => H.reconcile(r, d),
  'wa-send': H.waSend, 'wa-webhook': H.waWebhook, 'notify-cron': H.notifyCron, 'offline-auth': H.offlineAuth,
  'privacy-worker': H.privacyWorker, 'insurance-checkout': H.insuranceCheckout, 'partner-webhook': H.partnerWebhook, 'partner-verify': H.partnerVerify,
};
Deno.serve({ port: Number(env('SIMLAB_DENO_PORT') || 8091), onListen: () => console.log('SIMLAB edge functions ready') }, (req) => {
  const p = new URL(req.url).pathname;
  if (p === '/__simlab/state') return new Response(JSON.stringify(state), { headers: { 'Content-Type': 'application/json' } });
  const name = p.replace(/^\/functions\/v1\//, '').split('/')[0];
  return ROUTES[name] ? ROUTES[name](req, deps) : new Response('{"error":"no function"}', { status: 404 });
});
