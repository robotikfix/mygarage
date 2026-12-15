-- MyGarage v5.2 → v5.2.1 upgrade (22). Run once on a MyGarage project that already has v5.2 (01–21).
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
