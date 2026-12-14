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
