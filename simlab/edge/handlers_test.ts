// SIMLAB edge-function tests: every handler runs with a fake database (records RPC calls) and a mocked
// Paystack / Meta API. No network, no real keys.  Run: deno test --allow-none simlab/edge/
import { assert, assertEquals } from './assert.ts';
import * as H from '../../supabase/functions/_shared/handlers.ts';
import * as OFF from '../../supabase/functions/_shared/offline.ts';
import { hmacHex, normalisePhone } from '../../supabase/functions/_shared/util.ts';
import { templateMessage, parseWebhook } from '../../supabase/functions/_shared/whatsapp.ts';

const ORIGIN = 'https://robotikfix.github.io';
type Call = { fn: string; args: any };
function fakeDb(answers: Record<string, any>, calls: Call[]) {
  return { rpc: (fn: string, args?: any) => { calls.push({ fn, args }); const a = answers[fn]; const v = typeof a === 'function' ? a(args) : a;
    return Promise.resolve(v instanceof Error ? { data: null, error: { message: v.message } } : { data: v ?? null, error: null }); } };
}
function mockFetch(routes: [RegExp, (u: string, init?: RequestInit) => any][], log: { url: string; body?: any; headers?: any }[]) {
  return (async (input: any, init?: RequestInit) => {
    const url = String(input); log.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined, headers: init?.headers });
    for (const [re, h] of routes) if (re.test(url)) { const r = h(url, init); return r.http ? new Response(JSON.stringify(r.body), { status: r.http }) : new Response(JSON.stringify(r), { status: 200 }); }
    return new Response('{}', { status: 404 });
  }) as typeof fetch;
}
function deps(over: Partial<H.Deps> & { envs?: Record<string, string> }, svcCalls: Call[] = [], svc: Record<string, any> = {}, userDb?: any): H.Deps {
  const envs: Record<string, string> = { MYGARAGE_ORIGIN: ORIGIN, PAYSTACK_SECRET_KEY: 'sk_test_x', CRON_SECRET: 'cron-s', WHATSAPP_PHONE_NUMBER_ID: '111', WHATSAPP_ACCESS_TOKEN: 'EAAT', WHATSAPP_APP_SECRET: 'appsec', WHATSAPP_VERIFY_TOKEN: 'vt', ...(over.envs || {}) };
  return { env: (k) => envs[k] || '', fetch: over.fetch || mockFetch([], []), service: fakeDb(svc, svcCalls), user: over.user || (async (a) => a === 'Bearer good' ? { id: 'u1', email: 'a@b.ng', db: userDb } : null) };
}
const post = (path: string, body: unknown, headers: Record<string, string> = {}) => new Request('https://x.supabase.co/functions/v1/' + path, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers });

Deno.test('util: Nigerian phone numbers normalised for WhatsApp', () => {
  assertEquals(normalisePhone('0803 251 6258'), '2348032516258');
  assertEquals(normalisePhone('+234 803 251 6258'), '2348032516258');
  assertEquals(normalisePhone('8032516258'), '2348032516258');
  assertEquals(normalisePhone('12345'), null);
});

Deno.test('pay-init: wrong origin and signed-out callers are refused', async () => {
  assertEquals((await H.payInit(post('pay-init', {}, { origin: 'https://evil.example', authorization: 'Bearer good' }), deps({}))).status, 403);
  assertEquals((await H.payInit(post('pay-init', {}, { origin: ORIGIN }), deps({}))).status, 401);
});

Deno.test('pay-init: amount comes from the database, not the phone', async () => {
  const uc: Call[] = []; const log: any[] = [];
  const db = fakeDb({ mg_payment_create: [{ payment_id: 'p1', reference: 'MG-ABC', amount_kobo: 2687715 }] }, uc);
  const f = mockFetch([[/transaction\/initialize/, () => ({ status: true, data: { authorization_url: 'https://checkout.paystack.com/x', access_code: 'ac' } })]], log);
  const r = await H.payInit(post('pay-init', { quotation_id: 'q1', amount_kobo: 1 }, { origin: ORIGIN, authorization: 'Bearer good' }), deps({ fetch: f }, [], {}, db));
  const b = await r.json();
  assertEquals(r.status, 200); assertEquals(b.authorization_url, 'https://checkout.paystack.com/x');
  assertEquals(log[0].body.amount, 2687715); assertEquals(log[0].body.reference, 'MG-ABC'); assertEquals(log[0].body.currency, 'NGN');
  assertEquals(log[0].headers.Authorization, 'Bearer sk_test_x');
  assertEquals(uc[0], { fn: 'mg_payment_create', args: { p_quote: 'q1', p_renewal: null } });
});

Deno.test('paystack-webhook: forged signature rejected, nothing written', async () => {
  const sc: Call[] = [];
  const r = await H.paystackWebhook(post('paystack-webhook', { event: 'charge.success', data: { reference: 'MG-ABC' } }, { 'x-paystack-signature': 'deadbeef' }), deps({}, sc));
  assertEquals(r.status, 401); assertEquals(sc.length, 0);
});

Deno.test('paystack-webhook: valid signature → re-verified with Paystack → mg_payment_verified', async () => {
  const sc: Call[] = []; const log: any[] = [];
  const raw = JSON.stringify({ event: 'charge.success', data: { reference: 'MG-ABC', amount: 1 } }); // body amount is ignored
  const f = mockFetch([[/transaction\/verify\/MG-ABC/, () => ({ status: true, data: { id: 9, status: 'success', reference: 'MG-ABC', amount: 2687715, paid_at: '2026-12-14T10:00:00Z', channel: 'card' } })]], log);
  const r = await H.paystackWebhook(post('paystack-webhook', raw, { 'x-paystack-signature': await hmacHex('SHA-512', 'sk_test_x', raw) }), deps({ fetch: f }, sc, { mg_payment_verified: 'ok' }));
  assertEquals(r.status, 200); assertEquals(sc[0].fn, 'mg_payment_verified'); assertEquals(sc[0].args.p_amount_kobo, 2687715);
});

Deno.test('paystack-webhook: refund.processed → mg_refund_webhook', async () => {
  const sc: Call[] = []; const raw = JSON.stringify({ event: 'refund.processed', data: { id: 77, transaction_reference: 'MG-ABC' } });
  const r = await H.paystackWebhook(post('paystack-webhook', raw, { 'x-paystack-signature': await hmacHex('SHA-512', 'sk_test_x', raw) }), deps({}, sc, { mg_refund_webhook: 'ok' }));
  assertEquals(r.status, 200); assertEquals(sc[0], { fn: 'mg_refund_webhook', args: { p_tx_ref: 'MG-ABC', p_gateway_ref: '77', p_status: 'processed' } });
});

Deno.test('refund: staff request recorded, Paystack refund sent, failure marked failed', async () => {
  const sc: Call[] = []; const uc: Call[] = []; const log: any[] = [];
  const db = fakeDb({ mg_refund_request: 'r1' }, uc);
  const svc = { mg_refund_for_gateway: [{ refund_id: 'r1', reference: 'MG-ABC', amount_kobo: 500000, status: 'pending', gateway: 'paystack' }], mg_refund_update: null };
  let f = mockFetch([[/\/refund$/, () => ({ status: true, data: { id: 77, status: 'pending' } })]], log);
  let r = await H.refund(post('refund', { payment_id: 'p1', amount_kobo: 500000, reason: 'Balancing not done' }, { origin: ORIGIN, authorization: 'Bearer good' }), deps({ fetch: f }, sc, svc, db));
  assertEquals(r.status, 200); assertEquals(log[0].body, { transaction: 'MG-ABC', amount: 500000, merchant_note: 'Balancing not done' });
  assertEquals(sc.at(-1)!.args, { p_refund: 'r1', p_status: 'processing', p_gateway_ref: '77' });
  f = mockFetch([[/\/refund$/, () => ({ http: 400, body: { status: false, message: 'Transaction has been fully reversed' } })]], log);
  r = await H.refund(post('refund', { payment_id: 'p1', amount_kobo: 500000, reason: 'x x x' }, { origin: ORIGIN, authorization: 'Bearer good' }), deps({ fetch: f }, sc, svc, db));
  assertEquals(r.status, 502); assertEquals(sc.at(-1)!.args.p_status, 'failed');
});

Deno.test('refund: non-staff refused by the database', async () => {
  const db = fakeDb({ mg_refund_request: new Error('Staff only') }, []);
  const r = await H.refund(post('refund', { payment_id: 'p1', amount_kobo: 1, reason: 'xyz' }, { origin: ORIGIN, authorization: 'Bearer good' }), deps({}, [], {}, db));
  assertEquals(r.status, 400); assertEquals((await r.json()).error, 'Staff only');
});

Deno.test('reconcile: cron secret required; stale checkout confirmed; settlement imported', async () => {
  assertEquals((await H.reconcile(post('reconcile', {}), deps({}))).status, 403);
  const sc: Call[] = []; const log: any[] = [];
  const f = mockFetch([
    [/transaction\/verify\/MG-OLD/, () => ({ status: true, data: { id: 1, status: 'success', amount: 100000, paid_at: 'x', channel: 'bank' } })],
    [/settlement\/55\/transactions/, () => ({ status: true, data: [{ reference: 'MG-OLD', amount: 100000, fees: 1500 }] })],
    [/settlement\?from=2026-12-07&to=2026-12-14/, () => ({ status: true, data: [{ id: 55, total_amount: 100000, total_fees: 1500, settlement_date: '2026-12-13' }] })],
  ], log);
  const r = await H.reconcile(post('reconcile', {}, { 'x-cron-secret': 'cron-s' }), deps({ fetch: f }, sc, { mg_payments_pending: [{ reference: 'MG-OLD' }], mg_payment_verified: 'ok', mg_import_settlement: 1 }), new Date('2026-12-14T12:00:00Z'));
  assertEquals(await r.json(), { checked: 1, confirmed: 1, settlements: 1, items: 1 });
  assertEquals(sc.find((c) => c.fn === 'mg_import_settlement')!.args.p_items, [{ reference: 'MG-OLD', amount: 100000, fees: 1500 }]);
});

Deno.test('whatsapp: template message carries parameters and quick-reply buttons', () => {
  const m: any = templateMessage({ id: 'o1', to_phone: '2348030000001', template: 'mg_quote_ready', params: ['Ikate Tyre Hub', '26,877.15', '21 Dec 2026'], buttons: [{ payload: 'QUOTE_ACCEPT:q1' }, { payload: 'QUOTE_DECLINE:q1' }] });
  assertEquals(m.template.name, 'mg_quote_ready'); assertEquals(m.template.components[0].parameters.length, 3);
  assertEquals(m.template.components[2], { type: 'button', sub_type: 'quick_reply', index: '1', parameters: [{ type: 'payload', payload: 'QUOTE_DECLINE:q1' }] });
});

Deno.test('whatsapp: delivery code uses the authentication template format (copy-code button)', () => {
  const m: any = templateMessage({ id: 'o', to_phone: '2348030000001', template: 'mg_delivery_otp', params: ['482913'], buttons: [] });
  assertEquals(m.template.components, [{ type: 'body', parameters: [{ type: 'text', text: '482913' }] }, { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: '482913' }] }]);
});

Deno.test('wa-send: not configured → 503; sends claimed rows and records results', async () => {
  assertEquals((await H.waSend(post('wa-send', {}, { 'x-cron-secret': 'cron-s' }), deps({ envs: { WHATSAPP_ACCESS_TOKEN: '' } }))).status, 503);
  const sc: Call[] = []; const log: any[] = []; let n = 0;
  const f = mockFetch([[/graph\.facebook\.com\/v21\.0\/111\/messages/, () => (++n === 1 ? { messages: [{ id: 'wamid.A' }] } : { http: 400, body: { error: { message: 'Template not approved' } } })]], log);
  const rows = [{ id: 'o1', to_phone: '2348030000001', template: 'mg_doc_expiry', params: ['Insurance', 'KJA 301 AB', '21 Dec 2026', '7'], buttons: [] }, { id: 'o2', to_phone: '2348030000001', template: 'mg_bad', params: [], buttons: [] }];
  const r = await H.waSend(post('wa-send', {}, { 'x-cron-secret': 'cron-s' }), deps({ fetch: f }, sc, { mg_outbox_claim: rows, mg_outbox_result: null }));
  assertEquals(await r.json(), { claimed: 2, sent: 1 });
  assertEquals(sc.filter((c) => c.fn === 'mg_outbox_result').map((c) => [c.args.p_ok, c.args.p_wamid, c.args.p_error]), [[true, 'wamid.A', null], [false, null, 'Template not approved']]);
  assertEquals(log[0].headers.Authorization, 'Bearer EAAT');
});

Deno.test('wa-webhook: Meta verification handshake', async () => {
  const ok = await H.waWebhook(new Request('https://x/wa-webhook?hub.mode=subscribe&hub.verify_token=vt&hub.challenge=12345'), deps({}));
  assertEquals([ok.status, await ok.text()], [200, '12345']);
  assertEquals((await H.waWebhook(new Request('https://x/wa-webhook?hub.mode=subscribe&hub.verify_token=no&hub.challenge=1'), deps({}))).status, 403);
});

Deno.test('wa-webhook: receipts, Accept button and STOP handled; forged call rejected', async () => {
  const body = JSON.stringify({ entry: [{ changes: [{ value: {
    statuses: [{ id: 'wamid.A', status: 'read' }],
    messages: [{ id: 'wamid.B', from: '2348030000001', type: 'button', button: { payload: 'QUOTE_ACCEPT:q1', text: 'Accept' } },
               { id: 'wamid.C', from: '2348030000002', type: 'text', text: { body: 'STOP' } }] } }] }] });
  assertEquals((await H.waWebhook(post('wa-webhook', body, { 'x-hub-signature-256': 'sha256=00' }), deps({}))).status, 401);
  const sc: Call[] = []; const log: any[] = [];
  const f = mockFetch([[/messages/, () => ({ messages: [{ id: 'wamid.R' }] })]], log);
  const r = await H.waWebhook(post('wa-webhook', body, { 'x-hub-signature-256': 'sha256=' + await hmacHex('SHA-256', 'appsec', body) }), deps({ fetch: f }, sc, { mg_wa_status: null, mg_wa_button: 'Quotation accepted. You can now pay in MyGarage.', mg_wa_optout: 1 }));
  assertEquals(r.status, 200);
  assertEquals(sc.map((c) => c.fn), ['mg_wa_status', 'mg_wa_button', 'mg_wa_optout']);
  assertEquals(log[0].body.text.body, 'Quotation accepted. You can now pay in MyGarage.');
});

Deno.test('whatsapp: interactive button replies parsed too', () => {
  const p = parseWebhook({ entry: [{ changes: [{ value: { messages: [{ id: 'w', from: '234', type: 'interactive', interactive: { button_reply: { id: 'QUOTE_DECLINE:q9' } } }] } }] }] });
  assertEquals(p.buttons[0].payload, 'QUOTE_DECLINE:q9');
});

Deno.test('notify-cron: needs the cron secret, then queues reminders', async () => {
  assertEquals((await H.notifyCron(post('notify-cron', {}, { 'x-cron-secret': 'wrong' }), deps({}))).status, 403);
  const r = await H.notifyCron(post('notify-cron', {}, { 'x-cron-secret': 'cron-s' }), deps({}, [], { mg_queue_expiry_reminders: 3 }));
  assertEquals(await r.json(), { queued: 3 });
});

Deno.test('offline-auth: signed 24–48 h grant; tampering and expiry detected', async () => {
  const keys = await OFF.generateKeys();
  const manifest = { assignments: [{ id: 'a1', vehicle_id: 'v1', plate: 'KJA 301 AB', offline_hours: 48 }], documents: [{ id: 'd1', version: 2, sha256: 'c'.repeat(64), kind: 'Insurance', expires_on: '2026-12-21' }] };
  const db = fakeDb({ mg_driver_manifest: manifest }, []);
  const r = await H.offlineAuth(post('offline-auth', {}, { origin: ORIGIN, authorization: 'Bearer good' }), deps({ envs: { OFFLINE_SIGNING_JWK: JSON.stringify(keys.privateJwk) } }, [], {}, db));
  const b = await r.json(); assertEquals(r.status, 200);
  const g = await OFF.verify(b.token, keys.publicJwk);
  assert(g, 'token verifies with the public key');
  assertEquals(g!.exp - g!.iat, 48 * 3600); assertEquals(g!.docs[0].sha256, 'c'.repeat(64));
  const [body, sig] = b.token.split('.');
  const forged = btoa(atob(body.replace(/-/g, '+').replace(/_/g, '/')).replace('"v":2', '"v":9')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  assertEquals(await OFF.verify(forged + '.' + sig, keys.publicJwk), null);
  assertEquals(await OFF.verify(b.token, keys.publicJwk, Date.now() + 49 * 3600e3), null);
  const g24 = OFF.grantFromManifest('u', { assignments: [{ offline_hours: 24 }, { offline_hours: 48 }] }, 0);
  assertEquals(g24.exp, 24 * 3600);
  assertEquals(OFF.grantFromManifest('u', { assignments: [] }, 0).exp, 0); // revoked driver: grant already expired
});
