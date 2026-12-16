-- MyGarage v5.2.1 / v5.3 → v5.3.2 upgrade (23–24: staff MFA, QR scan counter). Run once on a project that already has 01–22.

-- ===== 23_staff_mfa.sql =====
-- 23 v5.3.1 multi-factor authentication (MFA) for privileged staff.
-- A Robotik Fix staff member's roles only count when the session was completed with a second factor: an authenticator-app
-- code (TOTP), which Supabase Auth records in the token as aal = 'aal2'. With a password alone (aal1), a staff account has
-- the same access as any customer, so a stolen password is not enough to reach payments, refunds, providers, privacy
-- requests, the audit log or other customers' requests.
-- Covered: every function and policy that uses mg_is_staff / mg_has_role / mg_my_roles, and every policy that looks
-- mg_staff up directly (its own row is now only visible at aal2). Changes no data. Safe to run twice.
begin;
do $$ begin if to_regprocedure('public.mg_has_role(text)') is null then raise exception 'Run 15_roles_approvals.sql (and later) first'; end if; end $$;

-- the session's assurance level, from the Supabase token
create or replace function public.mg_aal2() returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2' $$;

create or replace function public.mg_is_staff() returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.mg_aal2() and exists (select 1 from public.mg_staff where user_id = auth.uid() and active) $$;
create or replace function public.mg_has_role(p_role text) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.mg_aal2() and exists (select 1 from public.mg_staff where user_id = auth.uid() and active and p_role = any(roles)) $$;
create or replace function public.mg_my_roles() returns text[] language sql stable security definer set search_path = public, pg_temp as $$
  select case when public.mg_aal2() then coalesce((select roles from public.mg_staff where user_id = auth.uid() and active), '{}') else '{}' end $$;

-- what the staff pages need to know before MFA is complete (says nothing about other accounts)
create or replace function public.mg_staff_mfa_state() returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('staff', exists (select 1 from public.mg_staff where user_id = auth.uid() and active),
                            'aal', coalesce(auth.jwt() ->> 'aal', 'aal1')) $$;

revoke execute on function public.mg_aal2(), public.mg_staff_mfa_state() from public, anon;
grant execute on function public.mg_aal2(), public.mg_staff_mfa_state() to authenticated;
grant execute on function public.mg_is_staff(), public.mg_has_role(text), public.mg_my_roles() to authenticated;

-- policies that read mg_staff directly (01, 02, 05) run as the caller: they now only find the caller's staff row at aal2
drop policy if exists staff_self on public.mg_staff;
drop policy if exists staff_read on public.mg_staff;
create policy staff_read on public.mg_staff for select to authenticated using ((user_id = auth.uid() and public.mg_aal2()) or public.mg_is_staff());

-- the renewal-event check (05, later 14/16) looked mg_staff up itself in its first version: make sure the current one uses the helper
do $$ begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rc_check_event'
             and pg_get_functiondef(p.oid) ~ 'from public\.mg_staff where user_id = auth\.uid\(\)') then
    raise exception 'rc_check_event still reads mg_staff directly: run migrations 14 and 16 first';
  end if;
end $$;

insert into public.mg_audit_log(entity, action, actor_role, detail)
select 'platform', 'staff_mfa_required', 'migration', jsonb_build_object('migration', 23)
 where not exists (select 1 from public.mg_audit_log where action = 'staff_mfa_required');
commit;

-- ===== 24_scan_counter.sql =====
-- 24 v5.3.2 QR scan counter. Counts how often MyGarage is opened from a printed or posted QR code, per code and per day.
-- What is stored: the code's short name (e.g. beta-sq), the day, the number of opens, and how many of those were the first
-- open on that phone. Nothing about the person or the phone: no address, no device id, no account. Abuse is limited with the
-- same atomic per-network limit as beta feedback (the network address only ever as a hash, in the rate-limit table).
-- Readable by Robotik Fix staff only (with MFA, migration 23). Changes no existing data. Safe to run twice.
begin;
do $$ begin if to_regprocedure('public.mg_rate_hit(text,integer,interval)') is null then raise exception 'Run 22_beta_security.sql first'; end if; end $$;

create table if not exists public.mg_scan_counts (
  day date not null default current_date,
  src text not null check (src ~ '^[a-z0-9][a-z0-9-]{0,31}$'),
  opens int not null default 0,
  new_devices int not null default 0,
  primary key (day, src)
);
alter table public.mg_scan_counts enable row level security;
drop policy if exists scan_staff on public.mg_scan_counts;
create policy scan_staff on public.mg_scan_counts for select to authenticated using (public.mg_is_staff());
revoke all on public.mg_scan_counts from anon, authenticated;
grant select on public.mg_scan_counts to authenticated;

-- one open from a QR code. p_first = this phone had not opened MyGarage from that code before.
create or replace function public.mg_scan_hit(p_src text, p_first boolean default false) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare s text := lower(left(coalesce(p_src, ''), 32));
begin
  if s !~ '^[a-z0-9][a-z0-9-]{0,31}$' then raise exception 'Unknown code' using errcode = '22023'; end if;
  if not public.mg_rate_hit('scan:' || encode(sha256(convert_to(public.mg_client_addr(), 'UTF8')), 'hex'), 30, interval '1 hour') then return false; end if;
  if not public.mg_rate_hit('scan:all', 5000, interval '1 hour') then return false; end if;
  insert into public.mg_scan_counts as c (day, src, opens, new_devices) values (current_date, s, 1, case when p_first then 1 else 0 end)
    on conflict (day, src) do update set opens = c.opens + 1, new_devices = c.new_devices + case when p_first then 1 else 0 end;
  return true;
end $$;
revoke execute on function public.mg_scan_hit(text, boolean) from public;
grant execute on function public.mg_scan_hit(text, boolean) to anon, authenticated;

-- staff summary: totals per code
create or replace view public.mg_scan_summary with (security_invoker = true) as
  select src, sum(opens)::int as opens, sum(new_devices)::int as new_devices, min(day) as first_day, max(day) as last_day,
         sum(opens) filter (where day >= current_date - 6)::int as opens_7d
  from public.mg_scan_counts group by src;
grant select on public.mg_scan_summary to authenticated;
commit;
