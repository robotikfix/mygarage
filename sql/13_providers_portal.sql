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
