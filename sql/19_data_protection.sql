-- 19 Data protection (Nigeria Data Protection Act 2023): consent records, data subject requests (access/export,
--    correction, erasure), erasure with legal retention of financial records, retention schedule, security incidents (v4.1).
-- Retention periods below are DEFAULTS to be confirmed by Robotik Fix's counsel / DPO.
begin;
create table if not exists public.mg_consents(
  id bigint generated always as identity primary key, user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  purpose text not null check (purpose in ('whatsapp', 'cloud_backup', 'location', 'marketing', 'privacy_notice')), granted boolean not null,
  notice_version text not null default '2026-12', at timestamptz not null default now(), source text not null default 'app');
alter table public.mg_consents enable row level security;
revoke all on public.mg_consents from public, anon, authenticated;
grant select, insert on public.mg_consents to authenticated;
create policy cs_own on public.mg_consents for select to authenticated using (user_id = auth.uid() or public.mg_has_role('privacy'));
create policy cs_ins on public.mg_consents for insert to authenticated with check (user_id = auth.uid());
-- consent history is append-only; WhatsApp opt-in/out is recorded automatically
create or replace function public.mg_consent_log() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.whatsapp_opt_in is distinct from old.whatsapp_opt_in then
    insert into public.mg_consents(user_id, purpose, granted, source) values (new.user_id, 'whatsapp', new.whatsapp_opt_in, case when auth.role() = 'service_role' then 'whatsapp_reply' else 'app' end);
  end if; return new;
end $$;
drop trigger if exists mg_consent_log on public.mg_profiles;
create trigger mg_consent_log after insert or update of whatsapp_opt_in on public.mg_profiles for each row execute function public.mg_consent_log();

-- ---------- data subject requests ----------
create table if not exists public.mg_dsr(
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id),
  kind text not null check (kind in ('access', 'correction', 'erasure', 'objection', 'portability')), details text check (length(details) <= 1000),
  status text not null default 'received' check (status in ('received', 'in_progress', 'awaiting_approval', 'completed', 'refused')),
  due_at timestamptz not null default now() + interval '30 days', response text, handled_by uuid, created_at timestamptz not null default now(), completed_at timestamptz);
alter table public.mg_dsr enable row level security;
revoke all on public.mg_dsr from public, anon, authenticated;
grant select on public.mg_dsr to authenticated;
create policy dsr_read on public.mg_dsr for select to authenticated using (user_id = auth.uid() or public.mg_has_role('privacy'));
create or replace function public.mg_dsr_open(p_kind text, p_details text default null) returns uuid language plpgsql security definer set search_path = public as $$
declare i uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if exists (select 1 from public.mg_dsr where user_id = auth.uid() and kind = p_kind and status not in ('completed', 'refused')) then raise exception 'You already have an open % request', p_kind; end if;
  insert into public.mg_dsr(kind, details) values (p_kind, p_details) returning id into i;
  if p_kind = 'erasure' then
    update public.mg_dsr set status = 'awaiting_approval' where id = i;
    perform public.mg_request_approval('erasure', jsonb_build_object('dsr', i, 'user', auth.uid()), 'privacy', 'Erase personal data of user ' || left(auth.uid()::text, 8) || ' (request ' || left(i::text, 8) || ')');
  end if;
  perform public.mg_audit('dsr', i, 'opened:' || p_kind, '{}', auth.uid());
  return i;
end $$;
-- access / portability: everything the server holds about the caller, as JSON (phone backups are already the owner's own encrypted copy)
create or replace function public.mg_export_my_data() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('exported_at', now(), 'user', (select jsonb_build_object('id', id, 'email', email) from auth.users where id = auth.uid()),
    'profile', (select to_jsonb(p) from public.mg_profiles p where user_id = auth.uid()),
    'consents', (select coalesce(jsonb_agg(c order by at), '[]') from public.mg_consents c where user_id = auth.uid()),
    'vehicles', (select coalesce(jsonb_agg(v), '[]') from public.mg_fleet_vehicles v where owner = auth.uid()),
    'documents', (select coalesce(jsonb_agg(d), '[]') from public.mg_document_current d where owner = auth.uid()),
    'driver_assignments', (select coalesce(jsonb_agg(a), '[]') from public.mg_assignments a where owner = auth.uid() or driver_user = auth.uid()),
    'deliveries', (select coalesce(jsonb_agg(x), '[]') from public.mg_deliveries x where owner = auth.uid()),
    'bookings', (select coalesce(jsonb_agg(b), '[]') from public.mg_bookings b where owner = auth.uid()),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('reference', reference, 'amount_kobo', amount_kobo, 'status', status, 'paid_at', paid_at)), '[]') from public.mg_payments where owner = auth.uid()),
    'reviews', (select coalesce(jsonb_agg(r), '[]') from public.mg_reviews r where owner = auth.uid()),
    'complaints', (select coalesce(jsonb_agg(c), '[]') from public.mg_complaints c where owner = auth.uid()),
    'renewals', (select coalesce(jsonb_agg(r), '[]') from public.rc_requests r where owner = auth.uid()),
    'whatsapp_messages', (select coalesce(jsonb_agg(jsonb_build_object('template', template, 'status', status, 'at', created_at)), '[]') from public.mg_notification_outbox where recipient_user = auth.uid()),
    'backup_versions', (select coalesce(jsonb_agg(jsonb_build_object('seq', seq, 'at', created_at, 'size', size)), '[]') from public.mg_backup_versions where owner = auth.uid())) $$;

-- files and auth accounts are removed by the privacy-worker edge function (Storage and Auth APIs)
create table if not exists public.mg_privacy_queue(
  id bigint generated always as identity primary key, kind text not null check (kind in ('storage_prefix', 'storage_object', 'auth_user')), bucket text, target text not null,
  reason text not null, status text not null default 'queued' check (status in ('queued', 'done', 'failed')), error text, queued_at timestamptz not null default now(), done_at timestamptz);
alter table public.mg_privacy_queue enable row level security;
revoke all on public.mg_privacy_queue from public, anon, authenticated;
grant select on public.mg_privacy_queue to authenticated;
create policy pq_read on public.mg_privacy_queue for select to authenticated using (public.mg_has_role('privacy'));
create or replace function public.mg_privacy_claim(p_limit int default 50) returns setof public.mg_privacy_queue language sql security definer set search_path = public as $$
  select * from public.mg_privacy_queue where public.mg_is_service() and status = 'queued' order by id limit p_limit $$;
create or replace function public.mg_privacy_done(p_id bigint, p_ok boolean, p_error text) returns void language plpgsql security definer set search_path = public as $$
declare q public.mg_privacy_queue;
begin if not public.mg_is_service() then raise exception 'Service only'; end if;
  update public.mg_privacy_queue set status = case when p_ok then 'done' else 'failed' end, error = p_error, done_at = now() where id = p_id returning * into q;
  -- the erasure request is complete when nothing is left in the queue for it
  if q.reason like 'erasure:%' and not exists (select 1 from public.mg_privacy_queue where reason = q.reason and status <> 'done') then
    update public.mg_dsr set status = 'completed', completed_at = now(), response = 'Personal data erased. Payment and tax records are kept (anonymised) for the legally required period.' where id = substr(q.reason, 9)::uuid;
  end if; end $$;
revoke execute on function public.mg_privacy_claim(int), public.mg_privacy_done(bigint, boolean, text) from public, anon, authenticated;
grant execute on function public.mg_privacy_claim(int), public.mg_privacy_done(bigint, boolean, text) to service_role;

-- erasure (privacy role checker). Financial and tax records are kept but anonymised; everything else personal is removed.
create or replace function public.mg_exec_erasure(x jsonb, a uuid, ok boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := (x->>'user')::uuid; dsr uuid := (x->>'dsr')::uuid; tag text := 'erasure:' || (x->>'dsr'); n int;
begin
  if not ok then update public.mg_dsr set status = 'refused', response = 'Refused after review', completed_at = now() where id = dsr; return null; end if;
  if exists (select 1 from public.mg_staff where user_id = u and active) then raise exception 'Remove the staff roles first'; end if;
  perform set_config('mg.erasure', 'on', true);
  -- files: backups, registry papers, delivery photos
  insert into public.mg_privacy_queue(kind, bucket, target, reason) values ('storage_prefix', 'mg-backups', u::text || '/', tag), ('storage_prefix', 'mg-docs', u::text || '/', tag);
  insert into public.mg_privacy_queue(kind, bucket, target, reason) select 'storage_object', 'mg-pod', pod_photo_path, tag from public.mg_deliveries where owner = u and pod_photo_path is not null;
  delete from public.mg_backup_versions where owner = u; delete from public.mg_backup_index where owner = u; delete from public.mg_backup_keys where owner = u; delete from public.mg_backup_purge where owner = u;
  delete from public.mg_documents where owner = u;                    -- versions and events cascade (immutability bypassed for erasure only)
  delete from public.mg_driver_records where owner = u or driver_user = u;
  delete from public.mg_fleet_vehicles where owner = u;              -- assignments and invites cascade
  delete from public.mg_offline_grants where driver_user = u;
  update public.mg_deliveries set recipient_name = '[erased]', recipient_phone = '2340000000000', address = '[erased]', area = null, pod_name = '[erased]', pod_photo_path = null, pod_signature_path = null, pod_lat = null, pod_lng = null where owner = u;
  update public.mg_bookings set vehicle = '{}', notes = null where owner = u;
  update public.mg_reviews set body = null, status = 'hidden', hidden_reason = 'erased' where owner = u;
  update public.mg_complaints set description = '[erased]', desired_outcome = null where owner = u;
  update public.mg_complaint_messages set body = '[erased]' where author = u;
  update public.mg_notification_outbox set to_phone = null, params = '[]' where recipient_user = u;
  update public.mg_payments set raw = null where owner = u;          -- payments, refunds and ledger stay (tax/accounting), linked only to the anonymised account
  update public.rc_requests set vehicle = '{}' where owner = u;
  delete from public.mg_profiles where user_id = u;
  insert into public.mg_privacy_queue(kind, target, reason) values ('auth_user', u::text, tag);   -- worker anonymises the login (Supabase soft delete)
  update public.mg_dsr set status = 'in_progress', handled_by = auth.uid() where id = dsr;
  perform set_config('mg.erasure', '', true);
  get diagnostics n = row_count;
  return jsonb_build_object('user', u, 'queued', (select count(*) from public.mg_privacy_queue where reason = tag));
end $$;
revoke execute on function public.mg_exec_erasure(jsonb, uuid, boolean) from public, anon, authenticated;
-- allow the immutable registry and delivery trails to be removed ONLY inside an approved erasure
create or replace function public.mg_docev_immutable() returns trigger language plpgsql as $$
begin if current_setting('mg.erasure', true) = 'on' then return old; end if; raise exception 'Document history cannot be changed'; end $$;
create or replace function public.mg_dev_immutable() returns trigger language plpgsql as $$
begin if current_setting('mg.erasure', true) = 'on' then return old; end if; raise exception 'Delivery history cannot be changed'; end $$;

-- staff response to other request kinds
create or replace function public.mg_dsr_respond(p_dsr uuid, p_status text, p_response text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.mg_has_role('privacy') then raise exception 'Needs the privacy role'; end if;
  if p_status not in ('in_progress', 'completed', 'refused') or coalesce(btrim(p_response), '') = '' then raise exception 'Status and response required'; end if;
  update public.mg_dsr set status = p_status, response = p_response, handled_by = auth.uid(), completed_at = case when p_status in ('completed', 'refused') then now() end
    where id = p_dsr and kind <> 'erasure' and status not in ('completed', 'refused');
  if not found then raise exception 'Not found, closed, or an erasure (use approvals)'; end if;
  perform public.mg_audit('dsr', p_dsr, p_status, jsonb_build_object('response', p_response));
end $$;

-- ---------- retention schedule ----------
create table if not exists public.mg_retention_policies(entity text primary key, keep_days int not null check (keep_days >= 30), action text not null check (action in ('delete', 'anonymise')), basis text not null);
insert into public.mg_retention_policies values
  ('whatsapp_inbound', 180, 'delete', 'Operational: webhook replay protection'),
  ('notification_outbox', 365, 'anonymise', 'Proof of notification; phone number removed after one year'),
  ('delivery_pod_photos', 365, 'delete', 'Proof of delivery for disputes'),
  ('driver_records_acked', 730, 'delete', 'Copies kept on the owner''s phone and backup'),
  ('offline_grants', 90, 'delete', 'Security audit'),
  ('audit_log', 2190, 'delete', 'Accountability; aligned with 6-year financial record keeping'),
  ('closed_complaints', 1095, 'anonymise', 'Limitation period for consumer claims')
on conflict (entity) do nothing;
alter table public.mg_retention_policies enable row level security;
revoke all on public.mg_retention_policies from public, anon, authenticated;
grant select on public.mg_retention_policies to authenticated;
create policy rp_read on public.mg_retention_policies for select to authenticated using (true);
create or replace function public.mg_apply_retention() returns jsonb language plpgsql security definer set search_path = public as $$
declare d int; out jsonb := '{}'; n int;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  select keep_days into d from public.mg_retention_policies where entity = 'whatsapp_inbound';
  delete from public.mg_wa_inbound where received_at < now() - make_interval(days => d); get diagnostics n = row_count; out := out || jsonb_build_object('whatsapp_inbound', n);
  select keep_days into d from public.mg_retention_policies where entity = 'notification_outbox';
  update public.mg_notification_outbox set to_phone = null, params = '[]' where created_at < now() - make_interval(days => d) and to_phone is not null; get diagnostics n = row_count; out := out || jsonb_build_object('notification_outbox', n);
  select keep_days into d from public.mg_retention_policies where entity = 'delivery_pod_photos';
  insert into public.mg_privacy_queue(kind, bucket, target, reason) select 'storage_object', 'mg-pod', pod_photo_path, 'retention' from public.mg_deliveries where delivered_at < now() - make_interval(days => d) and pod_photo_path is not null;
  update public.mg_deliveries set pod_photo_path = null where delivered_at < now() - make_interval(days => d) and pod_photo_path is not null; get diagnostics n = row_count; out := out || jsonb_build_object('delivery_pod_photos', n);
  select keep_days into d from public.mg_retention_policies where entity = 'driver_records_acked';
  delete from public.mg_driver_records where acked_at < now() - make_interval(days => d); get diagnostics n = row_count; out := out || jsonb_build_object('driver_records_acked', n);
  select keep_days into d from public.mg_retention_policies where entity = 'offline_grants';
  delete from public.mg_offline_grants where expires_at < now() - make_interval(days => d); get diagnostics n = row_count; out := out || jsonb_build_object('offline_grants', n);
  select keep_days into d from public.mg_retention_policies where entity = 'closed_complaints';
  update public.mg_complaints set description = '[retention]', desired_outcome = null where closed_at < now() - make_interval(days => d) and description <> '[retention]'; get diagnostics n = row_count; out := out || jsonb_build_object('closed_complaints', n);
  select keep_days into d from public.mg_retention_policies where entity = 'audit_log';
  perform set_config('mg.retention', 'on', true);
  delete from public.mg_audit_log where at < now() - make_interval(days => d); get diagnostics n = row_count; out := out || jsonb_build_object('audit_log', n);
  perform set_config('mg.retention', '', true);
  return out;
end $$;
revoke execute on function public.mg_apply_retention() from public, anon, authenticated; grant execute on function public.mg_apply_retention() to service_role;
create or replace function public.mg_audit_immutable() returns trigger language plpgsql as $$
begin if tg_op = 'DELETE' and current_setting('mg.retention', true) = 'on' then return old; end if; raise exception 'Audit log is append-only'; end $$;

-- ---------- security incidents (NDPA: notify the Commission within 72 hours of becoming aware of a breach) ----------
create table if not exists public.mg_security_incidents(
  id uuid primary key default gen_random_uuid(), title text not null check (length(title) <= 150), description text not null,
  severity text not null check (severity in ('low', 'medium', 'high', 'critical')), personal_data boolean not null default false,
  data_categories text, affected_users int, detected_at timestamptz not null, reported_by uuid not null default auth.uid(),
  status text not null default 'open' check (status in ('open', 'contained', 'closed')), containment text, root_cause text,
  regulator_notified_at timestamptz, regulator_ref text, users_notified_at timestamptz, created_at timestamptz not null default now(), closed_at timestamptz);
alter table public.mg_security_incidents enable row level security;
revoke all on public.mg_security_incidents from public, anon, authenticated;
grant select on public.mg_security_incidents to authenticated;
create policy si_read on public.mg_security_incidents for select to authenticated using (public.mg_has_role('privacy') or public.mg_has_role('admin'));
create or replace view public.mg_incident_deadlines with (security_invoker = true) as
  select id, title, severity, personal_data, detected_at, detected_at + interval '72 hours' as regulator_deadline, regulator_notified_at,
    case when not personal_data then 'not a personal-data breach' when regulator_notified_at is not null then 'notified'
         when now() > detected_at + interval '72 hours' then 'OVERDUE' else 'due in ' || to_char(detected_at + interval '72 hours' - now(), 'HH24"h"MI') end as regulator_status, status
  from public.mg_security_incidents;
grant select on public.mg_incident_deadlines to authenticated;
create or replace function public.mg_incident_report(p_title text, p_description text, p_severity text, p_personal boolean, p_categories text, p_affected int, p_detected timestamptz) returns uuid language plpgsql security definer set search_path = public as $$
declare i uuid;
begin
  if not public.mg_is_staff() then raise exception 'Staff only'; end if;      -- any staff member can raise an incident
  insert into public.mg_security_incidents(title, description, severity, personal_data, data_categories, affected_users, detected_at) values (p_title, p_description, p_severity, p_personal, p_categories, p_affected, coalesce(p_detected, now())) returning id into i;
  perform public.mg_audit('incident', i, 'reported', jsonb_build_object('severity', p_severity, 'personal', p_personal));
  return i;
end $$;
create or replace function public.mg_incident_update(p_id uuid, p_status text, p_containment text, p_root_cause text, p_regulator_ref text, p_users_notified boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.mg_has_role('privacy') then raise exception 'Needs the privacy role'; end if;
  update public.mg_security_incidents set status = coalesce(p_status, status), containment = coalesce(p_containment, containment), root_cause = coalesce(p_root_cause, root_cause),
    regulator_ref = coalesce(p_regulator_ref, regulator_ref), regulator_notified_at = case when p_regulator_ref is not null and regulator_notified_at is null then now() else regulator_notified_at end,
    users_notified_at = case when p_users_notified and users_notified_at is null then now() else users_notified_at end, closed_at = case when p_status = 'closed' then now() else closed_at end where id = p_id;
  if p_status = 'closed' and exists (select 1 from public.mg_security_incidents where id = p_id and personal_data and regulator_notified_at is null) then raise exception 'Record the regulator notification before closing a personal-data breach'; end if;
  perform public.mg_audit('incident', p_id, 'updated', jsonb_build_object('status', p_status));
end $$;
commit;
