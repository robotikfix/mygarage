// Shared helpers for MyGarage edge functions. No remote imports, so they run in Deno tests offline.
export const enc = new TextEncoder();
export const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
export async function hmacHex(alg: 'SHA-256' | 'SHA-512', secret: string, body: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: alg }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(body)));
}
// constant-time comparison of two hex strings
export function safeEqual(a: string, b: string) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0;
}
export type Rpc = { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: any; error: { message: string; code?: string } | null }> };
export async function call(db: Rpc, fn: string, args?: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn, args);
  // only messages the database raises on purpose (RAISE EXCEPTION → code P0001) are shown to callers; other database errors
  // (constraint names, missing objects, permissions) are logged by fail() and replaced by a generic message
  if (error) throw Object.assign(new Error(error.message), { status: 400, expose: !error.code || error.code === 'P0001' });
  return data;
}
export const json = (b: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', ...headers } });
export function cors(origin: string) {
  return { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' };
}
// Nigerian numbers → 234XXXXXXXXXX (WhatsApp format). Returns null when it cannot be a valid NG mobile number.
export function normalisePhone(raw: string | null | undefined): string | null {
  let d = String(raw || '').replace(/[^\d+]/g, '').replace(/^\+/, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (/^0[789][01]\d{8}$/.test(d)) d = '234' + d.slice(1);
  if (/^[789][01]\d{8}$/.test(d)) d = '234' + d;
  return /^234[789][01]\d{8}$/.test(d) ? d : null;
}
