// External partner adapters (licensed insurers / insurtech platforms, AutoReg, vehicle inspection).
// Each adapter is OFF until its partnership is approved: ${ID}_ENABLED=true plus base URL and API key secrets.
// Endpoint paths and field names are set from the partner's API documentation at onboarding (env ${ID}_PATH_*),
// so no code change is needed to switch a partner on. Insurance adapters additionally require the database switch
// `insurance_sales` (regulatory clearance, maker-checker) — checked in mg_insurance_referral before any call here.
import { hmacHex, safeEqual } from './util.ts';
export type PartnerId = 'mycover' | 'curacel' | 'autoreg' | 'inspection';
export const PARTNERS: Record<PartnerId, { name: string; kind: 'insurance' | 'registry' | 'inspection'; paths: Record<string, string> }> = {
  mycover: { name: 'MyCover.ai', kind: 'insurance', paths: { checkout: '/checkout-sessions' } },
  curacel: { name: 'Curacel Grow', kind: 'insurance', paths: { checkout: '/checkout-sessions' } },
  autoreg: { name: 'AutoReg (Courteville)', kind: 'registry', paths: { verify: '/vehicles/verify' } },
  inspection: { name: 'Vehicle Inspection Service', kind: 'inspection', paths: { book: '/inspections' } },
};
const up = (id: string) => id.toUpperCase();
export function enabled(env: (k: string) => string, id: PartnerId) {
  return env(up(id) + '_ENABLED') === 'true' && /^https:\/\//.test(env(up(id) + '_BASE_URL')) && !!env(up(id) + '_API_KEY');
}
async function callPartner(f: typeof fetch, env: (k: string) => string, id: PartnerId, op: string, body: unknown) {
  const path = env(up(id) + '_PATH_' + op.toUpperCase()) || PARTNERS[id].paths[op];
  const r = await f(env(up(id) + '_BASE_URL').replace(/\/$/, '') + path, { method: 'POST', headers: { Authorization: 'Bearer ' + env(up(id) + '_API_KEY'), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`${PARTNERS[id].name}: ${d.message || d.error || r.status}`), { status: 502 });
  return d;
}
// insurer-hosted checkout: the customer pays the licensed partner directly; we only pass a referral reference
export async function insuranceCheckout(f: typeof fetch, env: (k: string) => string, id: PartnerId, referral: string, product: string, vehicle: unknown, returnUrl: string) {
  const d = await callPartner(f, env, id, 'checkout', { reference: referral, product, vehicle, return_url: returnUrl });
  const url = d.checkout_url || d.data?.checkout_url || d.url;
  if (!/^https:\/\//.test(String(url || ''))) throw Object.assign(new Error('Partner did not return a secure checkout link'), { status: 502 });
  return String(url);
}
export const verifyPlate = (f: typeof fetch, env: (k: string) => string, plate: string) => callPartner(f, env, 'autoreg', 'verify', { plate });
export const bookInspection = (f: typeof fetch, env: (k: string) => string, b: unknown) => callPartner(f, env, 'inspection', 'book', b);
// partner → us callbacks: HMAC-SHA256 hex of "<x-partner-timestamp>.<raw body>" with the partner's shared secret, in x-partner-signature
export async function verifyCallback(env: (k: string) => string, id: PartnerId, raw: string, sig: string | null) {
  const secret = env(up(id) + '_WEBHOOK_SECRET');
  if (!secret || !sig) return false;
  return safeEqual(await hmacHex('SHA-256', secret, raw), sig.replace(/^sha256=/, '').toLowerCase());
}
export function parseInsuranceCallback(b: any): { event_id: string; referral: string; status: 'quoted' | 'policy_issued' | 'cancelled'; partner_ref?: string; policy?: string } | null {
  const referral = String(b?.reference || b?.data?.reference || '');
  const st = String(b?.status || b?.data?.status || '').toLowerCase();
  const map: Record<string, 'quoted' | 'policy_issued' | 'cancelled'> = { quoted: 'quoted', active: 'policy_issued', issued: 'policy_issued', policy_issued: 'policy_issued', cancelled: 'cancelled', canceled: 'cancelled' };
  const event_id = String(b?.event_id || b?.data?.event_id || '');   // inside the signed body, so it cannot be swapped
  if (!/^[0-9a-f-]{36}$/.test(referral) || !map[st] || !/^[A-Za-z0-9_.:-]{1,120}$/.test(event_id)) return null;
  return { event_id, referral, status: map[st], partner_ref: b?.id || b?.data?.id, policy: b?.policy_number || b?.data?.policy_number };
}
