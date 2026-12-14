// Real Supabase wiring for deployed functions (not used in SIMLAB tests).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import type { Deps } from './handlers.ts';
const env = (k: string) => Deno.env.get(k) || '';
export function deps(): Deps {
  const url = env('SUPABASE_URL');
  return {
    env, fetch: (...a) => fetch(...a),
    service: createClient(url, env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } }),
    user: async (authorization) => {
      if (!/^Bearer\s+\S+/.test(authorization)) return null;
      const db = createClient(url, env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
      const { data, error } = await db.auth.getUser(authorization.replace(/^Bearer\s+/i, ''));
      return error || !data.user ? null : { id: data.user.id, email: data.user.email, db };
    },
  };
}
