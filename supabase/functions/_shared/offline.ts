// Offline authorization tokens for drivers. The server signs (ECDSA P-256 / SHA-256) a short list of what the
// driver may show offline and until when (24–48 h, set per assignment by the owner). The phone checks the
// signature with the public key in config.js and refuses expired or tampered tokens. Format: base64url(json).base64url(sig)
import { b64u, enc, unb64u } from './util.ts';
const ALG = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIG = { name: 'ECDSA', hash: 'SHA-256' } as const;
export const AUD = 'mygarage-driver-papers';
export const MAX_HOURS = 48;
export type Grant = { v: 2; aud: string; kid: string; jti: string; dev: string; sub: string; iat: number; nbf: number; exp: number;
  assignments: { id: string; vehicle_id: string; plate?: string }[]; docs: { id: string; v: number; sha256: string; kind?: string; expires_on?: string | null }[] };
export async function generateKeys() {
  const k = await crypto.subtle.generateKey(ALG, true, ['sign', 'verify']) as CryptoKeyPair;
  return { privateJwk: await crypto.subtle.exportKey('jwk', k.privateKey), publicJwk: await crypto.subtle.exportKey('jwk', k.publicKey) };
}
export function grantFromManifest(user: string, m: any, now = Date.now(), o: { kid?: string; device?: string; jti?: string } = {}): Grant {
  const asg = m?.assignments || [];
  const hours = Math.max(24, Math.min(MAX_HOURS, ...asg.map((a: any) => Number(a.offline_hours) || 24), MAX_HOURS));
  const iat = Math.floor(now / 1000);
  return {
    v: 2, aud: AUD, kid: o.kid || 'k1', jti: o.jti || crypto.randomUUID(), dev: o.device || '', sub: user, iat, nbf: iat - 60, exp: iat + (asg.length ? hours * 3600 : 0),
    assignments: asg.map((a: any) => ({ id: a.assignment_id ?? a.id, vehicle_id: a.vehicle_id, plate: a.vehicle?.plate ?? a.plate })),
    docs: (m?.documents || []).map((d: any) => ({ id: d.id, v: d.version, sha256: d.sha256, kind: d.kind, expires_on: d.expires_on ?? null })),
  };
}
export async function sign(grant: Grant, privateJwk: JsonWebKey) {
  const key = await crypto.subtle.importKey('jwk', privateJwk, ALG, false, ['sign']);
  const body = b64u(enc.encode(JSON.stringify(grant)));
  return body + '.' + b64u(await crypto.subtle.sign(SIG, key, enc.encode(body)));
}
// Full check, the same rules the phone applies (cloud.js): signature by a known key id, audience, subject, device,
// not-before, expiry, and a lifetime never longer than 48 h.
export async function verify(token: string, keys: JsonWebKey | Record<string, JsonWebKey>, o: { now?: number; sub?: string; dev?: string } = {}): Promise<Grant | null> {
  const now = o.now ?? Date.now();
  const [body, sig, extra] = String(token).split('.');
  if (!body || !sig || extra !== undefined) return null;
  let g: Grant; try { g = JSON.parse(new TextDecoder().decode(unb64u(body))); } catch { return null; }
  const jwk = (keys as JsonWebKey).kty ? keys as JsonWebKey : (keys as Record<string, JsonWebKey>)[g.kid];
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', jwk, ALG, false, ['verify']);
  if (!(await crypto.subtle.verify(SIG, key, unb64u(sig), enc.encode(body)))) return null;
  if (g.v !== 2 || g.aud !== AUD) return null;
  if (o.sub && g.sub !== o.sub) return null;
  if (o.dev && g.dev !== o.dev) return null;
  if (g.exp - g.iat > MAX_HOURS * 3600 + 60) return null;
  if (g.nbf * 1000 > now + 5 * 60e3 || g.exp * 1000 <= now) return null;
  return g;
}
// key that encrypts the papers on the driver's phone; handed out only with a valid grant, deleted by the phone at expiry
export async function dataKey(secret: string, sub: string, device: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', k, enc.encode('mg-papers|' + sub + '|' + device)));
}
