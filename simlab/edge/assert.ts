// Tiny local assertions (keeps the tests offline — no std library download).
export function assert(c: unknown, msg = 'assertion failed'): asserts c { if (!c) throw new Error(msg); }
export function assertEquals(a: unknown, b: unknown, msg?: string) {
  const s = (x: unknown) => JSON.stringify(x, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
  if (s(a) !== s(b)) throw new Error((msg ? msg + ': ' : '') + `expected ${s(b)}, got ${s(a)}`);
}
