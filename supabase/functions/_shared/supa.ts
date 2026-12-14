// Real Supabase wiring for deployed functions (not used in SIMLAB tests).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import type { Deps } from './handlers.ts';
const env = (k: string) => Deno.env.get(k) || '';
export function deps(): Deps {
  const url = env('SUPABASE_URL');
  const service = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  return {
    env, fetch: (...a) => fetch(...a),
    service,
    admin: {
      removePrefix: async (bucket, prefix) => {
        let n = 0;
        for (;;) {   // list in pages (folders are walked one level down: snapshots/, files/, <docid>/)
          const { data, error } = await service.storage.from(bucket).list(prefix.replace(/\/$/, ''), { limit: 100 });
          if (error) throw error; if (!data?.length) break;
          const files = data.filter((o) => o.id).map((o) => prefix.replace(/\/$/, '') + '/' + o.name);
          for (const dir of data.filter((o) => !o.id)) n += await (deps().admin!.removePrefix(bucket, prefix.replace(/\/$/, '') + '/' + dir.name + '/'));
          if (files.length) { const { error: e2 } = await service.storage.from(bucket).remove(files); if (e2) throw e2; n += files.length; }
          if (data.length < 100) break;
        }
        return n;
      },
      removeObject: async (bucket, path) => { const { error } = await service.storage.from(bucket).remove([path]); if (error) throw error; },
      softDeleteUser: async (id) => { const { error } = await service.auth.admin.deleteUser(id, true); if (error) throw error; },
    },
    user: async (authorization) => {
      if (!/^Bearer\s+\S+/.test(authorization)) return null;
      const db = createClient(url, env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
      const { data, error } = await db.auth.getUser(authorization.replace(/^Bearer\s+/i, ''));
      return error || !data.user ? null : { id: data.user.id, email: data.user.email, db };
    },
  };
}
