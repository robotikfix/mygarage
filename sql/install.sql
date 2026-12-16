-- MyGarage v5.3.2 full install (01–24). Run once on a NEW, separate MyGarage Supabase project.

-- ===== 01_cloud.sql =====
begin;
do $$ begin if to_regclass('public.rf_db_identity') is not null or to_regclass('public.rf_records') is not null or to_regclass('public.fc_fleets') is not null then raise exception 'Use a separate MyGarage project'; end if; end $$;
create table public.mg_garages(owner uuid primary key references auth.users(id) on delete cascade, records jsonb not null check(jsonb_typeof(records)='object' and jsonb_typeof(records->'Vehicles')='array' and jsonb_array_length(records->'Vehicles')<=10), revision integer not null default 1);
create table public.mg_staff(user_id uuid primary key references auth.users(id) on delete cascade);
create table public.mg_requests(id uuid primary key default gen_random_uuid(), owner uuid not null default auth.uid() references auth.users(id) on delete cascade, vehicle text not null, kind text not null, subject text not null, details text not null, created_at timestamptz not null default now());
create table public.mg_messages(id uuid primary key default gen_random_uuid(), request_id uuid not null references public.mg_requests(id) on delete cascade, sender uuid not null default auth.uid() references auth.users(id), kind text not null check(kind in ('Reply','Job card','Quotation','Invoice','Report','Repair status','Approval','Rejection')), body text not null, created_at timestamptz not null default now());
alter table public.mg_garages enable row level security; alter table public.mg_staff enable row level security; alter table public.mg_requests enable row level security; alter table public.mg_messages enable row level security;
revoke all on public.mg_garages,public.mg_staff,public.mg_requests,public.mg_messages from public,anon,authenticated;
grant select,insert,update on public.mg_garages to authenticated; grant select on public.mg_staff to authenticated; grant select,insert on public.mg_requests,public.mg_messages to authenticated;
create policy garage_own on public.mg_garages for all to authenticated using(owner=auth.uid()) with check(owner=auth.uid());
create policy staff_self on public.mg_staff for select to authenticated using(user_id=auth.uid());
create policy request_read on public.mg_requests for select to authenticated using(owner=auth.uid() or exists(select 1 from public.mg_staff where user_id=auth.uid()));
create policy request_create on public.mg_requests for insert to authenticated with check(owner=auth.uid());
create policy message_read on public.mg_messages for select to authenticated using(exists(select 1 from public.mg_requests r where r.id=request_id));
create policy message_create on public.mg_messages for insert to authenticated with check(sender=auth.uid() and exists(select 1 from public.mg_requests r where r.id=request_id and ((r.owner=auth.uid() and kind in ('Reply','Approval','Rejection')) or (exists(select 1 from public.mg_staff where user_id=auth.uid()) and kind in ('Reply','Job card','Quotation','Invoice','Report','Repair status')))));
commit;

-- ===== 02_workshop.sql =====
begin;
-- Run only in the separate MyGarage database after cloud.sql.
create table public.mg_workshop_docs(id uuid primary key default gen_random_uuid(), request_id uuid not null references public.mg_requests(id), author uuid not null default auth.uid() references auth.users(id), kind text not null check(kind in ('Job card','Quotation','Invoice','Inspection report','Repair status')), reference text not null check(length(reference) between 1 and 100), details text not null check(length(details) between 1 and 10000), amount numeric(14,2) check(amount>=0), created_at timestamptz not null default now(), check(kind not in ('Quotation','Invoice') or amount is not null));
create table public.mg_quote_decisions(document_id uuid primary key references public.mg_workshop_docs(id), owner uuid not null default auth.uid() references auth.users(id), decision text not null check(decision in ('Approved','Declined')), created_at timestamptz not null default now());
alter table public.mg_workshop_docs enable row level security;
alter table public.mg_quote_decisions enable row level security;
revoke all on public.mg_workshop_docs,public.mg_quote_decisions from public,anon,authenticated;
grant select on public.mg_workshop_docs,public.mg_quote_decisions to authenticated;
grant insert(request_id,kind,reference,details,amount) on public.mg_workshop_docs to authenticated;
grant insert(document_id,decision) on public.mg_quote_decisions to authenticated;
create policy docs_read on public.mg_workshop_docs for select to authenticated using(exists(select 1 from public.mg_requests r where r.id=request_id));
create policy docs_write on public.mg_workshop_docs for insert to authenticated with check(author=auth.uid() and exists(select 1 from public.mg_staff where user_id=auth.uid()) and exists(select 1 from public.mg_requests r where r.id=request_id));
create policy decisions_read on public.mg_quote_decisions for select to authenticated using(exists(select 1 from public.mg_workshop_docs d where d.id=document_id));
create policy decisions_write on public.mg_quote_decisions for insert to authenticated with check(owner=auth.uid() and exists(select 1 from public.mg_workshop_docs d join public.mg_requests r on r.id=d.request_id where d.id=document_id and d.kind='Quotation' and r.owner=auth.uid()));
commit;

-- ===== 03_ai.sql =====
-- Apply only to the separate MyGarage staging database.
create table if not exists public.mg_ai_quota(owner uuid not null references auth.users(id) on delete cascade, day date not null, used integer not null check(used between 1 and 20), primary key(owner,day));
alter table public.mg_ai_quota enable row level security;
revoke all on public.mg_ai_quota from anon, authenticated;
create or replace function public.mg_ai_take_quota() returns boolean language plpgsql security definer set search_path='' as $$
declare n integer; u uuid:=auth.uid(); begin
if u is null then return false; end if;
insert into public.mg_ai_quota(owner,day,used) values(u,(now() at time zone 'UTC')::date,1) on conflict(owner,day) do update set used=public.mg_ai_quota.used+1 where public.mg_ai_quota.used<20 returning used into n;
return n is not null; end; $$;
revoke all on function public.mg_ai_take_quota() from public, anon;
grant execute on function public.mg_ai_take_quota() to authenticated;

-- ===== 04_partners_storage.sql =====
begin;
do $$ begin if to_regclass('public.mg_garages') is null or to_regclass('public.rf_records') is not null then raise exception 'MyGarage database only'; end if; end $$;
create table public.mg_partners(id uuid primary key default gen_random_uuid(), name text not null, area text not null, address text not null, phone text not null, services text not null, verified boolean not null default false);
alter table public.mg_partners enable row level security;
revoke all on public.mg_partners from public,anon,authenticated;
grant select on public.mg_partners to authenticated;
create policy partner_read on public.mg_partners for select to authenticated using(verified);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('mg-private','mg-private',false,5242880,array['application/pdf','image/jpeg','image/png','image/webp']);
create policy mg_file_read on storage.objects for select to authenticated using(bucket_id='mg-private' and (storage.foldername(name))[1]=auth.uid()::text);
create policy mg_file_insert on storage.objects for insert to authenticated with check(bucket_id='mg-private' and (storage.foldername(name))[1]=auth.uid()::text);
create policy mg_file_delete on storage.objects for delete to authenticated using(bucket_id='mg-private' and (storage.foldername(name))[1]=auth.uid()::text);
commit;

-- ===== 05_connect.sql =====
-- 05 Robotik Connect (v3.9) — run in the SEPARATE MyGarage Supabase project, after 01_cloud.sql
-- (needs public.mg_staff). Never run on the HQ, Fleet Cloud or Partner Cloud projects.
begin;
create table if not exists public.rc_requests(
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('renewal','insurance_quote','verification')),
  vehicle jsonb not null check (jsonb_typeof(vehicle) = 'object'),
  items text[] not null default '{}',
  delivery text, needed_by date, notes text check (length(coalesce(notes,'')) <= 2000),
  provider text not null default 'robotik_desk',
  status text not null default 'Requested' check (status in ('Requested','Quoted','Paid','In progress','Ready','Delivered','Cancelled')),
  amount numeric(14,2) check (amount >= 0),
  consent_at timestamptz not null default now(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.rc_events(
  id bigint generated always as identity primary key,
  request_id uuid not null references public.rc_requests(id) on delete cascade,
  actor uuid not null default auth.uid() references auth.users(id),
  status text not null check (status in ('Quoted','Paid','In progress','Ready','Delivered','Cancelled')),
  note text check (length(coalesce(note,'')) <= 2000), amount numeric(14,2) check (amount >= 0),
  payment_ref text check (length(coalesce(payment_ref,'')) <= 120),
  created_at timestamptz not null default now());
alter table public.rc_requests enable row level security;
alter table public.rc_events enable row level security;
revoke all on public.rc_requests, public.rc_events from public, anon, authenticated;
grant select, insert on public.rc_requests to authenticated;
grant select, insert on public.rc_events to authenticated;
create policy rc_req_read on public.rc_requests for select to authenticated
  using (owner = auth.uid() or exists (select 1 from public.mg_staff where user_id = auth.uid()));
create policy rc_req_create on public.rc_requests for insert to authenticated with check (owner = auth.uid() and status = 'Requested');
create policy rc_ev_read on public.rc_events for select to authenticated
  using (exists (select 1 from public.rc_requests r where r.id = request_id));
-- only Robotik staff post status changes; owners may only cancel their own request
create policy rc_ev_create on public.rc_events for insert to authenticated with check (actor = auth.uid() and (
  exists (select 1 from public.mg_staff where user_id = auth.uid())
  or (status = 'Cancelled' and exists (select 1 from public.rc_requests r where r.id = request_id and r.owner = auth.uid()))));
-- v3.9: strict status transitions. Owners may only cancel their own request while it is Requested or Quoted
-- (any amount/payment reference they send is discarded). Staff must follow the sequence; Quoted needs an amount,
-- Paid needs a payment reference. Customers can never set Paid/Ready/Delivered.
create or replace function public.rc_check_event() returns trigger language plpgsql security definer set search_path = public as $$
declare cur text; own uuid; staff boolean;
begin
  select status, owner into cur, own from public.rc_requests where id = new.request_id for update;
  if cur is null then raise exception 'Unknown request'; end if;
  staff := exists (select 1 from public.mg_staff where user_id = auth.uid());
  new.actor := auth.uid();
  if not staff then
    if new.status <> 'Cancelled' or own <> auth.uid() or cur not in ('Requested','Quoted') then raise exception 'Not allowed'; end if;
    new.amount := null; new.payment_ref := null;
  else
    if not ((cur, new.status) in (('Requested','Quoted'),('Quoted','Paid'),('Paid','In progress'),('In progress','Ready'),('Ready','Delivered'))
            or (new.status = 'Cancelled' and cur not in ('Delivered','Cancelled'))) then
      raise exception 'Invalid status change % -> %', cur, new.status; end if;
    if new.status = 'Quoted' and new.amount is null then raise exception 'A quote needs an amount'; end if;
    if new.status = 'Paid' and coalesce(btrim(new.payment_ref),'') = '' then raise exception 'Paid needs a payment reference'; end if;
    if new.status not in ('Quoted','Paid') then new.amount := null; end if;
  end if;
  return new;
end $$;
drop trigger if exists rc_check_event on public.rc_events;
create trigger rc_check_event before insert on public.rc_events for each row execute function public.rc_check_event();
-- status/amount on the request follow the latest (validated) event (server-side, so clients cannot edit them directly)
create or replace function public.rc_apply_event() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.rc_requests set status = new.status, amount = case when new.status in ('Quoted','Paid') then coalesce(new.amount, amount) else amount end, updated_at = now() where id = new.request_id;
  return new;
end $$;
drop trigger if exists rc_apply_event on public.rc_events;
create trigger rc_apply_event after insert on public.rc_events for each row execute function public.rc_apply_event();
commit;

-- ===== 06_platform_core.sql =====
-- 06 Platform core (v4.0): staff check, append-only audit log, user profiles with WhatsApp consent.
begin;
do $$ begin if to_regclass('public.mg_garages') is null then raise exception 'Run 01–05 first (MyGarage project only)'; end if; end $$;
create or replace function public.mg_is_staff() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.mg_staff where user_id = auth.uid()) $$;
create or replace function public.mg_is_service() returns boolean language sql stable as $$ select auth.role() = 'service_role' $$;

create table if not exists public.mg_profiles(
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (length(display_name) <= 80), phone text check (phone ~ '^234[0-9]{10}$'),
  whatsapp_opt_in boolean not null default false, opt_in_at timestamptz, created_at timestamptz not null default now());
alter table public.mg_profiles enable row level security;
revoke all on public.mg_profiles from public, anon, authenticated;
grant select, insert, update on public.mg_profiles to authenticated;
create policy prof_own on public.mg_profiles for all to authenticated using (user_id = auth.uid() or public.mg_is_staff()) with check (user_id = auth.uid());
create or replace function public.mg_profile_consent() returns trigger language plpgsql as $$
begin if new.whatsapp_opt_in and (tg_op = 'INSERT' or not old.whatsapp_opt_in) then new.opt_in_at := now(); end if; return new; end $$;
drop trigger if exists mg_profile_consent on public.mg_profiles;
create trigger mg_profile_consent before insert or update on public.mg_profiles for each row execute function public.mg_profile_consent();

create table if not exists public.mg_audit_log(
  id bigint generated always as identity primary key, at timestamptz not null default now(), actor uuid, actor_role text,
  owner uuid, entity text not null, entity_id uuid, action text not null, detail jsonb not null default '{}');
create index if not exists mg_audit_entity on public.mg_audit_log(entity, entity_id);
alter table public.mg_audit_log enable row level security;
revoke all on public.mg_audit_log from public, anon, authenticated;
grant select on public.mg_audit_log to authenticated;
create policy audit_read on public.mg_audit_log for select to authenticated using (owner = auth.uid() or public.mg_is_staff());
-- the log is append-only for everyone except the database owner
create or replace function public.mg_audit_immutable() returns trigger language plpgsql as $$ begin raise exception 'Audit log is append-only'; end $$;
drop trigger if exists mg_audit_immutable on public.mg_audit_log;
create trigger mg_audit_immutable before update or delete on public.mg_audit_log for each row execute function public.mg_audit_immutable();
create or replace function public.mg_audit(p_entity text, p_id uuid, p_action text, p_detail jsonb default '{}', p_owner uuid default null)
returns void language sql security definer set search_path = public as $$
  insert into public.mg_audit_log(actor, actor_role, owner, entity, entity_id, action, detail) values (auth.uid(), auth.role(), p_owner, p_entity, p_id, p_action, coalesce(p_detail, '{}')) $$;
revoke execute on function public.mg_audit(text, uuid, text, jsonb, uuid) from public, anon, authenticated;
commit;

-- ===== 07_cloud_backup.sql =====
-- 07 Automatic encrypted cloud backup (v4.0). Zero-knowledge: the phone encrypts everything with a random backup
-- key; only the key wrapped by the owner's backup password is stored here. Robotik Fix cannot read backups.
begin;
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
  values ('mg-backups', 'mg-backups', false, 26214400, array['application/octet-stream']) on conflict (id) do nothing;
drop policy if exists mg_backup_rw on storage.objects;
create policy mg_backup_rw on storage.objects for all to authenticated
  using (bucket_id = 'mg-backups' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'mg-backups' and (storage.foldername(name))[1] = auth.uid()::text);
create table if not exists public.mg_backup_keys(
  owner uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  wrapped_key text not null check (length(wrapped_key) between 40 and 400), kdf jsonb not null, updated_at timestamptz not null default now());
create table if not exists public.mg_backup_index(
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  object_id text not null check (object_id ~ '^[A-Za-z0-9_-]{1,80}$'), kind text not null check (kind in ('snapshot', 'file')),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'), size integer not null check (size between 1 and 26214400),
  device text check (length(device) <= 60), updated_at timestamptz not null default now(), primary key (owner, object_id));
alter table public.mg_backup_keys enable row level security; alter table public.mg_backup_index enable row level security;
revoke all on public.mg_backup_keys, public.mg_backup_index from public, anon, authenticated;
grant select, insert, update, delete on public.mg_backup_keys, public.mg_backup_index to authenticated;
create policy bk_own on public.mg_backup_keys for all to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
create policy bi_own on public.mg_backup_index for all to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
commit;

-- ===== 08_driver_links.sql =====
-- 08 Server-authenticated driver invitations and assignments (v4.0).
-- Invites are random tokens stored only as SHA-256 hashes, expire, and can be used ONCE across the whole system.
-- Accepting needs a signed-in driver account; the assignment is created by the server, never by the phone.
begin;
create table if not exists public.mg_fleet_vehicles(
  id uuid primary key default gen_random_uuid(), owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  local_id text not null check (local_id ~ '^[A-Za-z0-9_-]{1,64}$'), name text not null check (length(name) <= 80),
  plate text check (length(plate) <= 20), make text check (length(make) <= 40), model text check (length(model) <= 40), year int,
  created_at timestamptz not null default now(), unique (owner, local_id));
create table if not exists public.mg_assignments(
  id uuid primary key default gen_random_uuid(), owner uuid not null references auth.users(id) on delete cascade,
  vehicle_id uuid not null references public.mg_fleet_vehicles(id) on delete cascade, driver_user uuid not null references auth.users(id) on delete cascade,
  driver_name text not null check (length(driver_name) <= 80), local_driver_id text check (local_driver_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  status text not null default 'active' check (status in ('active', 'revoked')), offline_hours int not null default 48 check (offline_hours between 24 and 48),
  started_at timestamptz not null default now(), revoked_at timestamptz);
create unique index if not exists mg_assign_one_active on public.mg_assignments(vehicle_id, driver_user) where status = 'active';
create table if not exists public.mg_invites(
  id uuid primary key default gen_random_uuid(), owner uuid not null references auth.users(id) on delete cascade,
  vehicle_id uuid not null references public.mg_fleet_vehicles(id) on delete cascade, driver_name text not null check (length(driver_name) <= 80),
  local_driver_id text check (local_driver_id ~ '^[A-Za-z0-9_-]{1,64}$'), driver_phone text check (driver_phone ~ '^234[0-9]{10}$'),
  token_hash text not null unique, expires_at timestamptz not null, offline_hours int not null default 48 check (offline_hours between 24 and 48),
  used_at timestamptz, used_by uuid references auth.users(id), revoked_at timestamptz, created_at timestamptz not null default now());
create table if not exists public.mg_driver_records(
  id uuid primary key, assignment_id uuid not null references public.mg_assignments(id) on delete cascade,
  owner uuid not null, driver_user uuid not null default auth.uid(), vehicle_id uuid not null,
  kind text not null check (kind in ('incidents', 'checks', 'fuel', 'trips', 'expenses', 'maint')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 65536),
  client_created timestamptz, received_at timestamptz not null default now(), acked_at timestamptz);
create index if not exists mg_drv_rec_owner on public.mg_driver_records(owner, received_at desc);

create or replace function public.mg_is_assigned(p_vehicle uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.mg_assignments where vehicle_id = p_vehicle and driver_user = auth.uid() and status = 'active') $$;

alter table public.mg_fleet_vehicles enable row level security; alter table public.mg_assignments enable row level security;
alter table public.mg_invites enable row level security; alter table public.mg_driver_records enable row level security;
revoke all on public.mg_fleet_vehicles, public.mg_assignments, public.mg_invites, public.mg_driver_records from public, anon, authenticated;
grant select, insert, update on public.mg_fleet_vehicles to authenticated;
grant select on public.mg_assignments, public.mg_invites to authenticated;
grant select, insert on public.mg_driver_records to authenticated;
create policy fv_owner on public.mg_fleet_vehicles for all to authenticated using (owner = auth.uid() or public.mg_is_staff()) with check (owner = auth.uid());
create policy fv_driver on public.mg_fleet_vehicles for select to authenticated using (public.mg_is_assigned(id));
create policy as_read on public.mg_assignments for select to authenticated using (owner = auth.uid() or driver_user = auth.uid() or public.mg_is_staff());
create policy inv_read on public.mg_invites for select to authenticated using (owner = auth.uid() or public.mg_is_staff());
create policy dr_read on public.mg_driver_records for select to authenticated using (owner = auth.uid() or driver_user = auth.uid() or public.mg_is_staff());
create policy dr_insert on public.mg_driver_records for insert to authenticated with check (driver_user = auth.uid() and exists (
  select 1 from public.mg_assignments a where a.id = assignment_id and a.driver_user = auth.uid() and a.status = 'active'));
-- owner and vehicle always come from the assignment, never from the phone
create or replace function public.mg_driver_record_fill() returns trigger language plpgsql security definer set search_path = public as $$
declare a public.mg_assignments;
begin select * into a from public.mg_assignments where id = new.assignment_id;
  if a.id is null or a.status <> 'active' or a.driver_user <> auth.uid() then raise exception 'Not assigned to this vehicle'; end if;
  new.owner := a.owner; new.vehicle_id := a.vehicle_id; new.driver_user := a.driver_user; new.received_at := now(); new.acked_at := null; return new; end $$;
drop trigger if exists mg_driver_record_fill on public.mg_driver_records;
create trigger mg_driver_record_fill before insert on public.mg_driver_records for each row execute function public.mg_driver_record_fill();

create or replace function public.mg_create_invite(p_vehicle uuid, p_driver_name text, p_phone text default null, p_local_driver text default null, p_hours int default 72, p_offline_hours int default 48)
returns table(invite_id uuid, token text, expires_at timestamptz) language plpgsql security definer set search_path = public, extensions as $$
#variable_conflict use_column

declare v public.mg_fleet_vehicles; t text; i uuid; e timestamptz;
begin
  select * into v from public.mg_fleet_vehicles where id = p_vehicle;
  if v.id is null or v.owner <> auth.uid() then raise exception 'Not your vehicle'; end if;
  if p_hours not between 1 and 168 then raise exception 'Invite validity must be 1–168 hours'; end if;
  if (select count(*) from public.mg_invites where owner = auth.uid() and created_at > now() - interval '1 day') >= 30 then raise exception 'Too many invites today'; end if;
  t := translate(encode(gen_random_bytes(32), 'base64'), '+/=', '-_');
  e := now() + make_interval(hours => p_hours);
  insert into public.mg_invites(owner, vehicle_id, driver_name, driver_phone, local_driver_id, token_hash, expires_at, offline_hours)
    values (auth.uid(), p_vehicle, left(p_driver_name, 80), p_phone, p_local_driver, encode(digest(t, 'sha256'), 'hex'), e, coalesce(p_offline_hours, 48)) returning id into i;
  perform public.mg_audit('invite', i, 'created', jsonb_build_object('vehicle', p_vehicle, 'driver', p_driver_name, 'expires', e), auth.uid());
  return query select i, t, e;
end $$;
create or replace function public.mg_accept_invite(p_token text)
returns table(assignment_id uuid, vehicle_id uuid, owner uuid, vehicle_name text, plate text) language plpgsql security definer set search_path = public, extensions as $$
#variable_conflict use_column

declare inv public.mg_invites; a uuid; v public.mg_fleet_vehicles;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into inv from public.mg_invites where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') for update;
  if inv.id is null then raise exception 'Invite not found'; end if;
  if inv.used_at is not null then raise exception 'Invite already used'; end if;
  if inv.revoked_at is not null then raise exception 'Invite cancelled by the owner'; end if;
  if inv.expires_at <= now() then raise exception 'Invite expired'; end if;
  if inv.owner = auth.uid() then raise exception 'Owners cannot accept their own invite'; end if;
  update public.mg_invites set used_at = now(), used_by = auth.uid() where id = inv.id;
  update public.mg_assignments set status = 'revoked', revoked_at = now() where vehicle_id = inv.vehicle_id and driver_user = auth.uid() and status = 'active';
  insert into public.mg_assignments(owner, vehicle_id, driver_user, driver_name, local_driver_id, offline_hours)
    values (inv.owner, inv.vehicle_id, auth.uid(), inv.driver_name, inv.local_driver_id, inv.offline_hours) returning id into a;
  select * into v from public.mg_fleet_vehicles where id = inv.vehicle_id;
  perform public.mg_audit('assignment', a, 'created', jsonb_build_object('invite', inv.id, 'vehicle', inv.vehicle_id), inv.owner);
  return query select a, v.id, v.owner, v.name, v.plate;
end $$;
create or replace function public.mg_revoke_invite(p_invite uuid) returns void language plpgsql security definer set search_path = public as $$
begin update public.mg_invites set revoked_at = now() where id = p_invite and (owner = auth.uid() or public.mg_is_staff()) and used_at is null;
  if not found then raise exception 'Not found or already used'; end if; perform public.mg_audit('invite', p_invite, 'revoked', '{}', auth.uid()); end $$;
create or replace function public.mg_revoke_assignment(p_assignment uuid) returns void language plpgsql security definer set search_path = public as $$
declare o uuid;
begin update public.mg_assignments set status = 'revoked', revoked_at = now() where id = p_assignment and status = 'active' and (owner = auth.uid() or public.mg_is_staff()) returning owner into o;
  if o is null then raise exception 'Not found'; end if; perform public.mg_audit('assignment', p_assignment, 'revoked', '{}', o); end $$;
create or replace function public.mg_ack_driver_records(p_ids uuid[]) returns int language plpgsql security definer set search_path = public as $$
declare n int; begin update public.mg_driver_records set acked_at = now() where id = any(p_ids) and owner = auth.uid() and acked_at is null; get diagnostics n = row_count; return n; end $$;
commit;

-- ===== 09_document_registry.sql =====
-- 09 Universal Document Registry (v4.0): every paper is a document with immutable numbered versions,
-- cancellation with reason, and an append-only event trail. Files live in the private 'mg-docs' bucket.
begin;
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
  values ('mg-docs', 'mg-docs', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']) on conflict (id) do nothing;
create table if not exists public.mg_documents(
  id uuid primary key default gen_random_uuid(), owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  subject text not null check (subject in ('vehicle', 'driver')), vehicle_id uuid references public.mg_fleet_vehicles(id) on delete cascade,
  driver_user uuid references auth.users(id), local_id text check (local_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  kind text not null check (length(kind) between 2 and 60), title text check (length(title) <= 120),
  status text not null default 'active' check (status in ('active', 'cancelled')), current_version int not null default 0,
  share_with_drivers boolean not null default true, cancelled_at timestamptz, cancel_reason text check (length(cancel_reason) <= 500),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check ((subject = 'vehicle' and vehicle_id is not null) or (subject = 'driver' and driver_user is not null)), unique (owner, local_id));
create table if not exists public.mg_document_versions(
  id uuid primary key default gen_random_uuid(), document_id uuid not null references public.mg_documents(id) on delete cascade,
  version int not null, storage_path text not null check (storage_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/v[0-9]+\.(pdf|jpg|png|webp)$'),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'), mime text not null, size int not null check (size between 1 and 10485760),
  ref_no text check (length(ref_no) <= 80), issuer text check (length(issuer) <= 80), issued_on date, expires_on date,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(), unique (document_id, version));
create table if not exists public.mg_document_events(
  id bigint generated always as identity primary key, document_id uuid not null references public.mg_documents(id) on delete cascade,
  at timestamptz not null default now(), actor uuid, action text not null check (action in ('created', 'version_added', 'cancelled', 'reinstated', 'viewed', 'synced_offline', 'delivered', 'shared_on')),
  version int, detail jsonb not null default '{}');
create index if not exists mg_docev_doc on public.mg_document_events(document_id, at);

create or replace function public.mg_doc_visible(d public.mg_documents) returns boolean language sql stable security definer set search_path = public as $$
  select d.owner = auth.uid() or public.mg_is_staff() or (d.status = 'active' and d.share_with_drivers and
    ((d.subject = 'vehicle' and public.mg_is_assigned(d.vehicle_id)) or (d.subject = 'driver' and d.driver_user = auth.uid()))) $$;
alter table public.mg_documents enable row level security; alter table public.mg_document_versions enable row level security; alter table public.mg_document_events enable row level security;
revoke all on public.mg_documents, public.mg_document_versions, public.mg_document_events from public, anon, authenticated;
grant select on public.mg_documents, public.mg_document_versions, public.mg_document_events to authenticated;
grant update (share_with_drivers, title) on public.mg_documents to authenticated;
create policy doc_read on public.mg_documents for select to authenticated using (public.mg_doc_visible(mg_documents));
create policy doc_owner_edit on public.mg_documents for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
create policy docv_read on public.mg_document_versions for select to authenticated using (exists (select 1 from public.mg_documents d where d.id = document_id and public.mg_doc_visible(d)));
create policy doce_read on public.mg_document_events for select to authenticated using (exists (select 1 from public.mg_documents d where d.id = document_id and (d.owner = auth.uid() or public.mg_is_staff())));
create or replace function public.mg_docev_immutable() returns trigger language plpgsql as $$ begin raise exception 'Document history cannot be changed'; end $$;
drop trigger if exists mg_docev_immutable on public.mg_document_events;
create trigger mg_docev_immutable before update or delete on public.mg_document_events for each row execute function public.mg_docev_immutable();
drop trigger if exists mg_docv_immutable on public.mg_document_versions;
create trigger mg_docv_immutable before update on public.mg_document_versions for each row execute function public.mg_docev_immutable();

drop policy if exists mg_docs_owner on storage.objects; drop policy if exists mg_docs_read on storage.objects;
create policy mg_docs_owner on storage.objects for all to authenticated
  using (bucket_id = 'mg-docs' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'mg-docs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy mg_docs_read on storage.objects for select to authenticated using (bucket_id = 'mg-docs' and exists (
  select 1 from public.mg_documents d join public.mg_document_versions v on v.document_id = d.id
  where v.storage_path = storage.objects.name and public.mg_doc_visible(d)));

create or replace function public.mg_doc_event(p_doc uuid, p_action text, p_version int default null, p_detail jsonb default '{}') returns void
language sql security definer set search_path = public as $$
  insert into public.mg_document_events(document_id, actor, action, version, detail) values (p_doc, auth.uid(), p_action, p_version, coalesce(p_detail, '{}')) $$;
revoke execute on function public.mg_doc_event(uuid, text, int, jsonb) from public, anon, authenticated;

create or replace function public.mg_create_document(p_subject text, p_vehicle uuid, p_driver uuid, p_kind text, p_title text default null, p_local_id text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare i uuid;
begin
  if p_subject = 'vehicle' and not exists (select 1 from public.mg_fleet_vehicles where id = p_vehicle and owner = auth.uid()) then raise exception 'Not your vehicle'; end if;
  if p_subject = 'driver' and not exists (select 1 from public.mg_assignments where driver_user = p_driver and owner = auth.uid()) then raise exception 'Not one of your drivers'; end if;
  insert into public.mg_documents(owner, subject, vehicle_id, driver_user, kind, title, local_id)
    values (auth.uid(), p_subject, case when p_subject = 'vehicle' then p_vehicle end, case when p_subject = 'driver' then p_driver end, p_kind, p_title, p_local_id)
    on conflict (owner, local_id) do update set updated_at = now() returning id into i;
  perform public.mg_doc_event(i, 'created', null, jsonb_build_object('kind', p_kind));
  return i;
end $$;
create or replace function public.mg_add_document_version(p_doc uuid, p_path text, p_sha256 text, p_mime text, p_size int,
  p_ref text default null, p_issuer text default null, p_issued date default null, p_expires date default null)
returns int language plpgsql security definer set search_path = public as $$
declare d public.mg_documents; n int;
begin
  select * into d from public.mg_documents where id = p_doc for update;
  if d.id is null or d.owner <> auth.uid() then raise exception 'Not your document'; end if;
  if d.status = 'cancelled' then raise exception 'Document is cancelled — reinstate it first'; end if;
  n := d.current_version + 1;
  if p_path <> d.owner::text || '/' || d.id::text || '/v' || n || '.' || split_part(p_path, '.', 2) then raise exception 'Wrong storage path for version %', n; end if;
  -- an exact retry (same file AND same details) is idempotent; a new file or corrected details make a new version
  if exists (select 1 from public.mg_document_versions where document_id = p_doc and version = d.current_version and sha256 = p_sha256
             and ref_no is not distinct from p_ref and issuer is not distinct from p_issuer and issued_on is not distinct from p_issued and expires_on is not distinct from p_expires) then return d.current_version; end if;
  insert into public.mg_document_versions(document_id, version, storage_path, sha256, mime, size, ref_no, issuer, issued_on, expires_on)
    values (p_doc, n, p_path, p_sha256, p_mime, p_size, p_ref, p_issuer, p_issued, p_expires);
  update public.mg_documents set current_version = n, updated_at = now() where id = p_doc;
  perform public.mg_doc_event(p_doc, 'version_added', n, jsonb_build_object('sha256', p_sha256, 'expires', p_expires));
  return n;
end $$;
create or replace function public.mg_cancel_document(p_doc uuid, p_reason text) returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(btrim(p_reason), '') = '' then raise exception 'A reason is required to cancel a document'; end if;
  update public.mg_documents set status = 'cancelled', cancelled_at = now(), cancel_reason = left(p_reason, 500), updated_at = now()
    where id = p_doc and status = 'active' and (owner = auth.uid() or public.mg_is_staff());
  if not found then raise exception 'Not found or already cancelled'; end if;
  perform public.mg_doc_event(p_doc, 'cancelled', null, jsonb_build_object('reason', p_reason));
end $$;
create or replace function public.mg_reinstate_document(p_doc uuid, p_reason text) returns void language plpgsql security definer set search_path = public as $$
begin
  update public.mg_documents set status = 'active', cancelled_at = null, cancel_reason = null, updated_at = now() where id = p_doc and status = 'cancelled' and (owner = auth.uid() or public.mg_is_staff());
  if not found then raise exception 'Not found or not cancelled'; end if;
  perform public.mg_doc_event(p_doc, 'reinstated', null, jsonb_build_object('reason', p_reason));
end $$;
create or replace function public.mg_log_document(p_doc uuid, p_action text) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_action not in ('viewed', 'synced_offline', 'shared_on') then raise exception 'Not allowed'; end if;
  if not exists (select 1 from public.mg_documents d where d.id = p_doc and public.mg_doc_visible(d)) then raise exception 'Not found'; end if;
  perform public.mg_doc_event(p_doc, p_action, (select current_version from public.mg_documents where id = p_doc), '{}');
end $$;
create or replace view public.mg_document_current with (security_invoker = true) as
  select d.*, v.version, v.storage_path, v.sha256, v.mime, v.size, v.ref_no, v.issuer, v.issued_on, v.expires_on,
    case when d.status = 'cancelled' then 'cancelled' when v.expires_on is null then 'valid' when v.expires_on < current_date then 'expired'
         when v.expires_on <= current_date + 30 then 'expiring' else 'valid' end as validity
  from public.mg_documents d left join public.mg_document_versions v on v.document_id = d.id and v.version = d.current_version;
grant select on public.mg_document_current to authenticated;
commit;

-- ===== 10_sync_offline.sql =====
-- 10 Owner→driver document sync manifest (v4.0). The offline-auth edge function signs this manifest into a
-- 24–48 h authorization the driver's phone verifies offline with Robotik Fix's public key.
begin;
create or replace function public.mg_driver_manifest() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('driver', auth.uid(), 'generated_at', now(),
    'assignments', coalesce((select jsonb_agg(jsonb_build_object('assignment_id', a.id, 'vehicle_id', a.vehicle_id, 'owner', a.owner,
        'vehicle', jsonb_build_object('name', v.name, 'plate', v.plate, 'make', v.make, 'model', v.model, 'year', v.year), 'offline_hours', a.offline_hours))
      from public.mg_assignments a join public.mg_fleet_vehicles v on v.id = a.vehicle_id where a.driver_user = auth.uid() and a.status = 'active'), '[]'),
    'documents', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'title', c.title, 'subject', c.subject, 'vehicle_id', c.vehicle_id,
        'version', c.version, 'path', c.storage_path, 'sha256', c.sha256, 'mime', c.mime, 'ref_no', c.ref_no, 'issuer', c.issuer, 'expires_on', c.expires_on, 'validity', c.validity))
      from public.mg_document_current c where c.status = 'active' and c.version is not null and c.share_with_drivers and
        ((c.subject = 'vehicle' and public.mg_is_assigned(c.vehicle_id)) or (c.subject = 'driver' and c.driver_user = auth.uid()))), '[]')) $$;
revoke execute on function public.mg_driver_manifest() from public, anon;
grant execute on function public.mg_driver_manifest() to authenticated;
commit;

-- ===== 11_notifications.sql =====
-- 11 WhatsApp Business notifications (v4.0): outbox processed by the wa-send function (Meta WhatsApp Cloud API),
-- delivery/read statuses and inbound button replies written by wa-webhook. Only users who opted in are messaged.
begin;
create table if not exists public.mg_notification_outbox(
  id uuid primary key default gen_random_uuid(), recipient_user uuid references auth.users(id) on delete set null,
  to_phone text check (to_phone ~ '^234[0-9]{10}$'), template text not null check (template ~ '^mg_[a-z_]{2,40}$'), lang text not null default 'en',
  params jsonb not null default '[]' check (jsonb_typeof(params) = 'array'), buttons jsonb not null default '[]' check (jsonb_typeof(buttons) = 'array'),
  dedupe_key text unique, status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'delivered', 'read', 'failed', 'skipped')),
  attempts int not null default 0, next_attempt_at timestamptz not null default now(), wa_message_id text unique, error text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists mg_outbox_due on public.mg_notification_outbox(status, next_attempt_at);
create table if not exists public.mg_wa_inbound(
  id uuid primary key default gen_random_uuid(), wa_message_id text unique not null, from_phone text not null, type text not null,
  body text, button_payload text, received_at timestamptz not null default now(), processed_at timestamptz, result text);
alter table public.mg_notification_outbox enable row level security; alter table public.mg_wa_inbound enable row level security;
revoke all on public.mg_notification_outbox, public.mg_wa_inbound from public, anon, authenticated;
grant select on public.mg_notification_outbox to authenticated; grant select on public.mg_wa_inbound to authenticated;
create policy nob_read on public.mg_notification_outbox for select to authenticated using (recipient_user = auth.uid() or public.mg_is_staff());
create policy wai_read on public.mg_wa_inbound for select to authenticated using (public.mg_is_staff());

create or replace function public.mg_notify(p_user uuid, p_template text, p_params jsonb, p_dedupe text default null, p_buttons jsonb default '[]', p_phone text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare pr public.mg_profiles; i uuid; ph text; st text := 'queued';
begin
  if p_user is not null then select * into pr from public.mg_profiles where user_id = p_user; end if;
  ph := coalesce(p_phone, pr.phone);
  if ph is null then st := 'skipped'; elsif p_phone is null and not coalesce(pr.whatsapp_opt_in, false) then st := 'skipped'; end if;
  insert into public.mg_notification_outbox(recipient_user, to_phone, template, params, buttons, dedupe_key, status, error)
    values (p_user, ph, p_template, coalesce(p_params, '[]'), coalesce(p_buttons, '[]'), p_dedupe, st, case when st = 'skipped' then 'No WhatsApp consent or number' end)
    on conflict (dedupe_key) do nothing returning id into i;
  return i;
end $$;
revoke execute on function public.mg_notify(uuid, text, jsonb, text, jsonb, text) from public, anon, authenticated;

-- worker helpers (service role only)
create or replace function public.mg_outbox_claim(p_limit int default 20) returns setof public.mg_notification_outbox language plpgsql security definer set search_path = public as $$
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  return query update public.mg_notification_outbox o set status = 'sending', attempts = attempts + 1, updated_at = now()
    where o.id in (select id from public.mg_notification_outbox where status = 'queued' and next_attempt_at <= now() order by created_at limit p_limit for update skip locked) returning o.*;
end $$;
create or replace function public.mg_outbox_result(p_id uuid, p_ok boolean, p_wamid text, p_error text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  update public.mg_notification_outbox set status = case when p_ok then 'sent' when attempts >= 5 then 'failed' else 'queued' end,
    wa_message_id = coalesce(p_wamid, wa_message_id), error = p_error, next_attempt_at = now() + make_interval(mins => power(2, attempts)::int), updated_at = now() where id = p_id;
end $$;
create or replace function public.mg_wa_status(p_wamid text, p_status text, p_error text default null) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  update public.mg_notification_outbox set status = case
      when p_status = 'failed' then 'failed'
      when p_status = 'read' then 'read'
      when p_status = 'delivered' and status <> 'read' then 'delivered'
      when p_status = 'sent' and status not in ('delivered', 'read') then 'sent' else status end,
    error = coalesce(p_error, error), updated_at = now() where wa_message_id = p_wamid;
end $$;
revoke execute on function public.mg_outbox_claim(int), public.mg_outbox_result(uuid, boolean, text, text), public.mg_wa_status(text, text, text) from public, anon, authenticated;
grant execute on function public.mg_outbox_claim(int), public.mg_outbox_result(uuid, boolean, text, text), public.mg_wa_status(text, text, text) to service_role;

-- automatic notifications already possible with tables from 05 and 08
create or replace function public.mg_notify_renewal() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    perform public.mg_notify(new.owner, 'mg_renewal_status', jsonb_build_array(coalesce(new.vehicle->>'plate', new.vehicle->>'name', ''), new.status), 'renewal:' || new.id || ':' || new.status);
  end if; return new;
end $$;
drop trigger if exists mg_notify_renewal on public.rc_requests;
create trigger mg_notify_renewal after update of status on public.rc_requests for each row execute function public.mg_notify_renewal();
create or replace function public.mg_notify_driver_record() returns trigger language plpgsql security definer set search_path = public as $$
declare v public.mg_fleet_vehicles;
begin
  select * into v from public.mg_fleet_vehicles where id = new.vehicle_id;
  if new.kind = 'incidents' then
    perform public.mg_notify(new.owner, 'mg_driver_incident', jsonb_build_array(coalesce(v.plate, v.name), coalesce(new.payload->>'type', 'Incident'), coalesce(new.payload->>'location', '')), 'incident:' || new.id);
  elsif new.kind = 'checks' and jsonb_path_exists(new.payload, '$.items.* ? (@.s != "ok")') then
    perform public.mg_notify(new.owner, 'mg_check_issues', jsonb_build_array(coalesce(v.plate, v.name)), 'check:' || new.id);
  end if; return new;
end $$;
drop trigger if exists mg_notify_driver_record on public.mg_driver_records;
create trigger mg_notify_driver_record after insert on public.mg_driver_records for each row execute function public.mg_notify_driver_record();

-- daily expiry reminders (called by notify-cron): 30, 7 and 0 days before, once per version
create or replace function public.mg_queue_expiry_reminders() returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; d int;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  for r in select c.*, fv.plate, fv.name vname from public.mg_document_current c left join public.mg_fleet_vehicles fv on fv.id = c.vehicle_id
           where c.status = 'active' and c.expires_on is not null and c.expires_on - current_date in (30, 7, 0) loop
    d := r.expires_on - current_date;
    if public.mg_notify(r.owner, 'mg_doc_expiry', jsonb_build_array(r.kind, coalesce(r.plate, r.vname, ''), to_char(r.expires_on, 'DD Mon YYYY'), d::text),
         'expiry:' || r.id || ':' || r.version || ':' || d) is not null then n := n + 1; end if;
  end loop; return n;
end $$;
revoke execute on function public.mg_queue_expiry_reminders() from public, anon, authenticated;
grant execute on function public.mg_queue_expiry_reminders() to service_role;
-- inbound "STOP" on WhatsApp withdraws consent (wa-webhook, service role)
create or replace function public.mg_wa_optout(p_phone text, p_wamid text) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  insert into public.mg_wa_inbound(wa_message_id, from_phone, type, result) values (p_wamid, p_phone, 'text', 'opt-out') on conflict (wa_message_id) do nothing;
  update public.mg_profiles set whatsapp_opt_in = false where phone = p_phone and whatsapp_opt_in; get diagnostics n = row_count;
  update public.mg_notification_outbox set status = 'skipped', error = 'Opted out' where to_phone = p_phone and status = 'queued';
  return n;
end $$;
revoke execute on function public.mg_wa_optout(text, text) from public, anon, authenticated;
grant execute on function public.mg_wa_optout(text, text) to service_role;
commit;

-- ===== 12_delivery.sql =====
-- 12 Physical document delivery (v4.0): dispatch, rider tracking, one-time code + photo proof of delivery.
-- The rider never sees the code: it goes to the recipient on WhatsApp and only its hash is stored.
begin;
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
  values ('mg-pod', 'mg-pod', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']) on conflict (id) do nothing;
create table if not exists public.mg_riders(user_id uuid primary key references auth.users(id) on delete cascade, name text not null, phone text check (phone ~ '^234[0-9]{10}$'), active boolean not null default true);
create table if not exists public.mg_deliveries(
  id uuid primary key default gen_random_uuid(), owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source_type text not null check (source_type in ('renewal', 'document', 'parts', 'other')), source_id uuid,
  description text not null check (length(description) between 2 and 300), recipient_name text not null check (length(recipient_name) <= 80),
  recipient_phone text not null check (recipient_phone ~ '^234[0-9]{10}$'), address text not null check (length(address) between 5 and 300), area text check (length(area) <= 60),
  status text not null default 'Pending' check (status in ('Pending', 'Assigned', 'Picked up', 'In transit', 'Delivered', 'Failed', 'Returned', 'Cancelled')),
  rider_id uuid references public.mg_riders(user_id), otp_hash text, otp_expires timestamptz, otp_attempts int not null default 0,
  pod_name text check (length(pod_name) <= 80), pod_photo_path text, pod_signature_path text, pod_lat numeric(9,6), pod_lng numeric(9,6),
  delivered_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.mg_delivery_events(
  id bigint generated always as identity primary key, delivery_id uuid not null references public.mg_deliveries(id) on delete cascade,
  at timestamptz not null default now(), actor uuid, status text not null, note text check (length(note) <= 300), lat numeric(9,6), lng numeric(9,6));
alter table public.mg_riders enable row level security; alter table public.mg_deliveries enable row level security; alter table public.mg_delivery_events enable row level security;
revoke all on public.mg_riders, public.mg_deliveries, public.mg_delivery_events from public, anon, authenticated;
grant select on public.mg_riders, public.mg_deliveries, public.mg_delivery_events to authenticated;
create policy rider_read on public.mg_riders for select to authenticated using (user_id = auth.uid() or public.mg_is_staff());
create policy del_read on public.mg_deliveries for select to authenticated using (owner = auth.uid() or rider_id = auth.uid() or public.mg_is_staff());
create policy dev_read on public.mg_delivery_events for select to authenticated using (exists (select 1 from public.mg_deliveries d where d.id = delivery_id));
create or replace function public.mg_dev_immutable() returns trigger language plpgsql as $$ begin raise exception 'Delivery history cannot be changed'; end $$;
drop trigger if exists mg_dev_immutable on public.mg_delivery_events;
create trigger mg_dev_immutable before update or delete on public.mg_delivery_events for each row execute function public.mg_dev_immutable();
drop policy if exists mg_pod_rw on storage.objects; drop policy if exists mg_pod_read on storage.objects;
create policy mg_pod_rw on storage.objects for insert to authenticated with check (bucket_id = 'mg-pod' and exists (
  select 1 from public.mg_deliveries d where d.id::text = (storage.foldername(name))[1] and d.rider_id = auth.uid() and d.status = 'In transit'));
create policy mg_pod_read on storage.objects for select to authenticated using (bucket_id = 'mg-pod' and exists (
  select 1 from public.mg_deliveries d where d.id::text = (storage.foldername(name))[1] and (d.owner = auth.uid() or d.rider_id = auth.uid() or public.mg_is_staff())));

create or replace function public.mg_delivery_log(p_id uuid, p_status text, p_note text, p_lat numeric, p_lng numeric) returns void language plpgsql security definer set search_path = public as $$
declare d public.mg_deliveries;
begin
  insert into public.mg_delivery_events(delivery_id, actor, status, note, lat, lng) values (p_id, auth.uid(), p_status, p_note, p_lat, p_lng);
  select * into d from public.mg_deliveries where id = p_id;
  perform public.mg_notify(d.owner, 'mg_delivery_update', jsonb_build_array(d.description, p_status), 'delivery:' || p_id || ':' || p_status || ':' || (select count(*) from public.mg_delivery_events where delivery_id = p_id));
end $$;
revoke execute on function public.mg_delivery_log(uuid, text, text, numeric, numeric) from public, anon, authenticated;

create or replace function public.mg_request_delivery(p_source_type text, p_source uuid, p_description text, p_name text, p_phone text, p_address text, p_area text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare i uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_source_type = 'renewal' and not exists (select 1 from public.rc_requests where id = p_source and owner = auth.uid()) then raise exception 'Not your renewal'; end if;
  if p_source_type = 'document' and not exists (select 1 from public.mg_documents where id = p_source and owner = auth.uid()) then raise exception 'Not your document'; end if;
  insert into public.mg_deliveries(owner, source_type, source_id, description, recipient_name, recipient_phone, address, area)
    values (auth.uid(), p_source_type, p_source, p_description, p_name, p_phone, p_address, p_area) returning id into i;
  perform public.mg_delivery_log(i, 'Pending', 'Requested', null, null);
  return i;
end $$;
create or replace function public.mg_dispatch(p_delivery uuid, p_action text, p_rider uuid default null, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare d public.mg_deliveries; nx text;
begin
  if not public.mg_is_staff() then raise exception 'Staff only'; end if;
  select * into d from public.mg_deliveries where id = p_delivery for update; if d.id is null then raise exception 'Not found'; end if;
  nx := case
    when p_action = 'assign' and d.status in ('Pending', 'Failed') then 'Assigned'
    when p_action = 'unassign' and d.status = 'Assigned' then 'Pending'
    when p_action = 'return' and d.status = 'Failed' then 'Returned'
    when p_action = 'cancel' and d.status in ('Pending', 'Assigned') then 'Cancelled' end;
  if nx is null then raise exception 'Cannot % a delivery that is %', p_action, d.status; end if;
  if nx = 'Assigned' and not exists (select 1 from public.mg_riders where user_id = p_rider and active) then raise exception 'Choose an active rider'; end if;
  update public.mg_deliveries set status = nx, rider_id = case when nx = 'Assigned' then p_rider when nx = 'Pending' then null else rider_id end, otp_hash = null, otp_attempts = 0, updated_at = now() where id = p_delivery;
  perform public.mg_delivery_log(p_delivery, nx, p_note, null, null);
end $$;
create or replace function public.mg_rider_update(p_delivery uuid, p_status text, p_note text default null, p_lat numeric default null, p_lng numeric default null) returns void language plpgsql security definer set search_path = public, extensions as $$
declare d public.mg_deliveries; code text;
begin
  select * into d from public.mg_deliveries where id = p_delivery for update;
  if d.id is null or d.rider_id is distinct from auth.uid() then raise exception 'Not your delivery'; end if;
  if not ((d.status, p_status) in (('Assigned', 'Picked up'), ('Picked up', 'In transit'), ('In transit', 'Failed'))) then raise exception 'Cannot go from % to %', d.status, p_status; end if;
  if p_status = 'Failed' and coalesce(btrim(p_note), '') = '' then raise exception 'Say why the delivery failed'; end if;
  update public.mg_deliveries set status = p_status, updated_at = now() where id = p_delivery;
  if p_status = 'In transit' then
    code := lpad(((('x' || encode(gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
    update public.mg_deliveries set otp_hash = encode(digest(p_delivery::text || ':' || code, 'sha256'), 'hex'), otp_expires = now() + interval '12 hours', otp_attempts = 0 where id = p_delivery;
    perform public.mg_notify(null, 'mg_delivery_otp', jsonb_build_array(code), 'otp:' || p_delivery || ':' || extract(epoch from now())::bigint, '[]', d.recipient_phone);
  end if;
  perform public.mg_delivery_log(p_delivery, p_status, p_note, p_lat, p_lng);
end $$;
create or replace function public.mg_confirm_delivery(p_delivery uuid, p_code text, p_pod_name text, p_photo_path text, p_signature_path text default null, p_lat numeric default null, p_lng numeric default null)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare d public.mg_deliveries;
begin
  select * into d from public.mg_deliveries where id = p_delivery for update;
  if d.id is null or d.rider_id is distinct from auth.uid() then raise exception 'Not your delivery'; end if;
  if d.status <> 'In transit' then raise exception 'Delivery is not in transit'; end if;
  if d.otp_attempts >= 5 then raise exception 'Too many wrong codes — call dispatch'; end if;
  if d.otp_expires < now() then raise exception 'Code expired — mark failed and reattempt'; end if;
  if coalesce(p_photo_path, '') not like p_delivery::text || '/%' then raise exception 'Proof photo required'; end if;
  if coalesce(btrim(p_pod_name), '') = '' then raise exception 'Name of the person who received it is required'; end if;
  if encode(digest(p_delivery::text || ':' || coalesce(p_code, ''), 'sha256'), 'hex') <> d.otp_hash then
    update public.mg_deliveries set otp_attempts = otp_attempts + 1 where id = p_delivery; return false; end if;
  update public.mg_deliveries set status = 'Delivered', delivered_at = now(), pod_name = left(p_pod_name, 80), pod_photo_path = p_photo_path, pod_signature_path = p_signature_path,
    pod_lat = p_lat, pod_lng = p_lng, otp_hash = null, updated_at = now() where id = p_delivery;
  perform public.mg_delivery_log(p_delivery, 'Delivered', 'Received by ' || left(p_pod_name, 80), p_lat, p_lng);
  if d.source_type = 'document' then perform public.mg_doc_event(d.source_id, 'delivered', null, jsonb_build_object('delivery', p_delivery)); end if;
  return true;
end $$;
commit;

-- ===== 13_providers_portal.sql =====
-- 13 Public automotive portal, provider onboarding and verification (v4.0).
begin;
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
  values ('mg-provider', 'mg-provider', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']) on conflict (id) do nothing;
create table if not exists public.mg_providers(
  id uuid primary key default gen_random_uuid(), applicant uuid not null default auth.uid() references auth.users(id),
  name text not null check (length(name) between 2 and 100),
  category text not null check (category in ('Mechanic workshop', 'Tyre & wheel', 'Vulcanizer', 'Panel beater & paint', 'Auto electrician', 'AC specialist', 'Towing', 'Parts dealer', 'Car wash', 'Vehicle papers agent', 'Insurance agent', 'Driving school')),
  area text not null check (length(area) <= 60), address text not null check (length(address) <= 200), phone text not null check (phone ~ '^234[0-9]{10}$'),
  whatsapp text check (whatsapp ~ '^234[0-9]{10}$'), email text check (length(email) <= 120), services text check (length(services) <= 1000),
  cac_number text check (length(cac_number) <= 30), status text not null default 'pending' check (status in ('pending', 'verified', 'suspended', 'rejected')),
  status_reason text check (length(status_reason) <= 500), verified_at timestamptz, verified_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.mg_provider_members(provider_id uuid references public.mg_providers(id) on delete cascade, user_id uuid references auth.users(id) on delete cascade,
  role text not null default 'staff' check (role in ('owner', 'staff')), primary key (provider_id, user_id));
create table if not exists public.mg_provider_docs(id uuid primary key default gen_random_uuid(), provider_id uuid not null references public.mg_providers(id) on delete cascade,
  kind text not null check (kind in ('CAC certificate', 'Owner ID', 'Shop photo', 'Trade licence', 'Other')), storage_path text not null, created_at timestamptz not null default now());
create or replace function public.mg_is_provider_member(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.mg_provider_members where provider_id = p and user_id = auth.uid()) $$;
alter table public.mg_providers enable row level security; alter table public.mg_provider_members enable row level security; alter table public.mg_provider_docs enable row level security;
revoke all on public.mg_providers, public.mg_provider_members, public.mg_provider_docs from public, anon, authenticated;
grant select on public.mg_providers, public.mg_provider_members, public.mg_provider_docs to authenticated;
grant insert on public.mg_provider_docs to authenticated;
grant update (area, address, phone, whatsapp, email, services) on public.mg_providers to authenticated;
create policy prov_read on public.mg_providers for select to authenticated using (status = 'verified' or applicant = auth.uid() or public.mg_is_provider_member(id) or public.mg_is_staff());
create policy prov_edit on public.mg_providers for update to authenticated using (public.mg_is_provider_member(id)) with check (public.mg_is_provider_member(id));
create policy pm_read on public.mg_provider_members for select to authenticated using (user_id = auth.uid() or public.mg_is_staff());
create policy pd_read on public.mg_provider_docs for select to authenticated using (public.mg_is_provider_member(provider_id) or public.mg_is_staff());
create policy pd_ins on public.mg_provider_docs for insert to authenticated with check (public.mg_is_provider_member(provider_id) and storage_path like provider_id::text || '/%');
drop policy if exists mg_prov_files on storage.objects; drop policy if exists mg_prov_files_read on storage.objects;
create policy mg_prov_files on storage.objects for insert to authenticated with check (bucket_id = 'mg-provider' and public.mg_is_provider_member(((storage.foldername(name))[1])::uuid));
create policy mg_prov_files_read on storage.objects for select to authenticated using (bucket_id = 'mg-provider' and (public.mg_is_provider_member(((storage.foldername(name))[1])::uuid) or public.mg_is_staff()));
-- public portal: verified providers only, no private fields; readable without signing in
create or replace view public.mg_public_providers as
  select id, name, category, area, address, phone, whatsapp, services, verified_at from public.mg_providers where status = 'verified';
grant select on public.mg_public_providers to anon, authenticated;

create or replace function public.mg_apply_provider(p_name text, p_category text, p_area text, p_address text, p_phone text, p_whatsapp text default null, p_email text default null, p_services text default null, p_cac text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare i uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if (select count(*) from public.mg_providers where applicant = auth.uid() and status in ('pending', 'verified')) >= 3 then raise exception 'Too many applications'; end if;
  insert into public.mg_providers(applicant, name, category, area, address, phone, whatsapp, email, services, cac_number) values (auth.uid(), p_name, p_category, p_area, p_address, p_phone, p_whatsapp, p_email, p_services, p_cac) returning id into i;
  insert into public.mg_provider_members(provider_id, user_id, role) values (i, auth.uid(), 'owner');
  perform public.mg_audit('provider', i, 'applied', jsonb_build_object('name', p_name, 'category', p_category));
  return i;
end $$;
create or replace function public.mg_set_provider_status(p_provider uuid, p_status text, p_reason text default null) returns void language plpgsql security definer set search_path = public as $$
declare pr public.mg_providers;
begin
  if not public.mg_is_staff() then raise exception 'Staff only'; end if;
  if p_status not in ('verified', 'suspended', 'rejected', 'pending') then raise exception 'Invalid status'; end if;
  if p_status in ('suspended', 'rejected') and coalesce(btrim(p_reason), '') = '' then raise exception 'Give a reason'; end if;
  if p_status = 'verified' and not exists (select 1 from public.mg_provider_docs where provider_id = p_provider and kind in ('CAC certificate', 'Owner ID')) then raise exception 'Verification needs a CAC certificate or owner ID on file'; end if;
  update public.mg_providers set status = p_status, status_reason = p_reason, verified_at = case when p_status = 'verified' then now() else verified_at end, verified_by = case when p_status = 'verified' then auth.uid() else verified_by end, updated_at = now()
    where id = p_provider returning * into pr;
  if pr.id is null then raise exception 'Not found'; end if;
  perform public.mg_audit('provider', p_provider, 'status:' || p_status, jsonb_build_object('reason', p_reason));
  perform public.mg_notify(pr.applicant, 'mg_provider_status', jsonb_build_array(pr.name, p_status, coalesce(p_reason, '')), 'provider:' || p_provider || ':' || p_status || ':' || extract(epoch from now())::bigint);
end $$;
create or replace function public.mg_add_provider_member(p_provider uuid, p_user uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.mg_is_staff() or exists (select 1 from public.mg_provider_members where provider_id = p_provider and user_id = auth.uid() and role = 'owner')) then raise exception 'Not allowed'; end if;
  insert into public.mg_provider_members(provider_id, user_id, role) values (p_provider, p_user, 'staff') on conflict do nothing;
end $$;
commit;

-- ===== 14_commerce.sql =====
-- 14 Commerce (v4.0): service catalogue, bookings, quotations, Paystack payments, refunds, reconciliation.
-- Money moves only on server events: payments are created by the pay-init function and confirmed by the
-- verified Paystack webhook; customers and staff cannot mark anything Paid by hand.
begin;
create table if not exists public.mg_services_catalog(
  id uuid primary key default gen_random_uuid(), provider_id uuid not null references public.mg_providers(id) on delete cascade,
  name text not null check (length(name) between 2 and 100), price numeric(14,2) check (price >= 0), duration_min int check (duration_min between 5 and 1440), active boolean not null default true);
create table if not exists public.mg_bookings(
  id uuid primary key default gen_random_uuid(), owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  provider_id uuid not null references public.mg_providers(id), service_id uuid references public.mg_services_catalog(id),
  vehicle jsonb not null default '{}', slot_at timestamptz not null, notes text check (length(notes) <= 1000),
  status text not null default 'Requested' check (status in ('Requested', 'Confirmed', 'In progress', 'Completed', 'Cancelled', 'No-show')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.mg_quotations(
  id uuid primary key default gen_random_uuid(), provider_id uuid not null references public.mg_providers(id), owner uuid not null references auth.users(id),
  booking_id uuid references public.mg_bookings(id), renewal_id uuid references public.rc_requests(id),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 50),
  vat_rate numeric(5,2) not null default 7.5 check (vat_rate between 0 and 30), subtotal numeric(14,2), vat numeric(14,2), total numeric(14,2),
  status text not null default 'Draft' check (status in ('Draft', 'Sent', 'Accepted', 'Declined', 'Expired', 'Paid')),
  valid_until date not null default (current_date + 7), created_by uuid not null default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.mg_payments(
  id uuid primary key default gen_random_uuid(), owner uuid not null references auth.users(id), quotation_id uuid references public.mg_quotations(id), renewal_id uuid references public.rc_requests(id),
  amount_kobo bigint not null check (amount_kobo > 0), currency text not null default 'NGN', gateway text not null default 'paystack' check (gateway in ('paystack', 'cash', 'transfer')),
  reference text not null unique, status text not null default 'initialized' check (status in ('initialized', 'success', 'failed', 'abandoned', 'refunded', 'partially_refunded')),
  paid_at timestamptz, channel text, verified_at timestamptz, recorded_by uuid, raw jsonb, created_at timestamptz not null default now(),
  check ((quotation_id is null) <> (renewal_id is null)));
create table if not exists public.mg_refunds(
  id uuid primary key default gen_random_uuid(), payment_id uuid not null references public.mg_payments(id), amount_kobo bigint not null check (amount_kobo > 0),
  reason text not null check (length(reason) between 3 and 300), status text not null default 'pending' check (status in ('pending', 'processing', 'processed', 'failed')),
  gateway_ref text, requested_by uuid not null default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.mg_ledger(id bigint generated always as identity primary key, at timestamptz not null default now(), payment_id uuid references public.mg_payments(id), refund_id uuid references public.mg_refunds(id),
  entry text not null check (entry in ('charge', 'fee', 'refund', 'settlement')), amount_kobo bigint not null, note text);
create table if not exists public.mg_settlements(id uuid primary key default gen_random_uuid(), gateway_id text unique not null, settled_at timestamptz, total_kobo bigint, fees_kobo bigint, raw jsonb, imported_at timestamptz not null default now());
create table if not exists public.mg_settlement_items(settlement_id uuid references public.mg_settlements(id) on delete cascade, reference text not null, amount_kobo bigint not null, fees_kobo bigint, primary key (settlement_id, reference));

alter table public.mg_services_catalog enable row level security; alter table public.mg_bookings enable row level security; alter table public.mg_quotations enable row level security;
alter table public.mg_payments enable row level security; alter table public.mg_refunds enable row level security; alter table public.mg_ledger enable row level security;
alter table public.mg_settlements enable row level security; alter table public.mg_settlement_items enable row level security;
revoke all on public.mg_services_catalog, public.mg_bookings, public.mg_quotations, public.mg_payments, public.mg_refunds, public.mg_ledger, public.mg_settlements, public.mg_settlement_items from public, anon, authenticated;
grant select on public.mg_services_catalog to anon, authenticated;
grant insert, update on public.mg_services_catalog to authenticated;
grant select, insert on public.mg_bookings to authenticated;
grant select, insert on public.mg_quotations to authenticated;
grant update (items, vat_rate, valid_until) on public.mg_quotations to authenticated;
grant select on public.mg_payments, public.mg_refunds to authenticated;
grant select on public.mg_ledger, public.mg_settlements, public.mg_settlement_items to authenticated;
create policy cat_read on public.mg_services_catalog for select to anon, authenticated using (active and provider_id in (select id from public.mg_public_providers));
create policy cat_read_member on public.mg_services_catalog for select to authenticated using (public.mg_is_provider_member(provider_id));
create policy cat_write on public.mg_services_catalog for insert to authenticated with check (public.mg_is_provider_member(provider_id));
create policy cat_upd on public.mg_services_catalog for update to authenticated using (public.mg_is_provider_member(provider_id)) with check (public.mg_is_provider_member(provider_id));
create policy bk_read on public.mg_bookings for select to authenticated using (owner = auth.uid() or public.mg_is_provider_member(provider_id) or public.mg_is_staff());
create policy bk_new on public.mg_bookings for insert to authenticated with check (owner = auth.uid() and status = 'Requested' and slot_at > now() and exists (select 1 from public.mg_providers p where p.id = provider_id and p.status = 'verified'));
create policy q_read on public.mg_quotations for select to authenticated using ((owner = auth.uid() and status <> 'Draft') or public.mg_is_provider_member(provider_id) or public.mg_is_staff());
create policy q_new on public.mg_quotations for insert to authenticated with check (public.mg_is_provider_member(provider_id) and status = 'Draft' and created_by = auth.uid());
create policy q_edit on public.mg_quotations for update to authenticated using (public.mg_is_provider_member(provider_id) and status = 'Draft') with check (status = 'Draft');
create policy pay_read on public.mg_payments for select to authenticated using (owner = auth.uid() or public.mg_is_staff());
create policy ref_read on public.mg_refunds for select to authenticated using (public.mg_is_staff() or exists (select 1 from public.mg_payments p where p.id = payment_id and p.owner = auth.uid()));
create policy led_read on public.mg_ledger for select to authenticated using (public.mg_is_staff());
create policy set_read on public.mg_settlements for select to authenticated using (public.mg_is_staff());
create policy seti_read on public.mg_settlement_items for select to authenticated using (public.mg_is_staff());

-- quotation totals are always computed by the server
create or replace function public.mg_quote_totals() returns trigger language plpgsql as $$
declare st numeric := 0; it jsonb;
begin
  for it in select * from jsonb_array_elements(new.items) loop
    if coalesce((it->>'qty')::numeric, 0) <= 0 or coalesce((it->>'unit')::numeric, -1) < 0 or length(coalesce(it->>'desc', '')) not between 1 and 200 then raise exception 'Each line needs a description, quantity > 0 and price >= 0'; end if;
    st := st + round((it->>'qty')::numeric * (it->>'unit')::numeric, 2);
  end loop;
  new.subtotal := st; new.vat := round(st * new.vat_rate / 100, 2); new.total := new.subtotal + new.vat; new.updated_at := now(); return new;
end $$;
drop trigger if exists mg_quote_totals on public.mg_quotations;
create trigger mg_quote_totals before insert or update of items, vat_rate on public.mg_quotations for each row execute function public.mg_quote_totals();

-- a quotation must answer the customer's own booking with that provider (no unsolicited quotes to strangers)
create or replace function public.mg_quote_target() returns trigger language plpgsql security definer set search_path = public as $$
declare b public.mg_bookings;
begin
  if new.booking_id is null then raise exception 'A quotation must be for a booking'; end if;
  select * into b from public.mg_bookings where id = new.booking_id;
  if b.id is null or b.owner <> new.owner or b.provider_id <> new.provider_id then raise exception 'Quotation does not match the booking'; end if;
  if b.status in ('Cancelled', 'No-show') then raise exception 'Booking is closed'; end if;
  return new;
end $$;
drop trigger if exists mg_quote_target on public.mg_quotations;
create trigger mg_quote_target before insert on public.mg_quotations for each row execute function public.mg_quote_target();

-- booking lifecycle
create or replace function public.mg_booking_set(p_booking uuid, p_status text) returns void language plpgsql security definer set search_path = public as $$
declare b public.mg_bookings; prov boolean; ok boolean;
begin
  select * into b from public.mg_bookings where id = p_booking for update; if b.id is null then raise exception 'Not found'; end if;
  prov := public.mg_is_provider_member(b.provider_id) or public.mg_is_staff();
  ok := (b.owner = auth.uid() and p_status = 'Cancelled' and b.status in ('Requested', 'Confirmed'))
     or (prov and (b.status, p_status) in (('Requested', 'Confirmed'), ('Requested', 'Cancelled'), ('Confirmed', 'In progress'), ('Confirmed', 'Cancelled'), ('Confirmed', 'No-show'), ('In progress', 'Completed')));
  if not ok then raise exception 'Cannot change booking from % to %', b.status, p_status; end if;
  update public.mg_bookings set status = p_status, updated_at = now() where id = p_booking;
  perform public.mg_audit('booking', p_booking, 'status:' || p_status, '{}', b.owner);
  perform public.mg_notify(b.owner, 'mg_booking_update', jsonb_build_array((select name from public.mg_providers where id = b.provider_id), to_char(b.slot_at at time zone 'Africa/Lagos', 'DD Mon HH24:MI'), p_status), 'booking:' || p_booking || ':' || p_status);
end $$;

-- quotation lifecycle
create or replace function public.mg_quote_send(p_quote uuid) returns void language plpgsql security definer set search_path = public as $$
declare q public.mg_quotations;
begin
  select * into q from public.mg_quotations where id = p_quote for update;
  if q.id is null or not (public.mg_is_provider_member(q.provider_id) or public.mg_is_staff()) then raise exception 'Not allowed'; end if;
  if q.status <> 'Draft' then raise exception 'Only drafts can be sent'; end if;
  update public.mg_quotations set status = 'Sent', updated_at = now() where id = p_quote;
  perform public.mg_audit('quotation', p_quote, 'sent', jsonb_build_object('total', q.total), q.owner);
  perform public.mg_notify(q.owner, 'mg_quote_ready', jsonb_build_array((select name from public.mg_providers where id = q.provider_id), to_char(q.total, 'FM999,999,990.00'), to_char(q.valid_until, 'DD Mon YYYY')),
    'quote:' || p_quote, jsonb_build_array(jsonb_build_object('payload', 'QUOTE_ACCEPT:' || p_quote), jsonb_build_object('payload', 'QUOTE_DECLINE:' || p_quote)));
end $$;
create or replace function public.mg_quote_respond_as(p_user uuid, p_quote uuid, p_accept boolean) returns text language plpgsql security definer set search_path = public as $$
declare q public.mg_quotations;
begin
  select * into q from public.mg_quotations where id = p_quote for update;
  if q.id is null or q.owner <> p_user then raise exception 'Not your quotation'; end if;
  if q.status <> 'Sent' then return 'This quotation is already ' || lower(q.status) || '.'; end if;
  if q.valid_until < current_date then update public.mg_quotations set status = 'Expired' where id = p_quote; return 'This quotation has expired.'; end if;
  update public.mg_quotations set status = case when p_accept then 'Accepted' else 'Declined' end, updated_at = now() where id = p_quote;
  perform public.mg_audit('quotation', p_quote, case when p_accept then 'accepted' else 'declined' end, '{}', q.owner);
  return case when p_accept then 'Quotation accepted. You can now pay in MyGarage.' else 'Quotation declined.' end;
end $$;
revoke execute on function public.mg_quote_respond_as(uuid, uuid, boolean) from public, anon, authenticated;
create or replace function public.mg_quote_respond(p_quote uuid, p_accept boolean) returns text language sql security definer set search_path = public as $$ select public.mg_quote_respond_as(auth.uid(), p_quote, p_accept) $$;
-- WhatsApp quick-reply buttons (wa-webhook, service role): the sender's number must match the owner's opted-in number
create or replace function public.mg_wa_button(p_from text, p_payload text, p_wamid text) returns text language plpgsql security definer set search_path = public as $$
declare u uuid; m text[]; res text;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  insert into public.mg_wa_inbound(wa_message_id, from_phone, type, button_payload) values (p_wamid, p_from, 'button', p_payload) on conflict (wa_message_id) do nothing;
  if not found then return 'duplicate'; end if;
  select user_id into u from public.mg_profiles where phone = p_from and whatsapp_opt_in;
  m := regexp_match(coalesce(p_payload, ''), '^QUOTE_(ACCEPT|DECLINE):([0-9a-f-]{36})$');
  if u is null then res := 'unknown sender'; elsif m is null then res := 'unknown button';
  else begin res := public.mg_quote_respond_as(u, m[2]::uuid, m[1] = 'ACCEPT'); exception when others then res := 'error: ' || sqlerrm; end; end if;
  update public.mg_wa_inbound set processed_at = now(), result = res where wa_message_id = p_wamid;
  return res;
end $$;
revoke execute on function public.mg_wa_button(text, text, text) from public, anon, authenticated;
grant execute on function public.mg_wa_button(text, text, text) to service_role;

-- payments: created by the server with the server's amount
create or replace function public.mg_payment_create(p_quote uuid default null, p_renewal uuid default null) returns table(payment_id uuid, reference text, amount_kobo bigint) language plpgsql security definer set search_path = public, extensions as $$
#variable_conflict use_column

declare amt numeric; i uuid; ref text;
begin
  if (p_quote is null) = (p_renewal is null) then raise exception 'Pay for one quotation or one renewal'; end if;
  if p_quote is not null then
    select total into amt from public.mg_quotations where id = p_quote and owner = auth.uid() and status = 'Accepted';
    if amt is null then raise exception 'Accept the quotation before paying'; end if;
  else
    select amount into amt from public.rc_requests where id = p_renewal and owner = auth.uid() and status = 'Quoted';
    if amt is null then raise exception 'This renewal has no confirmed quote to pay'; end if;
  end if;
  ref := 'MG-' || upper(encode(gen_random_bytes(8), 'hex'));
  insert into public.mg_payments(owner, quotation_id, renewal_id, amount_kobo, reference) values (auth.uid(), p_quote, p_renewal, round(amt * 100)::bigint, ref) returning id into i;
  return query select i, ref, round(amt * 100)::bigint;
end $$;
-- called only by paystack-webhook AFTER it verified the signature and re-fetched the transaction from Paystack
create or replace function public.mg_payment_verified(p_reference text, p_amount_kobo bigint, p_paid_at timestamptz, p_channel text, p_raw jsonb) returns text language plpgsql security definer set search_path = public as $$
declare p public.mg_payments;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  select * into p from public.mg_payments where reference = p_reference for update;
  if p.id is null then return 'unknown reference'; end if;
  if p.status = 'success' then return 'already processed'; end if;
  if p_amount_kobo <> p.amount_kobo then
    update public.mg_payments set status = 'failed', raw = p_raw, verified_at = now() where id = p.id;
    perform public.mg_audit('payment', p.id, 'amount_mismatch', jsonb_build_object('expected', p.amount_kobo, 'got', p_amount_kobo), p.owner); return 'amount mismatch'; end if;
  update public.mg_payments set status = 'success', paid_at = p_paid_at, channel = p_channel, verified_at = now(), raw = p_raw where id = p.id;
  insert into public.mg_ledger(payment_id, entry, amount_kobo, note) values (p.id, 'charge', p.amount_kobo, 'Paystack ' || p_reference);
  perform public.mg_payment_fulfil(p.id);
  return 'ok';
end $$;
create or replace function public.mg_payment_fulfil(p_payment uuid) returns void language plpgsql security definer set search_path = public as $$
declare p public.mg_payments;
begin
  select * into p from public.mg_payments where id = p_payment;
  if p.quotation_id is not null then update public.mg_quotations set status = 'Paid', updated_at = now() where id = p.quotation_id; end if;
  if p.renewal_id is not null then
    perform set_config('mg.payment_ctx', 'verified', true);
    insert into public.rc_events(request_id, actor, status, amount, payment_ref, note) values (p.renewal_id, null, 'Paid', p.amount_kobo / 100.0, p.reference, 'Verified ' || p.gateway || ' payment');
    perform set_config('mg.payment_ctx', '', true);
  end if;
  perform public.mg_audit('payment', p.id, 'success', jsonb_build_object('reference', p.reference, 'amount_kobo', p.amount_kobo), p.owner);
  perform public.mg_notify(p.owner, 'mg_payment_receipt', jsonb_build_array(to_char(p.amount_kobo / 100.0, 'FM999,999,990.00'), p.reference), 'paid:' || p.id);
end $$;
revoke execute on function public.mg_payment_verified(text, bigint, timestamptz, text, jsonb), public.mg_payment_fulfil(uuid) from public, anon, authenticated;
grant execute on function public.mg_payment_verified(text, bigint, timestamptz, text, jsonb) to service_role;
create or replace function public.mg_payment_failed(p_reference text, p_status text, p_raw jsonb) returns void language plpgsql security definer set search_path = public as $$
begin if not public.mg_is_service() then raise exception 'Service only'; end if;
  update public.mg_payments set status = case when p_status = 'abandoned' then 'abandoned' else 'failed' end, raw = p_raw, verified_at = now() where reference = p_reference and status = 'initialized'; end $$;
revoke execute on function public.mg_payment_failed(text, text, jsonb) from public, anon, authenticated; grant execute on function public.mg_payment_failed(text, text, jsonb) to service_role;
-- cash/transfer at the workshop: staff record it with a receipt number; it is logged and audited like any payment
create or replace function public.mg_record_offline_payment(p_quote uuid, p_renewal uuid, p_gateway text, p_receipt text) returns uuid language plpgsql security definer set search_path = public as $$
declare amt numeric; o uuid; i uuid;
begin
  if not public.mg_is_staff() then raise exception 'Staff only'; end if;
  if p_gateway not in ('cash', 'transfer') or coalesce(btrim(p_receipt), '') = '' then raise exception 'Cash or transfer with a receipt number'; end if;
  if p_quote is not null then select total, owner into amt, o from public.mg_quotations where id = p_quote and status = 'Accepted';
  else select amount, owner into amt, o from public.rc_requests where id = p_renewal and status = 'Quoted'; end if;
  if amt is null then raise exception 'Nothing payable'; end if;
  insert into public.mg_payments(owner, quotation_id, renewal_id, amount_kobo, gateway, reference, status, paid_at, verified_at, recorded_by, channel)
    values (o, p_quote, p_renewal, round(amt * 100)::bigint, p_gateway, upper(p_gateway) || '-' || left(p_receipt, 40), 'success', now(), now(), auth.uid(), p_gateway) returning id into i;
  insert into public.mg_ledger(payment_id, entry, amount_kobo, note) values (i, 'charge', round(amt * 100)::bigint, p_gateway || ' receipt ' || p_receipt);
  perform public.mg_payment_fulfil(i);
  return i;
end $$;
-- refunds: staff request → refund function calls Paystack → webhook confirms
create or replace function public.mg_refund_request(p_payment uuid, p_amount_kobo bigint, p_reason text) returns uuid language plpgsql security definer set search_path = public as $$
declare p public.mg_payments; done bigint; i uuid;
begin
  if not public.mg_is_staff() then raise exception 'Staff only'; end if;
  select * into p from public.mg_payments where id = p_payment for update;
  if p.id is null or p.status not in ('success', 'partially_refunded') then raise exception 'Only successful payments can be refunded'; end if;
  select coalesce(sum(amount_kobo), 0) into done from public.mg_refunds where payment_id = p_payment and status <> 'failed';
  if p_amount_kobo <= 0 or done + p_amount_kobo > p.amount_kobo then raise exception 'Refund exceeds the amount paid (already refunded: %)', done; end if;
  insert into public.mg_refunds(payment_id, amount_kobo, reason, status) values (p_payment, p_amount_kobo, p_reason, case when p.gateway = 'paystack' then 'pending' else 'processed' end) returning id into i;
  perform public.mg_audit('refund', i, 'requested', jsonb_build_object('payment', p_payment, 'amount_kobo', p_amount_kobo, 'reason', p_reason), p.owner);
  if p.gateway <> 'paystack' then perform public.mg_refund_apply(i); end if;
  return i;
end $$;
create or replace function public.mg_refund_apply(p_refund uuid) returns void language plpgsql security definer set search_path = public as $$
declare r public.mg_refunds; p public.mg_payments; done bigint;
begin
  select * into r from public.mg_refunds where id = p_refund; select * into p from public.mg_payments where id = r.payment_id for update;
  insert into public.mg_ledger(payment_id, refund_id, entry, amount_kobo, note) values (p.id, r.id, 'refund', -r.amount_kobo, r.reason);
  select coalesce(sum(amount_kobo), 0) into done from public.mg_refunds where payment_id = p.id and status = 'processed';
  update public.mg_payments set status = case when done >= amount_kobo then 'refunded' else 'partially_refunded' end where id = p.id;
  perform public.mg_notify(p.owner, 'mg_refund_processed', jsonb_build_array(to_char(r.amount_kobo / 100.0, 'FM999,999,990.00'), p.reference), 'refund:' || r.id);
end $$;
create or replace function public.mg_refund_update(p_refund uuid, p_status text, p_gateway_ref text) returns void language plpgsql security definer set search_path = public as $$
declare r public.mg_refunds;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  select * into r from public.mg_refunds where id = p_refund for update; if r.id is null then raise exception 'Not found'; end if;
  if r.status = 'processed' then return; end if;
  update public.mg_refunds set status = p_status, gateway_ref = coalesce(p_gateway_ref, gateway_ref), updated_at = now() where id = p_refund;
  if p_status = 'processed' then perform public.mg_refund_apply(p_refund); end if;
end $$;
revoke execute on function public.mg_refund_apply(uuid), public.mg_refund_update(uuid, text, text) from public, anon, authenticated;
grant execute on function public.mg_refund_update(uuid, text, text) to service_role;
-- settlements import and reconciliation
create or replace function public.mg_import_settlement(p_gateway_id text, p_settled_at timestamptz, p_total bigint, p_fees bigint, p_items jsonb, p_raw jsonb) returns int language plpgsql security definer set search_path = public as $$
declare sid uuid; it jsonb; n int := 0;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  insert into public.mg_settlements(gateway_id, settled_at, total_kobo, fees_kobo, raw) values (p_gateway_id, p_settled_at, p_total, p_fees, p_raw)
    on conflict (gateway_id) do update set settled_at = excluded.settled_at, total_kobo = excluded.total_kobo, fees_kobo = excluded.fees_kobo returning id into sid;
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    insert into public.mg_settlement_items(settlement_id, reference, amount_kobo, fees_kobo) values (sid, it->>'reference', (it->>'amount')::bigint, (it->>'fees')::bigint)
      on conflict (settlement_id, reference) do update set amount_kobo = excluded.amount_kobo, fees_kobo = excluded.fees_kobo;
    n := n + 1;
  end loop; return n;
end $$;
revoke execute on function public.mg_import_settlement(text, timestamptz, bigint, bigint, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.mg_import_settlement(text, timestamptz, bigint, bigint, jsonb, jsonb) to service_role;
create or replace view public.mg_reconciliation with (security_invoker = true) as
  select p.id, p.reference, p.gateway, p.status, p.amount_kobo, p.paid_at,
    coalesce((select sum(amount_kobo) from public.mg_refunds r where r.payment_id = p.id and r.status = 'processed'), 0) as refunded_kobo,
    si.amount_kobo as settled_kobo, si.fees_kobo, s.gateway_id as settlement, s.settled_at,
    case when p.gateway <> 'paystack' then 'offline'
         when p.status in ('success', 'refunded', 'partially_refunded') and si.reference is null and p.paid_at < now() - interval '3 days' then 'missing_settlement'
         when si.reference is not null and si.amount_kobo <> p.amount_kobo then 'amount_mismatch'
         when si.reference is not null and p.status not in ('success', 'refunded', 'partially_refunded') then 'settled_but_not_success'
         when si.reference is null and p.status in ('success', 'partially_refunded', 'refunded') then 'awaiting_settlement' else 'ok' end as recon_status
  from public.mg_payments p left join public.mg_settlement_items si on si.reference = p.reference left join public.mg_settlements s on s.id = si.settlement_id;
grant select on public.mg_reconciliation to authenticated;

-- v3.9 renewal rule tightened: Paid can only come from a verified payment, never typed by staff or customers
alter table public.rc_events alter column actor drop not null;
create or replace function public.rc_check_event() returns trigger language plpgsql security definer set search_path = public as $$
declare cur text; own uuid; staff boolean;
begin
  select status, owner into cur, own from public.rc_requests where id = new.request_id for update;
  if cur is null then raise exception 'Unknown request'; end if;
  if new.status = 'Paid' then
    if coalesce(current_setting('mg.payment_ctx', true), '') <> 'verified' or cur <> 'Quoted' then raise exception 'Paid is set only by a verified payment'; end if;
    new.actor := null; return new;
  end if;
  staff := public.mg_is_staff(); new.actor := auth.uid();
  if not staff then
    if new.status <> 'Cancelled' or own <> auth.uid() or cur not in ('Requested', 'Quoted') then raise exception 'Not allowed'; end if;
    new.amount := null; new.payment_ref := null;
  else
    if not ((cur, new.status) in (('Requested', 'Quoted'), ('Paid', 'In progress'), ('In progress', 'Ready'), ('Ready', 'Delivered'))
            or (new.status = 'Cancelled' and cur not in ('Delivered', 'Cancelled', 'Paid', 'In progress', 'Ready'))) then
      raise exception 'Invalid status change % -> %', cur, new.status; end if;
    if new.status = 'Quoted' and new.amount is null then raise exception 'A quote needs an amount'; end if;
    if new.status <> 'Quoted' then new.amount := null; end if;
  end if;
  return new;
end $$;
-- once paid, cancellation goes through a refund, not a status change
-- helpers for the refund / reconcile edge functions (service role only)
create or replace function public.mg_refund_for_gateway(p_refund uuid) returns table(refund_id uuid, reference text, amount_kobo bigint, status text, gateway text) language sql security definer set search_path = public as $$
  select r.id, p.reference, r.amount_kobo, r.status, p.gateway from public.mg_refunds r join public.mg_payments p on p.id = r.payment_id where r.id = p_refund and public.mg_is_service() $$;
create or replace function public.mg_refund_webhook(p_tx_ref text, p_gateway_ref text, p_status text) returns text language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  select r.id into rid from public.mg_refunds r join public.mg_payments p on p.id = r.payment_id
    where p.reference = p_tx_ref and r.status in ('pending', 'processing') and (r.gateway_ref is null or r.gateway_ref = p_gateway_ref) order by r.created_at limit 1;
  if rid is null then return 'no open refund'; end if;
  perform public.mg_refund_update(rid, p_status, p_gateway_ref); return 'ok';
end $$;
create or replace function public.mg_payments_pending(p_older_min int default 30) returns table(reference text) language sql security definer set search_path = public as $$
  select reference from public.mg_payments where public.mg_is_service() and gateway = 'paystack' and status = 'initialized' and created_at < now() - make_interval(mins => p_older_min) and created_at > now() - interval '7 days' $$;
revoke execute on function public.mg_refund_for_gateway(uuid), public.mg_refund_webhook(text, text, text), public.mg_payments_pending(int) from public, anon, authenticated;
grant execute on function public.mg_refund_for_gateway(uuid), public.mg_refund_webhook(text, text, text), public.mg_payments_pending(int) to service_role;
commit;

-- ===== 15_roles_approvals.sql =====
-- 15 Role-based access and maker-checker approvals (v4.1).
-- Staff now hold explicit roles. Sensitive actions are REQUESTED by one person (maker) and only take effect when a
-- DIFFERENT person with the right role approves (checker). Self-approval is impossible.
begin;
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'mg_staff' and column_name = 'roles') then
    alter table public.mg_staff add column roles text[] not null default '{operations}';
    -- staff added before v4.1 keep day-to-day operations + admin; finance / verification / support / privacy are granted explicitly
    update public.mg_staff set roles = '{admin,operations}';
  end if;
end $$;
alter table public.mg_staff add column if not exists display_name text;
alter table public.mg_staff add column if not exists active boolean not null default true;
alter table public.mg_staff drop constraint if exists mg_staff_roles_ok;
alter table public.mg_staff add constraint mg_staff_roles_ok check (roles <@ array['admin', 'operations', 'finance', 'verification', 'support', 'privacy']::text[] and cardinality(roles) >= 1);

create or replace function public.mg_is_staff() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.mg_staff where user_id = auth.uid() and active) $$;
create or replace function public.mg_has_role(p_role text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.mg_staff where user_id = auth.uid() and active and p_role = any(roles)) $$;
create or replace function public.mg_my_roles() returns text[] language sql stable security definer set search_path = public as $$
  select coalesce((select roles from public.mg_staff where user_id = auth.uid() and active), '{}') $$;

-- platform settings (insurance switch, hold periods, thresholds). Changed only through approvals.
create table if not exists public.mg_settings(key text primary key, value jsonb not null, updated_at timestamptz not null default now(), updated_by uuid);
alter table public.mg_settings enable row level security;
revoke all on public.mg_settings from public, anon, authenticated;
grant select on public.mg_settings to authenticated;
drop policy if exists set_read on public.mg_settings;
create policy set_read on public.mg_settings for select to authenticated using (true);
insert into public.mg_settings(key, value) values
  ('insurance_sales', '{"enabled": false, "clearance_ref": null}'),
  ('earnings_hold_days', '3'),
  ('complaint_sla_days', '7')
on conflict (key) do nothing;
create or replace function public.mg_setting(p_key text) returns jsonb language sql stable security definer set search_path = public as $$ select value from public.mg_settings where key = p_key $$;

-- approvals
create table if not exists public.mg_approvals(
  id uuid primary key default gen_random_uuid(), action text not null, payload jsonb not null default '{}', summary text not null check (length(summary) <= 300),
  checker_role text not null, maker uuid not null default auth.uid(), maker_note text check (length(maker_note) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'failed', 'withdrawn')),
  checker uuid, checker_note text check (length(checker_note) <= 500), result jsonb, created_at timestamptz not null default now(), decided_at timestamptz);
create index if not exists mg_approvals_pending on public.mg_approvals(status, created_at);
alter table public.mg_approvals enable row level security;
revoke all on public.mg_approvals from public, anon, authenticated;
grant select on public.mg_approvals to authenticated;
drop policy if exists appr_read on public.mg_approvals;
create policy appr_read on public.mg_approvals for select to authenticated using (public.mg_is_staff() or maker = auth.uid());
create or replace function public.mg_appr_immutable() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'Approvals cannot be deleted'; end if;
  if old.status <> 'pending' then raise exception 'Decided approvals cannot be changed'; end if;
  if new.action <> old.action or new.payload <> old.payload or new.maker <> old.maker or new.checker_role <> old.checker_role then raise exception 'Approval request cannot be edited'; end if;
  return new;
end $$;
drop trigger if exists mg_appr_immutable on public.mg_approvals;
create trigger mg_appr_immutable before update or delete on public.mg_approvals for each row execute function public.mg_appr_immutable();

-- internal: create an approval request (called by maker functions, never directly by apps)
create or replace function public.mg_request_approval(p_action text, p_payload jsonb, p_checker_role text, p_summary text, p_note text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare i uuid;
begin
  if exists (select 1 from public.mg_approvals where status = 'pending' and action = p_action and payload = p_payload) then raise exception 'An identical request is already waiting for approval'; end if;
  insert into public.mg_approvals(action, payload, checker_role, summary, maker_note, maker) values (p_action, p_payload, p_checker_role, left(p_summary, 300), p_note, coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'))
    returning id into i;
  perform public.mg_audit('approval', i, 'requested:' || p_action, p_payload);
  return i;
end $$;
revoke execute on function public.mg_request_approval(text, jsonb, text, text, text) from public, anon, authenticated;

-- action executors are registered here by later migrations (16–19): mg_exec_<action>(payload jsonb, approval uuid) returns jsonb
create or replace function public.mg_approval_decide(p_id uuid, p_approve boolean, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.mg_approvals; res jsonb;
begin
  select * into a from public.mg_approvals where id = p_id for update;
  if a.id is null then raise exception 'Approval not found'; end if;
  if a.status <> 'pending' then raise exception 'Already %', a.status; end if;
  if not public.mg_has_role(a.checker_role) then raise exception 'Needs the % role to decide', a.checker_role; end if;
  if a.maker = auth.uid() then raise exception 'Maker-checker: you cannot approve your own request'; end if;
  if not p_approve then
    if coalesce(btrim(p_note), '') = '' then raise exception 'Give a reason for rejecting'; end if;
    update public.mg_approvals set status = 'rejected', checker = auth.uid(), checker_note = p_note, decided_at = now() where id = p_id;
    perform public.mg_audit('approval', p_id, 'rejected:' || a.action, jsonb_build_object('note', p_note));
    execute format('select public.%I($1, $2, false)', 'mg_exec_' || a.action) into res using a.payload, a.id;
    return jsonb_build_object('status', 'rejected');
  end if;
  execute format('select public.%I($1, $2, true)', 'mg_exec_' || a.action) into res using a.payload, a.id;
  update public.mg_approvals set status = 'approved', checker = auth.uid(), checker_note = p_note, decided_at = now(), result = res where id = p_id;
  perform public.mg_audit('approval', p_id, 'approved:' || a.action, coalesce(res, '{}'));
  return jsonb_build_object('status', 'approved', 'result', res);
end $$;
create or replace function public.mg_approval_withdraw(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare a public.mg_approvals;
begin
  select * into a from public.mg_approvals where id = p_id for update;
  if a.maker <> auth.uid() or a.status <> 'pending' then raise exception 'Only the maker can withdraw a pending request'; end if;
  update public.mg_approvals set status = 'withdrawn', decided_at = now() where id = p_id;
  execute format('select public.%I($1, $2, false)', 'mg_exec_' || a.action) using a.payload, a.id;
end $$;

-- staff roles: changed by an admin, approved by a different admin
create or replace function public.mg_set_staff_roles(p_user uuid, p_roles text[], p_note text default null) returns uuid language plpgsql security definer set search_path = public as $$
begin
  if not public.mg_has_role('admin') then raise exception 'Admin only'; end if;
  if p_user = auth.uid() then raise exception 'You cannot change your own roles'; end if;
  if not (p_roles <@ array['admin', 'operations', 'finance', 'verification', 'support', 'privacy']::text[]) then raise exception 'Unknown role'; end if;
  return public.mg_request_approval('staff_roles', jsonb_build_object('user', p_user, 'roles', to_jsonb(p_roles)), 'admin', 'Set roles of ' || p_user || ' to ' || array_to_string(p_roles, ', '), p_note);
end $$;
create or replace function public.mg_exec_staff_roles(p jsonb, a uuid, ok boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare r text[];
begin
  if not ok then return null; end if;
  if (p->>'user')::uuid = auth.uid() then raise exception 'You cannot approve a change to your own roles'; end if;
  r := array(select jsonb_array_elements_text(p->'roles'));
  if cardinality(r) = 0 then update public.mg_staff set active = false where user_id = (p->>'user')::uuid;
  else insert into public.mg_staff(user_id, roles) values ((p->>'user')::uuid, r) on conflict (user_id) do update set roles = excluded.roles, active = true; end if;
  return jsonb_build_object('user', p->>'user', 'roles', p->'roles');
end $$;
revoke execute on function public.mg_exec_staff_roles(jsonb, uuid, boolean) from public, anon, authenticated;
grant select on public.mg_staff to authenticated;
drop policy if exists staff_read on public.mg_staff;
alter table public.mg_staff enable row level security;
create policy staff_read on public.mg_staff for select to authenticated using (user_id = auth.uid() or public.mg_is_staff());
commit;

-- ===== 16_payments_marketplace.sql =====
-- 16 Payment security, refunds/offline payments through approvals, marketplace commissions, earnings and payouts,
--    insurance premium block (v4.1).
begin;
-- ---------- role enforcement on v4.0 operations ----------
create or replace function public.mg_dispatch(p_delivery uuid, p_action text, p_rider uuid default null, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare d public.mg_deliveries; nx text;
begin
  if not public.mg_has_role('operations') then raise exception 'Needs the operations role'; end if;
  select * into d from public.mg_deliveries where id = p_delivery for update; if d.id is null then raise exception 'Not found'; end if;
  nx := case
    when p_action = 'assign' and d.status in ('Pending', 'Failed') then 'Assigned'
    when p_action = 'unassign' and d.status = 'Assigned' then 'Pending'
    when p_action = 'return' and d.status = 'Failed' then 'Returned'
    when p_action = 'cancel' and d.status in ('Pending', 'Assigned') then 'Cancelled' end;
  if nx is null then raise exception 'Cannot % a delivery that is %', p_action, d.status; end if;
  if nx = 'Assigned' and not exists (select 1 from public.mg_riders where user_id = p_rider and active) then raise exception 'Choose an active rider'; end if;
  update public.mg_deliveries set status = nx, rider_id = case when nx = 'Assigned' then p_rider when nx = 'Pending' then null else rider_id end, otp_hash = null, otp_attempts = 0, updated_at = now() where id = p_delivery;
  perform public.mg_delivery_log(p_delivery, nx, p_note, null, null);
end $$;
create or replace function public.rc_check_event() returns trigger language plpgsql security definer set search_path = public as $$
declare cur text; own uuid; its text[]; staff boolean;
begin
  select status, owner, items into cur, own, its from public.rc_requests where id = new.request_id for update;
  if cur is null then raise exception 'Unknown request'; end if;
  if new.status = 'Paid' then
    if coalesce(current_setting('mg.payment_ctx', true), '') <> 'verified' or cur <> 'Quoted' then raise exception 'Paid is set only by a verified payment'; end if;
    new.actor := null; return new;
  end if;
  staff := public.mg_has_role('operations'); new.actor := auth.uid();
  if not staff then
    if new.status <> 'Cancelled' or own <> auth.uid() or cur not in ('Requested', 'Quoted') then raise exception 'Not allowed'; end if;
    new.amount := null; new.payment_ref := null;
  else
    if not ((cur, new.status) in (('Requested', 'Quoted'), ('Paid', 'In progress'), ('In progress', 'Ready'), ('Ready', 'Delivered'))
            or (new.status = 'Cancelled' and cur not in ('Delivered', 'Cancelled', 'Paid', 'In progress', 'Ready'))) then
      raise exception 'Invalid status change % -> %', cur, new.status; end if;
    if new.status = 'Quoted' and new.amount is null then raise exception 'A quote needs an amount'; end if;
    if new.status = 'Quoted' and public.mg_has_insurance(its) then
      raise exception 'Insurance premiums cannot be quoted or collected by Robotik Fix. Use licensed-partner checkout (the insurer collects the premium).'; end if;
    if new.status <> 'Quoted' then new.amount := null; end if;
  end if;
  return new;
end $$;
create or replace function public.mg_has_insurance(p_items text[]) returns boolean language sql immutable as $$
  select exists (select 1 from unnest(coalesce(p_items, '{}')) i where i in ('tpins', 'compins', 'insurance') or i ilike '%insur%') $$;

-- ---------- payments: idempotency, one payment per order, duplicates ----------
alter table public.mg_payments add column if not exists idempotency_key text check (idempotency_key ~ '^[A-Za-z0-9_-]{8,80}$');
alter table public.mg_payments add column if not exists checkout_url text check (checkout_url ~ '^https?://');
alter table public.mg_payments add column if not exists duplicate_of uuid references public.mg_payments(id);
create unique index if not exists mg_pay_idem on public.mg_payments(owner, idempotency_key) where idempotency_key is not null;
-- at most one non-duplicate successful payment per quotation / renewal (database-enforced)
create unique index if not exists mg_pay_one_quote on public.mg_payments(quotation_id) where quotation_id is not null and duplicate_of is null and status in ('success', 'partially_refunded', 'refunded');
create unique index if not exists mg_pay_one_renewal on public.mg_payments(renewal_id) where renewal_id is not null and duplicate_of is null and status in ('success', 'partially_refunded', 'refunded');
alter table public.mg_payments drop constraint if exists mg_payments_status_check;
alter table public.mg_payments add constraint mg_payments_status_check check (status in ('initialized', 'success', 'failed', 'abandoned', 'refunded', 'partially_refunded', 'superseded'));

drop function if exists public.mg_payment_create(uuid, uuid);
create or replace function public.mg_payment_create(p_quote uuid default null, p_renewal uuid default null, p_idem text default null)
returns table(payment_id uuid, reference text, amount_kobo bigint, checkout_url text, reused boolean) language plpgsql security definer set search_path = public, extensions as $$
#variable_conflict use_column
declare amt numeric; i uuid; ref text; ex public.mg_payments; prov uuid; its text[];
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if (p_quote is null) = (p_renewal is null) then raise exception 'Pay for one quotation or one renewal'; end if;
  if p_idem is not null then
    select * into ex from public.mg_payments where owner = auth.uid() and idempotency_key = p_idem;
    if ex.id is not null then return query select ex.id, ex.reference, ex.amount_kobo, ex.checkout_url, true; return; end if;
  end if;
  -- lock the order so two taps / two tabs cannot create two payments at once
  if p_quote is not null then
    select q.total, q.provider_id into amt, prov from public.mg_quotations q where q.id = p_quote and q.owner = auth.uid() and q.status = 'Accepted' for update;
    if amt is null then
      if exists (select 1 from public.mg_quotations where id = p_quote and owner = auth.uid() and status = 'Paid') then raise exception 'This quotation is already paid'; end if;
      raise exception 'Accept the quotation before paying'; end if;
    if exists (select 1 from public.mg_providers where id = prov and category = 'Insurance agent') then raise exception 'Insurance premiums are paid to the licensed insurer, not through MyGarage'; end if;
  else
    select r.amount, r.items into amt, its from public.rc_requests r where r.id = p_renewal and r.owner = auth.uid() and r.status = 'Quoted' for update;
    if amt is null then
      if exists (select 1 from public.rc_requests where id = p_renewal and owner = auth.uid() and status in ('Paid', 'In progress', 'Ready', 'Delivered')) then raise exception 'Already paid'; end if;
      raise exception 'This renewal has no confirmed quote to pay'; end if;
    if public.mg_has_insurance(its) then raise exception 'Insurance premiums are paid to the licensed insurer, not through MyGarage'; end if;
  end if;
  if exists (select 1 from public.mg_payments p where (p.quotation_id = p_quote or p.renewal_id = p_renewal) and p.status in ('success', 'partially_refunded', 'refunded') and p.duplicate_of is null) then
    raise exception 'Already paid'; end if;
  -- an open checkout for the same order is reused (no second Paystack transaction)
  select * into ex from public.mg_payments p where (p.quotation_id = p_quote or p.renewal_id = p_renewal) and p.owner = auth.uid() and p.status = 'initialized' and p.created_at > now() - interval '30 minutes' order by p.created_at desc limit 1;
  if ex.id is not null then return query select ex.id, ex.reference, ex.amount_kobo, ex.checkout_url, true; return; end if;
  update public.mg_payments p set status = 'superseded' where (p.quotation_id = p_quote or p.renewal_id = p_renewal) and p.owner = auth.uid() and p.status = 'initialized';
  ref := 'MG-' || upper(encode(gen_random_bytes(8), 'hex'));
  insert into public.mg_payments(owner, quotation_id, renewal_id, amount_kobo, reference, idempotency_key) values (auth.uid(), p_quote, p_renewal, round(amt * 100)::bigint, ref, p_idem) returning id into i;
  return query select i, ref, round(amt * 100)::bigint, null::text, false;
end $$;
create or replace function public.mg_payment_set_checkout(p_reference text, p_url text) returns void language plpgsql security definer set search_path = public as $$
begin if not public.mg_is_service() then raise exception 'Service only'; end if;
  update public.mg_payments set checkout_url = p_url where reference = p_reference and status = 'initialized'; end $$;
revoke execute on function public.mg_payment_set_checkout(text, text) from public, anon, authenticated;
grant execute on function public.mg_payment_set_checkout(text, text) to service_role;

create or replace function public.mg_payment_verified(p_reference text, p_amount_kobo bigint, p_paid_at timestamptz, p_channel text, p_raw jsonb) returns text language plpgsql security definer set search_path = public as $$
declare p public.mg_payments; first uuid;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  select * into p from public.mg_payments where reference = p_reference for update;
  if p.id is null then return 'unknown reference'; end if;
  if p.status in ('success', 'partially_refunded', 'refunded') then return 'already processed'; end if;
  if p_amount_kobo <> p.amount_kobo then
    update public.mg_payments set status = 'failed', raw = p_raw, verified_at = now() where id = p.id;
    perform public.mg_audit('payment', p.id, 'amount_mismatch', jsonb_build_object('expected', p.amount_kobo, 'got', p_amount_kobo), p.owner); return 'amount mismatch'; end if;
  -- lock the order, then check whether it was already paid by another transaction (e.g. two tabs, both paid)
  if p.quotation_id is not null then perform 1 from public.mg_quotations where id = p.quotation_id for update; end if;
  if p.renewal_id is not null then perform 1 from public.rc_requests where id = p.renewal_id for update; end if;
  select id into first from public.mg_payments x where x.id <> p.id and x.duplicate_of is null and x.status in ('success', 'partially_refunded', 'refunded')
    and (x.quotation_id = p.quotation_id or x.renewal_id = p.renewal_id);
  update public.mg_payments set status = 'success', paid_at = p_paid_at, channel = p_channel, verified_at = now(), raw = p_raw, duplicate_of = first where id = p.id;
  insert into public.mg_ledger(payment_id, entry, amount_kobo, note) values (p.id, 'charge', p.amount_kobo, 'Paystack ' || p_reference || case when first is not null then ' (duplicate)' else '' end);
  if first is not null then
    -- money taken twice for one order: refund the second payment in full automatically (no approval needed to return a duplicate)
    insert into public.mg_refunds(payment_id, amount_kobo, reason, status, requested_by) values (p.id, p.amount_kobo, 'Automatic refund: duplicate payment for the same order', 'pending', p.owner);
    perform public.mg_audit('payment', p.id, 'duplicate_auto_refund', jsonb_build_object('first', first), p.owner);
    return 'duplicate';
  end if;
  perform public.mg_payment_fulfil(p.id);
  return 'ok';
end $$;
revoke execute on function public.mg_payment_verified(text, bigint, timestamptz, text, jsonb) from public, anon, authenticated;
grant execute on function public.mg_payment_verified(text, bigint, timestamptz, text, jsonb) to service_role;

-- ---------- commissions, provider earnings, payouts ----------
create table if not exists public.mg_commission_rates(category text primary key, rate_pct numeric(5,2) not null check (rate_pct between 0 and 50), updated_at timestamptz not null default now());
insert into public.mg_commission_rates(category, rate_pct) select c, 10 from unnest(array['Mechanic workshop', 'Tyre & wheel', 'Vulcanizer', 'Panel beater & paint', 'Auto electrician', 'AC specialist', 'Towing', 'Parts dealer', 'Car wash', 'Vehicle papers agent', 'Insurance agent', 'Driving school']) c on conflict do nothing;
create table if not exists public.mg_earnings(
  id bigint generated always as identity primary key, provider_id uuid not null references public.mg_providers(id), payment_id uuid references public.mg_payments(id), refund_id uuid references public.mg_refunds(id),
  kind text not null check (kind in ('sale', 'refund_adjustment')), gross_kobo bigint not null, commission_kobo bigint not null, net_kobo bigint not null,
  rate_pct numeric(5,2), available_at timestamptz not null, payout_id uuid, created_at timestamptz not null default now(),
  check (gross_kobo = commission_kobo + net_kobo));
create table if not exists public.mg_payout_accounts(provider_id uuid primary key references public.mg_providers(id), bank_name text not null, account_name text not null, account_number text not null check (account_number ~ '^[0-9]{10}$'), approved_at timestamptz, approval_id uuid);
create table if not exists public.mg_payouts(
  id uuid primary key default gen_random_uuid(), provider_id uuid not null references public.mg_providers(id), amount_kobo bigint not null check (amount_kobo > 0),
  status text not null default 'awaiting_approval' check (status in ('awaiting_approval', 'approved', 'paid', 'rejected')), bank_snapshot jsonb, bank_reference text,
  created_by uuid not null default auth.uid(), approval_id uuid, created_at timestamptz not null default now(), paid_at timestamptz, paid_by uuid);
alter table public.mg_commission_rates enable row level security; alter table public.mg_earnings enable row level security; alter table public.mg_payout_accounts enable row level security; alter table public.mg_payouts enable row level security;
revoke all on public.mg_commission_rates, public.mg_earnings, public.mg_payout_accounts, public.mg_payouts from public, anon, authenticated;
grant select on public.mg_commission_rates, public.mg_earnings, public.mg_payout_accounts, public.mg_payouts to authenticated;
create policy cr_read on public.mg_commission_rates for select to authenticated using (true);
create policy er_read on public.mg_earnings for select to authenticated using (public.mg_has_role('finance') or public.mg_has_role('admin') or public.mg_is_provider_member(provider_id));
create policy pa_read on public.mg_payout_accounts for select to authenticated using (public.mg_has_role('finance') or public.mg_is_provider_member(provider_id));
create policy po_read on public.mg_payouts for select to authenticated using (public.mg_has_role('finance') or public.mg_has_role('admin') or public.mg_is_provider_member(provider_id));
create or replace function public.mg_earnings_immutable() returns trigger language plpgsql as $$
begin if tg_op = 'DELETE' or new.gross_kobo <> old.gross_kobo or new.net_kobo <> old.net_kobo or new.commission_kobo <> old.commission_kobo or (old.payout_id is not null and new.payout_id is distinct from old.payout_id) then raise exception 'Earnings records are immutable'; end if; return new; end $$;
drop trigger if exists mg_earnings_immutable on public.mg_earnings;
create trigger mg_earnings_immutable before update or delete on public.mg_earnings for each row execute function public.mg_earnings_immutable();

create or replace function public.mg_payment_fulfil(p_payment uuid) returns void language plpgsql security definer set search_path = public as $$
declare p public.mg_payments; q public.mg_quotations; rate numeric; com bigint; hold int;
begin
  select * into p from public.mg_payments where id = p_payment;
  if p.quotation_id is not null then
    update public.mg_quotations set status = 'Paid', updated_at = now() where id = p.quotation_id returning * into q;
    select r.rate_pct into rate from public.mg_commission_rates r join public.mg_providers pr on pr.category = r.category where pr.id = q.provider_id;
    rate := coalesce(rate, 10); hold := coalesce((public.mg_setting('earnings_hold_days'))::int, 3);
    com := round(q.subtotal * 100 * rate / 100)::bigint;     -- commission on the pre-VAT price
    insert into public.mg_earnings(provider_id, payment_id, kind, gross_kobo, commission_kobo, net_kobo, rate_pct, available_at)
      values (q.provider_id, p.id, 'sale', p.amount_kobo, com, p.amount_kobo - com, rate, now() + make_interval(days => hold));
  end if;
  if p.renewal_id is not null then
    perform set_config('mg.payment_ctx', 'verified', true);
    insert into public.rc_events(request_id, actor, status, amount, payment_ref, note) values (p.renewal_id, null, 'Paid', p.amount_kobo / 100.0, p.reference, 'Verified ' || p.gateway || ' payment');
    perform set_config('mg.payment_ctx', '', true);
  end if;
  perform public.mg_audit('payment', p.id, 'success', jsonb_build_object('reference', p.reference, 'amount_kobo', p.amount_kobo), p.owner);
  perform public.mg_notify(p.owner, 'mg_payment_receipt', jsonb_build_array(to_char(p.amount_kobo / 100.0, 'FM999,999,990.00'), p.reference), 'paid:' || p.id);
end $$;
revoke execute on function public.mg_payment_fulfil(uuid) from public, anon, authenticated;

-- ---------- refunds: maker (finance, or support for a complaint) → checker (finance) ----------
alter table public.mg_refunds drop constraint if exists mg_refunds_status_check;
alter table public.mg_refunds add constraint mg_refunds_status_check check (status in ('awaiting_approval', 'pending', 'processing', 'processed', 'failed', 'rejected'));
alter table public.mg_refunds add column if not exists approval_id uuid;
alter table public.mg_refunds add column if not exists complaint_id uuid;
create or replace function public.mg_refund_request(p_payment uuid, p_amount_kobo bigint, p_reason text) returns uuid language plpgsql security definer set search_path = public as $$
declare p public.mg_payments; done bigint; i uuid; a uuid;
begin
  if not (public.mg_has_role('finance') or public.mg_has_role('support')) then raise exception 'Needs the finance or support role'; end if;
  select * into p from public.mg_payments where id = p_payment for update;
  if p.id is null or p.status not in ('success', 'partially_refunded') then raise exception 'Only successful payments can be refunded'; end if;
  select coalesce(sum(amount_kobo), 0) into done from public.mg_refunds where payment_id = p_payment and status not in ('failed', 'rejected');
  if p_amount_kobo <= 0 or done + p_amount_kobo > p.amount_kobo then raise exception 'Refund exceeds the amount paid (already refunded or requested: %)', done; end if;
  if coalesce(length(btrim(p_reason)), 0) < 3 then raise exception 'Give a reason'; end if;
  insert into public.mg_refunds(payment_id, amount_kobo, reason, status) values (p_payment, p_amount_kobo, p_reason, 'awaiting_approval') returning id into i;
  a := public.mg_request_approval('refund', jsonb_build_object('refund', i), 'finance', 'Refund ₦' || to_char(p_amount_kobo / 100.0, 'FM999,999,990.00') || ' of ' || p.reference || ': ' || p_reason);
  update public.mg_refunds set approval_id = a where id = i;
  perform public.mg_audit('refund', i, 'requested', jsonb_build_object('payment', p_payment, 'amount_kobo', p_amount_kobo, 'reason', p_reason), p.owner);
  return i;
end $$;
create or replace function public.mg_exec_refund(x jsonb, a uuid, ok boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.mg_refunds; p public.mg_payments;
begin
  select * into r from public.mg_refunds where id = (x->>'refund')::uuid for update;
  if r.status <> 'awaiting_approval' then raise exception 'Refund is %', r.status; end if;
  if not ok then update public.mg_refunds set status = 'rejected', updated_at = now() where id = r.id; return null; end if;
  select * into p from public.mg_payments where id = r.payment_id;
  update public.mg_refunds set status = case when p.gateway = 'paystack' then 'pending' else 'processed' end, updated_at = now() where id = r.id;
  if p.gateway <> 'paystack' then perform public.mg_refund_apply(r.id); end if;
  return jsonb_build_object('refund', r.id, 'gateway', p.gateway);
end $$;
create or replace function public.mg_refund_apply(p_refund uuid) returns void language plpgsql security definer set search_path = public as $$
declare r public.mg_refunds; p public.mg_payments; done bigint; e public.mg_earnings; part bigint; pc bigint;
begin
  select * into r from public.mg_refunds where id = p_refund; select * into p from public.mg_payments where id = r.payment_id for update;
  insert into public.mg_ledger(payment_id, refund_id, entry, amount_kobo, note) values (p.id, r.id, 'refund', -r.amount_kobo, r.reason);
  select coalesce(sum(amount_kobo), 0) into done from public.mg_refunds where payment_id = p.id and status = 'processed';
  update public.mg_payments set status = case when done >= amount_kobo then 'refunded' else 'partially_refunded' end where id = p.id;
  -- reverse provider earnings and Robotik commission in proportion to the refund
  select * into e from public.mg_earnings where payment_id = p.id and kind = 'sale';
  if e.id is not null then
    pc := round(e.commission_kobo::numeric * r.amount_kobo / e.gross_kobo); part := r.amount_kobo - pc;
    insert into public.mg_earnings(provider_id, payment_id, refund_id, kind, gross_kobo, commission_kobo, net_kobo, rate_pct, available_at)
      values (e.provider_id, p.id, r.id, 'refund_adjustment', -r.amount_kobo, -pc, -part, e.rate_pct, now());
  end if;
  perform public.mg_notify(p.owner, 'mg_refund_processed', jsonb_build_array(to_char(r.amount_kobo / 100.0, 'FM999,999,990.00'), p.reference), 'refund:' || r.id);
end $$;
revoke execute on function public.mg_exec_refund(jsonb, uuid, boolean), public.mg_refund_apply(uuid) from public, anon, authenticated;
-- paystack refunds that are approved (or automatic duplicates) and not yet sent
create or replace function public.mg_refunds_to_send() returns table(refund_id uuid) language sql security definer set search_path = public as $$
  select r.id from public.mg_refunds r join public.mg_payments p on p.id = r.payment_id where public.mg_is_service() and r.status = 'pending' and p.gateway = 'paystack' order by r.created_at limit 50 $$;
revoke execute on function public.mg_refunds_to_send() from public, anon, authenticated; grant execute on function public.mg_refunds_to_send() to service_role;

-- ---------- cash / transfer payments: finance maker → finance checker ----------
create or replace function public.mg_record_offline_payment(p_quote uuid, p_renewal uuid, p_gateway text, p_receipt text) returns uuid language plpgsql security definer set search_path = public as $$
declare amt numeric; its text[];
begin
  if not public.mg_has_role('finance') then raise exception 'Needs the finance role'; end if;
  if p_gateway not in ('cash', 'transfer') or coalesce(btrim(p_receipt), '') = '' then raise exception 'Cash or transfer with a receipt number'; end if;
  if p_quote is not null then select total into amt from public.mg_quotations where id = p_quote and status = 'Accepted';
  else select amount, items into amt, its from public.rc_requests where id = p_renewal and status = 'Quoted';
    if public.mg_has_insurance(its) then raise exception 'Insurance premiums are paid to the licensed insurer'; end if; end if;
  if amt is null then raise exception 'Nothing payable'; end if;
  return public.mg_request_approval('offline_payment', jsonb_build_object('quote', p_quote, 'renewal', p_renewal, 'gateway', p_gateway, 'receipt', left(p_receipt, 40)), 'finance',
    'Record ' || p_gateway || ' payment ₦' || to_char(amt, 'FM999,999,990.00') || ' receipt ' || left(p_receipt, 40));
end $$;
create or replace function public.mg_exec_offline_payment(x jsonb, a uuid, ok boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare amt numeric; o uuid; i uuid; q uuid := (x->>'quote')::uuid; rn uuid := (x->>'renewal')::uuid;
begin
  if not ok then return null; end if;
  if q is not null then select total, owner into amt, o from public.mg_quotations where id = q and status = 'Accepted' for update;
  else select amount, owner into amt, o from public.rc_requests where id = rn and status = 'Quoted' for update; end if;
  if amt is null then raise exception 'No longer payable (already paid or changed)'; end if;
  insert into public.mg_payments(owner, quotation_id, renewal_id, amount_kobo, gateway, reference, status, paid_at, verified_at, recorded_by, channel)
    values (o, q, rn, round(amt * 100)::bigint, x->>'gateway', upper(x->>'gateway') || '-' || (x->>'receipt'), 'success', now(), now(), (select maker from public.mg_approvals where id = a), x->>'gateway') returning id into i;
  insert into public.mg_ledger(payment_id, entry, amount_kobo, note) values (i, 'charge', round(amt * 100)::bigint, (x->>'gateway') || ' receipt ' || (x->>'receipt'));
  perform public.mg_payment_fulfil(i);
  return jsonb_build_object('payment', i);
end $$;
revoke execute on function public.mg_exec_offline_payment(jsonb, uuid, boolean) from public, anon, authenticated;

-- ---------- commission rate changes: finance maker → admin checker ----------
create or replace function public.mg_set_commission(p_category text, p_rate numeric, p_note text default null) returns uuid language plpgsql security definer set search_path = public as $$
begin
  if not public.mg_has_role('finance') then raise exception 'Needs the finance role'; end if;
  if not exists (select 1 from public.mg_commission_rates where category = p_category) or p_rate not between 0 and 50 then raise exception 'Invalid category or rate'; end if;
  return public.mg_request_approval('commission', jsonb_build_object('category', p_category, 'rate', p_rate), 'admin', 'Commission for ' || p_category || ' → ' || p_rate || '%', p_note);
end $$;
create or replace function public.mg_exec_commission(x jsonb, a uuid, ok boolean) returns jsonb language plpgsql security definer set search_path = public as $$
begin if not ok then return null; end if;
  update public.mg_commission_rates set rate_pct = (x->>'rate')::numeric, updated_at = now() where category = x->>'category'; return x; end $$;
revoke execute on function public.mg_exec_commission(jsonb, uuid, boolean) from public, anon, authenticated;

-- ---------- provider payout account: provider sets it, verification staff approve (bank-change fraud control) ----------
create or replace function public.mg_set_payout_account(p_provider uuid, p_bank text, p_name text, p_number text) returns uuid language plpgsql security definer set search_path = public as $$
begin
  if not public.mg_is_provider_member(p_provider) then raise exception 'Not your business'; end if;
  if p_number !~ '^[0-9]{10}$' or coalesce(btrim(p_bank), '') = '' or coalesce(btrim(p_name), '') = '' then raise exception 'Bank, account name and 10-digit NUBAN required'; end if;
  return public.mg_request_approval('payout_account', jsonb_build_object('provider', p_provider, 'bank', left(p_bank, 60), 'name', left(p_name, 80), 'number', p_number), 'verification',
    'Payout account for ' || (select name from public.mg_providers where id = p_provider) || ': ' || left(p_bank, 60) || ' ••••' || right(p_number, 4));
end $$;
create or replace function public.mg_exec_payout_account(x jsonb, a uuid, ok boolean) returns jsonb language plpgsql security definer set search_path = public as $$
begin if not ok then return null; end if;
  insert into public.mg_payout_accounts(provider_id, bank_name, account_name, account_number, approved_at, approval_id) values ((x->>'provider')::uuid, x->>'bank', x->>'name', x->>'number', now(), a)
    on conflict (provider_id) do update set bank_name = excluded.bank_name, account_name = excluded.account_name, account_number = excluded.account_number, approved_at = now(), approval_id = a;
  return jsonb_build_object('provider', x->>'provider'); end $$;
revoke execute on function public.mg_exec_payout_account(jsonb, uuid, boolean) from public, anon, authenticated;

-- available balance: matured, not yet paid out, not tied to an open complaint
create or replace function public.mg_provider_available(p_provider uuid, p_at timestamptz default now()) returns bigint language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.mg_has_role('finance') or public.mg_has_role('admin') or public.mg_is_provider_member(p_provider) or public.mg_is_service()) then raise exception 'Not allowed'; end if;
  return (select coalesce(sum(e.net_kobo), 0)::bigint from public.mg_earnings e
  where e.provider_id = p_provider and e.payout_id is null and e.created_at <= p_at and (e.kind = 'refund_adjustment' or e.available_at <= p_at)
    and not exists (select 1 from public.mg_complaints c where c.payment_id = e.payment_id and c.status in ('open', 'in_review', 'escalated')));
end $$;
create or replace function public.mg_payout_create(p_provider uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare amt bigint; acc public.mg_payout_accounts; i uuid; a uuid;
begin
  if not public.mg_has_role('finance') then raise exception 'Needs the finance role'; end if;
  perform 1 from public.mg_providers where id = p_provider for update;
  if exists (select 1 from public.mg_payouts where provider_id = p_provider and status = 'awaiting_approval') then raise exception 'A payout for this provider is already waiting for approval'; end if;
  select * into acc from public.mg_payout_accounts where provider_id = p_provider and approved_at is not null;
  if acc.provider_id is null then raise exception 'No approved payout account'; end if;
  amt := public.mg_provider_available(p_provider);
  if amt <= 0 then raise exception 'Nothing available to pay out'; end if;
  insert into public.mg_payouts(provider_id, amount_kobo, bank_snapshot) values (p_provider, amt, jsonb_build_object('bank', acc.bank_name, 'name', acc.account_name, 'number', acc.account_number)) returning id into i;
  a := public.mg_request_approval('payout', jsonb_build_object('payout', i), 'finance', 'Payout ₦' || to_char(amt / 100.0, 'FM999,999,990.00') || ' to ' || (select name from public.mg_providers where id = p_provider));
  update public.mg_payouts set approval_id = a where id = i;
  return i;
end $$;
create or replace function public.mg_exec_payout(x jsonb, a uuid, ok boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare po public.mg_payouts; amt bigint;
begin
  select * into po from public.mg_payouts where id = (x->>'payout')::uuid for update;
  if po.status <> 'awaiting_approval' then raise exception 'Payout is %', po.status; end if;
  if not ok then update public.mg_payouts set status = 'rejected' where id = po.id; return null; end if;
  -- only what was available when the payout was requested; a complaint opened since then blocks it
  amt := public.mg_provider_available(po.provider_id, po.created_at);
  if amt <> po.amount_kobo then raise exception 'Balance changed since the request (now ₦%) — reject and create a new payout', amt / 100.0; end if;
  update public.mg_earnings e set payout_id = po.id where e.provider_id = po.provider_id and e.payout_id is null and e.created_at <= po.created_at and (e.kind = 'refund_adjustment' or e.available_at <= po.created_at)
    and not exists (select 1 from public.mg_complaints c where c.payment_id = e.payment_id and c.status in ('open', 'in_review', 'escalated'));
  update public.mg_payouts set status = 'approved' where id = po.id;
  return jsonb_build_object('payout', po.id, 'amount_kobo', po.amount_kobo);
end $$;
create or replace function public.mg_payout_mark_paid(p_payout uuid, p_bank_ref text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.mg_has_role('finance') then raise exception 'Needs the finance role'; end if;
  if coalesce(btrim(p_bank_ref), '') = '' then raise exception 'Bank transfer reference required'; end if;
  update public.mg_payouts set status = 'paid', bank_reference = p_bank_ref, paid_at = now(), paid_by = auth.uid() where id = p_payout and status = 'approved';
  if not found then raise exception 'Only approved payouts can be marked paid'; end if;
  insert into public.mg_ledger(entry, amount_kobo, note) select 'settlement', -amount_kobo, 'Provider payout ' || p_bank_ref from public.mg_payouts where id = p_payout;
  perform public.mg_audit('payout', p_payout, 'paid', jsonb_build_object('bank_ref', p_bank_ref));
end $$;
revoke execute on function public.mg_exec_payout(jsonb, uuid, boolean) from public, anon, authenticated;

-- financial control checks (should all be zero)
create or replace view public.mg_finance_controls with (security_invoker = true) as
  select 'payouts exceeding earnings' as control, count(*) as exceptions from public.mg_payouts po where po.status in ('approved', 'paid') and po.amount_kobo > (select coalesce(sum(net_kobo), 0) from public.mg_earnings e where e.payout_id = po.id)
  union all select 'paid quotations without earnings', count(*) from public.mg_payments p join public.mg_quotations q on q.id = p.quotation_id where p.status in ('success', 'partially_refunded', 'refunded') and p.duplicate_of is null and not exists (select 1 from public.mg_earnings e where e.payment_id = p.id and e.kind = 'sale')
  union all select 'duplicate payments not refunded', count(*) from public.mg_payments p where p.duplicate_of is not null and p.status <> 'refunded'
  union all select 'refunds above payment', count(*) from public.mg_payments p where (select coalesce(sum(amount_kobo), 0) from public.mg_refunds r where r.payment_id = p.id and r.status = 'processed') > p.amount_kobo
  union all select 'earnings not balancing (gross ≠ commission + net)', count(*) from public.mg_earnings where gross_kobo <> commission_kobo + net_kobo;
grant select on public.mg_finance_controls to authenticated;
commit;

-- ===== 17_backup_offline.sql =====
-- 17 Versioned cloud backups with conflict detection and key recovery; registry of offline authorizations (v4.1).
begin;
-- a second copy of the backup key, wrapped by a one-time RECOVERY CODE the owner writes down (key recovery without Robotik Fix)
alter table public.mg_backup_keys add column if not exists recovery_wrapped text check (length(recovery_wrapped) between 40 and 400);
alter table public.mg_backup_keys add column if not exists recovery_kdf jsonb;
alter table public.mg_backup_keys add column if not exists key_version int not null default 1;

-- every snapshot is a new immutable version; the parent tells the server which version the phone started from
create table if not exists public.mg_backup_versions(
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade, seq int not null, parent_seq int,
  path text not null, sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'), size int not null check (size between 1 and 26214400),
  device text check (length(device) <= 60), files int not null default 0, merged boolean not null default false, created_at timestamptz not null default now(),
  primary key (owner, seq), check (path ~ ('^' || owner::text || '/snapshots/[0-9a-f-]{36}\.bin$')));
alter table public.mg_backup_versions enable row level security;
revoke all on public.mg_backup_versions from public, anon, authenticated;
grant select on public.mg_backup_versions to authenticated;
create policy bv_own on public.mg_backup_versions for select to authenticated using (owner = auth.uid());
create table if not exists public.mg_backup_purge(owner uuid not null, path text not null, queued_at timestamptz not null default now(), primary key (owner, path));
alter table public.mg_backup_purge enable row level security;
revoke all on public.mg_backup_purge from public, anon, authenticated;
grant select, delete on public.mg_backup_purge to authenticated;
create policy bp_own on public.mg_backup_purge for all to authenticated using (owner = auth.uid());

-- commit a new version atomically. Raises 'backup conflict: ...' when another device committed since p_parent.
create or replace function public.mg_backup_commit(p_parent int, p_path text, p_sha256 text, p_size int, p_device text, p_files int, p_merged boolean default false)
returns int language plpgsql security definer set search_path = public as $$
declare latest int; n int; keep int := 10;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  perform pg_advisory_xact_lock(hashtext('mg_backup:' || auth.uid()::text));
  select max(seq) into latest from public.mg_backup_versions where owner = auth.uid();
  if latest is not null and p_parent is distinct from latest then
    raise exception 'backup conflict: cloud has version % from another device, this phone started from %', latest, coalesce(p_parent::text, 'none');
  end if;
  n := coalesce(latest, 0) + 1;
  insert into public.mg_backup_versions(owner, seq, parent_seq, path, sha256, size, device, files, merged) values (auth.uid(), n, latest, p_path, p_sha256, p_size, left(p_device, 60), p_files, p_merged);
  -- keep the last 10 versions; older snapshot files are queued for the phone to delete
  insert into public.mg_backup_purge(owner, path) select owner, path from public.mg_backup_versions where owner = auth.uid() and seq <= n - keep on conflict do nothing;
  delete from public.mg_backup_versions where owner = auth.uid() and seq <= n - keep;
  return n;
end $$;

-- offline authorizations issued to drivers (audit + revocation)
create table if not exists public.mg_offline_grants(
  jti uuid primary key, driver_user uuid not null references auth.users(id) on delete cascade, device text not null check (device ~ '^[A-Za-z0-9_-]{16,64}$'),
  kid text not null, issued_at timestamptz not null default now(), expires_at timestamptz not null, revoked_at timestamptz, docs int not null default 0);
alter table public.mg_offline_grants enable row level security;
revoke all on public.mg_offline_grants from public, anon, authenticated;
grant select on public.mg_offline_grants to authenticated;
create policy og_read on public.mg_offline_grants for select to authenticated using (driver_user = auth.uid() or public.mg_is_staff()
  or exists (select 1 from public.mg_assignments a where a.driver_user = mg_offline_grants.driver_user and a.owner = auth.uid()));
create or replace function public.mg_offline_grant_issue(p_user uuid, p_jti uuid, p_device text, p_kid text, p_expires timestamptz, p_docs int) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  if p_expires > now() + interval '48 hours 5 minutes' then raise exception 'Offline authorization longer than 48 hours'; end if;
  -- a new grant replaces older ones on any device of this driver
  update public.mg_offline_grants set revoked_at = now() where driver_user = p_user and revoked_at is null and expires_at > now();
  insert into public.mg_offline_grants(jti, driver_user, device, kid, expires_at, docs) values (p_jti, p_user, p_device, p_kid, p_expires, p_docs);
end $$;
revoke execute on function public.mg_offline_grant_issue(uuid, uuid, text, text, timestamptz, int) from public, anon, authenticated;
grant execute on function public.mg_offline_grant_issue(uuid, uuid, text, text, timestamptz, int) to service_role;
-- ending a driver's access revokes their live grants immediately (the phone wipes papers at its next check-in or expiry)
create or replace function public.mg_revoke_grants_on_unassign() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'revoked' and old.status = 'active' and not exists (select 1 from public.mg_assignments where driver_user = new.driver_user and status = 'active' and id <> new.id) then
    update public.mg_offline_grants set revoked_at = now() where driver_user = new.driver_user and revoked_at is null;
  end if; return new;
end $$;
drop trigger if exists mg_revoke_grants_on_unassign on public.mg_assignments;
create trigger mg_revoke_grants_on_unassign after update of status on public.mg_assignments for each row execute function public.mg_revoke_grants_on_unassign();
-- the phone asks at every check-in whether its grant is still good
create or replace function public.mg_offline_grant_status(p_jti uuid) returns text language sql stable security definer set search_path = public as $$
  select case when g.jti is null then 'unknown' when g.revoked_at is not null then 'revoked' when g.expires_at <= now() then 'expired' else 'valid' end
  from (select 1) x left join public.mg_offline_grants g on g.jti = p_jti and g.driver_user = auth.uid() $$;
commit;

-- ===== 18_compliance_protection.sql =====
-- 18 Provider licences and accreditation, licensed-insurance partners (sales OFF until regulatory clearance),
--    provider verification by maker-checker, ratings & reviews, complaints and disputes (v4.1).
begin;
-- ---------- category-specific licence requirements (defaults: confirm with counsel before launch) ----------
create table if not exists public.mg_licence_requirements(
  category text not null, licence_type text not null, issuer text not null, required boolean not null default true, note text, primary key (category, licence_type));
insert into public.mg_licence_requirements(category, licence_type, issuer, required, note) values
  ('Insurance agent', 'NAICOM licence (agent/broker)', 'National Insurance Commission (NAICOM)', true, 'Required to sell insurance or collect premiums'),
  ('Driving school', 'Driving school accreditation (DSSP)', 'Federal Road Safety Corps (FRSC)', true, 'Driving School Standardisation Programme'),
  ('Vehicle papers agent', 'Motor licensing agent accreditation', 'State motor vehicle administration agency (e.g. Lagos MVAA)', true, 'Agents processing vehicle papers'),
  ('Towing', 'Towing / recovery operator permit', 'State traffic or transport authority', true, 'Confirm the issuing agency per state'),
  ('AC specialist', 'Refrigerant handling certificate', 'Recognised refrigeration training body', false, 'Recommended'),
  ('Mechanic workshop', 'Trade / artisan certification', 'Trade association or NABTEB/NBTE certificate', false, 'Recommended'),
  ('Auto electrician', 'Trade / artisan certification', 'Trade association or NABTEB/NBTE certificate', false, 'Recommended')
on conflict do nothing;
create table if not exists public.mg_provider_licences(
  id uuid primary key default gen_random_uuid(), provider_id uuid not null references public.mg_providers(id) on delete cascade,
  licence_type text not null check (length(licence_type) <= 80), licence_number text not null check (length(licence_number) between 2 and 60), issuer text not null check (length(issuer) <= 120),
  issued_on date, expires_on date, storage_path text not null,
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected', 'expired')), status_reason text, verified_by uuid, verified_at timestamptz,
  created_at timestamptz not null default now());
alter table public.mg_licence_requirements enable row level security; alter table public.mg_provider_licences enable row level security;
revoke all on public.mg_licence_requirements, public.mg_provider_licences from public, anon, authenticated;
grant select on public.mg_licence_requirements to anon, authenticated;
grant select, insert on public.mg_provider_licences to authenticated;
create policy lr_read on public.mg_licence_requirements for select to anon, authenticated using (true);
create policy pl_read on public.mg_provider_licences for select to authenticated using (public.mg_is_provider_member(provider_id) or public.mg_is_staff());
create policy pl_ins on public.mg_provider_licences for insert to authenticated with check (public.mg_is_provider_member(provider_id) and status = 'pending' and verified_by is null and storage_path like provider_id::text || '/%');
create or replace function public.mg_provider_compliant(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.mg_providers pr join public.mg_licence_requirements r on r.category = pr.category and r.required
    where pr.id = p and not exists (select 1 from public.mg_provider_licences l where l.provider_id = p and l.licence_type = r.licence_type and l.status = 'verified' and (l.expires_on is null or l.expires_on >= current_date))) $$;
-- licence check by verification staff (single step: it records evidence; listing the provider is the maker-checker step)
create or replace function public.mg_licence_review(p_licence uuid, p_ok boolean, p_reason text default null) returns void language plpgsql security definer set search_path = public as $$
declare l public.mg_provider_licences;
begin
  if not public.mg_has_role('verification') then raise exception 'Needs the verification role'; end if;
  select * into l from public.mg_provider_licences where id = p_licence for update;
  if l.id is null or l.status <> 'pending' then raise exception 'Licence is not pending'; end if;
  if not p_ok and coalesce(btrim(p_reason), '') = '' then raise exception 'Give a reason'; end if;
  if p_ok and l.expires_on is not null and l.expires_on < current_date then raise exception 'Licence already expired'; end if;
  update public.mg_provider_licences set status = case when p_ok then 'verified' else 'rejected' end, status_reason = p_reason, verified_by = auth.uid(), verified_at = now() where id = p_licence;
  perform public.mg_audit('licence', p_licence, case when p_ok then 'verified' else 'rejected' end, jsonb_build_object('reason', p_reason));
end $$;
-- daily: expired licences → provider hidden until renewed
create or replace function public.mg_expire_licences() returns int language plpgsql security definer set search_path = public as $$
declare n int; r record;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  update public.mg_provider_licences set status = 'expired' where status = 'verified' and expires_on < current_date; get diagnostics n = row_count;
  for r in select distinct p.id, p.applicant, p.name from public.mg_providers p where p.status = 'verified' and not public.mg_provider_compliant(p.id) loop
    perform public.mg_notify(r.applicant, 'mg_provider_status', jsonb_build_array(r.name, 'hidden', 'A required licence has expired. Upload the renewed licence.'), 'licexp:' || r.id || ':' || current_date);
  end loop;
  return n;
end $$;
revoke execute on function public.mg_expire_licences() from public, anon, authenticated; grant execute on function public.mg_expire_licences() to service_role;

-- ---------- provider status by maker-checker (verification maker → verification checker) ----------
drop function if exists public.mg_set_provider_status(uuid, text, text);
create or replace function public.mg_set_provider_status(p_provider uuid, p_status text, p_reason text default null) returns uuid language plpgsql security definer set search_path = public as $$
declare pr public.mg_providers;
begin
  if not public.mg_has_role('verification') then raise exception 'Needs the verification role'; end if;
  if p_status not in ('verified', 'suspended', 'rejected', 'pending') then raise exception 'Invalid status'; end if;
  if p_status in ('suspended', 'rejected') and coalesce(btrim(p_reason), '') = '' then raise exception 'Give a reason'; end if;
  select * into pr from public.mg_providers where id = p_provider; if pr.id is null then raise exception 'Not found'; end if;
  if p_status = 'verified' then
    if not exists (select 1 from public.mg_provider_docs where provider_id = p_provider and kind in ('CAC certificate', 'Owner ID')) then raise exception 'Verification needs a CAC certificate or owner ID on file'; end if;
    if not public.mg_provider_compliant(p_provider) then raise exception 'Required licence for % not verified: %', pr.category,
      (select string_agg(licence_type, ', ') from public.mg_licence_requirements where category = pr.category and required); end if;
  end if;
  return public.mg_request_approval('provider_status', jsonb_build_object('provider', p_provider, 'status', p_status, 'reason', p_reason), 'verification',
    pr.name || ' → ' || p_status || coalesce(' (' || p_reason || ')', ''));
end $$;
create or replace function public.mg_exec_provider_status(x jsonb, a uuid, ok boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare pr public.mg_providers; st text := x->>'status'; why text := x->>'reason'; p uuid := (x->>'provider')::uuid;
begin
  if not ok then return null; end if;
  if st = 'verified' and not public.mg_provider_compliant(p) then raise exception 'Licences no longer valid'; end if;
  update public.mg_providers set status = st, status_reason = why, verified_at = case when st = 'verified' then now() else verified_at end,
    verified_by = case when st = 'verified' then auth.uid() else verified_by end, updated_at = now() where id = p returning * into pr;
  perform public.mg_audit('provider', p, 'status:' || st, jsonb_build_object('reason', why, 'approval', a));
  perform public.mg_notify(pr.applicant, 'mg_provider_status', jsonb_build_array(pr.name, st, coalesce(why, '')), 'provider:' || p || ':' || st || ':' || extract(epoch from now())::bigint);
  return jsonb_build_object('provider', p, 'status', st);
end $$;
revoke execute on function public.mg_exec_provider_status(jsonb, uuid, boolean) from public, anon, authenticated;

-- ---------- ratings & reviews (only for a completed booking, one each, within 60 days) ----------
create table if not exists public.mg_reviews(
  id uuid primary key default gen_random_uuid(), booking_id uuid not null unique references public.mg_bookings(id), provider_id uuid not null references public.mg_providers(id),
  owner uuid not null default auth.uid() references auth.users(id), rating int not null check (rating between 1 and 5), body text check (length(body) <= 1000),
  status text not null default 'published' check (status in ('published', 'hidden')), hidden_reason text, provider_reply text check (length(provider_reply) <= 1000),
  created_at timestamptz not null default now());
alter table public.mg_reviews enable row level security;
revoke all on public.mg_reviews from public, anon, authenticated;
grant select on public.mg_reviews to anon, authenticated; grant insert on public.mg_reviews to authenticated;
create policy rv_public on public.mg_reviews for select to anon, authenticated using (status = 'published' or owner = auth.uid() or public.mg_is_staff() or public.mg_is_provider_member(provider_id));
create policy rv_ins on public.mg_reviews for insert to authenticated with check (owner = auth.uid() and status = 'published' and provider_reply is null and exists (
  select 1 from public.mg_bookings b where b.id = booking_id and b.owner = auth.uid() and b.provider_id = mg_reviews.provider_id and b.status = 'Completed' and b.updated_at > now() - interval '60 days'));
create or replace function public.mg_review_reply(p_review uuid, p_reply text) returns void language plpgsql security definer set search_path = public as $$
begin update public.mg_reviews set provider_reply = left(p_reply, 1000) where id = p_review and public.mg_is_provider_member(provider_id) and provider_reply is null;
  if not found then raise exception 'Not your review or already replied'; end if; end $$;
create or replace function public.mg_review_moderate(p_review uuid, p_hide boolean, p_reason text) returns void language plpgsql security definer set search_path = public as $$
begin if not public.mg_has_role('support') then raise exception 'Needs the support role'; end if;
  if p_hide and coalesce(btrim(p_reason), '') = '' then raise exception 'Give a reason'; end if;
  update public.mg_reviews set status = case when p_hide then 'hidden' else 'published' end, hidden_reason = p_reason where id = p_review;
  perform public.mg_audit('review', p_review, case when p_hide then 'hidden' else 'published' end, jsonb_build_object('reason', p_reason)); end $$;

-- ---------- complaints and disputes ----------
create table if not exists public.mg_complaints(
  id uuid primary key default gen_random_uuid(), owner uuid not null default auth.uid() references auth.users(id),
  provider_id uuid references public.mg_providers(id), booking_id uuid references public.mg_bookings(id), payment_id uuid references public.mg_payments(id), delivery_id uuid references public.mg_deliveries(id),
  category text not null check (category in ('Poor workmanship', 'Overcharging', 'No-show / delay', 'Damage to vehicle', 'Payment problem', 'Delivery problem', 'Rude conduct', 'Privacy', 'Other')),
  description text not null check (length(description) between 10 and 2000), desired_outcome text check (length(desired_outcome) <= 300),
  status text not null default 'open' check (status in ('open', 'in_review', 'escalated', 'resolved', 'rejected')),
  resolution text, refund_id uuid references public.mg_refunds(id), assigned_to uuid, sla_due timestamptz not null default now() + interval '7 days',
  created_at timestamptz not null default now(), closed_at timestamptz);
create table if not exists public.mg_complaint_messages(
  id bigint generated always as identity primary key, complaint_id uuid not null references public.mg_complaints(id) on delete cascade, author uuid not null default auth.uid(),
  role text not null check (role in ('customer', 'provider', 'staff')), body text not null check (length(body) between 1 and 2000), internal boolean not null default false, at timestamptz not null default now());
alter table public.mg_complaints enable row level security; alter table public.mg_complaint_messages enable row level security;
revoke all on public.mg_complaints, public.mg_complaint_messages from public, anon, authenticated;
grant select on public.mg_complaints, public.mg_complaint_messages to authenticated;
create policy cp_read on public.mg_complaints for select to authenticated using (owner = auth.uid() or public.mg_is_staff() or (provider_id is not null and public.mg_is_provider_member(provider_id)));
create policy cm_read on public.mg_complaint_messages for select to authenticated using (exists (select 1 from public.mg_complaints c where c.id = complaint_id and
  (public.mg_is_staff() or (not internal and (c.owner = auth.uid() or (c.provider_id is not null and public.mg_is_provider_member(c.provider_id)))))));
create or replace function public.mg_complaint_open(p_category text, p_description text, p_booking uuid default null, p_payment uuid default null, p_delivery uuid default null, p_outcome text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare prov uuid; i uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_booking is not null then select provider_id into prov from public.mg_bookings where id = p_booking and owner = auth.uid(); if prov is null then raise exception 'Not your booking'; end if; end if;
  if p_payment is not null then
    if not exists (select 1 from public.mg_payments where id = p_payment and owner = auth.uid()) then raise exception 'Not your payment'; end if;
    select coalesce(prov, q.provider_id) into prov from public.mg_payments p left join public.mg_quotations q on q.id = p.quotation_id where p.id = p_payment;
  end if;
  if p_delivery is not null and not exists (select 1 from public.mg_deliveries where id = p_delivery and owner = auth.uid()) then raise exception 'Not your delivery'; end if;
  if p_payment is null and p_booking is not null then select p.id into p_payment from public.mg_payments p join public.mg_quotations q on q.id = p.quotation_id where q.booking_id = p_booking and p.status in ('success', 'partially_refunded') limit 1; end if;
  insert into public.mg_complaints(provider_id, booking_id, payment_id, delivery_id, category, description, desired_outcome, sla_due)
    values (prov, p_booking, p_payment, p_delivery, p_category, p_description, p_outcome, now() + make_interval(days => coalesce((public.mg_setting('complaint_sla_days'))::int, 7))) returning id into i;
  insert into public.mg_complaint_messages(complaint_id, role, body) values (i, 'customer', p_description);
  perform public.mg_audit('complaint', i, 'opened', jsonb_build_object('category', p_category));
  return i;
end $$;
create or replace function public.mg_complaint_message(p_complaint uuid, p_body text, p_internal boolean default false) returns void language plpgsql security definer set search_path = public as $$
declare c public.mg_complaints; r text;
begin
  select * into c from public.mg_complaints where id = p_complaint;
  r := case when public.mg_has_role('support') then 'staff' when c.owner = auth.uid() then 'customer' when c.provider_id is not null and public.mg_is_provider_member(c.provider_id) then 'provider' end;
  if r is null then raise exception 'Not allowed'; end if;
  if c.status in ('resolved', 'rejected') then raise exception 'Complaint is closed'; end if;
  insert into public.mg_complaint_messages(complaint_id, role, body, internal) values (p_complaint, r, p_body, r = 'staff' and p_internal);
  if r = 'staff' and c.status = 'open' then update public.mg_complaints set status = 'in_review', assigned_to = coalesce(assigned_to, auth.uid()) where id = p_complaint; end if;
end $$;
-- customer escalates to a dispute if not satisfied; Robotik Fix support decides
create or replace function public.mg_complaint_escalate(p_complaint uuid) returns void language plpgsql security definer set search_path = public as $$
begin update public.mg_complaints set status = 'escalated' where id = p_complaint and owner = auth.uid() and status in ('open', 'in_review');
  if not found then raise exception 'Cannot escalate'; end if; perform public.mg_audit('complaint', p_complaint, 'escalated', '{}'); end $$;
-- support resolves; a refund outcome goes through the refund maker-checker (finance approves)
create or replace function public.mg_complaint_resolve(p_complaint uuid, p_outcome text, p_resolution text, p_refund_kobo bigint default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.mg_complaints; rf uuid;
begin
  if not public.mg_has_role('support') then raise exception 'Needs the support role'; end if;
  select * into c from public.mg_complaints where id = p_complaint for update;
  if c.status in ('resolved', 'rejected') then raise exception 'Already closed'; end if;
  if p_outcome not in ('resolved', 'rejected') or coalesce(btrim(p_resolution), '') = '' then raise exception 'Outcome and explanation required'; end if;
  if coalesce(p_refund_kobo, 0) > 0 then
    if c.payment_id is null then raise exception 'No payment linked to refund'; end if;
    rf := public.mg_refund_request(c.payment_id, p_refund_kobo, 'Complaint ' || left(p_complaint::text, 8) || ': ' || left(p_resolution, 200));
    update public.mg_refunds set complaint_id = p_complaint where id = rf;
  end if;
  update public.mg_complaints set status = p_outcome, resolution = p_resolution, refund_id = rf, closed_at = now() where id = p_complaint;
  insert into public.mg_complaint_messages(complaint_id, role, body) values (p_complaint, 'staff', 'Decision: ' || p_resolution || case when rf is not null then ' A refund has been sent for finance approval.' else '' end);
  perform public.mg_audit('complaint', p_complaint, p_outcome, jsonb_build_object('refund', rf));
  return jsonb_build_object('refund', rf);
end $$;

-- ---------- licensed insurance partners; sales stay OFF until regulatory clearance is approved ----------
create table if not exists public.mg_insurance_partners(
  id uuid primary key default gen_random_uuid(), name text not null, kind text not null check (kind in ('insurer', 'broker', 'agent', 'insurtech_platform')),
  naicom_licence text not null check (length(naicom_licence) between 3 and 60), licence_expires date not null, adapter text check (adapter in ('mycover', 'curacel', 'manual')),
  checkout_url text not null check (checkout_url ~ '^https://'), status text not null default 'pending' check (status in ('pending', 'approved', 'suspended')), created_at timestamptz not null default now());
create table if not exists public.mg_insurance_referrals(
  id uuid primary key default gen_random_uuid(), owner uuid not null default auth.uid() references auth.users(id), partner_id uuid not null references public.mg_insurance_partners(id),
  product text not null check (product in ('third_party', 'comprehensive')), vehicle jsonb not null default '{}', status text not null default 'referred' check (status in ('referred', 'quoted', 'policy_issued', 'cancelled')),
  partner_ref text, policy_number text, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
alter table public.mg_insurance_partners enable row level security; alter table public.mg_insurance_referrals enable row level security;
revoke all on public.mg_insurance_partners, public.mg_insurance_referrals from public, anon, authenticated;
grant select on public.mg_insurance_partners, public.mg_insurance_referrals to authenticated;
create policy ip_read on public.mg_insurance_partners for select to authenticated using (status = 'approved' or public.mg_is_staff());
create policy ir_read on public.mg_insurance_referrals for select to authenticated using (owner = auth.uid() or public.mg_is_staff());
create or replace function public.mg_insurance_partner_add(p_name text, p_kind text, p_licence text, p_expires date, p_adapter text, p_url text) returns uuid language plpgsql security definer set search_path = public as $$
declare i uuid;
begin
  if not public.mg_has_role('verification') then raise exception 'Needs the verification role'; end if;
  insert into public.mg_insurance_partners(name, kind, naicom_licence, licence_expires, adapter, checkout_url) values (p_name, p_kind, p_licence, p_expires, p_adapter, p_url) returning id into i;
  perform public.mg_request_approval('insurance_partner', jsonb_build_object('partner', i), 'admin', 'Approve licensed insurance partner ' || p_name || ' (NAICOM ' || p_licence || ')');
  return i;
end $$;
create or replace function public.mg_exec_insurance_partner(x jsonb, a uuid, ok boolean) returns jsonb language plpgsql security definer set search_path = public as $$
begin update public.mg_insurance_partners set status = case when ok then 'approved' else 'suspended' end where id = (x->>'partner')::uuid; return x; end $$;
-- the master switch: admin maker with the regulator's clearance reference → different admin checker
create or replace function public.mg_insurance_sales_set(p_enabled boolean, p_clearance_ref text) returns uuid language plpgsql security definer set search_path = public as $$
begin
  if not public.mg_has_role('admin') then raise exception 'Admin only'; end if;
  if p_enabled and coalesce(btrim(p_clearance_ref), '') = '' then raise exception 'Regulatory clearance reference required to activate insurance sales'; end if;
  return public.mg_request_approval('insurance_sales', jsonb_build_object('enabled', p_enabled, 'clearance_ref', p_clearance_ref), 'admin',
    case when p_enabled then 'ACTIVATE insurance sales — clearance ' || p_clearance_ref else 'Deactivate insurance sales' end);
end $$;
create or replace function public.mg_exec_insurance_sales(x jsonb, a uuid, ok boolean) returns jsonb language plpgsql security definer set search_path = public as $$
begin if not ok then return null; end if;
  update public.mg_settings set value = jsonb_build_object('enabled', (x->>'enabled')::boolean, 'clearance_ref', x->>'clearance_ref', 'approval', a), updated_at = now(), updated_by = auth.uid() where key = 'insurance_sales';
  return x; end $$;
revoke execute on function public.mg_exec_insurance_partner(jsonb, uuid, boolean), public.mg_exec_insurance_sales(jsonb, uuid, boolean) from public, anon, authenticated;
-- referral: MyGarage never takes the premium; the customer pays the licensed partner on the partner's own checkout
create or replace function public.mg_insurance_referral(p_partner uuid, p_product text, p_vehicle jsonb) returns table(referral_id uuid, checkout_url text) language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare pt public.mg_insurance_partners; i uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not coalesce((public.mg_setting('insurance_sales')->>'enabled')::boolean, false) then raise exception 'Insurance sales are not active: regulatory clearance pending. Verify cover at askniid.org'; end if;
  select * into pt from public.mg_insurance_partners where id = p_partner;
  if pt.id is null or pt.status <> 'approved' then raise exception 'Partner not approved'; end if;
  if pt.licence_expires < current_date then raise exception 'Partner licence expired'; end if;
  insert into public.mg_insurance_referrals(partner_id, product, vehicle) values (p_partner, p_product, coalesce(p_vehicle, '{}')) returning id into i;
  return query select i, pt.checkout_url || case when position('?' in pt.checkout_url) > 0 then '&' else '?' end || 'ref=' || i::text;
end $$;
create or replace function public.mg_insurance_referral_update(p_referral uuid, p_status text, p_partner_ref text, p_policy text) returns void language plpgsql security definer set search_path = public as $$
begin if not public.mg_is_service() then raise exception 'Service only'; end if;
  update public.mg_insurance_referrals set status = p_status, partner_ref = coalesce(p_partner_ref, partner_ref), policy_number = coalesce(p_policy, policy_number), updated_at = now() where id = p_referral; end $$;
revoke execute on function public.mg_insurance_referral_update(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.mg_insurance_referral_update(uuid, text, text, text) to service_role;

-- ---------- public view: verified + licences valid, with rating ----------
create or replace view public.mg_public_providers as
  select p.id, p.name, p.category, p.area, p.address, p.phone, p.whatsapp, p.services, p.verified_at,
    (select round(avg(r.rating)::numeric, 1) from public.mg_reviews r where r.provider_id = p.id and r.status = 'published') as rating,
    (select count(*) from public.mg_reviews r where r.provider_id = p.id and r.status = 'published') as reviews
  from public.mg_providers p where p.status = 'verified' and public.mg_provider_compliant(p.id);
grant select on public.mg_public_providers to anon, authenticated;
create or replace view public.mg_public_reviews as
  select r.id, r.provider_id, r.rating, r.body, r.provider_reply, r.created_at from public.mg_reviews r join public.mg_providers p on p.id = r.provider_id
  where r.status = 'published' and p.status = 'verified';
grant select on public.mg_public_reviews to anon, authenticated;
commit;

-- ===== 19_data_protection.sql =====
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
