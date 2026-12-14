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
