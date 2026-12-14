-- 18 Provider licences and accreditation, licensed-insurance partners (sales OFF until regulatory clearance),
--    provider verification by maker-checker, ratings & reviews, complaints and disputes (v4.1).
begin;
-- ---------- category-specific licence requirements (defaults: confirm with counsel before launch) ----------
create table if not exists public.mg_licence_requirements(
  category text not null, licence_type text not null, issuer text not null, required boolean not null default true, note text, primary key (category, licence_type));
insert into public.mg_licence_requirements(category, licence_type, issuer, required, note) values
  ('Insurance agent', 'NAICOM licence (agent/broker)', 'National Insurance Commission (NAICOM)', true, 'Required to sell insurance or collect premiums'),
  ('Driving school', 'Driving school accreditation (DSSP)', 'Federal Road Safety Corps (FRSC)', true, 'Driving School Standardisation Programme'),
  ('Vehicle papers agent', 'Motor licensing agent accreditation', 'State motor vehicle administration agency (e.g. Lagos MVAA)', true, 'Agents processing vehicle papers'),
  ('Towing', 'Towing / recovery operator permit', 'State traffic or transport authority', true, 'Confirm the issuing agency per state'),
  ('AC specialist', 'Refrigerant handling certificate', 'Recognised refrigeration training body', false, 'Recommended'),
  ('Mechanic workshop', 'Trade / artisan certification', 'Trade association or NABTEB/NBTE certificate', false, 'Recommended'),
  ('Auto electrician', 'Trade / artisan certification', 'Trade association or NABTEB/NBTE certificate', false, 'Recommended')
on conflict do nothing;
create table if not exists public.mg_provider_licences(
  id uuid primary key default gen_random_uuid(), provider_id uuid not null references public.mg_providers(id) on delete cascade,
  licence_type text not null check (length(licence_type) <= 80), licence_number text not null check (length(licence_number) between 2 and 60), issuer text not null check (length(issuer) <= 120),
  issued_on date, expires_on date, storage_path text not null,
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected', 'expired')), status_reason text, verified_by uuid, verified_at timestamptz,
  created_at timestamptz not null default now());
alter table public.mg_licence_requirements enable row level security; alter table public.mg_provider_licences enable row level security;
revoke all on public.mg_licence_requirements, public.mg_provider_licences from public, anon, authenticated;
grant select on public.mg_licence_requirements to anon, authenticated;
grant select, insert on public.mg_provider_licences to authenticated;
create policy lr_read on public.mg_licence_requirements for select to anon, authenticated using (true);
create policy pl_read on public.mg_provider_licences for select to authenticated using (public.mg_is_provider_member(provider_id) or public.mg_is_staff());
create policy pl_ins on public.mg_provider_licences for insert to authenticated with check (public.mg_is_provider_member(provider_id) and status = 'pending' and verified_by is null and storage_path like provider_id::text || '/%');
create or replace function public.mg_provider_compliant(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.mg_providers pr join public.mg_licence_requirements r on r.category = pr.category and r.required
    where pr.id = p and not exists (select 1 from public.mg_provider_licences l where l.provider_id = p and l.licence_type = r.licence_type and l.status = 'verified' and (l.expires_on is null or l.expires_on >= current_date))) $$;
-- licence check by verification staff (single step: it records evidence; listing the provider is the maker-checker step)
create or replace function public.mg_licence_review(p_licence uuid, p_ok boolean, p_reason text default null) returns void language plpgsql security definer set search_path = public as $$
declare l public.mg_provider_licences;
begin
  if not public.mg_has_role('verification') then raise exception 'Needs the verification role'; end if;
  select * into l from public.mg_provider_licences where id = p_licence for update;
  if l.id is null or l.status <> 'pending' then raise exception 'Licence is not pending'; end if;
  if not p_ok and coalesce(btrim(p_reason), '') = '' then raise exception 'Give a reason'; end if;
  if p_ok and l.expires_on is not null and l.expires_on < current_date then raise exception 'Licence already expired'; end if;
  update public.mg_provider_licences set status = case when p_ok then 'verified' else 'rejected' end, status_reason = p_reason, verified_by = auth.uid(), verified_at = now() where id = p_licence;
  perform public.mg_audit('licence', p_licence, case when p_ok then 'verified' else 'rejected' end, jsonb_build_object('reason', p_reason));
end $$;
-- daily: expired licences → provider hidden until renewed
create or replace function public.mg_expire_licences() returns int language plpgsql security definer set search_path = public as $$
declare n int; r record;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  update public.mg_provider_licences set status = 'expired' where status = 'verified' and expires_on < current_date; get diagnostics n = row_count;
  for r in select distinct p.id, p.applicant, p.name from public.mg_providers p where p.status = 'verified' and not public.mg_provider_compliant(p.id) loop
    perform public.mg_notify(r.applicant, 'mg_provider_status', jsonb_build_array(r.name, 'hidden', 'A required licence has expired. Upload the renewed licence.'), 'licexp:' || r.id || ':' || current_date);
  end loop;
  return n;
end $$;
revoke execute on function public.mg_expire_licences() from public, anon, authenticated; grant execute on function public.mg_expire_licences() to service_role;

-- ---------- provider status by maker-checker (verification maker → verification checker) ----------
drop function if exists public.mg_set_provider_status(uuid, text, text);
create or replace function public.mg_set_provider_status(p_provider uuid, p_status text, p_reason text default null) returns uuid language plpgsql security definer set search_path = public as $$
declare pr public.mg_providers;
begin
  if not public.mg_has_role('verification') then raise exception 'Needs the verification role'; end if;
  if p_status not in ('verified', 'suspended', 'rejected', 'pending') then raise exception 'Invalid status'; end if;
  if p_status in ('suspended', 'rejected') and coalesce(btrim(p_reason), '') = '' then raise exception 'Give a reason'; end if;
  select * into pr from public.mg_providers where id = p_provider; if pr.id is null then raise exception 'Not found'; end if;
  if p_status = 'verified' then
    if not exists (select 1 from public.mg_provider_docs where provider_id = p_provider and kind in ('CAC certificate', 'Owner ID')) then raise exception 'Verification needs a CAC certificate or owner ID on file'; end if;
    if not public.mg_provider_compliant(p_provider) then raise exception 'Required licence for % not verified: %', pr.category,
      (select string_agg(licence_type, ', ') from public.mg_licence_requirements where category = pr.category and required); end if;
  end if;
  return public.mg_request_approval('provider_status', jsonb_build_object('provider', p_provider, 'status', p_status, 'reason', p_reason), 'verification',
    pr.name || ' → ' || p_status || coalesce(' (' || p_reason || ')', ''));
end $$;
create or replace function public.mg_exec_provider_status(x jsonb, a uuid, ok boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare pr public.mg_providers; st text := x->>'status'; why text := x->>'reason'; p uuid := (x->>'provider')::uuid;
begin
  if not ok then return null; end if;
  if st = 'verified' and not public.mg_provider_compliant(p) then raise exception 'Licences no longer valid'; end if;
  update public.mg_providers set status = st, status_reason = why, verified_at = case when st = 'verified' then now() else verified_at end,
    verified_by = case when st = 'verified' then auth.uid() else verified_by end, updated_at = now() where id = p returning * into pr;
  perform public.mg_audit('provider', p, 'status:' || st, jsonb_build_object('reason', why, 'approval', a));
  perform public.mg_notify(pr.applicant, 'mg_provider_status', jsonb_build_array(pr.name, st, coalesce(why, '')), 'provider:' || p || ':' || st || ':' || extract(epoch from now())::bigint);
  return jsonb_build_object('provider', p, 'status', st);
end $$;
revoke execute on function public.mg_exec_provider_status(jsonb, uuid, boolean) from public, anon, authenticated;

-- ---------- ratings & reviews (only for a completed booking, one each, within 60 days) ----------
create table if not exists public.mg_reviews(
  id uuid primary key default gen_random_uuid(), booking_id uuid not null unique references public.mg_bookings(id), provider_id uuid not null references public.mg_providers(id),
  owner uuid not null default auth.uid() references auth.users(id), rating int not null check (rating between 1 and 5), body text check (length(body) <= 1000),
  status text not null default 'published' check (status in ('published', 'hidden')), hidden_reason text, provider_reply text check (length(provider_reply) <= 1000),
  created_at timestamptz not null default now());
alter table public.mg_reviews enable row level security;
revoke all on public.mg_reviews from public, anon, authenticated;
grant select on public.mg_reviews to anon, authenticated; grant insert on public.mg_reviews to authenticated;
create policy rv_public on public.mg_reviews for select to anon, authenticated using (status = 'published' or owner = auth.uid() or public.mg_is_staff() or public.mg_is_provider_member(provider_id));
create policy rv_ins on public.mg_reviews for insert to authenticated with check (owner = auth.uid() and status = 'published' and provider_reply is null and exists (
  select 1 from public.mg_bookings b where b.id = booking_id and b.owner = auth.uid() and b.provider_id = mg_reviews.provider_id and b.status = 'Completed' and b.updated_at > now() - interval '60 days'));
create or replace function public.mg_review_reply(p_review uuid, p_reply text) returns void language plpgsql security definer set search_path = public as $$
begin update public.mg_reviews set provider_reply = left(p_reply, 1000) where id = p_review and public.mg_is_provider_member(provider_id) and provider_reply is null;
  if not found then raise exception 'Not your review or already replied'; end if; end $$;
create or replace function public.mg_review_moderate(p_review uuid, p_hide boolean, p_reason text) returns void language plpgsql security definer set search_path = public as $$
begin if not public.mg_has_role('support') then raise exception 'Needs the support role'; end if;
  if p_hide and coalesce(btrim(p_reason), '') = '' then raise exception 'Give a reason'; end if;
  update public.mg_reviews set status = case when p_hide then 'hidden' else 'published' end, hidden_reason = p_reason where id = p_review;
  perform public.mg_audit('review', p_review, case when p_hide then 'hidden' else 'published' end, jsonb_build_object('reason', p_reason)); end $$;

-- ---------- complaints and disputes ----------
create table if not exists public.mg_complaints(
  id uuid primary key default gen_random_uuid(), owner uuid not null default auth.uid() references auth.users(id),
  provider_id uuid references public.mg_providers(id), booking_id uuid references public.mg_bookings(id), payment_id uuid references public.mg_payments(id), delivery_id uuid references public.mg_deliveries(id),
  category text not null check (category in ('Poor workmanship', 'Overcharging', 'No-show / delay', 'Damage to vehicle', 'Payment problem', 'Delivery problem', 'Rude conduct', 'Privacy', 'Other')),
  description text not null check (length(description) between 10 and 2000), desired_outcome text check (length(desired_outcome) <= 300),
  status text not null default 'open' check (status in ('open', 'in_review', 'escalated', 'resolved', 'rejected')),
  resolution text, refund_id uuid references public.mg_refunds(id), assigned_to uuid, sla_due timestamptz not null default now() + interval '7 days',
  created_at timestamptz not null default now(), closed_at timestamptz);
create table if not exists public.mg_complaint_messages(
  id bigint generated always as identity primary key, complaint_id uuid not null references public.mg_complaints(id) on delete cascade, author uuid not null default auth.uid(),
  role text not null check (role in ('customer', 'provider', 'staff')), body text not null check (length(body) between 1 and 2000), internal boolean not null default false, at timestamptz not null default now());
alter table public.mg_complaints enable row level security; alter table public.mg_complaint_messages enable row level security;
revoke all on public.mg_complaints, public.mg_complaint_messages from public, anon, authenticated;
grant select on public.mg_complaints, public.mg_complaint_messages to authenticated;
create policy cp_read on public.mg_complaints for select to authenticated using (owner = auth.uid() or public.mg_is_staff() or (provider_id is not null and public.mg_is_provider_member(provider_id)));
create policy cm_read on public.mg_complaint_messages for select to authenticated using (exists (select 1 from public.mg_complaints c where c.id = complaint_id and
  (public.mg_is_staff() or (not internal and (c.owner = auth.uid() or (c.provider_id is not null and public.mg_is_provider_member(c.provider_id)))))));
create or replace function public.mg_complaint_open(p_category text, p_description text, p_booking uuid default null, p_payment uuid default null, p_delivery uuid default null, p_outcome text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare prov uuid; i uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_booking is not null then select provider_id into prov from public.mg_bookings where id = p_booking and owner = auth.uid(); if prov is null then raise exception 'Not your booking'; end if; end if;
  if p_payment is not null then
    if not exists (select 1 from public.mg_payments where id = p_payment and owner = auth.uid()) then raise exception 'Not your payment'; end if;
    select coalesce(prov, q.provider_id) into prov from public.mg_payments p left join public.mg_quotations q on q.id = p.quotation_id where p.id = p_payment;
  end if;
  if p_delivery is not null and not exists (select 1 from public.mg_deliveries where id = p_delivery and owner = auth.uid()) then raise exception 'Not your delivery'; end if;
  if p_payment is null and p_booking is not null then select p.id into p_payment from public.mg_payments p join public.mg_quotations q on q.id = p.quotation_id where q.booking_id = p_booking and p.status in ('success', 'partially_refunded') limit 1; end if;
  insert into public.mg_complaints(provider_id, booking_id, payment_id, delivery_id, category, description, desired_outcome, sla_due)
    values (prov, p_booking, p_payment, p_delivery, p_category, p_description, p_outcome, now() + make_interval(days => coalesce((public.mg_setting('complaint_sla_days'))::int, 7))) returning id into i;
  insert into public.mg_complaint_messages(complaint_id, role, body) values (i, 'customer', p_description);
  perform public.mg_audit('complaint', i, 'opened', jsonb_build_object('category', p_category));
  return i;
end $$;
create or replace function public.mg_complaint_message(p_complaint uuid, p_body text, p_internal boolean default false) returns void language plpgsql security definer set search_path = public as $$
declare c public.mg_complaints; r text;
begin
  select * into c from public.mg_complaints where id = p_complaint;
  r := case when public.mg_has_role('support') then 'staff' when c.owner = auth.uid() then 'customer' when c.provider_id is not null and public.mg_is_provider_member(c.provider_id) then 'provider' end;
  if r is null then raise exception 'Not allowed'; end if;
  if c.status in ('resolved', 'rejected') then raise exception 'Complaint is closed'; end if;
  insert into public.mg_complaint_messages(complaint_id, role, body, internal) values (p_complaint, r, p_body, r = 'staff' and p_internal);
  if r = 'staff' and c.status = 'open' then update public.mg_complaints set status = 'in_review', assigned_to = coalesce(assigned_to, auth.uid()) where id = p_complaint; end if;
end $$;
-- customer escalates to a dispute if not satisfied; Robotik Fix support decides
create or replace function public.mg_complaint_escalate(p_complaint uuid) returns void language plpgsql security definer set search_path = public as $$
begin update public.mg_complaints set status = 'escalated' where id = p_complaint and owner = auth.uid() and status in ('open', 'in_review');
  if not found then raise exception 'Cannot escalate'; end if; perform public.mg_audit('complaint', p_complaint, 'escalated', '{}'); end $$;
-- support resolves; a refund outcome goes through the refund maker-checker (finance approves)
create or replace function public.mg_complaint_resolve(p_complaint uuid, p_outcome text, p_resolution text, p_refund_kobo bigint default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.mg_complaints; rf uuid;
begin
  if not public.mg_has_role('support') then raise exception 'Needs the support role'; end if;
  select * into c from public.mg_complaints where id = p_complaint for update;
  if c.status in ('resolved', 'rejected') then raise exception 'Already closed'; end if;
  if p_outcome not in ('resolved', 'rejected') or coalesce(btrim(p_resolution), '') = '' then raise exception 'Outcome and explanation required'; end if;
  if coalesce(p_refund_kobo, 0) > 0 then
    if c.payment_id is null then raise exception 'No payment linked to refund'; end if;
    rf := public.mg_refund_request(c.payment_id, p_refund_kobo, 'Complaint ' || left(p_complaint::text, 8) || ': ' || left(p_resolution, 200));
    update public.mg_refunds set complaint_id = p_complaint where id = rf;
  end if;
  update public.mg_complaints set status = p_outcome, resolution = p_resolution, refund_id = rf, closed_at = now() where id = p_complaint;
  insert into public.mg_complaint_messages(complaint_id, role, body) values (p_complaint, 'staff', 'Decision: ' || p_resolution || case when rf is not null then ' A refund has been sent for finance approval.' else '' end);
  perform public.mg_audit('complaint', p_complaint, p_outcome, jsonb_build_object('refund', rf));
  return jsonb_build_object('refund', rf);
end $$;

-- ---------- licensed insurance partners; sales stay OFF until regulatory clearance is approved ----------
create table if not exists public.mg_insurance_partners(
  id uuid primary key default gen_random_uuid(), name text not null, kind text not null check (kind in ('insurer', 'broker', 'agent', 'insurtech_platform')),
  naicom_licence text not null check (length(naicom_licence) between 3 and 60), licence_expires date not null, adapter text check (adapter in ('mycover', 'curacel', 'manual')),
  checkout_url text not null check (checkout_url ~ '^https://'), status text not null default 'pending' check (status in ('pending', 'approved', 'suspended')), created_at timestamptz not null default now());
create table if not exists public.mg_insurance_referrals(
  id uuid primary key default gen_random_uuid(), owner uuid not null default auth.uid() references auth.users(id), partner_id uuid not null references public.mg_insurance_partners(id),
  product text not null check (product in ('third_party', 'comprehensive')), vehicle jsonb not null default '{}', status text not null default 'referred' check (status in ('referred', 'quoted', 'policy_issued', 'cancelled')),
  partner_ref text, policy_number text, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
alter table public.mg_insurance_partners enable row level security; alter table public.mg_insurance_referrals enable row level security;
revoke all on public.mg_insurance_partners, public.mg_insurance_referrals from public, anon, authenticated;
grant select on public.mg_insurance_partners, public.mg_insurance_referrals to authenticated;
create policy ip_read on public.mg_insurance_partners for select to authenticated using (status = 'approved' or public.mg_is_staff());
create policy ir_read on public.mg_insurance_referrals for select to authenticated using (owner = auth.uid() or public.mg_is_staff());
create or replace function public.mg_insurance_partner_add(p_name text, p_kind text, p_licence text, p_expires date, p_adapter text, p_url text) returns uuid language plpgsql security definer set search_path = public as $$
declare i uuid;
begin
  if not public.mg_has_role('verification') then raise exception 'Needs the verification role'; end if;
  insert into public.mg_insurance_partners(name, kind, naicom_licence, licence_expires, adapter, checkout_url) values (p_name, p_kind, p_licence, p_expires, p_adapter, p_url) returning id into i;
  perform public.mg_request_approval('insurance_partner', jsonb_build_object('partner', i), 'admin', 'Approve licensed insurance partner ' || p_name || ' (NAICOM ' || p_licence || ')');
  return i;
end $$;
create or replace function public.mg_exec_insurance_partner(x jsonb, a uuid, ok boolean) returns jsonb language plpgsql security definer set search_path = public as $$
begin update public.mg_insurance_partners set status = case when ok then 'approved' else 'suspended' end where id = (x->>'partner')::uuid; return x; end $$;
-- the master switch: admin maker with the regulator's clearance reference → different admin checker
create or replace function public.mg_insurance_sales_set(p_enabled boolean, p_clearance_ref text) returns uuid language plpgsql security definer set search_path = public as $$
begin
  if not public.mg_has_role('admin') then raise exception 'Admin only'; end if;
  if p_enabled and coalesce(btrim(p_clearance_ref), '') = '' then raise exception 'Regulatory clearance reference required to activate insurance sales'; end if;
  return public.mg_request_approval('insurance_sales', jsonb_build_object('enabled', p_enabled, 'clearance_ref', p_clearance_ref), 'admin',
    case when p_enabled then 'ACTIVATE insurance sales — clearance ' || p_clearance_ref else 'Deactivate insurance sales' end);
end $$;
create or replace function public.mg_exec_insurance_sales(x jsonb, a uuid, ok boolean) returns jsonb language plpgsql security definer set search_path = public as $$
begin if not ok then return null; end if;
  update public.mg_settings set value = jsonb_build_object('enabled', (x->>'enabled')::boolean, 'clearance_ref', x->>'clearance_ref', 'approval', a), updated_at = now(), updated_by = auth.uid() where key = 'insurance_sales';
  return x; end $$;
revoke execute on function public.mg_exec_insurance_partner(jsonb, uuid, boolean), public.mg_exec_insurance_sales(jsonb, uuid, boolean) from public, anon, authenticated;
-- referral: MyGarage never takes the premium; the customer pays the licensed partner on the partner's own checkout
create or replace function public.mg_insurance_referral(p_partner uuid, p_product text, p_vehicle jsonb) returns table(referral_id uuid, checkout_url text) language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare pt public.mg_insurance_partners; i uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not coalesce((public.mg_setting('insurance_sales')->>'enabled')::boolean, false) then raise exception 'Insurance sales are not active: regulatory clearance pending. Verify cover at askniid.org'; end if;
  select * into pt from public.mg_insurance_partners where id = p_partner;
  if pt.id is null or pt.status <> 'approved' then raise exception 'Partner not approved'; end if;
  if pt.licence_expires < current_date then raise exception 'Partner licence expired'; end if;
  insert into public.mg_insurance_referrals(partner_id, product, vehicle) values (p_partner, p_product, coalesce(p_vehicle, '{}')) returning id into i;
  return query select i, pt.checkout_url || case when position('?' in pt.checkout_url) > 0 then '&' else '?' end || 'ref=' || i::text;
end $$;
create or replace function public.mg_insurance_referral_update(p_referral uuid, p_status text, p_partner_ref text, p_policy text) returns void language plpgsql security definer set search_path = public as $$
begin if not public.mg_is_service() then raise exception 'Service only'; end if;
  update public.mg_insurance_referrals set status = p_status, partner_ref = coalesce(p_partner_ref, partner_ref), policy_number = coalesce(p_policy, policy_number), updated_at = now() where id = p_referral; end $$;
revoke execute on function public.mg_insurance_referral_update(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.mg_insurance_referral_update(uuid, text, text, text) to service_role;

-- ---------- public view: verified + licences valid, with rating ----------
create or replace view public.mg_public_providers as
  select p.id, p.name, p.category, p.area, p.address, p.phone, p.whatsapp, p.services, p.verified_at,
    (select round(avg(r.rating)::numeric, 1) from public.mg_reviews r where r.provider_id = p.id and r.status = 'published') as rating,
    (select count(*) from public.mg_reviews r where r.provider_id = p.id and r.status = 'published') as reviews
  from public.mg_providers p where p.status = 'verified' and public.mg_provider_compliant(p.id);
grant select on public.mg_public_providers to anon, authenticated;
create or replace view public.mg_public_reviews as
  select r.id, r.provider_id, r.rating, r.body, r.provider_reply, r.created_at from public.mg_reviews r join public.mg_providers p on p.id = r.provider_id
  where r.status = 'published' and p.status = 'verified';
grant select on public.mg_public_reviews to anon, authenticated;
commit;
