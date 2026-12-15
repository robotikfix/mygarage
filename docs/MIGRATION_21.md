# Migration 21 — standalone (for existing v5.2 databases)

## Who needs this
Use this if your MyGarage database was installed or upgraded from the **first v5.2 package**. That package had migrations **01–20 only**.

Migration 21 (security hardening) was added during the v5.2 security review. Databases set up from the later v5.2-security package, or from v5.2.1, already have it.

To check, open the Supabase **SQL editor** and run:

```sql
select exists (select 1 from pg_trigger where tgname = 'mg_ledger_immutable') as has_21;
```

- `true` → 21 is already in. Go straight to `sql/upgrade_v5_2_1.sql`.
- `false` → run this migration first, then `upgrade_v5_2_1.sql`.

## What it changes
It adds no tables and changes no data rows.

| Part | Change |
|---|---|
| a | Every privileged (SECURITY DEFINER) function searches `pg_temp` **last**, so a temporary table can never shadow a real one. |
| b | The money ledger (`mg_ledger`) becomes append-only: no UPDATE or DELETE, even by the database owner. The audit log, ledger and earnings reject TRUNCATE. |
| c | `mg_setting()` can no longer be called from outside. It is only used inside other functions. |
| d | Callers who are not signed in lose EXECUTE on every privileged function, except the beta-feedback submit and the small read-only helpers that row-level-security policies call. Signed-in users keep exactly what they had. |

## Before you run it
1. **Take a backup.**
   - On Supabase Pro, check Point-in-Time Recovery is on, or note the time of the last daily backup.
   - On any plan, you can run `pg_dump` with the connection string from *Project settings → Database*.
2. Run it on **staging first** (see `docs/STAGING.md`), then production.
3. Pick a quiet time. It takes seconds, but it briefly locks the ledger, audit-log and earnings tables while their triggers are added.

## Run
1. Open the **SQL editor** of the MyGarage project. Never use the workshop, HQ, Fleet Cloud or Partner Cloud projects.
2. Paste the whole of `sql/migration_21_standalone.sql` and press **Run**. It runs inside a single transaction: either everything is applied or nothing is.
3. Paste the whole of `sql/upgrade_v5_2_1.sql` and press **Run**.

It is safe to run twice. Triggers are dropped and re-created, and functions that already list `pg_temp` are skipped.

## Verify
Run each query. The expected result is shown in the comment.

```sql
-- 1. no privileged function without pg_temp in its search_path → 0
select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.prosecdef
   and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%pg_temp%' or c in ('search_path=""', 'search_path='));

-- 2. ledger is append-only → error "The money ledger is append-only…"
begin; update public.mg_ledger set amount_kobo = amount_kobo; rollback;

-- 3. anonymous callers can run only the allowed functions → only mg_feedback_submit and the RLS helpers listed
select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute') order by 1;

-- 4. v5.2.1 objects present (after upgrade_v5_2_1.sql) → true, true, true
select to_regclass('public.mg_rate_buckets') is not null, to_regclass('public.mg_partner_events') is not null,
       exists (select 1 from information_schema.columns where table_name = 'mg_feedback' and column_name = 'contact_consent');
```

Query 2 only raises an error if the ledger has at least one row. On an empty ledger, check instead that the trigger exists:

```sql
select tgname from pg_trigger where tgrelid = 'public.mg_ledger'::regclass;
```

## Rollback
Nothing needs reversing for data, because 21 changes no rows. If a function stops working for anonymous callers and must be reopened while you investigate, grant just that one:

```sql
grant execute on function public.<name>(<argument types>) to anon;
```

Then report it so it can be added to the allow-list properly. The full restore route is the backup taken before you started.

## Tested in SIMLAB
- **Path F:** a database built from 01–20 (the first v5.2 package), then `migration_21_standalone.sql`, then `upgrade_v5_2_1.sql`. The full 186-check suite passed.
- **Path E:** 01–21, then `upgrade_v5_2_1.sql`. Passed.
- Both run on PostgreSQL 16 with a Supabase stand-in, not on a real Supabase project. Run the verify queries above on staging.
