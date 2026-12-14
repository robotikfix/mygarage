-- 14 Commerce (v4.0): service catalogue, bookings, quotations, Paystack payments, refunds, reconciliation.
-- Money moves only on server events: payments are created by the pay-init function and confirmed by the
-- verified Paystack webhook; customers and staff cannot mark anything Paid by hand.
begin;
create table if not exists public.mg_services_catalog(
  id uuid primary key default gen_random_uuid(), provider_id uuid not null references public.mg_providers(id) on delete cascade,
  name text not null check (length(name) between 2 and 100), price numeric(14,2) check (price >= 0), duration_min int check (duration_min between 5 and 1440), active boolean not null default true);
create table if not exists public.mg_bookings(
  id uuid primary key default gen_random_uuid(), owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  provider_id uuid not null references public.mg_providers(id), service_id uuid references public.mg_services_catalog(id),
  vehicle jsonb not null default '{}', slot_at timestamptz not null, notes text check (length(notes) <= 1000),
  status text not null default 'Requested' check (status in ('Requested', 'Confirmed', 'In progress', 'Completed', 'Cancelled', 'No-show')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.mg_quotations(
  id uuid primary key default gen_random_uuid(), provider_id uuid not null references public.mg_providers(id), owner uuid not null references auth.users(id),
  booking_id uuid references public.mg_bookings(id), renewal_id uuid references public.rc_requests(id),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 50),
  vat_rate numeric(5,2) not null default 7.5 check (vat_rate between 0 and 30), subtotal numeric(14,2), vat numeric(14,2), total numeric(14,2),
  status text not null default 'Draft' check (status in ('Draft', 'Sent', 'Accepted', 'Declined', 'Expired', 'Paid')),
  valid_until date not null default (current_date + 7), created_by uuid not null default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.mg_payments(
  id uuid primary key default gen_random_uuid(), owner uuid not null references auth.users(id), quotation_id uuid references public.mg_quotations(id), renewal_id uuid references public.rc_requests(id),
  amount_kobo bigint not null check (amount_kobo > 0), currency text not null default 'NGN', gateway text not null default 'paystack' check (gateway in ('paystack', 'cash', 'transfer')),
  reference text not null unique, status text not null default 'initialized' check (status in ('initialized', 'success', 'failed', 'abandoned', 'refunded', 'partially_refunded')),
  paid_at timestamptz, channel text, verified_at timestamptz, recorded_by uuid, raw jsonb, created_at timestamptz not null default now(),
  check ((quotation_id is null) <> (renewal_id is null)));
create table if not exists public.mg_refunds(
  id uuid primary key default gen_random_uuid(), payment_id uuid not null references public.mg_payments(id), amount_kobo bigint not null check (amount_kobo > 0),
  reason text not null check (length(reason) between 3 and 300), status text not null default 'pending' check (status in ('pending', 'processing', 'processed', 'failed')),
  gateway_ref text, requested_by uuid not null default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.mg_ledger(id bigint generated always as identity primary key, at timestamptz not null default now(), payment_id uuid references public.mg_payments(id), refund_id uuid references public.mg_refunds(id),
  entry text not null check (entry in ('charge', 'fee', 'refund', 'settlement')), amount_kobo bigint not null, note text);
create table if not exists public.mg_settlements(id uuid primary key default gen_random_uuid(), gateway_id text unique not null, settled_at timestamptz, total_kobo bigint, fees_kobo bigint, raw jsonb, imported_at timestamptz not null default now());
create table if not exists public.mg_settlement_items(settlement_id uuid references public.mg_settlements(id) on delete cascade, reference text not null, amount_kobo bigint not null, fees_kobo bigint, primary key (settlement_id, reference));

alter table public.mg_services_catalog enable row level security; alter table public.mg_bookings enable row level security; alter table public.mg_quotations enable row level security;
alter table public.mg_payments enable row level security; alter table public.mg_refunds enable row level security; alter table public.mg_ledger enable row level security;
alter table public.mg_settlements enable row level security; alter table public.mg_settlement_items enable row level security;
revoke all on public.mg_services_catalog, public.mg_bookings, public.mg_quotations, public.mg_payments, public.mg_refunds, public.mg_ledger, public.mg_settlements, public.mg_settlement_items from public, anon, authenticated;
grant select on public.mg_services_catalog to anon, authenticated;
grant insert, update on public.mg_services_catalog to authenticated;
grant select, insert on public.mg_bookings to authenticated;
grant select, insert on public.mg_quotations to authenticated;
grant update (items, vat_rate, valid_until) on public.mg_quotations to authenticated;
grant select on public.mg_payments, public.mg_refunds to authenticated;
grant select on public.mg_ledger, public.mg_settlements, public.mg_settlement_items to authenticated;
create policy cat_read on public.mg_services_catalog for select to anon, authenticated using (active and provider_id in (select id from public.mg_public_providers));
create policy cat_read_member on public.mg_services_catalog for select to authenticated using (public.mg_is_provider_member(provider_id));
create policy cat_write on public.mg_services_catalog for insert to authenticated with check (public.mg_is_provider_member(provider_id));
create policy cat_upd on public.mg_services_catalog for update to authenticated using (public.mg_is_provider_member(provider_id)) with check (public.mg_is_provider_member(provider_id));
create policy bk_read on public.mg_bookings for select to authenticated using (owner = auth.uid() or public.mg_is_provider_member(provider_id) or public.mg_is_staff());
create policy bk_new on public.mg_bookings for insert to authenticated with check (owner = auth.uid() and status = 'Requested' and slot_at > now() and exists (select 1 from public.mg_providers p where p.id = provider_id and p.status = 'verified'));
create policy q_read on public.mg_quotations for select to authenticated using ((owner = auth.uid() and status <> 'Draft') or public.mg_is_provider_member(provider_id) or public.mg_is_staff());
create policy q_new on public.mg_quotations for insert to authenticated with check (public.mg_is_provider_member(provider_id) and status = 'Draft' and created_by = auth.uid());
create policy q_edit on public.mg_quotations for update to authenticated using (public.mg_is_provider_member(provider_id) and status = 'Draft') with check (status = 'Draft');
create policy pay_read on public.mg_payments for select to authenticated using (owner = auth.uid() or public.mg_is_staff());
create policy ref_read on public.mg_refunds for select to authenticated using (public.mg_is_staff() or exists (select 1 from public.mg_payments p where p.id = payment_id and p.owner = auth.uid()));
create policy led_read on public.mg_ledger for select to authenticated using (public.mg_is_staff());
create policy set_read on public.mg_settlements for select to authenticated using (public.mg_is_staff());
create policy seti_read on public.mg_settlement_items for select to authenticated using (public.mg_is_staff());

-- quotation totals are always computed by the server
create or replace function public.mg_quote_totals() returns trigger language plpgsql as $$
declare st numeric := 0; it jsonb;
begin
  for it in select * from jsonb_array_elements(new.items) loop
    if coalesce((it->>'qty')::numeric, 0) <= 0 or coalesce((it->>'unit')::numeric, -1) < 0 or length(coalesce(it->>'desc', '')) not between 1 and 200 then raise exception 'Each line needs a description, quantity > 0 and price >= 0'; end if;
    st := st + round((it->>'qty')::numeric * (it->>'unit')::numeric, 2);
  end loop;
  new.subtotal := st; new.vat := round(st * new.vat_rate / 100, 2); new.total := new.subtotal + new.vat; new.updated_at := now(); return new;
end $$;
drop trigger if exists mg_quote_totals on public.mg_quotations;
create trigger mg_quote_totals before insert or update of items, vat_rate on public.mg_quotations for each row execute function public.mg_quote_totals();

-- a quotation must answer the customer's own booking with that provider (no unsolicited quotes to strangers)
create or replace function public.mg_quote_target() returns trigger language plpgsql security definer set search_path = public as $$
declare b public.mg_bookings;
begin
  if new.booking_id is null then raise exception 'A quotation must be for a booking'; end if;
  select * into b from public.mg_bookings where id = new.booking_id;
  if b.id is null or b.owner <> new.owner or b.provider_id <> new.provider_id then raise exception 'Quotation does not match the booking'; end if;
  if b.status in ('Cancelled', 'No-show') then raise exception 'Booking is closed'; end if;
  return new;
end $$;
drop trigger if exists mg_quote_target on public.mg_quotations;
create trigger mg_quote_target before insert on public.mg_quotations for each row execute function public.mg_quote_target();

-- booking lifecycle
create or replace function public.mg_booking_set(p_booking uuid, p_status text) returns void language plpgsql security definer set search_path = public as $$
declare b public.mg_bookings; prov boolean; ok boolean;
begin
  select * into b from public.mg_bookings where id = p_booking for update; if b.id is null then raise exception 'Not found'; end if;
  prov := public.mg_is_provider_member(b.provider_id) or public.mg_is_staff();
  ok := (b.owner = auth.uid() and p_status = 'Cancelled' and b.status in ('Requested', 'Confirmed'))
     or (prov and (b.status, p_status) in (('Requested', 'Confirmed'), ('Requested', 'Cancelled'), ('Confirmed', 'In progress'), ('Confirmed', 'Cancelled'), ('Confirmed', 'No-show'), ('In progress', 'Completed')));
  if not ok then raise exception 'Cannot change booking from % to %', b.status, p_status; end if;
  update public.mg_bookings set status = p_status, updated_at = now() where id = p_booking;
  perform public.mg_audit('booking', p_booking, 'status:' || p_status, '{}', b.owner);
  perform public.mg_notify(b.owner, 'mg_booking_update', jsonb_build_array((select name from public.mg_providers where id = b.provider_id), to_char(b.slot_at at time zone 'Africa/Lagos', 'DD Mon HH24:MI'), p_status), 'booking:' || p_booking || ':' || p_status);
end $$;

-- quotation lifecycle
create or replace function public.mg_quote_send(p_quote uuid) returns void language plpgsql security definer set search_path = public as $$
declare q public.mg_quotations;
begin
  select * into q from public.mg_quotations where id = p_quote for update;
  if q.id is null or not (public.mg_is_provider_member(q.provider_id) or public.mg_is_staff()) then raise exception 'Not allowed'; end if;
  if q.status <> 'Draft' then raise exception 'Only drafts can be sent'; end if;
  update public.mg_quotations set status = 'Sent', updated_at = now() where id = p_quote;
  perform public.mg_audit('quotation', p_quote, 'sent', jsonb_build_object('total', q.total), q.owner);
  perform public.mg_notify(q.owner, 'mg_quote_ready', jsonb_build_array((select name from public.mg_providers where id = q.provider_id), to_char(q.total, 'FM999,999,990.00'), to_char(q.valid_until, 'DD Mon YYYY')),
    'quote:' || p_quote, jsonb_build_array(jsonb_build_object('payload', 'QUOTE_ACCEPT:' || p_quote), jsonb_build_object('payload', 'QUOTE_DECLINE:' || p_quote)));
end $$;
create or replace function public.mg_quote_respond_as(p_user uuid, p_quote uuid, p_accept boolean) returns text language plpgsql security definer set search_path = public as $$
declare q public.mg_quotations;
begin
  select * into q from public.mg_quotations where id = p_quote for update;
  if q.id is null or q.owner <> p_user then raise exception 'Not your quotation'; end if;
  if q.status <> 'Sent' then return 'This quotation is already ' || lower(q.status) || '.'; end if;
  if q.valid_until < current_date then update public.mg_quotations set status = 'Expired' where id = p_quote; return 'This quotation has expired.'; end if;
  update public.mg_quotations set status = case when p_accept then 'Accepted' else 'Declined' end, updated_at = now() where id = p_quote;
  perform public.mg_audit('quotation', p_quote, case when p_accept then 'accepted' else 'declined' end, '{}', q.owner);
  return case when p_accept then 'Quotation accepted. You can now pay in MyGarage.' else 'Quotation declined.' end;
end $$;
revoke execute on function public.mg_quote_respond_as(uuid, uuid, boolean) from public, anon, authenticated;
create or replace function public.mg_quote_respond(p_quote uuid, p_accept boolean) returns text language sql security definer set search_path = public as $$ select public.mg_quote_respond_as(auth.uid(), p_quote, p_accept) $$;
-- WhatsApp quick-reply buttons (wa-webhook, service role): the sender's number must match the owner's opted-in number
create or replace function public.mg_wa_button(p_from text, p_payload text, p_wamid text) returns text language plpgsql security definer set search_path = public as $$
declare u uuid; m text[]; res text;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  insert into public.mg_wa_inbound(wa_message_id, from_phone, type, button_payload) values (p_wamid, p_from, 'button', p_payload) on conflict (wa_message_id) do nothing;
  if not found then return 'duplicate'; end if;
  select user_id into u from public.mg_profiles where phone = p_from and whatsapp_opt_in;
  m := regexp_match(coalesce(p_payload, ''), '^QUOTE_(ACCEPT|DECLINE):([0-9a-f-]{36})$');
  if u is null then res := 'unknown sender'; elsif m is null then res := 'unknown button';
  else begin res := public.mg_quote_respond_as(u, m[2]::uuid, m[1] = 'ACCEPT'); exception when others then res := 'error: ' || sqlerrm; end; end if;
  update public.mg_wa_inbound set processed_at = now(), result = res where wa_message_id = p_wamid;
  return res;
end $$;
revoke execute on function public.mg_wa_button(text, text, text) from public, anon, authenticated;
grant execute on function public.mg_wa_button(text, text, text) to service_role;

-- payments: created by the server with the server's amount
create or replace function public.mg_payment_create(p_quote uuid default null, p_renewal uuid default null) returns table(payment_id uuid, reference text, amount_kobo bigint) language plpgsql security definer set search_path = public, extensions as $$
#variable_conflict use_column

declare amt numeric; i uuid; ref text;
begin
  if (p_quote is null) = (p_renewal is null) then raise exception 'Pay for one quotation or one renewal'; end if;
  if p_quote is not null then
    select total into amt from public.mg_quotations where id = p_quote and owner = auth.uid() and status = 'Accepted';
    if amt is null then raise exception 'Accept the quotation before paying'; end if;
  else
    select amount into amt from public.rc_requests where id = p_renewal and owner = auth.uid() and status = 'Quoted';
    if amt is null then raise exception 'This renewal has no confirmed quote to pay'; end if;
  end if;
  ref := 'MG-' || upper(encode(gen_random_bytes(8), 'hex'));
  insert into public.mg_payments(owner, quotation_id, renewal_id, amount_kobo, reference) values (auth.uid(), p_quote, p_renewal, round(amt * 100)::bigint, ref) returning id into i;
  return query select i, ref, round(amt * 100)::bigint;
end $$;
-- called only by paystack-webhook AFTER it verified the signature and re-fetched the transaction from Paystack
create or replace function public.mg_payment_verified(p_reference text, p_amount_kobo bigint, p_paid_at timestamptz, p_channel text, p_raw jsonb) returns text language plpgsql security definer set search_path = public as $$
declare p public.mg_payments;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  select * into p from public.mg_payments where reference = p_reference for update;
  if p.id is null then return 'unknown reference'; end if;
  if p.status = 'success' then return 'already processed'; end if;
  if p_amount_kobo <> p.amount_kobo then
    update public.mg_payments set status = 'failed', raw = p_raw, verified_at = now() where id = p.id;
    perform public.mg_audit('payment', p.id, 'amount_mismatch', jsonb_build_object('expected', p.amount_kobo, 'got', p_amount_kobo), p.owner); return 'amount mismatch'; end if;
  update public.mg_payments set status = 'success', paid_at = p_paid_at, channel = p_channel, verified_at = now(), raw = p_raw where id = p.id;
  insert into public.mg_ledger(payment_id, entry, amount_kobo, note) values (p.id, 'charge', p.amount_kobo, 'Paystack ' || p_reference);
  perform public.mg_payment_fulfil(p.id);
  return 'ok';
end $$;
create or replace function public.mg_payment_fulfil(p_payment uuid) returns void language plpgsql security definer set search_path = public as $$
declare p public.mg_payments;
begin
  select * into p from public.mg_payments where id = p_payment;
  if p.quotation_id is not null then update public.mg_quotations set status = 'Paid', updated_at = now() where id = p.quotation_id; end if;
  if p.renewal_id is not null then
    perform set_config('mg.payment_ctx', 'verified', true);
    insert into public.rc_events(request_id, actor, status, amount, payment_ref, note) values (p.renewal_id, null, 'Paid', p.amount_kobo / 100.0, p.reference, 'Verified ' || p.gateway || ' payment');
    perform set_config('mg.payment_ctx', '', true);
  end if;
  perform public.mg_audit('payment', p.id, 'success', jsonb_build_object('reference', p.reference, 'amount_kobo', p.amount_kobo), p.owner);
  perform public.mg_notify(p.owner, 'mg_payment_receipt', jsonb_build_array(to_char(p.amount_kobo / 100.0, 'FM999,999,990.00'), p.reference), 'paid:' || p.id);
end $$;
revoke execute on function public.mg_payment_verified(text, bigint, timestamptz, text, jsonb), public.mg_payment_fulfil(uuid) from public, anon, authenticated;
grant execute on function public.mg_payment_verified(text, bigint, timestamptz, text, jsonb) to service_role;
create or replace function public.mg_payment_failed(p_reference text, p_status text, p_raw jsonb) returns void language plpgsql security definer set search_path = public as $$
begin if not public.mg_is_service() then raise exception 'Service only'; end if;
  update public.mg_payments set status = case when p_status = 'abandoned' then 'abandoned' else 'failed' end, raw = p_raw, verified_at = now() where reference = p_reference and status = 'initialized'; end $$;
revoke execute on function public.mg_payment_failed(text, text, jsonb) from public, anon, authenticated; grant execute on function public.mg_payment_failed(text, text, jsonb) to service_role;
-- cash/transfer at the workshop: staff record it with a receipt number; it is logged and audited like any payment
create or replace function public.mg_record_offline_payment(p_quote uuid, p_renewal uuid, p_gateway text, p_receipt text) returns uuid language plpgsql security definer set search_path = public as $$
declare amt numeric; o uuid; i uuid;
begin
  if not public.mg_is_staff() then raise exception 'Staff only'; end if;
  if p_gateway not in ('cash', 'transfer') or coalesce(btrim(p_receipt), '') = '' then raise exception 'Cash or transfer with a receipt number'; end if;
  if p_quote is not null then select total, owner into amt, o from public.mg_quotations where id = p_quote and status = 'Accepted';
  else select amount, owner into amt, o from public.rc_requests where id = p_renewal and status = 'Quoted'; end if;
  if amt is null then raise exception 'Nothing payable'; end if;
  insert into public.mg_payments(owner, quotation_id, renewal_id, amount_kobo, gateway, reference, status, paid_at, verified_at, recorded_by, channel)
    values (o, p_quote, p_renewal, round(amt * 100)::bigint, p_gateway, upper(p_gateway) || '-' || left(p_receipt, 40), 'success', now(), now(), auth.uid(), p_gateway) returning id into i;
  insert into public.mg_ledger(payment_id, entry, amount_kobo, note) values (i, 'charge', round(amt * 100)::bigint, p_gateway || ' receipt ' || p_receipt);
  perform public.mg_payment_fulfil(i);
  return i;
end $$;
-- refunds: staff request → refund function calls Paystack → webhook confirms
create or replace function public.mg_refund_request(p_payment uuid, p_amount_kobo bigint, p_reason text) returns uuid language plpgsql security definer set search_path = public as $$
declare p public.mg_payments; done bigint; i uuid;
begin
  if not public.mg_is_staff() then raise exception 'Staff only'; end if;
  select * into p from public.mg_payments where id = p_payment for update;
  if p.id is null or p.status not in ('success', 'partially_refunded') then raise exception 'Only successful payments can be refunded'; end if;
  select coalesce(sum(amount_kobo), 0) into done from public.mg_refunds where payment_id = p_payment and status <> 'failed';
  if p_amount_kobo <= 0 or done + p_amount_kobo > p.amount_kobo then raise exception 'Refund exceeds the amount paid (already refunded: %)', done; end if;
  insert into public.mg_refunds(payment_id, amount_kobo, reason, status) values (p_payment, p_amount_kobo, p_reason, case when p.gateway = 'paystack' then 'pending' else 'processed' end) returning id into i;
  perform public.mg_audit('refund', i, 'requested', jsonb_build_object('payment', p_payment, 'amount_kobo', p_amount_kobo, 'reason', p_reason), p.owner);
  if p.gateway <> 'paystack' then perform public.mg_refund_apply(i); end if;
  return i;
end $$;
create or replace function public.mg_refund_apply(p_refund uuid) returns void language plpgsql security definer set search_path = public as $$
declare r public.mg_refunds; p public.mg_payments; done bigint;
begin
  select * into r from public.mg_refunds where id = p_refund; select * into p from public.mg_payments where id = r.payment_id for update;
  insert into public.mg_ledger(payment_id, refund_id, entry, amount_kobo, note) values (p.id, r.id, 'refund', -r.amount_kobo, r.reason);
  select coalesce(sum(amount_kobo), 0) into done from public.mg_refunds where payment_id = p.id and status = 'processed';
  update public.mg_payments set status = case when done >= amount_kobo then 'refunded' else 'partially_refunded' end where id = p.id;
  perform public.mg_notify(p.owner, 'mg_refund_processed', jsonb_build_array(to_char(r.amount_kobo / 100.0, 'FM999,999,990.00'), p.reference), 'refund:' || r.id);
end $$;
create or replace function public.mg_refund_update(p_refund uuid, p_status text, p_gateway_ref text) returns void language plpgsql security definer set search_path = public as $$
declare r public.mg_refunds;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  select * into r from public.mg_refunds where id = p_refund for update; if r.id is null then raise exception 'Not found'; end if;
  if r.status = 'processed' then return; end if;
  update public.mg_refunds set status = p_status, gateway_ref = coalesce(p_gateway_ref, gateway_ref), updated_at = now() where id = p_refund;
  if p_status = 'processed' then perform public.mg_refund_apply(p_refund); end if;
end $$;
revoke execute on function public.mg_refund_apply(uuid), public.mg_refund_update(uuid, text, text) from public, anon, authenticated;
grant execute on function public.mg_refund_update(uuid, text, text) to service_role;
-- settlements import and reconciliation
create or replace function public.mg_import_settlement(p_gateway_id text, p_settled_at timestamptz, p_total bigint, p_fees bigint, p_items jsonb, p_raw jsonb) returns int language plpgsql security definer set search_path = public as $$
declare sid uuid; it jsonb; n int := 0;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  insert into public.mg_settlements(gateway_id, settled_at, total_kobo, fees_kobo, raw) values (p_gateway_id, p_settled_at, p_total, p_fees, p_raw)
    on conflict (gateway_id) do update set settled_at = excluded.settled_at, total_kobo = excluded.total_kobo, fees_kobo = excluded.fees_kobo returning id into sid;
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    insert into public.mg_settlement_items(settlement_id, reference, amount_kobo, fees_kobo) values (sid, it->>'reference', (it->>'amount')::bigint, (it->>'fees')::bigint)
      on conflict (settlement_id, reference) do update set amount_kobo = excluded.amount_kobo, fees_kobo = excluded.fees_kobo;
    n := n + 1;
  end loop; return n;
end $$;
revoke execute on function public.mg_import_settlement(text, timestamptz, bigint, bigint, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.mg_import_settlement(text, timestamptz, bigint, bigint, jsonb, jsonb) to service_role;
create or replace view public.mg_reconciliation with (security_invoker = true) as
  select p.id, p.reference, p.gateway, p.status, p.amount_kobo, p.paid_at,
    coalesce((select sum(amount_kobo) from public.mg_refunds r where r.payment_id = p.id and r.status = 'processed'), 0) as refunded_kobo,
    si.amount_kobo as settled_kobo, si.fees_kobo, s.gateway_id as settlement, s.settled_at,
    case when p.gateway <> 'paystack' then 'offline'
         when p.status in ('success', 'refunded', 'partially_refunded') and si.reference is null and p.paid_at < now() - interval '3 days' then 'missing_settlement'
         when si.reference is not null and si.amount_kobo <> p.amount_kobo then 'amount_mismatch'
         when si.reference is not null and p.status not in ('success', 'refunded', 'partially_refunded') then 'settled_but_not_success'
         when si.reference is null and p.status in ('success', 'partially_refunded', 'refunded') then 'awaiting_settlement' else 'ok' end as recon_status
  from public.mg_payments p left join public.mg_settlement_items si on si.reference = p.reference left join public.mg_settlements s on s.id = si.settlement_id;
grant select on public.mg_reconciliation to authenticated;

-- v3.9 renewal rule tightened: Paid can only come from a verified payment, never typed by staff or customers
alter table public.rc_events alter column actor drop not null;
create or replace function public.rc_check_event() returns trigger language plpgsql security definer set search_path = public as $$
declare cur text; own uuid; staff boolean;
begin
  select status, owner into cur, own from public.rc_requests where id = new.request_id for update;
  if cur is null then raise exception 'Unknown request'; end if;
  if new.status = 'Paid' then
    if coalesce(current_setting('mg.payment_ctx', true), '') <> 'verified' or cur <> 'Quoted' then raise exception 'Paid is set only by a verified payment'; end if;
    new.actor := null; return new;
  end if;
  staff := public.mg_is_staff(); new.actor := auth.uid();
  if not staff then
    if new.status <> 'Cancelled' or own <> auth.uid() or cur not in ('Requested', 'Quoted') then raise exception 'Not allowed'; end if;
    new.amount := null; new.payment_ref := null;
  else
    if not ((cur, new.status) in (('Requested', 'Quoted'), ('Paid', 'In progress'), ('In progress', 'Ready'), ('Ready', 'Delivered'))
            or (new.status = 'Cancelled' and cur not in ('Delivered', 'Cancelled', 'Paid', 'In progress', 'Ready'))) then
      raise exception 'Invalid status change % -> %', cur, new.status; end if;
    if new.status = 'Quoted' and new.amount is null then raise exception 'A quote needs an amount'; end if;
    if new.status <> 'Quoted' then new.amount := null; end if;
  end if;
  return new;
end $$;
-- once paid, cancellation goes through a refund, not a status change
-- helpers for the refund / reconcile edge functions (service role only)
create or replace function public.mg_refund_for_gateway(p_refund uuid) returns table(refund_id uuid, reference text, amount_kobo bigint, status text, gateway text) language sql security definer set search_path = public as $$
  select r.id, p.reference, r.amount_kobo, r.status, p.gateway from public.mg_refunds r join public.mg_payments p on p.id = r.payment_id where r.id = p_refund and public.mg_is_service() $$;
create or replace function public.mg_refund_webhook(p_tx_ref text, p_gateway_ref text, p_status text) returns text language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  select r.id into rid from public.mg_refunds r join public.mg_payments p on p.id = r.payment_id
    where p.reference = p_tx_ref and r.status in ('pending', 'processing') and (r.gateway_ref is null or r.gateway_ref = p_gateway_ref) order by r.created_at limit 1;
  if rid is null then return 'no open refund'; end if;
  perform public.mg_refund_update(rid, p_status, p_gateway_ref); return 'ok';
end $$;
create or replace function public.mg_payments_pending(p_older_min int default 30) returns table(reference text) language sql security definer set search_path = public as $$
  select reference from public.mg_payments where public.mg_is_service() and gateway = 'paystack' and status = 'initialized' and created_at < now() - make_interval(mins => p_older_min) and created_at > now() - interval '7 days' $$;
revoke execute on function public.mg_refund_for_gateway(uuid), public.mg_refund_webhook(text, text, text), public.mg_payments_pending(int) from public, anon, authenticated;
grant execute on function public.mg_refund_for_gateway(uuid), public.mg_refund_webhook(text, text, text), public.mg_payments_pending(int) to service_role;
commit;
