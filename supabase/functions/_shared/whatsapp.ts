// Meta WhatsApp Cloud API (official WhatsApp Business Platform). Business-initiated messages must use
// templates approved in WhatsApp Manager; the names and parameter order are listed in docs/DEPLOYMENT.md.
import { hmacHex, safeEqual } from './util.ts';
export const GRAPH = 'https://graph.facebook.com/v21.0';
export type OutboxRow = { id: string; to_phone: string; template: string; params: unknown[]; buttons: { payload: string }[] };
// One-time delivery codes use Meta's AUTHENTICATION template category (body "{{1}} is your verification code" + copy-code button).
export const AUTH_TEMPLATES = new Set(['mg_delivery_otp']);
export function templateMessage(row: OutboxRow, lang = 'en') {
  if (AUTH_TEMPLATES.has(row.template)) {
    const code = String(row.params?.[0] ?? '');
    return { messaging_product: 'whatsapp', to: row.to_phone, type: 'template', template: { name: row.template, language: { code: lang },
      components: [{ type: 'body', parameters: [{ type: 'text', text: code }] }, { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] }] } };
  }
  const components: unknown[] = [];
  if (row.params?.length) components.push({ type: 'body', parameters: row.params.map((t) => ({ type: 'text', text: String(t ?? '').slice(0, 1000) || '-' })) });
  (row.buttons || []).forEach((b, i) => components.push({ type: 'button', sub_type: 'quick_reply', index: String(i), parameters: [{ type: 'payload', payload: b.payload }] }));
  return { messaging_product: 'whatsapp', to: row.to_phone, type: 'template', template: { name: row.template, language: { code: lang }, components } };
}
export const textMessage = (to: string, body: string) => ({ messaging_product: 'whatsapp', to, type: 'text', text: { body: body.slice(0, 4096) } });
export async function send(f: typeof fetch, phoneId: string, token: string, msg: unknown): Promise<{ ok: boolean; wamid?: string; error?: string }> {
  const r = await f(`${GRAPH}/${phoneId}/messages`, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(msg) });
  const b = await r.json().catch(() => ({}));
  return r.ok && b.messages?.[0]?.id ? { ok: true, wamid: b.messages[0].id } : { ok: false, error: (b.error?.message || 'HTTP ' + r.status).slice(0, 300) };
}
// X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(raw body, app secret)
export async function verifySignature(raw: string, header: string | null, appSecret: string) {
  if (!header?.startsWith('sha256=') || !appSecret) return false;
  return safeEqual(await hmacHex('SHA-256', appSecret, raw), header.slice(7).toLowerCase());
}
export type Inbound = { statuses: { id: string; status: string; error?: string }[]; buttons: { from: string; payload: string; id: string }[]; texts: { from: string; body: string; id: string }[] };
export function parseWebhook(body: any): Inbound {
  const out: Inbound = { statuses: [], buttons: [], texts: [] };
  for (const e of body?.entry || []) for (const c of e.changes || []) {
    const v = c.value || {};
    for (const s of v.statuses || []) out.statuses.push({ id: s.id, status: s.status, error: s.errors?.[0]?.title });
    for (const m of v.messages || []) {
      if (m.type === 'button' && m.button?.payload) out.buttons.push({ from: m.from, payload: m.button.payload, id: m.id });
      else if (m.type === 'interactive' && m.interactive?.button_reply?.id) out.buttons.push({ from: m.from, payload: m.interactive.button_reply.id, id: m.id });
      else if (m.type === 'text') out.texts.push({ from: m.from, body: String(m.text?.body || ''), id: m.id });
    }
  }
  return out;
}
