-- 11 WhatsApp Business notifications (v4.0): outbox processed by the wa-send function (Meta WhatsApp Cloud API),
-- delivery/read statuses and inbound button replies written by wa-webhook. Only users who opted in are messaged.
begin;
create table if not exists public.mg_notification_outbox(
  id uuid primary key default gen_random_uuid(), recipient_user uuid references auth.users(id) on delete set null,
  to_phone text check (to_phone ~ '^234[0-9]{10}$'), template text not null check (template ~ '^mg_[a-z_]{2,40}$'), lang text not null default 'en',
  params jsonb not null default '[]' check (jsonb_typeof(params) = 'array'), buttons jsonb not null default '[]' check (jsonb_typeof(buttons) = 'array'),
  dedupe_key text unique, status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'delivered', 'read', 'failed', 'skipped')),
  attempts int not null default 0, next_attempt_at timestamptz not null default now(), wa_message_id text unique, error text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists mg_outbox_due on public.mg_notification_outbox(status, next_attempt_at);
create table if not exists public.mg_wa_inbound(
  id uuid primary key default gen_random_uuid(), wa_message_id text unique not null, from_phone text not null, type text not null,
  body text, button_payload text, received_at timestamptz not null default now(), processed_at timestamptz, result text);
alter table public.mg_notification_outbox enable row level security; alter table public.mg_wa_inbound enable row level security;
revoke all on public.mg_notification_outbox, public.mg_wa_inbound from public, anon, authenticated;
grant select on public.mg_notification_outbox to authenticated; grant select on public.mg_wa_inbound to authenticated;
create policy nob_read on public.mg_notification_outbox for select to authenticated using (recipient_user = auth.uid() or public.mg_is_staff());
create policy wai_read on public.mg_wa_inbound for select to authenticated using (public.mg_is_staff());

create or replace function public.mg_notify(p_user uuid, p_template text, p_params jsonb, p_dedupe text default null, p_buttons jsonb default '[]', p_phone text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare pr public.mg_profiles; i uuid; ph text; st text := 'queued';
begin
  if p_user is not null then select * into pr from public.mg_profiles where user_id = p_user; end if;
  ph := coalesce(p_phone, pr.phone);
  if ph is null then st := 'skipped'; elsif p_phone is null and not coalesce(pr.whatsapp_opt_in, false) then st := 'skipped'; end if;
  insert into public.mg_notification_outbox(recipient_user, to_phone, template, params, buttons, dedupe_key, status, error)
    values (p_user, ph, p_template, coalesce(p_params, '[]'), coalesce(p_buttons, '[]'), p_dedupe, st, case when st = 'skipped' then 'No WhatsApp consent or number' end)
    on conflict (dedupe_key) do nothing returning id into i;
  return i;
end $$;
revoke execute on function public.mg_notify(uuid, text, jsonb, text, jsonb, text) from public, anon, authenticated;

-- worker helpers (service role only)
create or replace function public.mg_outbox_claim(p_limit int default 20) returns setof public.mg_notification_outbox language plpgsql security definer set search_path = public as $$
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  return query update public.mg_notification_outbox o set status = 'sending', attempts = attempts + 1, updated_at = now()
    where o.id in (select id from public.mg_notification_outbox where status = 'queued' and next_attempt_at <= now() order by created_at limit p_limit for update skip locked) returning o.*;
end $$;
create or replace function public.mg_outbox_result(p_id uuid, p_ok boolean, p_wamid text, p_error text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  update public.mg_notification_outbox set status = case when p_ok then 'sent' when attempts >= 5 then 'failed' else 'queued' end,
    wa_message_id = coalesce(p_wamid, wa_message_id), error = p_error, next_attempt_at = now() + make_interval(mins => power(2, attempts)::int), updated_at = now() where id = p_id;
end $$;
create or replace function public.mg_wa_status(p_wamid text, p_status text, p_error text default null) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  update public.mg_notification_outbox set status = case
      when p_status = 'failed' then 'failed'
      when p_status = 'read' then 'read'
      when p_status = 'delivered' and status <> 'read' then 'delivered'
      when p_status = 'sent' and status not in ('delivered', 'read') then 'sent' else status end,
    error = coalesce(p_error, error), updated_at = now() where wa_message_id = p_wamid;
end $$;
revoke execute on function public.mg_outbox_claim(int), public.mg_outbox_result(uuid, boolean, text, text), public.mg_wa_status(text, text, text) from public, anon, authenticated;
grant execute on function public.mg_outbox_claim(int), public.mg_outbox_result(uuid, boolean, text, text), public.mg_wa_status(text, text, text) to service_role;

-- automatic notifications already possible with tables from 05 and 08
create or replace function public.mg_notify_renewal() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    perform public.mg_notify(new.owner, 'mg_renewal_status', jsonb_build_array(coalesce(new.vehicle->>'plate', new.vehicle->>'name', ''), new.status), 'renewal:' || new.id || ':' || new.status);
  end if; return new;
end $$;
drop trigger if exists mg_notify_renewal on public.rc_requests;
create trigger mg_notify_renewal after update of status on public.rc_requests for each row execute function public.mg_notify_renewal();
create or replace function public.mg_notify_driver_record() returns trigger language plpgsql security definer set search_path = public as $$
declare v public.mg_fleet_vehicles;
begin
  select * into v from public.mg_fleet_vehicles where id = new.vehicle_id;
  if new.kind = 'incidents' then
    perform public.mg_notify(new.owner, 'mg_driver_incident', jsonb_build_array(coalesce(v.plate, v.name), coalesce(new.payload->>'type', 'Incident'), coalesce(new.payload->>'location', '')), 'incident:' || new.id);
  elsif new.kind = 'checks' and jsonb_path_exists(new.payload, '$.items.* ? (@.s != "ok")') then
    perform public.mg_notify(new.owner, 'mg_check_issues', jsonb_build_array(coalesce(v.plate, v.name)), 'check:' || new.id);
  end if; return new;
end $$;
drop trigger if exists mg_notify_driver_record on public.mg_driver_records;
create trigger mg_notify_driver_record after insert on public.mg_driver_records for each row execute function public.mg_notify_driver_record();

-- daily expiry reminders (called by notify-cron): 30, 7 and 0 days before, once per version
create or replace function public.mg_queue_expiry_reminders() returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; d int;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  for r in select c.*, fv.plate, fv.name vname from public.mg_document_current c left join public.mg_fleet_vehicles fv on fv.id = c.vehicle_id
           where c.status = 'active' and c.expires_on is not null and c.expires_on - current_date in (30, 7, 0) loop
    d := r.expires_on - current_date;
    if public.mg_notify(r.owner, 'mg_doc_expiry', jsonb_build_array(r.kind, coalesce(r.plate, r.vname, ''), to_char(r.expires_on, 'DD Mon YYYY'), d::text),
         'expiry:' || r.id || ':' || r.version || ':' || d) is not null then n := n + 1; end if;
  end loop; return n;
end $$;
revoke execute on function public.mg_queue_expiry_reminders() from public, anon, authenticated;
grant execute on function public.mg_queue_expiry_reminders() to service_role;
-- inbound "STOP" on WhatsApp withdraws consent (wa-webhook, service role)
create or replace function public.mg_wa_optout(p_phone text, p_wamid text) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.mg_is_service() then raise exception 'Service only'; end if;
  insert into public.mg_wa_inbound(wa_message_id, from_phone, type, result) values (p_wamid, p_phone, 'text', 'opt-out') on conflict (wa_message_id) do nothing;
  update public.mg_profiles set whatsapp_opt_in = false where phone = p_phone and whatsapp_opt_in; get diagnostics n = row_count;
  update public.mg_notification_outbox set status = 'skipped', error = 'Opted out' where to_phone = p_phone and status = 'queued';
  return n;
end $$;
revoke execute on function public.mg_wa_optout(text, text) from public, anon, authenticated;
grant execute on function public.mg_wa_optout(text, text) to service_role;
commit;
