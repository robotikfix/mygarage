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
