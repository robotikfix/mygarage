-- MyGarage v4.1 → v5.3.2 upgrade (20–24). Run once on a MyGarage project that already has v4.1 (01–19).

-- ===== 20_beta_feedback.sql =====
-- 20 Beta feedback & bug reports (v5.2).
-- Anyone using the app (signed in or not) can send a report through one checked function; nobody can read others' reports.
-- Staff with the support, operations or admin role triage them. Screenshots go to a private bucket, only for signed-in users.
begin;
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
  values ('feedback', 'feedback', false, 2097152, array['image/jpeg', 'image/png', 'image/webp']) on conflict (id) do nothing;

create table if not exists public.mg_feedback(
  id uuid primary key default gen_random_uuid(),
  client_id text check (length(client_id) <= 64),
  user_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('bug', 'idea', 'design', 'praise')),
  severity text check (severity in ('low', 'medium', 'high', 'critical')),
  location text check (length(location) <= 80),
  body text not null check (length(body) between 5 and 2000),
  contact text check (length(contact) <= 40),
  device jsonb not null default '{}' check (pg_column_size(device) <= 4000),
  app_version text check (length(app_version) <= 16),
  screenshot_path text check (screenshot_path is null or screenshot_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9-]{1,64}\.jpg$'),
  status text not null default 'new' check (status in ('new', 'triaged', 'in_progress', 'fixed', 'wont_fix', 'duplicate')),
  priority text check (priority in ('p1', 'p2', 'p3', 'p4')),
  assignee text check (length(assignee) <= 60),
  staff_note text check (length(staff_note) <= 1000),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create unique index if not exists mg_feedback_client on public.mg_feedback(client_id) where client_id is not null;
create index if not exists mg_feedback_status on public.mg_feedback(status, created_at desc);
alter table public.mg_feedback enable row level security;
revoke all on public.mg_feedback from public, anon, authenticated;
grant select on public.mg_feedback to authenticated;
drop policy if exists fb_read on public.mg_feedback;
create policy fb_read on public.mg_feedback for select to authenticated using (user_id = auth.uid() or public.mg_has_role('support') or public.mg_has_role('operations') or public.mg_has_role('admin'));

-- submit: validated, idempotent per report (client_id), rate-limited, personal data kept small
create or replace function public.mg_feedback_submit(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare i uuid; k text := p->>'kind'; sev text := nullif(p->>'severity', ''); d jsonb := coalesce(p->'device', '{}'); u uuid := auth.uid(); recent int; shot text := nullif(p->>'screenshot_path', '');
begin
  if k is null or k not in ('bug', 'idea', 'design', 'praise') then raise exception 'Choose what kind of report this is'; end if;
  if length(coalesce(p->>'body', '')) < 5 then raise exception 'Please describe it in a few words'; end if;
  if length(p->>'body') > 2000 then raise exception 'Report is too long (2000 characters max)'; end if;
  if k <> 'bug' then sev := null; end if;
  if jsonb_typeof(d) <> 'object' then d := '{}'; end if;
  d := d - 'ua' || jsonb_build_object('ua', left(coalesce(d->>'ua', ''), 200));   -- keep only what helps reproduce the problem
  if pg_column_size(d) > 4000 then d := jsonb_build_object('app', d->'app', 'page', d->'page', 'viewport', d->'viewport'); end if;
  if shot is not null and (u is null or split_part(shot, '/', 1) <> u::text) then shot := null; end if;   -- screenshots only from the signed-in owner's own folder
  select id into i from public.mg_feedback where client_id = left(p->>'client_id', 64);
  if i is not null then return i; end if;                                       -- retry of the same report: no duplicate
  select count(*) into recent from public.mg_feedback where created_at > now() - interval '1 hour' and ((u is not null and user_id = u) or (u is null and user_id is null and device->>'ua' = d->>'ua'));
  if recent >= (case when u is null then 10 else 30 end) then raise exception 'Too many reports in the last hour — please try again later'; end if;
  insert into public.mg_feedback(client_id, user_id, kind, severity, location, body, contact, device, app_version, screenshot_path)
    values (left(p->>'client_id', 64), u, k, sev, left(p->>'location', 80), p->>'body', left(nullif(p->>'contact', ''), 40), d, left(d->>'app', 16), shot)
    returning id into i;
  return i;
end $$;
revoke all on function public.mg_feedback_submit(jsonb) from public;
grant execute on function public.mg_feedback_submit(jsonb) to anon, authenticated;

-- triage (support / operations / admin); every change is audited
create or replace function public.mg_feedback_update(p_id uuid, p_status text, p_priority text default null, p_assignee text default null, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.mg_has_role('support') or public.mg_has_role('operations') or public.mg_has_role('admin')) then raise exception 'Needs the support, operations or admin role'; end if;
  if p_status not in ('new', 'triaged', 'in_progress', 'fixed', 'wont_fix', 'duplicate') then raise exception 'Unknown status'; end if;
  update public.mg_feedback set status = p_status, priority = coalesce(p_priority, priority), assignee = coalesce(left(p_assignee, 60), assignee), staff_note = coalesce(left(p_note, 1000), staff_note), updated_at = now() where id = p_id;
  if not found then raise exception 'Report not found'; end if;
  perform public.mg_audit('feedback', p_id, 'status:' || p_status, jsonb_build_object('priority', p_priority));
end $$;
revoke all on function public.mg_feedback_update(uuid, text, text, text, text) from public, anon;
grant execute on function public.mg_feedback_update(uuid, text, text, text, text) to authenticated;

create or replace view public.mg_feedback_summary with (security_invoker = true) as
  select kind, coalesce(severity, '-') as severity, status, count(*) as reports, max(created_at) as latest from public.mg_feedback group by 1, 2, 3;
grant select on public.mg_feedback_summary to authenticated;

drop policy if exists fb_shot_put on storage.objects; drop policy if exists fb_shot_read on storage.objects;
create policy fb_shot_put on storage.objects for insert to authenticated with check (bucket_id = 'feedback' and (storage.foldername(name))[1] = auth.uid()::text);
create policy fb_shot_read on storage.objects for select to authenticated using (bucket_id = 'feedback' and ((storage.foldername(name))[1] = auth.uid()::text or public.mg_has_role('support') or public.mg_has_role('admin')));

-- retention: closed reports kept 2 years (NDPA minimisation)
insert into public.mg_retention_policies values ('beta_feedback', 730, 'delete', 'Product improvement; closed reports (and their screenshots) deleted 2 years after closing') on conflict (entity) do nothing;
create or replace function public.mg_feedback_purge() returns int language plpgsql security definer set search_path = public as $$
declare d int; n int;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  select keep_days into d from public.mg_retention_policies where entity = 'beta_feedback';
  insert into public.mg_privacy_queue(kind, bucket, target, reason) select 'storage_object', 'feedback', screenshot_path, 'retention' from public.mg_feedback
    where status in ('fixed', 'wont_fix', 'duplicate') and updated_at < now() - make_interval(days => d) and screenshot_path is not null;
  delete from public.mg_feedback where status in ('fixed', 'wont_fix', 'duplicate') and updated_at < now() - make_interval(days => d); get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.mg_feedback_purge() from public, anon, authenticated; grant execute on function public.mg_feedback_purge() to service_role;
commit;

-- ===== 21_security_hardening.sql =====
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

-- ===== 22_beta_security.sql =====
-- 22 v5.2.1 security and beta corrections. Adds two small tables; changes no existing data except clearing beta-report contact
-- details that were not given with explicit consent.
--  6) server-side, atomic rate limits for beta reports (per network address when not signed in, per account when signed in,
--     plus a global cap for anonymous reports) — race-free under concurrency (single upsert per hit)
--  7) a screenshot kept on the phone can be attached later, once the tester signs in
--  8) contact details are stored only with explicit consent
--  9) partner callbacks: each event is processed once (deduplicated) and referral statuses can only move forward
begin;
do $$ begin if to_regclass('public.mg_feedback') is null then raise exception 'Run 20_beta_feedback.sql (and 21) first'; end if; end $$;

-- ---------- 6 atomic rate limiting ----------
create table if not exists public.mg_rate_buckets(bucket text not null, window_start timestamptz not null, hits int not null default 0, primary key (bucket, window_start));
alter table public.mg_rate_buckets enable row level security;
revoke all on public.mg_rate_buckets from public, anon, authenticated;
create or replace function public.mg_rate_hit(p_bucket text, p_limit int, p_window interval) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare w timestamptz := date_bin(p_window, now(), timestamptz '2000-01-01 00:00+00'); n int;
begin
  insert into public.mg_rate_buckets as b (bucket, window_start, hits) values (left(p_bucket, 120), w, 1)
    on conflict (bucket, window_start) do update set hits = b.hits + 1 returning hits into n;   -- one atomic statement: no check-then-insert race
  return n <= p_limit;
end $$;
revoke execute on function public.mg_rate_hit(text, int, interval) from public, anon, authenticated;
-- the caller's network address as the API gateway reports it (never stored in clear: only a hash is used as the bucket name)
create or replace function public.mg_client_addr() returns text language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(nullif(h->>'cf-connecting-ip', ''), nullif(trim(split_part(h->>'x-forwarded-for', ',', 1)), ''), nullif(h->>'x-real-ip', ''), 'unknown')
  from (select coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json as h) x $$;
revoke execute on function public.mg_client_addr() from public, anon, authenticated;
create or replace function public.mg_rate_purge() returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare n int; begin delete from public.mg_rate_buckets where window_start < now() - interval '2 days'; get diagnostics n = row_count; return n; end $$;
revoke execute on function public.mg_rate_purge() from public, anon, authenticated; grant execute on function public.mg_rate_purge() to service_role;

-- ---------- 8 consent ----------
alter table public.mg_feedback add column if not exists contact_consent boolean not null default false;
update public.mg_feedback set contact = null where contact is not null and not contact_consent;   -- earlier reports: no explicit consent recorded

-- ---------- submit (replaces 20's version: same signature) ----------
create or replace function public.mg_feedback_submit(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare i uuid; k text := p->>'kind'; sev text := nullif(p->>'severity', ''); d jsonb := coalesce(p->'device', '{}'); u uuid := auth.uid();
  shot text := nullif(p->>'screenshot_path', ''); consent boolean := coalesce((p->>'contact_consent')::boolean, false); cid text := left(p->>'client_id', 64);
begin
  if k is null or k not in ('bug', 'idea', 'design', 'praise') then raise exception 'Choose what kind of report this is'; end if;
  if length(coalesce(p->>'body', '')) < 5 then raise exception 'Please describe it in a few words'; end if;
  if length(p->>'body') > 2000 then raise exception 'Report is too long (2000 characters max)'; end if;
  if k <> 'bug' then sev := null; end if;
  if jsonb_typeof(d) <> 'object' then d := '{}'; end if;
  d := d - 'ua' || jsonb_build_object('ua', left(coalesce(d->>'ua', ''), 200));
  if pg_column_size(d) > 4000 then d := jsonb_build_object('app', d->'app', 'page', d->'page', 'viewport', d->'viewport'); end if;
  if shot is not null and (u is null or split_part(shot, '/', 1) <> u::text) then shot := null; end if;
  if cid is not null then select id into i from public.mg_feedback where client_id = cid; if i is not null then return i; end if; end if;   -- retry: same report
  -- server-controlled limits (the phone cannot influence the bucket): 10/hour per address when not signed in, 300/hour for all
  -- anonymous reports together, 30/hour per signed-in account
  if u is null then
    if not public.mg_rate_hit('fb:anon:' || encode(sha256(convert_to(public.mg_client_addr(), 'UTF8')), 'hex'), 10, interval '1 hour')
       or not public.mg_rate_hit('fb:anon:all', 300, interval '1 hour') then raise exception 'Too many reports in the last hour — please try again later'; end if;
  elsif not public.mg_rate_hit('fb:user:' || u::text, 30, interval '1 hour') then raise exception 'Too many reports in the last hour — please try again later'; end if;
  begin
    insert into public.mg_feedback(client_id, user_id, kind, severity, location, body, contact, contact_consent, device, app_version, screenshot_path)
      values (cid, u, k, sev, left(p->>'location', 80), p->>'body', case when consent then left(nullif(p->>'contact', ''), 40) end, consent and nullif(p->>'contact', '') is not null, d, left(d->>'app', 16), shot)
      returning id into i;
  exception when unique_violation then select id into i from public.mg_feedback where client_id = cid; end;   -- two taps at once
  return i;
end $$;
revoke all on function public.mg_feedback_submit(jsonb) from public;
grant execute on function public.mg_feedback_submit(jsonb) to anon, authenticated;

-- ---------- 7 attach a screenshot kept on the phone, once the tester is signed in ----------
create or replace function public.mg_feedback_attach(p_client_id text, p_path text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := auth.uid(); n int;
begin
  if u is null then raise exception 'Sign in to send the screenshot'; end if;
  if p_path is null or p_path !~ '^[0-9a-f-]{36}/[A-Za-z0-9-]{1,64}\.jpg$' or split_part(p_path, '/', 1) <> u::text then raise exception 'Screenshot must be in your own folder'; end if;
  if not public.mg_rate_hit('fb:attach:' || u::text, 30, interval '1 hour') then raise exception 'Too many screenshots in the last hour — please try again later'; end if;
  update public.mg_feedback set screenshot_path = p_path, user_id = coalesce(user_id, u), updated_at = now()
   where client_id = left(p_client_id, 64) and screenshot_path is null and (user_id is null or user_id = u) and created_at > now() - interval '14 days';
  get diagnostics n = row_count; return n = 1;
end $$;
revoke all on function public.mg_feedback_attach(text, text) from public, anon; grant execute on function public.mg_feedback_attach(text, text) to authenticated;

-- ---------- 9 partner callbacks: once per event, statuses only move forward ----------
create table if not exists public.mg_partner_events(partner text not null, event_id text not null check (length(event_id) between 1 and 120),
  referral uuid, status text, outcome text not null, received_at timestamptz not null default now(), primary key (partner, event_id));
alter table public.mg_partner_events enable row level security;
revoke all on public.mg_partner_events from public, anon, authenticated;
grant select on public.mg_partner_events to authenticated;
drop policy if exists pe_read on public.mg_partner_events;
create policy pe_read on public.mg_partner_events for select to authenticated using (public.mg_has_role('admin') or public.mg_has_role('operations'));

create or replace function public.mg_referral_transition_ok(p_from text, p_to text) returns boolean language sql immutable as $$
  select p_from = p_to or (p_from, p_to) in (('referred', 'quoted'), ('referred', 'policy_issued'), ('referred', 'cancelled'),
    ('quoted', 'policy_issued'), ('quoted', 'cancelled'), ('policy_issued', 'cancelled')) $$;
create or replace function public.mg_insurance_referral_update(p_referral uuid, p_status text, p_partner_ref text, p_policy text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare cur text;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  select status into cur from public.mg_insurance_referrals where id = p_referral for update;
  if cur is null then raise exception 'Referral not found'; end if;
  if not public.mg_referral_transition_ok(cur, p_status) then raise exception 'Invalid status change: % → %', cur, p_status; end if;
  update public.mg_insurance_referrals set status = p_status, partner_ref = coalesce(p_partner_ref, partner_ref), policy_number = coalesce(p_policy, policy_number), updated_at = now() where id = p_referral;
end $$;
revoke execute on function public.mg_insurance_referral_update(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.mg_insurance_referral_update(uuid, text, text, text) to service_role;

create or replace function public.mg_partner_callback(p_partner text, p_event_id text, p_referral uuid, p_status text, p_partner_ref text, p_policy text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare cur text; outc text;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  if p_event_id is null or length(p_event_id) = 0 then raise exception 'Event id required'; end if;
  -- claim the event first: a second delivery (even at the same moment) waits on the unique key and then does nothing
  insert into public.mg_partner_events(partner, event_id, referral, status, outcome) values (p_partner, left(p_event_id, 120), p_referral, p_status, 'processing')
    on conflict (partner, event_id) do nothing;
  if not found then return 'duplicate'; end if;
  select status into cur from public.mg_insurance_referrals where id = p_referral for update;
  if cur is null then outc := 'unknown_referral';
  elsif not public.mg_referral_transition_ok(cur, p_status) then outc := 'rejected_transition';
  else
    update public.mg_insurance_referrals set status = p_status, partner_ref = coalesce(p_partner_ref, partner_ref), policy_number = coalesce(p_policy, policy_number), updated_at = now() where id = p_referral;
    outc := 'applied';
    perform public.mg_audit('insurance_referral', p_referral, 'partner:' || p_status, jsonb_build_object('partner', p_partner, 'event', p_event_id));
  end if;
  update public.mg_partner_events set outcome = outc where partner = p_partner and event_id = left(p_event_id, 120);
  return outc;
end $$;
revoke execute on function public.mg_partner_callback(text, text, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.mg_partner_callback(text, text, uuid, text, text, text) to service_role;

-- ---------- 14 two-user isolation: reviewers' account ids are not public ----------
-- published reviews stay public through the mg_public_reviews view (no account ids); the table itself is visible only to the
-- reviewer, staff and the reviewed provider's members
revoke select on public.mg_reviews from anon;
drop policy if exists rv_public on public.mg_reviews;
create policy rv_public on public.mg_reviews for select to authenticated using (owner = auth.uid() or public.mg_is_staff() or public.mg_is_provider_member(provider_id));
commit;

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
