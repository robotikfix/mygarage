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
  const envs: Record<string, string> = { MYGARAGE_ORIGIN: ORIGIN, PAYSTACK_SECRET_KEY: 'sk_test_x', CRON_SECRET: 'simlab-cron-secret-0123456789abcdefghij', OFFLINE_DATA_SECRET: 'simlab-offline-data-secret-0123456789abcd', WHATSAPP_PHONE_NUMBER_ID: '111', WHATSAPP_ACCESS_TOKEN: 'EAAT', WHATSAPP_APP_SECRET: 'appsec', WHATSAPP_VERIFY_TOKEN: 'vt', ...(over.envs || {}) };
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
  assertEquals(uc[0], { fn: 'mg_payment_create', args: { p_quote: 'q1', p_renewal: null, p_idem: null } });
});

Deno.test('pay-init: repeated tap with the same idempotency key reuses the checkout — no second Paystack call', async () => {
  const log: any[] = []; const sc: Call[] = [];
  const db = fakeDb({ mg_payment_create: [{ payment_id: 'p1', reference: 'MG-ABC', amount_kobo: 2687715, checkout_url: 'https://checkout.paystack.com/x', reused: true }] }, []);
  const r = await H.payInit(post('pay-init', { quotation_id: 'q1', idempotency_key: 'tap-key-0001' }, { origin: ORIGIN, authorization: 'Bearer good' }), deps({ fetch: mockFetch([], log) }, sc, {}, db));
  const b = await r.json();
  assertEquals([r.status, b.reused, b.authorization_url, log.length], [200, true, 'https://checkout.paystack.com/x', 0]);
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

Deno.test('refund: only finance staff can send; only APPROVED refunds go to Paystack', async () => {
  const log: any[] = []; const sc: Call[] = [];
  const notFinance = fakeDb({ mg_has_role: false }, []);
  let r = await H.refund(post('refund', { refund_id: 'r1' }, { origin: ORIGIN, authorization: 'Bearer good' }), deps({}, sc, {}, notFinance));
  assertEquals(r.status, 403);
  const fin = fakeDb({ mg_has_role: true }, []);
  r = await H.refund(post('refund', { refund_id: 'r1' }, { origin: ORIGIN, authorization: 'Bearer good' }), deps({}, sc, { mg_refund_for_gateway: [{ refund_id: 'r1', reference: 'MG-ABC', amount_kobo: 500000, status: 'awaiting_approval', gateway: 'paystack' }] }, fin));
  assertEquals(r.status, 409);
  const f = mockFetch([[/\/refund$/, () => ({ status: true, data: { id: 77, status: 'pending' } })]], log);
  r = await H.refund(post('refund', { refund_id: 'r1' }, { origin: ORIGIN, authorization: 'Bearer good' }), deps({ fetch: f }, sc, { mg_refund_for_gateway: [{ refund_id: 'r1', reference: 'MG-ABC', amount_kobo: 500000, status: 'pending', gateway: 'paystack' }], mg_refund_update: null }, fin));
  assertEquals(r.status, 200); assertEquals([log[0].body.transaction, log[0].body.amount], ['MG-ABC', 500000]);
  assertEquals(sc.at(-1)!.args, { p_refund: 'r1', p_status: 'processing', p_gateway_ref: '77' });
});

Deno.test('refund: Paystack failure marks the refund failed', async () => {
  const sc: Call[] = [];
  const f = mockFetch([[/\/refund$/, () => ({ http: 400, body: { status: false, message: 'Transaction has been fully reversed' } })]], []);
  const r = await H.refund(post('refund', { refund_id: 'r1' }, { origin: ORIGIN, authorization: 'Bearer good' }), deps({ fetch: f }, sc, { mg_refund_for_gateway: [{ refund_id: 'r1', reference: 'MG-ABC', amount_kobo: 1, status: 'pending', gateway: 'paystack' }] }, fakeDb({ mg_has_role: true }, [])));
  assertEquals(r.status, 502); assertEquals(sc.at(-1)!.args.p_status, 'failed');
});

Deno.test('reconcile: cron secret required; stale checkout confirmed; settlement imported', async () => {
  assertEquals((await H.reconcile(post('reconcile', {}), deps({}))).status, 403);
  const sc: Call[] = []; const log: any[] = [];
  const f = mockFetch([
    [/transaction\/verify\/MG-OLD/, () => ({ status: true, data: { id: 1, status: 'success', amount: 100000, paid_at: 'x', channel: 'bank' } })],
    [/settlement\/55\/transactions/, () => ({ status: true, data: [{ reference: 'MG-OLD', amount: 100000, fees: 1500 }] })],
    [/settlement\?from=2026-12-07&to=2026-12-14/, () => ({ status: true, data: [{ id: 55, total_amount: 100000, total_fees: 1500, settlement_date: '2026-12-13' }] })],
  ], log);
  const r = await H.reconcile(post('reconcile', {}, { 'x-cron-secret': 'simlab-cron-secret-0123456789abcdefghij' }), deps({ fetch: f }, sc, { mg_payments_pending: [{ reference: 'MG-OLD' }], mg_payment_verified: 'ok', mg_import_settlement: 1, mg_refunds_to_send: [] }), new Date('2026-12-14T12:00:00Z'));
  assertEquals(await r.json(), { checked: 1, confirmed: 1, settlements: 1, items: 1, refunds_sent: 0 });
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
  assertEquals((await H.waSend(post('wa-send', {}, { 'x-cron-secret': 'simlab-cron-secret-0123456789abcdefghij' }), deps({ envs: { WHATSAPP_ACCESS_TOKEN: '' } }))).status, 503);
  const sc: Call[] = []; const log: any[] = []; let n = 0;
  const f = mockFetch([[/graph\.facebook\.com\/v21\.0\/111\/messages/, () => (++n === 1 ? { messages: [{ id: 'wamid.A' }] } : { http: 400, body: { error: { message: 'Template not approved' } } })]], log);
  const rows = [{ id: 'o1', to_phone: '2348030000001', template: 'mg_doc_expiry', params: ['Insurance', 'KJA 301 AB', '21 Dec 2026', '7'], buttons: [] }, { id: 'o2', to_phone: '2348030000001', template: 'mg_bad', params: [], buttons: [] }];
  const r = await H.waSend(post('wa-send', {}, { 'x-cron-secret': 'simlab-cron-secret-0123456789abcdefghij' }), deps({ fetch: f }, sc, { mg_outbox_claim: rows, mg_outbox_result: null }));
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
  const r = await H.notifyCron(post('notify-cron', {}, { 'x-cron-secret': 'simlab-cron-secret-0123456789abcdefghij' }), deps({}, [], { mg_queue_expiry_reminders: 3, mg_expire_licences: 1, mg_apply_retention: { audit_log: 0 }, mg_feedback_purge: 2 }));
  assertEquals(await r.json(), { queued: 3, licences_expired: 1, retention: { audit_log: 0 }, feedback_purged: 2 });   // v5.2: closed beta reports past retention
});

Deno.test('offline-auth: device-bound signed grant registered on the server; every tampering rejected', async () => {
  const keys = await OFF.generateKeys(); const sc: Call[] = [];
  const manifest = { assignments: [{ assignment_id: 'a1', vehicle_id: 'v1', vehicle: { plate: 'KJA 301 AB' }, offline_hours: 48 }], documents: [{ id: 'd1', version: 2, sha256: 'c'.repeat(64), kind: 'Insurance', expires_on: '2026-12-21' }] };
  const db = fakeDb({ mg_driver_manifest: manifest }, []);
  const dp = deps({ envs: { OFFLINE_SIGNING_JWK: JSON.stringify(keys.privateJwk), OFFLINE_KID: 'k2' } }, sc, { mg_offline_grant_issue: null }, db);
  assertEquals((await H.offlineAuth(post('offline-auth', {}, { origin: ORIGIN, authorization: 'Bearer good' }), dp)).status, 400);   // no device id
  const DEV = 'dev_0123456789abcdef';
  const r = await H.offlineAuth(post('offline-auth', { device: DEV }, { origin: ORIGIN, authorization: 'Bearer good' }), dp);
  const b = await r.json(); assertEquals(r.status, 200);
  const g = await OFF.verify(b.token, { k2: keys.publicJwk }, { sub: 'u1', dev: DEV });
  assert(g, 'valid for this user on this device with key k2');
  assertEquals([g!.exp - g!.iat, g!.kid, g!.aud, g!.docs[0].sha256, g!.assignments[0].plate], [48 * 3600, 'k2', OFF.AUD, 'c'.repeat(64), 'KJA 301 AB']);
  assertEquals(sc[0].fn, 'mg_offline_grant_issue'); assertEquals([sc[0].args.p_jti, sc[0].args.p_device, sc[0].args.p_kid], [g!.jti, DEV, 'k2']);
  assert(typeof b.dk === 'string' && b.dk.length >= 40, 'paper key returned with the grant');
  const [body, sig] = b.token.split('.');
  const edit = (f: (o: any) => void) => { const o = JSON.parse(atob(body.replace(/-/g, '+').replace(/_/g, '/'))); f(o); return btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') + '.' + sig; };
  assertEquals(await OFF.verify(edit((o) => o.docs[0].v = 9), { k2: keys.publicJwk }), null);                 // edited content
  assertEquals(await OFF.verify(b.token, { k2: keys.publicJwk }, { dev: 'other-device-000000' }), null);       // copied to another phone
  assertEquals(await OFF.verify(b.token, { k2: keys.publicJwk }, { sub: 'someone-else' }), null);              // other account
  assertEquals(await OFF.verify(b.token, { k1: keys.publicJwk }), null);                                        // unknown key id
  assertEquals(await OFF.verify(b.token, { k2: keys.publicJwk }, { now: Date.now() + 49 * 3600e3 }), null);    // expired
  assertEquals(await OFF.verify(b.token + '.x', { k2: keys.publicJwk }), null);                                 // malformed
  const other = await OFF.generateKeys();
  assertEquals(await OFF.verify(b.token, { k2: other.publicJwk }), null);                                       // forged signature
  const long = await OFF.sign(Object.assign(OFF.grantFromManifest('u1', manifest, Date.now(), { kid: 'k2', device: DEV }), { exp: Math.floor(Date.now() / 1000) + 72 * 3600 }), keys.privateJwk);
  assertEquals(await OFF.verify(long, { k2: keys.publicJwk }), null);                                           // lifetime > 48 h refused even if signed
  assertEquals(OFF.grantFromManifest('u', { assignments: [] }, 0).exp - OFF.grantFromManifest('u', { assignments: [] }, 0).iat, 0);
  assertEquals(await OFF.dataKey('s', 'u1', DEV), await OFF.dataKey('s', 'u1', DEV));
  assert(await OFF.dataKey('s', 'u1', DEV) !== await OFF.dataKey('s', 'u1', 'other-device-000000'), 'paper key differs per device');
});

Deno.test('privacy-worker: removes queued files and anonymises the login, reports each item', async () => {
  const sc: Call[] = []; const done: string[] = [];
  const d = deps({}, sc, { mg_privacy_claim: [{ id: 1, kind: 'storage_prefix', bucket: 'mg-backups', target: 'u1/' }, { id: 2, kind: 'auth_user', target: 'u1' }, { id: 3, kind: 'storage_object', bucket: 'mg-pod', target: 'x/p.jpg' }], mg_privacy_done: null });
  d.admin = { removePrefix: async (b, p) => { done.push(b + ':' + p); return 3; }, removeObject: async () => { throw new Error('gone already?'); }, softDeleteUser: async (id) => { done.push('auth:' + id); } };
  assertEquals((await H.privacyWorker(post('privacy-worker', {}), d)).status, 403);
  const r = await H.privacyWorker(post('privacy-worker', {}, { 'x-cron-secret': 'simlab-cron-secret-0123456789abcdefghij' }), d);
  assertEquals(await r.json(), { claimed: 3, done: 2 });
  assertEquals(done, ['mg-backups:u1/', 'auth:u1']);
  assertEquals(sc.filter((c) => c.fn === 'mg_privacy_done').map((c) => c.args.p_ok), [true, true, false]);
});

Deno.test('insurance: checkout refused by the database until regulatory clearance; then partner-hosted', async () => {
  const off = fakeDb({ mg_insurance_referral: new Error('Insurance sales are not active: regulatory clearance pending') }, []);
  let r = await H.insuranceCheckout(post('insurance-checkout', { partner_id: 'p1', product: 'third_party' }, { origin: ORIGIN, authorization: 'Bearer good' }), deps({}, [], {}, off));
  assertEquals(r.status, 400); assert((await r.json()).error.includes('regulatory clearance'), 'clear message');
  const on = fakeDb({ mg_insurance_referral: [{ referral_id: '11111111-2222-3333-4444-555555555555', checkout_url: 'https://buy.insurer.example/motor?ref=1' }] }, []);
  r = await H.insuranceCheckout(post('insurance-checkout', { partner_id: 'p1', product: 'third_party', adapter: 'mycover' }, { origin: ORIGIN, authorization: 'Bearer good' }), deps({}, [], {}, on));
  assertEquals((await r.json()).via, 'partner_site');                      // adapter not enabled → partner's own site
  const log: any[] = [];
  const f = mockFetch([[/partner\.example\/v1\/checkout-sessions/, () => ({ checkout_url: 'https://pay.partner.example/s/abc' })]], log);
  r = await H.insuranceCheckout(post('insurance-checkout', { partner_id: 'p1', product: 'comprehensive', adapter: 'mycover', vehicle: { plate: 'KJA 301 AB' } }, { origin: ORIGIN, authorization: 'Bearer good' }),
    deps({ fetch: f, envs: { MYCOVER_ENABLED: 'true', MYCOVER_BASE_URL: 'https://partner.example/v1', MYCOVER_API_KEY: 'k' } }, [], {}, on));
  const b = await r.json();
  assertEquals([b.via, b.checkout_url, log[0].body.reference, log[0].headers.Authorization], ['partner_api', 'https://pay.partner.example/s/abc', '11111111-2222-3333-4444-555555555555', 'Bearer k']);
});

Deno.test('partner-webhook: signed, fresh callback updates the referral; unsigned, unstamped or replayed refused', async () => {
  const body = JSON.stringify({ event_id: 'evt_001', reference: '11111111-2222-3333-4444-555555555555', status: 'active', policy_number: 'POL-9', id: 'mc_1' });
  const now = String(Math.floor(Date.now() / 1000)), old = String(Math.floor(Date.now() / 1000) - 3600);
  const req = (sig: string, ts = now) => new Request('https://x/partner-webhook?partner=mycover', { method: 'POST', body, headers: { 'x-partner-signature': sig, 'x-partner-timestamp': ts } });
  assertEquals((await H.partnerWebhook(req('00'), deps({ envs: { MYCOVER_WEBHOOK_SECRET: 'whs' } }))).status, 401);
  assertEquals((await H.partnerWebhook(req(await hmacHex('SHA-256', 'whs', body)), deps({ envs: { MYCOVER_WEBHOOK_SECRET: 'whs' } }))).status, 401, 'signature without the timestamp refused');
  assertEquals((await H.partnerWebhook(req(await hmacHex('SHA-256', 'whs', old + '.' + body), old), deps({ envs: { MYCOVER_WEBHOOK_SECRET: 'whs' } }))).status, 401, 'replayed (hour-old) callback refused');
  const sc: Call[] = [];
  const r = await H.partnerWebhook(req(await hmacHex('SHA-256', 'whs', now + '.' + body)), deps({ envs: { MYCOVER_WEBHOOK_SECRET: 'whs' } }, sc, { mg_partner_callback: 'applied' }));
  assertEquals(r.status, 200); assertEquals(sc[0].args, { p_partner: 'mycover', p_event_id: 'evt_001', p_referral: '11111111-2222-3333-4444-555555555555', p_status: 'policy_issued', p_partner_ref: 'mc_1', p_policy: 'POL-9' });
  assertEquals((await r.json()).outcome, 'applied');
  const nb = JSON.stringify({ reference: '11111111-2222-3333-4444-555555555555', status: 'active' }), ts2 = String(Math.floor(Date.now() / 1000));
  const noev = new Request('https://x/partner-webhook?partner=mycover', { method: 'POST', body: nb, headers: { 'x-partner-signature': await hmacHex('SHA-256', 'whs', ts2 + '.' + nb), 'x-partner-timestamp': ts2 } });
  assertEquals((await H.partnerWebhook(noev, deps({ envs: { MYCOVER_WEBHOOK_SECRET: 'whs' } }))).status, 400, 'callback without a signed event id refused');
});

Deno.test('partner-verify: official links until AutoReg / inspection partners are connected', async () => {
  const r = await H.partnerVerify(post('partner-verify', { kind: 'plate', plate: 'kja 301 ab' }, { origin: ORIGIN, authorization: 'Bearer good' }), deps({}));
  assertEquals(await r.json(), { mode: 'link', url: 'https://verify.autoreg.ng/' });
  const r2 = await H.partnerVerify(post('partner-verify', { kind: 'inspection', plate: 'KJA 301 AB' }, { origin: ORIGIN, authorization: 'Bearer good' }), deps({}));
  assertEquals((await r2.json()).mode, 'manual');
});

Deno.test('hardening: short cron secret refused; unexpected errors are hidden; bad JSON is a 400', async () => {
  assertEquals((await H.notifyCron(post('notify-cron', {}, { 'x-cron-secret': 'short' }), deps({ envs: { CRON_SECRET: 'short' } }))).status, 403);
  const boom = deps({}, [], {}); boom.user = async () => ({ id: 'u1', db: { rpc: () => { throw new TypeError('relation "secret_table" does not exist at /srv/x.ts:12'); } } as any });
  const r = await H.payInit(post('pay-init', { quotation_id: 'q' }, { origin: ORIGIN, authorization: 'Bearer good' }), boom);
  const b = await r.json(); assertEquals([r.status, JSON.stringify(b).includes('secret_table')], [500, false]);
  const bad = new Request('https://x/pay-init', { method: 'POST', body: '{not json', headers: { origin: ORIGIN, authorization: 'Bearer good' } });
  assertEquals((await H.payInit(bad, deps({}))).status, 400);
});
