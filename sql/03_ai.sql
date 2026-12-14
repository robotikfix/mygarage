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
