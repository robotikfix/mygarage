-- MyGarage v4.0 full install (01–14). Run once on a NEW, separate MyGarage Supabase project.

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
