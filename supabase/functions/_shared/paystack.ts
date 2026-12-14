// Paystack (https://paystack.com/docs/api). Amounts are in kobo. The secret key never leaves the server.
import { hmacHex, safeEqual } from './util.ts';
export const PAYSTACK = 'https://api.paystack.co';
type F = typeof fetch;
async function ps(f: F, key: string, path: string, init: RequestInit = {}) {
  const r = await f(PAYSTACK + path, { ...init, headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' } });
  const b = await r.json().catch(() => ({}));
  if (!r.ok || b.status === false) throw Object.assign(new Error('Paystack: ' + (b.message || r.status)), { status: 502 });
  return b.data;
}
// x-paystack-signature = HMAC-SHA512(raw body, secret key), hex
export async function verifySignature(raw: string, sig: string | null, secret: string) {
  if (!sig || !secret) return false;
  return safeEqual(await hmacHex('SHA-512', secret, raw), sig.toLowerCase());
}
export const initialize = (f: F, key: string, p: { email: string; amount: number; reference: string; callback_url?: string; metadata?: unknown }) =>
  ps(f, key, '/transaction/initialize', { method: 'POST', body: JSON.stringify({ ...p, currency: 'NGN' }) });
export const verify = (f: F, key: string, reference: string) => ps(f, key, '/transaction/verify/' + encodeURIComponent(reference));
export const refund = (f: F, key: string, reference: string, amount: number, note: string) =>
  ps(f, key, '/refund', { method: 'POST', body: JSON.stringify({ transaction: reference, amount, merchant_note: note.slice(0, 200) }) });
export const settlements = (f: F, key: string, from: string, to: string) => ps(f, key, `/settlement?from=${from}&to=${to}&perPage=100`);
export const settlementTransactions = (f: F, key: string, id: string | number) => ps(f, key, `/settlement/${id}/transactions?perPage=100`);
