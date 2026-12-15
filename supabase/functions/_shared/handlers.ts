// All MyGarage v4.0 edge-function logic. Each function's index.ts only wires real Supabase clients to these.
// Dependencies are injected so SIMLAB can run every handler with a fake database and a mocked fetch.
import { call, cors, json, normalisePhone, safeEqual, type Rpc } from './util.ts';
import * as PS from './paystack.ts';
import * as WA from './whatsapp.ts';
import * as OFF from './offline.ts';
import * as PT from './partners.ts';

export type Deps = {
  env: (k: string) => string;
  fetch: typeof fetch;
  service: Rpc;                                                    // service-role client (server only)
  user: (authorization: string) => Promise<{ id: string; email?: string; db: Rpc } | null>; // caller's own client (RLS applies)
  admin?: {                                                        // Storage / Auth admin operations (privacy worker)
    removePrefix: (bucket: string, prefix: string) => Promise<number>;
    removeObject: (bucket: string, path: string) => Promise<void>;
    softDeleteUser: (id: string) => Promise<void>;
  };
};
const IDEM = /^[A-Za-z0-9_-]{8,80}$/;
// the per-phone paper key comes from its own secret, never from the signing key (fails closed if it is not set)
const dataSecret = (d: Deps) => { const s = d.env('OFFLINE_DATA_SECRET'); if (!s || s.length < 32) throw Object.assign(new Error('OFFLINE_DATA_SECRET is not configured'), { expose: false }); return s; };
// Errors: messages raised on purpose (database checks, partner/Paystack status) are shown; anything unexpected is logged on the
// server and the caller only sees a generic message — no stack traces, SQL, table names or secrets ever leave the function.
const fail = (e: any, h = {}) => {
  if (e && e.status && e.expose !== false) return json({ error: String(e.message || 'Error').slice(0, 300) }, e.status, h);
  console.error('mygarage function error:', e?.stack || e);
  const st = e instanceof SyntaxError ? 400 : e?.status && e.status < 500 ? e.status : 500;
  return json({ error: st < 500 ? 'Request could not be completed' : 'Something went wrong. Please try again.' }, st, h);
};
const parse = (raw: string) => { try { return JSON.parse(raw || '{}'); } catch (_e) { throw Object.assign(new Error('Bad request: body is not JSON'), { status: 400 }); } };

// Browser-called functions: origin must be the MyGarage app, caller must be signed in.
async function browser(req: Request, d: Deps, fn: (u: { id: string; email?: string; db: Rpc }, body: any) => Promise<unknown>) {
  const origin = d.env('MYGARAGE_ORIGIN'); const h = cors(origin);
  if (!origin || req.headers.get('origin') !== origin) return json({ error: 'Origin not allowed' }, 403);
  if (req.method === 'OPTIONS') return new Response(null, { headers: h });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405, h);
  const u = await d.user(req.headers.get('authorization') || '');
  if (!u) return json({ error: 'Sign in required' }, 401, h);
  try { const raw = await req.text(); if (raw.length > 20000) throw Object.assign(new Error('Request too large'), { status: 413 }); return json(await fn(u, parse(raw)), 200, h); } catch (e) { return fail(e, h); }
}
// Scheduled functions: called by pg_cron with the shared secret.
function cron(req: Request, d: Deps) {
  const s = d.env('CRON_SECRET');   // at least 32 characters; compared in constant time
  return !!s && s.length >= 32 && safeEqual(req.headers.get('x-cron-secret') || '', s);
}

// pay-init: create the payment on the server (amount from the database) and open Paystack checkout.
// pay-init: create (or reuse) the payment on the server — amount from the database, idempotency key from the phone —
// and open Paystack checkout. A repeated tap returns the same checkout instead of a second transaction.
export const payInit = (req: Request, d: Deps) => browser(req, d, async (u, b) => {
  const idem = IDEM.test(String(b.idempotency_key || '')) ? String(b.idempotency_key) : null;
  const rows = await call(u.db, 'mg_payment_create', { p_quote: b.quotation_id || null, p_renewal: b.renewal_id || null, p_idem: idem });
  const p = rows[0];
  if (p.checkout_url) return { reference: p.reference, amount_kobo: p.amount_kobo, authorization_url: p.checkout_url, reused: true };
  const init = await PS.initialize(d.fetch, d.env('PAYSTACK_SECRET_KEY'), { email: u.email || `${u.id}@mygarage.robotikfix.ng`, amount: Number(p.amount_kobo), reference: p.reference, callback_url: d.env('MYGARAGE_ORIGIN') + (d.env('PAYSTACK_CALLBACK_PATH') || '/#paid'), metadata: { payment_id: p.payment_id } });
  await call(d.service, 'mg_payment_set_checkout', { p_reference: p.reference, p_url: init.authorization_url });
  return { reference: p.reference, amount_kobo: p.amount_kobo, authorization_url: init.authorization_url, access_code: init.access_code, reused: false };
});

// paystack-webhook: trust nothing in the body until the signature matches AND the transaction is re-fetched from Paystack.
export async function paystackWebhook(req: Request, d: Deps) {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const raw = await req.text(); const key = d.env('PAYSTACK_SECRET_KEY');
  if (!(await PS.verifySignature(raw, req.headers.get('x-paystack-signature'), key))) return json({ error: 'Bad signature' }, 401);
  try {
    const ev = parse(raw);   // replays are harmless: every charge is re-verified with Paystack and recorded once (unique reference)
    if (ev.event === 'charge.success') {
      const t = await PS.verify(d.fetch, key, ev.data?.reference);
      if (t.status === 'success') return json({ result: await call(d.service, 'mg_payment_verified', { p_reference: t.reference, p_amount_kobo: t.amount, p_paid_at: t.paid_at, p_channel: t.channel, p_raw: { id: t.id, gateway_response: t.gateway_response, fees: t.fees } }) });
      if (t.status === 'failed' || t.status === 'abandoned') await call(d.service, 'mg_payment_failed', { p_reference: t.reference, p_status: t.status, p_raw: { id: t.id } });
      return json({ result: 'status ' + t.status });
    }
    if (/^refund\.(processed|failed|pending|processing)$/.test(ev.event)) {
      const st = ev.event === 'refund.processed' ? 'processed' : ev.event === 'refund.failed' ? 'failed' : 'processing';
      return json({ result: await call(d.service, 'mg_refund_webhook', { p_tx_ref: ev.data?.transaction_reference, p_gateway_ref: String(ev.data?.id ?? ev.data?.refund_reference ?? ''), p_status: st }) });
    }
    return json({ result: 'ignored' });
  } catch (e) { return fail(e); }   // non-200 → Paystack retries later
}

// Refunds are approved in the database (maker-checker). This sends APPROVED / automatic-duplicate refunds to Paystack.
export async function sendRefunds(d: Deps, ids: string[]) {
  const out: { refund_id: string; status: string }[] = [];
  for (const id of ids) {
    const [r] = (await call(d.service, 'mg_refund_for_gateway', { p_refund: id })) || [];
    if (!r || r.status !== 'pending' || r.gateway !== 'paystack') { out.push({ refund_id: id, status: r ? r.status : 'not found' }); continue; }
    try {
      const g = await PS.refund(d.fetch, d.env('PAYSTACK_SECRET_KEY'), r.reference, Number(r.amount_kobo), 'MyGarage refund ' + id.slice(0, 8));
      await call(d.service, 'mg_refund_update', { p_refund: id, p_status: g.status === 'processed' ? 'processed' : 'processing', p_gateway_ref: String(g.id ?? '') });
      out.push({ refund_id: id, status: g.status });
    } catch (e) {
      await call(d.service, 'mg_refund_update', { p_refund: id, p_status: 'failed', p_gateway_ref: null });
      out.push({ refund_id: id, status: 'failed: ' + (e as Error).message });
    }
  }
  return out;
}
// refund (finance staff, after approval): "Send to Paystack now" for one approved refund
export const refund = (req: Request, d: Deps) => browser(req, d, async (u, b) => {
  if (!(await call(u.db, 'mg_has_role', { p_role: 'finance' }))) throw Object.assign(new Error('Needs the finance role'), { status: 403 });
  const [r] = await sendRefunds(d, [String(b.refund_id || '')]);
  if (r.status.startsWith('failed')) throw Object.assign(new Error(r.status), { status: 502 });
  if (r.status === 'awaiting_approval') throw Object.assign(new Error('Refund is waiting for a second approver'), { status: 409 });
  return r;
});

// reconcile (cron, hourly): settle stale checkouts and import Paystack settlements for the last 7 days.
export async function reconcile(req: Request, d: Deps, now = new Date()) {
  if (!cron(req, d)) return json({ error: 'Forbidden' }, 403);
  const key = d.env('PAYSTACK_SECRET_KEY'); const out = { checked: 0, confirmed: 0, settlements: 0, items: 0, refunds_sent: 0 };
  const pend = ((await call(d.service, 'mg_refunds_to_send')) || []).map((r: any) => r.refund_id);
  out.refunds_sent = (await sendRefunds(d, pend)).filter((r) => !r.status.startsWith('failed')).length;
  for (const { reference } of (await call(d.service, 'mg_payments_pending', { p_older_min: 30 })) || []) {
    out.checked++;
    try {
      const t = await PS.verify(d.fetch, key, reference);
      if (t.status === 'success') { await call(d.service, 'mg_payment_verified', { p_reference: reference, p_amount_kobo: t.amount, p_paid_at: t.paid_at, p_channel: t.channel, p_raw: { id: t.id } }); out.confirmed++; }
      else if (['failed', 'abandoned', 'reversed'].includes(t.status)) await call(d.service, 'mg_payment_failed', { p_reference: reference, p_status: t.status, p_raw: { id: t.id } });
    } catch { /* try again next hour */ }
  }
  const from = new Date(now.getTime() - 7 * 864e5).toISOString().slice(0, 10), to = now.toISOString().slice(0, 10);
  for (const s of (await PS.settlements(d.fetch, key, from, to)) || []) {
    const tx = (await PS.settlementTransactions(d.fetch, key, s.id)) || [];
    out.items += await call(d.service, 'mg_import_settlement', { p_gateway_id: String(s.id), p_settled_at: s.settlement_date || s.settled_by || null, p_total: s.total_amount ?? s.effective_amount ?? 0, p_fees: s.total_fees ?? 0,
      p_items: tx.map((t: any) => ({ reference: t.reference, amount: t.amount, fees: t.fees ?? 0 })), p_raw: { status: s.status } });
    out.settlements++;
  }
  return json(out);
}

// wa-send (cron, every minute): send queued WhatsApp templates and record the result.
export async function waSend(req: Request, d: Deps) {
  if (!cron(req, d)) return json({ error: 'Forbidden' }, 403);
  const phoneId = d.env('WHATSAPP_PHONE_NUMBER_ID'), token = d.env('WHATSAPP_ACCESS_TOKEN');
  if (!phoneId || !token) return json({ error: 'WhatsApp is not configured (WHATSAPP_PHONE_NUMBER_ID / WHATSAPP_ACCESS_TOKEN)' }, 503);
  const rows: WA.OutboxRow[] = (await call(d.service, 'mg_outbox_claim', { p_limit: 40 })) || [];
  let sent = 0;
  for (const r of rows) {
    const res = await WA.send(d.fetch, phoneId, token, WA.templateMessage(r, d.env('WHATSAPP_LANG') || 'en'));
    await call(d.service, 'mg_outbox_result', { p_id: r.id, p_ok: res.ok, p_wamid: res.wamid || null, p_error: res.error || null });
    if (res.ok) sent++;
  }
  return json({ claimed: rows.length, sent });
}

// wa-webhook: Meta verification handshake, delivery receipts, quick-reply buttons and STOP.
export async function waWebhook(req: Request, d: Deps) {
  const url = new URL(req.url);
  if (req.method === 'GET') {
    const ok = url.searchParams.get('hub.mode') === 'subscribe' && !!d.env('WHATSAPP_VERIFY_TOKEN') && safeEqual(url.searchParams.get('hub.verify_token') || '', d.env('WHATSAPP_VERIFY_TOKEN'));
    return ok ? new Response(url.searchParams.get('hub.challenge') || '', { status: 200 }) : new Response('Forbidden', { status: 403 });
  }
  const raw = await req.text();
  if (!(await WA.verifySignature(raw, req.headers.get('x-hub-signature-256'), d.env('WHATSAPP_APP_SECRET')))) return json({ error: 'Bad signature' }, 401);
  let body: any; try { body = parse(raw); } catch (e) { return fail(e); }
  const inb = WA.parseWebhook(body);
  const replies: string[] = [];
  for (const s of inb.statuses) await call(d.service, 'mg_wa_status', { p_wamid: s.id, p_status: s.status, p_error: s.error || null });
  for (const b of inb.buttons) {
    const from = normalisePhone(b.from); if (!from) continue;
    const res = await call(d.service, 'mg_wa_button', { p_from: from, p_payload: b.payload, p_wamid: b.id });
    if (res !== 'duplicate' && res !== 'unknown sender') replies.push(res);
    if (res !== 'duplicate' && res !== 'unknown sender' && d.env('WHATSAPP_ACCESS_TOKEN')) await WA.send(d.fetch, d.env('WHATSAPP_PHONE_NUMBER_ID'), d.env('WHATSAPP_ACCESS_TOKEN'), WA.textMessage(from, String(res)));
  }
  for (const t of inb.texts) {
    const from = normalisePhone(t.from);
    if (from && /^\s*(stop|unsubscribe)\s*$/i.test(t.body)) await call(d.service, 'mg_wa_optout', { p_phone: from, p_wamid: t.id });
  }
  return json({ statuses: inb.statuses.length, buttons: inb.buttons.length, replies });
}

// notify-cron (daily 07:00 Lagos): queue 30/7/0-day expiry reminders from the Document Registry.
export async function notifyCron(req: Request, d: Deps) {
  if (!cron(req, d)) return json({ error: 'Forbidden' }, 403);
  const queued = await call(d.service, 'mg_queue_expiry_reminders');
  const licences_expired = await call(d.service, 'mg_expire_licences');
  const retention = await call(d.service, 'mg_apply_retention');
  let feedback_purged = 0;   // v5.2: closed beta reports past retention (function exists once 20_beta_feedback.sql is installed)
  try { feedback_purged = (await call(d.service, 'mg_feedback_purge')) ?? 0; } catch (_e) { feedback_purged = 0; }
  return json({ queued, licences_expired, retention, feedback_purged });
}

// privacy-worker (cron, every 10 min): removes files and anonymises logins queued by approved erasures / retention
export async function privacyWorker(req: Request, d: Deps) {
  if (!cron(req, d)) return json({ error: 'Forbidden' }, 403);
  if (!d.admin) return json({ error: 'Admin client not configured' }, 503);
  const rows = (await call(d.service, 'mg_privacy_claim', { p_limit: 50 })) || [];
  let done = 0;
  for (const q of rows) {
    try {
      if (q.kind === 'storage_prefix') await d.admin.removePrefix(q.bucket, q.target);
      else if (q.kind === 'storage_object') await d.admin.removeObject(q.bucket, q.target);
      else if (q.kind === 'auth_user') await d.admin.softDeleteUser(q.target);
      await call(d.service, 'mg_privacy_done', { p_id: q.id, p_ok: true, p_error: null }); done++;
    } catch (e) { await call(d.service, 'mg_privacy_done', { p_id: q.id, p_ok: false, p_error: String((e as Error).message).slice(0, 300) }); }
  }
  return json({ claimed: rows.length, done });
}

// offline-auth: driver downloads the manifest and a signed, device-bound 24–48 h offline grant (+ the key that unlocks the
// papers stored on the phone). Every grant is registered on the server so it can be revoked and audited.
const DEVICE = /^[A-Za-z0-9_-]{16,64}$/;
export const offlineAuth = (req: Request, d: Deps) => browser(req, d, async (u, b) => {
  const jwk = d.env('OFFLINE_SIGNING_JWK');
  if (!jwk) throw Object.assign(new Error('Offline signing key not configured'), { status: 503 });
  const device = String(b.device || '');
  if (!DEVICE.test(device)) throw Object.assign(new Error('Device id required'), { status: 400 });
  const manifest = await call(u.db, 'mg_driver_manifest');
  const kid = d.env('OFFLINE_KID') || 'k1';
  const grant = OFF.grantFromManifest(u.id, manifest, Date.now(), { kid, device, jti: crypto.randomUUID() });
  if ((manifest?.assignments || []).length) {
    await call(d.service, 'mg_offline_grant_issue', { p_user: u.id, p_jti: grant.jti, p_device: device, p_kid: kid, p_expires: new Date(grant.exp * 1000).toISOString(), p_docs: grant.docs.length });
  }
  const dk = grant.assignments.length ? await OFF.dataKey(dataSecret(d), u.id, device) : null;
  return { manifest, token: await OFF.sign(grant, JSON.parse(jwk)), expires_at: new Date(grant.exp * 1000).toISOString(), dk };
});

// ---------- 11 licensed partners ----------
// insurance-checkout: only after regulatory clearance + approved licensed partner (enforced in mg_insurance_referral).
// The customer is sent to the partner's own checkout; Robotik Fix never receives the premium.
export const insuranceCheckout = (req: Request, d: Deps) => browser(req, d, async (u, b) => {
  const rows = await call(u.db, 'mg_insurance_referral', { p_partner: b.partner_id, p_product: b.product === 'comprehensive' ? 'comprehensive' : 'third_party', p_vehicle: b.vehicle || {} });
  const r = rows[0];
  const adapter = String(b.adapter || '') as PT.PartnerId;
  if (PT.PARTNERS[adapter]?.kind === 'insurance' && PT.enabled(d.env, adapter)) {
    return { referral_id: r.referral_id, checkout_url: await PT.insuranceCheckout(d.fetch, d.env, adapter, r.referral_id, b.product, b.vehicle || {}, d.env('MYGARAGE_ORIGIN') + '/#insured'), via: 'partner_api' };
  }
  return { referral_id: r.referral_id, checkout_url: r.checkout_url, via: 'partner_site' };
});
// partner-webhook?partner=mycover — signed status callbacks (quote ready / policy issued / cancelled)
export async function partnerWebhook(req: Request, d: Deps) {
  const id = new URL(req.url).searchParams.get('partner') as PT.PartnerId;
  if (!PT.PARTNERS[id] || req.method !== 'POST') return json({ error: 'Unknown partner' }, 404);
  const raw = await req.text();
  if (!(await PT.verifyCallback(d.env, id, req.headers.get('x-partner-timestamp') + '.' + raw, req.headers.get('x-partner-signature')))) return json({ error: 'Bad signature' }, 401);
  // replay protection: the signed timestamp must be within 5 minutes
  const ts = Number(req.headers.get('x-partner-timestamp') || 0);
  if (!ts || Math.abs(Date.now() / 1000 - ts) > 300) return json({ error: 'Stale or missing timestamp' }, 401);
  try {
    const ev = PT.parseInsuranceCallback(parse(raw));
    if (!ev) return json({ error: 'Unrecognised callback' }, 400);
    // once per event (deduplicated in the database) and only forward status moves; a rejected move is acknowledged, not retried
    const outcome = await call(d.service, 'mg_partner_callback', { p_partner: id, p_event_id: ev.event_id, p_referral: ev.referral, p_status: ev.status, p_partner_ref: ev.partner_ref ?? null, p_policy: ev.policy ?? null });
    return json({ ok: true, outcome });
  } catch (e) { return fail(e); }
}
// partner-verify: plate verification / inspection booking through approved partners, otherwise the official links
export const partnerVerify = (req: Request, d: Deps) => browser(req, d, async (_u, b) => {
  if (b.kind === 'plate') {
    const plate = String(b.plate || '').toUpperCase().replace(/[^A-Z0-9 -]/g, '').slice(0, 15);
    if (!plate) throw Object.assign(new Error('Plate number required'), { status: 400 });
    return PT.enabled(d.env, 'autoreg') ? { mode: 'api', result: await PT.verifyPlate(d.fetch, d.env, plate) } : { mode: 'link', url: 'https://verify.autoreg.ng/' };
  }
  if (b.kind === 'inspection') {
    return PT.enabled(d.env, 'inspection') ? { mode: 'api', result: await PT.bookInspection(d.fetch, d.env, { plate: b.plate, date: b.date, area: b.area }) }
      : { mode: 'manual', message: 'Inspection partner not connected yet — Robotik Fix will book it for you.' };
  }
  throw Object.assign(new Error('Unknown request'), { status: 400 });
});
