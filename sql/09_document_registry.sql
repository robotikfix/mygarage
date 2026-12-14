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
