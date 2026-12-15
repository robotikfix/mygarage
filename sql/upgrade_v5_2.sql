-- MyGarage v4.1 → v5.2 upgrade (20). Run once on a MyGarage project that already has v4.1 (01–19).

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
