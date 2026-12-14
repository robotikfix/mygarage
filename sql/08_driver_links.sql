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
