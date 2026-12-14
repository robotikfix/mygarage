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
    perform public.mg_notify(null, 'mg_delivery_otp', jsonb_build_array(d.recipient_name, d.description, code), 'otp:' || p_delivery || ':' || extract(epoch from now())::bigint, '[]', d.recipient_phone);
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
