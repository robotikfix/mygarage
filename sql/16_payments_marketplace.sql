-- 16 Payment security, refunds/offline payments through approvals, marketplace commissions, earnings and payouts,
--    insurance premium block (v4.1).
begin;
-- ---------- role enforcement on v4.0 operations ----------
create or replace function public.mg_dispatch(p_delivery uuid, p_action text, p_rider uuid default null, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare d public.mg_deliveries; nx text;
begin
  if not public.mg_has_role('operations') then raise exception 'Needs the operations role'; end if;
  select * into d from public.mg_deliveries where id = p_delivery for update; if d.id is null then raise exception 'Not found'; end if;
  nx := case
    when p_action = 'assign' and d.status in ('Pending', 'Failed') then 'Assigned'
    when p_action = 'unassign' and d.status = 'Assigned' then 'Pending'
    when p_action = 'return' and d.status = 'Failed' then 'Returned'
    when p_action = 'cancel' and d.status in ('Pending', 'Assigned') then 'Cancelled' end;
  if nx is null then raise exception 'Cannot % a delivery that is %', p_action, d.status; end if;
  if nx = 'Assigned' and not exists (select 1 from public.mg_riders where user_id = p_rider and active) then raise exception 'Choose an active rider'; end if;
  update public.mg_deliveries set status = nx, rider_id = case when nx = 'Assigned' then p_rider when nx = 'Pending' then null else rider_id end, otp_hash = null, otp_attempts = 0, updated_at = now() where id = p_delivery;
  perform public.mg_delivery_log(p_delivery, nx, p_note, null, null);
end $$;
create or replace function public.rc_check_event() returns trigger language plpgsql security definer set search_path = public as $$
declare cur text; own uuid; its text[]; staff boolean;
begin
  select status, owner, items into cur, own, its from public.rc_requests where id = new.request_id for update;
  if cur is null then raise exception 'Unknown request'; end if;
  if new.status = 'Paid' then
    if coalesce(current_setting('mg.payment_ctx', true), '') <> 'verified' or cur <> 'Quoted' then raise exception 'Paid is set only by a verified payment'; end if;
    new.actor := null; return new;
  end if;
  staff := public.mg_has_role('operations'); new.actor := auth.uid();
  if not staff then
    if new.status <> 'Cancelled' or own <> auth.uid() or cur not in ('Requested', 'Quoted') then raise exception 'Not allowed'; end if;
    new.amount := null; new.payment_ref := null;
  else
    if not ((cur, new.status) in (('Requested', 'Quoted'), ('Paid', 'In progress'), ('In progress', 'Ready'), ('Ready', 'Delivered'))
            or (new.status = 'Cancelled' and cur not in ('Delivered', 'Cancelled', 'Paid', 'In progress', 'Ready'))) then
      raise exception 'Invalid status change % -> %', cur, new.status; end if;
    if new.status = 'Quoted' and new.amount is null then raise exception 'A quote needs an amount'; end if;
    if new.status = 'Quoted' and public.mg_has_insurance(its) then
      raise exception 'Insurance premiums cannot be quoted or collected by Robotik Fix. Use licensed-partner checkout (the insurer collects the premium).'; end if;
    if new.status <> 'Quoted' then new.amount := null; end if;
  end if;
  return new;
end $$;
create or replace function public.mg_has_insurance(p_items text[]) returns boolean language sql immutable as $$
  select exists (select 1 from unnest(coalesce(p_items, '{}')) i where i in ('tpins', 'compins', 'insurance') or i ilike '%insur%') $$;

-- ---------- payments: idempotency, one payment per order, duplicates ----------
alter table public.mg_payments add column if not exists idempotency_key text check (idempotency_key ~ '^[A-Za-z0-9_-]{8,80}$');
alter table public.mg_payments add column if not exists checkout_url text check (checkout_url ~ '^https?://');
alter table public.mg_payments add column if not exists duplicate_of uuid references public.mg_payments(id);
create unique index if not exists mg_pay_idem on public.mg_payments(owner, idempotency_key) where idempotency_key is not null;
-- at most one non-duplicate successful payment per quotation / renewal (database-enforced)
create unique index if not exists mg_pay_one_quote on public.mg_payments(quotation_id) where quotation_id is not null and duplicate_of is null and status in ('success', 'partially_refunded', 'refunded');
create unique index if not exists mg_pay_one_renewal on public.mg_payments(renewal_id) where renewal_id is not null and duplicate_of is null and status in ('success', 'partially_refunded', 'refunded');
alter table public.mg_payments drop constraint if exists mg_payments_status_check;
alter table public.mg_payments add constraint mg_payments_status_check check (status in ('initialized', 'success', 'failed', 'abandoned', 'refunded', 'partially_refunded', 'superseded'));

drop function if exists public.mg_payment_create(uuid, uuid);
create or replace function public.mg_payment_create(p_quote uuid default null, p_renewal uuid default null, p_idem text default null)
returns table(payment_id uuid, reference text, amount_kobo bigint, checkout_url text, reused boolean) language plpgsql security definer set search_path = public, extensions as $$
#variable_conflict use_column
declare amt numeric; i uuid; ref text; ex public.mg_payments; prov uuid; its text[];
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if (p_quote is null) = (p_renewal is null) then raise exception 'Pay for one quotation or one renewal'; end if;
  if p_idem is not null then
    select * into ex from public.mg_payments where owner = auth.uid() and idempotency_key = p_idem;
    if ex.id is not null then return query select ex.id, ex.reference, ex.amount_kobo, ex.checkout_url, true; return; end if;
  end if;
  -- lock the order so two taps / two tabs cannot create two payments at once
  if p_quote is not null then
    select q.total, q.provider_id into amt, prov from public.mg_quotations q where q.id = p_quote and q.owner = auth.uid() and q.status = 'Accepted' for update;
    if amt is null then
      if exists (select 1 from public.mg_quotations where id = p_quote and owner = auth.uid() and status = 'Paid') then raise exception 'This quotation is already paid'; end if;
      raise exception 'Accept the quotation before paying'; end if;
    if exists (select 1 from public.mg_providers where id = prov and category = 'Insurance agent') then raise exception 'Insurance premiums are paid to the licensed insurer, not through MyGarage'; end if;
  else
    select r.amount, r.items into amt, its from public.rc_requests r where r.id = p_renewal and r.owner = auth.uid() and r.status = 'Quoted' for update;
    if amt is null then
      if exists (select 1 from public.rc_requests where id = p_renewal and owner = auth.uid() and status in ('Paid', 'In progress', 'Ready', 'Delivered')) then raise exception 'Already paid'; end if;
      raise exception 'This renewal has no confirmed quote to pay'; end if;
    if public.mg_has_insurance(its) then raise exception 'Insurance premiums are paid to the licensed insurer, not through MyGarage'; end if;
  end if;
  if exists (select 1 from public.mg_payments p where (p.quotation_id = p_quote or p.renewal_id = p_renewal) and p.status in ('success', 'partially_refunded', 'refunded') and p.duplicate_of is null) then
    raise exception 'Already paid'; end if;
  -- an open checkout for the same order is reused (no second Paystack transaction)
  select * into ex from public.mg_payments p where (p.quotation_id = p_quote or p.renewal_id = p_renewal) and p.owner = auth.uid() and p.status = 'initialized' and p.created_at > now() - interval '30 minutes' order by p.created_at desc limit 1;
  if ex.id is not null then return query select ex.id, ex.reference, ex.amount_kobo, ex.checkout_url, true; return; end if;
  update public.mg_payments p set status = 'superseded' where (p.quotation_id = p_quote or p.renewal_id = p_renewal) and p.owner = auth.uid() and p.status = 'initialized';
  ref := 'MG-' || upper(encode(gen_random_bytes(8), 'hex'));
  insert into public.mg_payments(owner, quotation_id, renewal_id, amount_kobo, reference, idempotency_key) values (auth.uid(), p_quote, p_renewal, round(amt * 100)::bigint, ref, p_idem) returning id into i;
  return query select i, ref, round(amt * 100)::bigint, null::text, false;
end $$;
create or replace function public.mg_payment_set_checkout(p_reference text, p_url text) returns void language plpgsql security definer set search_path = public as $$
begin if not public.mg_is_service() then raise exception 'Service only'; end if;
  update public.mg_payments set checkout_url = p_url where reference = p_reference and status = 'initialized'; end $$;
revoke execute on function public.mg_payment_set_checkout(text, text) from public, anon, authenticated;
grant execute on function public.mg_payment_set_checkout(text, text) to service_role;

create or replace function public.mg_payment_verified(p_reference text, p_amount_kobo bigint, p_paid_at timestamptz, p_channel text, p_raw jsonb) returns text language plpgsql security definer set search_path = public as $$
declare p public.mg_payments; first uuid;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  select * into p from public.mg_payments where reference = p_reference for update;
  if p.id is null then return 'unknown reference'; end if;
  if p.status in ('success', 'partially_refunded', 'refunded') then return 'already processed'; end if;
  if p_amount_kobo <> p.amount_kobo then
    update public.mg_payments set status = 'failed', raw = p_raw, verified_at = now() where id = p.id;
    perform public.mg_audit('payment', p.id, 'amount_mismatch', jsonb_build_object('expected', p.amount_kobo, 'got', p_amount_kobo), p.owner); return 'amount mismatch'; end if;
  -- lock the order, then check whether it was already paid by another transaction (e.g. two tabs, both paid)
  if p.quotation_id is not null then perform 1 from public.mg_quotations where id = p.quotation_id for update; end if;
  if p.renewal_id is not null then perform 1 from public.rc_requests where id = p.renewal_id for update; end if;
  select id into first from public.mg_payments x where x.id <> p.id and x.duplicate_of is null and x.status in ('success', 'partially_refunded', 'refunded')
    and (x.quotation_id = p.quotation_id or x.renewal_id = p.renewal_id);
  update public.mg_payments set status = 'success', paid_at = p_paid_at, channel = p_channel, verified_at = now(), raw = p_raw, duplicate_of = first where id = p.id;
  insert into public.mg_ledger(payment_id, entry, amount_kobo, note) values (p.id, 'charge', p.amount_kobo, 'Paystack ' || p_reference || case when first is not null then ' (duplicate)' else '' end);
  if first is not null then
    -- money taken twice for one order: refund the second payment in full automatically (no approval needed to return a duplicate)
    insert into public.mg_refunds(payment_id, amount_kobo, reason, status, requested_by) values (p.id, p.amount_kobo, 'Automatic refund: duplicate payment for the same order', 'pending', p.owner);
    perform public.mg_audit('payment', p.id, 'duplicate_auto_refund', jsonb_build_object('first', first), p.owner);
    return 'duplicate';
  end if;
  perform public.mg_payment_fulfil(p.id);
  return 'ok';
end $$;
revoke execute on function public.mg_payment_verified(text, bigint, timestamptz, text, jsonb) from public, anon, authenticated;
grant execute on function public.mg_payment_verified(text, bigint, timestamptz, text, jsonb) to service_role;

-- ---------- commissions, provider earnings, payouts ----------
create table if not exists public.mg_commission_rates(category text primary key, rate_pct numeric(5,2) not null check (rate_pct between 0 and 50), updated_at timestamptz not null default now());
insert into public.mg_commission_rates(category, rate_pct) select c, 10 from unnest(array['Mechanic workshop', 'Tyre & wheel', 'Vulcanizer', 'Panel beater & paint', 'Auto electrician', 'AC specialist', 'Towing', 'Parts dealer', 'Car wash', 'Vehicle papers agent', 'Insurance agent', 'Driving school']) c on conflict do nothing;
create table if not exists public.mg_earnings(
  id bigint generated always as identity primary key, provider_id uuid not null references public.mg_providers(id), payment_id uuid references public.mg_payments(id), refund_id uuid references public.mg_refunds(id),
  kind text not null check (kind in ('sale', 'refund_adjustment')), gross_kobo bigint not null, commission_kobo bigint not null, net_kobo bigint not null,
  rate_pct numeric(5,2), available_at timestamptz not null, payout_id uuid, created_at timestamptz not null default now(),
  check (gross_kobo = commission_kobo + net_kobo));
create table if not exists public.mg_payout_accounts(provider_id uuid primary key references public.mg_providers(id), bank_name text not null, account_name text not null, account_number text not null check (account_number ~ '^[0-9]{10}$'), approved_at timestamptz, approval_id uuid);
create table if not exists public.mg_payouts(
  id uuid primary key default gen_random_uuid(), provider_id uuid not null references public.mg_providers(id), amount_kobo bigint not null check (amount_kobo > 0),
  status text not null default 'awaiting_approval' check (status in ('awaiting_approval', 'approved', 'paid', 'rejected')), bank_snapshot jsonb, bank_reference text,
  created_by uuid not null default auth.uid(), approval_id uuid, created_at timestamptz not null default now(), paid_at timestamptz, paid_by uuid);
alter table public.mg_commission_rates enable row level security; alter table public.mg_earnings enable row level security; alter table public.mg_payout_accounts enable row level security; alter table public.mg_payouts enable row level security;
revoke all on public.mg_commission_rates, public.mg_earnings, public.mg_payout_accounts, public.mg_payouts from public, anon, authenticated;
grant select on public.mg_commission_rates, public.mg_earnings, public.mg_payout_accounts, public.mg_payouts to authenticated;
create policy cr_read on public.mg_commission_rates for select to authenticated using (true);
create policy er_read on public.mg_earnings for select to authenticated using (public.mg_has_role('finance') or public.mg_has_role('admin') or public.mg_is_provider_member(provider_id));
create policy pa_read on public.mg_payout_accounts for select to authenticated using (public.mg_has_role('finance') or public.mg_is_provider_member(provider_id));
create policy po_read on public.mg_payouts for select to authenticated using (public.mg_has_role('finance') or public.mg_has_role('admin') or public.mg_is_provider_member(provider_id));
create or replace function public.mg_earnings_immutable() returns trigger language plpgsql as $$
begin if tg_op = 'DELETE' or new.gross_kobo <> old.gross_kobo or new.net_kobo <> old.net_kobo or new.commission_kobo <> old.commission_kobo or (old.payout_id is not null and new.payout_id is distinct from old.payout_id) then raise exception 'Earnings records are immutable'; end if; return new; end $$;
drop trigger if exists mg_earnings_immutable on public.mg_earnings;
create trigger mg_earnings_immutable before update or delete on public.mg_earnings for each row execute function public.mg_earnings_immutable();

create or replace function public.mg_payment_fulfil(p_payment uuid) returns void language plpgsql security definer set search_path = public as $$
declare p public.mg_payments; q public.mg_quotations; rate numeric; com bigint; hold int;
begin
  select * into p from public.mg_payments where id = p_payment;
  if p.quotation_id is not null then
    update public.mg_quotations set status = 'Paid', updated_at = now() where id = p.quotation_id returning * into q;
    select r.rate_pct into rate from public.mg_commission_rates r join public.mg_providers pr on pr.category = r.category where pr.id = q.provider_id;
    rate := coalesce(rate, 10); hold := coalesce((public.mg_setting('earnings_hold_days'))::int, 3);
    com := round(q.subtotal * 100 * rate / 100)::bigint;     -- commission on the pre-VAT price
    insert into public.mg_earnings(provider_id, payment_id, kind, gross_kobo, commission_kobo, net_kobo, rate_pct, available_at)
      values (q.provider_id, p.id, 'sale', p.amount_kobo, com, p.amount_kobo - com, rate, now() + make_interval(days => hold));
  end if;
  if p.renewal_id is not null then
    perform set_config('mg.payment_ctx', 'verified', true);
    insert into public.rc_events(request_id, actor, status, amount, payment_ref, note) values (p.renewal_id, null, 'Paid', p.amount_kobo / 100.0, p.reference, 'Verified ' || p.gateway || ' payment');
    perform set_config('mg.payment_ctx', '', true);
  end if;
  perform public.mg_audit('payment', p.id, 'success', jsonb_build_object('reference', p.reference, 'amount_kobo', p.amount_kobo), p.owner);
  perform public.mg_notify(p.owner, 'mg_payment_receipt', jsonb_build_array(to_char(p.amount_kobo / 100.0, 'FM999,999,990.00'), p.reference), 'paid:' || p.id);
end $$;
revoke execute on function public.mg_payment_fulfil(uuid) from public, anon, authenticated;

-- ---------- refunds: maker (finance, or support for a complaint) → checker (finance) ----------
alter table public.mg_refunds drop constraint if exists mg_refunds_status_check;
alter table public.mg_refunds add constraint mg_refunds_status_check check (status in ('awaiting_approval', 'pending', 'processing', 'processed', 'failed', 'rejected'));
alter table public.mg_refunds add column if not exists approval_id uuid;
alter table public.mg_refunds add column if not exists complaint_id uuid;
create or replace function public.mg_refund_request(p_payment uuid, p_amount_kobo bigint, p_reason text) returns uuid language plpgsql security definer set search_path = public as $$
declare p public.mg_payments; done bigint; i uuid; a uuid;
begin
  if not (public.mg_has_role('finance') or public.mg_has_role('support')) then raise exception 'Needs the finance or support role'; end if;
  select * into p from public.mg_payments where id = p_payment for update;
  if p.id is null or p.status not in ('success', 'partially_refunded') then raise exception 'Only successful payments can be refunded'; end if;
  select coalesce(sum(amount_kobo), 0) into done from public.mg_refunds where payment_id = p_payment and status not in ('failed', 'rejected');
  if p_amount_kobo <= 0 or done + p_amount_kobo > p.amount_kobo then raise exception 'Refund exceeds the amount paid (already refunded or requested: %)', done; end if;
  if coalesce(length(btrim(p_reason)), 0) < 3 then raise exception 'Give a reason'; end if;
  insert into public.mg_refunds(payment_id, amount_kobo, reason, status) values (p_payment, p_amount_kobo, p_reason, 'awaiting_approval') returning id into i;
  a := public.mg_request_approval('refund', jsonb_build_object('refund', i), 'finance', 'Refund ₦' || to_char(p_amount_kobo / 100.0, 'FM999,999,990.00') || ' of ' || p.reference || ': ' || p_reason);
  update public.mg_refunds set approval_id = a where id = i;
  perform public.mg_audit('refund', i, 'requested', jsonb_build_object('payment', p_payment, 'amount_kobo', p_amount_kobo, 'reason', p_reason), p.owner);
  return i;
end $$;
create or replace function public.mg_exec_refund(x jsonb, a uuid, ok boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.mg_refunds; p public.mg_payments;
begin
  select * into r from public.mg_refunds where id = (x->>'refund')::uuid for update;
  if r.status <> 'awaiting_approval' then raise exception 'Refund is %', r.status; end if;
  if not ok then update public.mg_refunds set status = 'rejected', updated_at = now() where id = r.id; return null; end if;
  select * into p from public.mg_payments where id = r.payment_id;
  update public.mg_refunds set status = case when p.gateway = 'paystack' then 'pending' else 'processed' end, updated_at = now() where id = r.id;
  if p.gateway <> 'paystack' then perform public.mg_refund_apply(r.id); end if;
  return jsonb_build_object('refund', r.id, 'gateway', p.gateway);
end $$;
create or replace function public.mg_refund_apply(p_refund uuid) returns void language plpgsql security definer set search_path = public as $$
declare r public.mg_refunds; p public.mg_payments; done bigint; e public.mg_earnings; part bigint; pc bigint;
begin
  select * into r from public.mg_refunds where id = p_refund; select * into p from public.mg_payments where id = r.payment_id for update;
  insert into public.mg_ledger(payment_id, refund_id, entry, amount_kobo, note) values (p.id, r.id, 'refund', -r.amount_kobo, r.reason);
  select coalesce(sum(amount_kobo), 0) into done from public.mg_refunds where payment_id = p.id and status = 'processed';
  update public.mg_payments set status = case when done >= amount_kobo then 'refunded' else 'partially_refunded' end where id = p.id;
  -- reverse provider earnings and Robotik commission in proportion to the refund
  select * into e from public.mg_earnings where payment_id = p.id and kind = 'sale';
  if e.id is not null then
    pc := round(e.commission_kobo::numeric * r.amount_kobo / e.gross_kobo); part := r.amount_kobo - pc;
    insert into public.mg_earnings(provider_id, payment_id, refund_id, kind, gross_kobo, commission_kobo, net_kobo, rate_pct, available_at)
      values (e.provider_id, p.id, r.id, 'refund_adjustment', -r.amount_kobo, -pc, -part, e.rate_pct, now());
  end if;
  perform public.mg_notify(p.owner, 'mg_refund_processed', jsonb_build_array(to_char(r.amount_kobo / 100.0, 'FM999,999,990.00'), p.reference), 'refund:' || r.id);
end $$;
revoke execute on function public.mg_exec_refund(jsonb, uuid, boolean), public.mg_refund_apply(uuid) from public, anon, authenticated;
-- paystack refunds that are approved (or automatic duplicates) and not yet sent
create or replace function public.mg_refunds_to_send() returns table(refund_id uuid) language sql security definer set search_path = public as $$
  select r.id from public.mg_refunds r join public.mg_payments p on p.id = r.payment_id where public.mg_is_service() and r.status = 'pending' and p.gateway = 'paystack' order by r.created_at limit 50 $$;
revoke execute on function public.mg_refunds_to_send() from public, anon, authenticated; grant execute on function public.mg_refunds_to_send() to service_role;

-- ---------- cash / transfer payments: finance maker → finance checker ----------
create or replace function public.mg_record_offline_payment(p_quote uuid, p_renewal uuid, p_gateway text, p_receipt text) returns uuid language plpgsql security definer set search_path = public as $$
declare amt numeric; its text[];
begin
  if not public.mg_has_role('finance') then raise exception 'Needs the finance role'; end if;
  if p_gateway not in ('cash', 'transfer') or coalesce(btrim(p_receipt), '') = '' then raise exception 'Cash or transfer with a receipt number'; end if;
  if p_quote is not null then select total into amt from public.mg_quotations where id = p_quote and status = 'Accepted';
  else select amount, items into amt, its from public.rc_requests where id = p_renewal and status = 'Quoted';
    if public.mg_has_insurance(its) then raise exception 'Insurance premiums are paid to the licensed insurer'; end if; end if;
  if amt is null then raise exception 'Nothing payable'; end if;
  return public.mg_request_approval('offline_payment', jsonb_build_object('quote', p_quote, 'renewal', p_renewal, 'gateway', p_gateway, 'receipt', left(p_receipt, 40)), 'finance',
    'Record ' || p_gateway || ' payment ₦' || to_char(amt, 'FM999,999,990.00') || ' receipt ' || left(p_receipt, 40));
end $$;
create or replace function public.mg_exec_offline_payment(x jsonb, a uuid, ok boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare amt numeric; o uuid; i uuid; q uuid := (x->>'quote')::uuid; rn uuid := (x->>'renewal')::uuid;
begin
  if not ok then return null; end if;
  if q is not null then select total, owner into amt, o from public.mg_quotations where id = q and status = 'Accepted' for update;
  else select amount, owner into amt, o from public.rc_requests where id = rn and status = 'Quoted' for update; end if;
  if amt is null then raise exception 'No longer payable (already paid or changed)'; end if;
  insert into public.mg_payments(owner, quotation_id, renewal_id, amount_kobo, gateway, reference, status, paid_at, verified_at, recorded_by, channel)
    values (o, q, rn, round(amt * 100)::bigint, x->>'gateway', upper(x->>'gateway') || '-' || (x->>'receipt'), 'success', now(), now(), (select maker from public.mg_approvals where id = a), x->>'gateway') returning id into i;
  insert into public.mg_ledger(payment_id, entry, amount_kobo, note) values (i, 'charge', round(amt * 100)::bigint, (x->>'gateway') || ' receipt ' || (x->>'receipt'));
  perform public.mg_payment_fulfil(i);
  return jsonb_build_object('payment', i);
end $$;
revoke execute on function public.mg_exec_offline_payment(jsonb, uuid, boolean) from public, anon, authenticated;

-- ---------- commission rate changes: finance maker → admin checker ----------
create or replace function public.mg_set_commission(p_category text, p_rate numeric, p_note text default null) returns uuid language plpgsql security definer set search_path = public as $$
begin
  if not public.mg_has_role('finance') then raise exception 'Needs the finance role'; end if;
  if not exists (select 1 from public.mg_commission_rates where category = p_category) or p_rate not between 0 and 50 then raise exception 'Invalid category or rate'; end if;
  return public.mg_request_approval('commission', jsonb_build_object('category', p_category, 'rate', p_rate), 'admin', 'Commission for ' || p_category || ' → ' || p_rate || '%', p_note);
end $$;
create or replace function public.mg_exec_commission(x jsonb, a uuid, ok boolean) returns jsonb language plpgsql security definer set search_path = public as $$
begin if not ok then return null; end if;
  update public.mg_commission_rates set rate_pct = (x->>'rate')::numeric, updated_at = now() where category = x->>'category'; return x; end $$;
revoke execute on function public.mg_exec_commission(jsonb, uuid, boolean) from public, anon, authenticated;

-- ---------- provider payout account: provider sets it, verification staff approve (bank-change fraud control) ----------
create or replace function public.mg_set_payout_account(p_provider uuid, p_bank text, p_name text, p_number text) returns uuid language plpgsql security definer set search_path = public as $$
begin
  if not public.mg_is_provider_member(p_provider) then raise exception 'Not your business'; end if;
  if p_number !~ '^[0-9]{10}$' or coalesce(btrim(p_bank), '') = '' or coalesce(btrim(p_name), '') = '' then raise exception 'Bank, account name and 10-digit NUBAN required'; end if;
  return public.mg_request_approval('payout_account', jsonb_build_object('provider', p_provider, 'bank', left(p_bank, 60), 'name', left(p_name, 80), 'number', p_number), 'verification',
    'Payout account for ' || (select name from public.mg_providers where id = p_provider) || ': ' || left(p_bank, 60) || ' ••••' || right(p_number, 4));
end $$;
create or replace function public.mg_exec_payout_account(x jsonb, a uuid, ok boolean) returns jsonb language plpgsql security definer set search_path = public as $$
begin if not ok then return null; end if;
  insert into public.mg_payout_accounts(provider_id, bank_name, account_name, account_number, approved_at, approval_id) values ((x->>'provider')::uuid, x->>'bank', x->>'name', x->>'number', now(), a)
    on conflict (provider_id) do update set bank_name = excluded.bank_name, account_name = excluded.account_name, account_number = excluded.account_number, approved_at = now(), approval_id = a;
  return jsonb_build_object('provider', x->>'provider'); end $$;
revoke execute on function public.mg_exec_payout_account(jsonb, uuid, boolean) from public, anon, authenticated;

-- available balance: matured, not yet paid out, not tied to an open complaint
create or replace function public.mg_provider_available(p_provider uuid, p_at timestamptz default now()) returns bigint language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.mg_has_role('finance') or public.mg_has_role('admin') or public.mg_is_provider_member(p_provider) or public.mg_is_service()) then raise exception 'Not allowed'; end if;
  return (select coalesce(sum(e.net_kobo), 0)::bigint from public.mg_earnings e
  where e.provider_id = p_provider and e.payout_id is null and e.created_at <= p_at and (e.kind = 'refund_adjustment' or e.available_at <= p_at)
    and not exists (select 1 from public.mg_complaints c where c.payment_id = e.payment_id and c.status in ('open', 'in_review', 'escalated')));
end $$;
create or replace function public.mg_payout_create(p_provider uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare amt bigint; acc public.mg_payout_accounts; i uuid; a uuid;
begin
  if not public.mg_has_role('finance') then raise exception 'Needs the finance role'; end if;
  perform 1 from public.mg_providers where id = p_provider for update;
  if exists (select 1 from public.mg_payouts where provider_id = p_provider and status = 'awaiting_approval') then raise exception 'A payout for this provider is already waiting for approval'; end if;
  select * into acc from public.mg_payout_accounts where provider_id = p_provider and approved_at is not null;
  if acc.provider_id is null then raise exception 'No approved payout account'; end if;
  amt := public.mg_provider_available(p_provider);
  if amt <= 0 then raise exception 'Nothing available to pay out'; end if;
  insert into public.mg_payouts(provider_id, amount_kobo, bank_snapshot) values (p_provider, amt, jsonb_build_object('bank', acc.bank_name, 'name', acc.account_name, 'number', acc.account_number)) returning id into i;
  a := public.mg_request_approval('payout', jsonb_build_object('payout', i), 'finance', 'Payout ₦' || to_char(amt / 100.0, 'FM999,999,990.00') || ' to ' || (select name from public.mg_providers where id = p_provider));
  update public.mg_payouts set approval_id = a where id = i;
  return i;
end $$;
create or replace function public.mg_exec_payout(x jsonb, a uuid, ok boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare po public.mg_payouts; amt bigint;
begin
  select * into po from public.mg_payouts where id = (x->>'payout')::uuid for update;
  if po.status <> 'awaiting_approval' then raise exception 'Payout is %', po.status; end if;
  if not ok then update public.mg_payouts set status = 'rejected' where id = po.id; return null; end if;
  -- only what was available when the payout was requested; a complaint opened since then blocks it
  amt := public.mg_provider_available(po.provider_id, po.created_at);
  if amt <> po.amount_kobo then raise exception 'Balance changed since the request (now ₦%) — reject and create a new payout', amt / 100.0; end if;
  update public.mg_earnings e set payout_id = po.id where e.provider_id = po.provider_id and e.payout_id is null and e.created_at <= po.created_at and (e.kind = 'refund_adjustment' or e.available_at <= po.created_at)
    and not exists (select 1 from public.mg_complaints c where c.payment_id = e.payment_id and c.status in ('open', 'in_review', 'escalated'));
  update public.mg_payouts set status = 'approved' where id = po.id;
  return jsonb_build_object('payout', po.id, 'amount_kobo', po.amount_kobo);
end $$;
create or replace function public.mg_payout_mark_paid(p_payout uuid, p_bank_ref text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.mg_has_role('finance') then raise exception 'Needs the finance role'; end if;
  if coalesce(btrim(p_bank_ref), '') = '' then raise exception 'Bank transfer reference required'; end if;
  update public.mg_payouts set status = 'paid', bank_reference = p_bank_ref, paid_at = now(), paid_by = auth.uid() where id = p_payout and status = 'approved';
  if not found then raise exception 'Only approved payouts can be marked paid'; end if;
  insert into public.mg_ledger(entry, amount_kobo, note) select 'settlement', -amount_kobo, 'Provider payout ' || p_bank_ref from public.mg_payouts where id = p_payout;
  perform public.mg_audit('payout', p_payout, 'paid', jsonb_build_object('bank_ref', p_bank_ref));
end $$;
revoke execute on function public.mg_exec_payout(jsonb, uuid, boolean) from public, anon, authenticated;

-- financial control checks (should all be zero)
create or replace view public.mg_finance_controls with (security_invoker = true) as
  select 'payouts exceeding earnings' as control, count(*) as exceptions from public.mg_payouts po where po.status in ('approved', 'paid') and po.amount_kobo > (select coalesce(sum(net_kobo), 0) from public.mg_earnings e where e.payout_id = po.id)
  union all select 'paid quotations without earnings', count(*) from public.mg_payments p join public.mg_quotations q on q.id = p.quotation_id where p.status in ('success', 'partially_refunded', 'refunded') and p.duplicate_of is null and not exists (select 1 from public.mg_earnings e where e.payment_id = p.id and e.kind = 'sale')
  union all select 'duplicate payments not refunded', count(*) from public.mg_payments p where p.duplicate_of is not null and p.status <> 'refunded'
  union all select 'refunds above payment', count(*) from public.mg_payments p where (select coalesce(sum(amount_kobo), 0) from public.mg_refunds r where r.payment_id = p.id and r.status = 'processed') > p.amount_kobo
  union all select 'earnings not balancing (gross ≠ commission + net)', count(*) from public.mg_earnings where gross_kobo <> commission_kobo + net_kobo;
grant select on public.mg_finance_controls to authenticated;
commit;
