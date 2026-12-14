-- Robotik Connect, phase 1 — run in the SEPARATE MyGarage Supabase project, after cloud.sql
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
  status text not null, note text check (length(coalesce(note,'')) <= 2000), amount numeric(14,2),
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
-- status/amount on the request follow the latest event (server-side, so clients cannot edit them directly)
create or replace function public.rc_apply_event() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.rc_requests set status = new.status, amount = coalesce(new.amount, amount), updated_at = now() where id = new.request_id;
  return new;
end $$;
drop trigger if exists rc_apply_event on public.rc_events;
create trigger rc_apply_event after insert on public.rc_events for each row execute function public.rc_apply_event();
commit;
