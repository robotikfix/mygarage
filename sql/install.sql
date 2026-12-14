-- Robotik MyGarage v3.9 — consolidated install for a NEW, SEPARATE MyGarage Supabase project.
-- Never run on the HQ, Fleet Cloud or Partner Cloud projects. Run once, in this order (this file = 01..05 joined).
-- Existing v2.x pilot projects already have 01–04: run only 05_connect.sql.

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
