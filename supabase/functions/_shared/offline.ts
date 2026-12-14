// Offline authorization tokens for drivers. The server signs (ECDSA P-256 / SHA-256) a short list of what the
// driver may show offline and until when (24–48 h, set per assignment by the owner). The phone checks the
// signature with the public key in config.js and refuses expired or tampered tokens. Format: base64url(json).base64url(sig)
import { b64u, enc, unb64u } from './util.ts';
const ALG = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIG = { name: 'ECDSA', hash: 'SHA-256' } as const;
export type Grant = { sub: string; iat: number; exp: number; assignments: { id: string; vehicle_id: string; plate?: string }[]; docs: { id: string; v: number; sha256: string; kind?: string; expires_on?: string | null }[] };
export async function generateKeys() {
  const k = await crypto.subtle.generateKey(ALG, true, ['sign', 'verify']) as CryptoKeyPair;
  return { privateJwk: await crypto.subtle.exportKey('jwk', k.privateKey), publicJwk: await crypto.subtle.exportKey('jwk', k.publicKey) };
}
export function grantFromManifest(user: string, m: any, now = Date.now()): Grant {
  const asg = m?.assignments || [];
  const hours = Math.max(24, Math.min(48, ...asg.map((a: any) => Number(a.offline_hours) || 24), 48));
  return {
    sub: user, iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + (asg.length ? hours * 3600 : 0),
    assignments: asg.map((a: any) => ({ id: a.assignment_id ?? a.id, vehicle_id: a.vehicle_id, plate: a.vehicle?.plate ?? a.plate })),
    docs: (m?.documents || []).map((d: any) => ({ id: d.id, v: d.version, sha256: d.sha256, kind: d.kind, expires_on: d.expires_on ?? null })),
  };
}
export async function sign(grant: Grant, privateJwk: JsonWebKey) {
  const key = await crypto.subtle.importKey('jwk', privateJwk, ALG, false, ['sign']);
  const body = b64u(enc.encode(JSON.stringify(grant)));
  return body + '.' + b64u(await crypto.subtle.sign(SIG, key, enc.encode(body)));
}
export async function verify(token: string, publicJwk: JsonWebKey, now = Date.now()): Promise<Grant | null> {
  const [body, sig] = String(token).split('.');
  if (!body || !sig) return null;
  const key = await crypto.subtle.importKey('jwk', publicJwk, ALG, false, ['verify']);
  if (!(await crypto.subtle.verify(SIG, key, unb64u(sig), enc.encode(body)))) return null;
  const g = JSON.parse(new TextDecoder().decode(unb64u(body))) as Grant;
  return g.exp * 1000 > now ? g : null;
}
