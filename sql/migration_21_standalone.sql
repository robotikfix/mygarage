-- Standalone migration 21 (security hardening) for a v5.2 database that was installed from the first v5.2 package (01–20). See docs/MIGRATION_21.md.
-- 21 Security hardening (v5.2 review). Adds no tables and changes no data.
-- a) every SECURITY DEFINER function in public searches pg_temp LAST, so a temporary table can never shadow a real one
-- b) the money ledger becomes append-only (like the audit log, document history and earnings)
-- c) mg_setting() is no longer callable from outside (it is only used inside other functions)
-- d) anonymous (not signed-in) callers lose EXECUTE on every privileged function except the beta-feedback submit and the
--    small read-only helpers that row-level-security policies call. Signed-in users keep exactly what they had.
begin;

do $$
declare f record; cfg text; newp text;
begin
  for f in select p.oid::regprocedure as sig, p.proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prosecdef loop
    select substring(c from 'search_path=(.*)') into cfg from unnest(coalesce(f.proconfig, '{}'::text[])) c where c like 'search_path=%';
    if cfg is null then newp := 'public, pg_temp';                       -- (none expected: all were written with a search_path)
    elsif cfg = '""' or cfg = '' then continue;                            -- empty search_path is already the strictest setting
    elsif cfg like '%pg_temp%' then continue;
    else newp := cfg || ', pg_temp'; end if;
    execute format('alter function %s set search_path = %s', f.sig, newp);
  end loop;
end $$;

create or replace function public.mg_ledger_immutable() returns trigger language plpgsql as $$
begin raise exception 'The money ledger is append-only: add a correcting entry instead'; end $$;
drop trigger if exists mg_ledger_immutable on public.mg_ledger;
create trigger mg_ledger_immutable before update or delete on public.mg_ledger for each row execute function public.mg_ledger_immutable();
drop trigger if exists mg_ledger_no_truncate on public.mg_ledger;

create or replace function public.mg_no_truncate() returns trigger language plpgsql as $$
begin raise exception '% is append-only and cannot be emptied', tg_table_name; end $$;
drop trigger if exists mg_audit_no_truncate on public.mg_audit_log;
create trigger mg_audit_no_truncate before truncate on public.mg_audit_log for each statement execute function public.mg_no_truncate();
drop trigger if exists mg_earnings_no_truncate on public.mg_earnings;
create trigger mg_ledger_no_truncate before truncate on public.mg_ledger for each statement execute function public.mg_no_truncate();
create trigger mg_earnings_no_truncate before truncate on public.mg_earnings for each statement execute function public.mg_no_truncate();

revoke execute on function public.mg_setting(text) from public, anon, authenticated;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prosecdef and p.prorettype <> 'trigger'::regtype and has_function_privilege('anon', p.oid, 'execute')
             and p.proname not in ('mg_feedback_submit', 'mg_is_staff', 'mg_has_role', 'mg_my_roles', 'mg_is_assigned', 'mg_is_provider_member', 'mg_doc_visible', 'mg_provider_compliant') loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
  end loop;
end $$;
commit;
