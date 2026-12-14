-- 15 Role-based access and maker-checker approvals (v4.1).
-- Staff now hold explicit roles. Sensitive actions are REQUESTED by one person (maker) and only take effect when a
-- DIFFERENT person with the right role approves (checker). Self-approval is impossible.
begin;
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'mg_staff' and column_name = 'roles') then
    alter table public.mg_staff add column roles text[] not null default '{operations}';
    -- staff added before v4.1 keep day-to-day operations + admin; finance / verification / support / privacy are granted explicitly
    update public.mg_staff set roles = '{admin,operations}';
  end if;
end $$;
alter table public.mg_staff add column if not exists display_name text;
alter table public.mg_staff add column if not exists active boolean not null default true;
alter table public.mg_staff drop constraint if exists mg_staff_roles_ok;
alter table public.mg_staff add constraint mg_staff_roles_ok check (roles <@ array['admin', 'operations', 'finance', 'verification', 'support', 'privacy']::text[] and cardinality(roles) >= 1);

create or replace function public.mg_is_staff() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.mg_staff where user_id = auth.uid() and active) $$;
create or replace function public.mg_has_role(p_role text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.mg_staff where user_id = auth.uid() and active and p_role = any(roles)) $$;
create or replace function public.mg_my_roles() returns text[] language sql stable security definer set search_path = public as $$
  select coalesce((select roles from public.mg_staff where user_id = auth.uid() and active), '{}') $$;

-- platform settings (insurance switch, hold periods, thresholds). Changed only through approvals.
create table if not exists public.mg_settings(key text primary key, value jsonb not null, updated_at timestamptz not null default now(), updated_by uuid);
alter table public.mg_settings enable row level security;
revoke all on public.mg_settings from public, anon, authenticated;
grant select on public.mg_settings to authenticated;
drop policy if exists set_read on public.mg_settings;
create policy set_read on public.mg_settings for select to authenticated using (true);
insert into public.mg_settings(key, value) values
  ('insurance_sales', '{"enabled": false, "clearance_ref": null}'),
  ('earnings_hold_days', '3'),
  ('complaint_sla_days', '7')
on conflict (key) do nothing;
create or replace function public.mg_setting(p_key text) returns jsonb language sql stable security definer set search_path = public as $$ select value from public.mg_settings where key = p_key $$;

-- approvals
create table if not exists public.mg_approvals(
  id uuid primary key default gen_random_uuid(), action text not null, payload jsonb not null default '{}', summary text not null check (length(summary) <= 300),
  checker_role text not null, maker uuid not null default auth.uid(), maker_note text check (length(maker_note) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'failed', 'withdrawn')),
  checker uuid, checker_note text check (length(checker_note) <= 500), result jsonb, created_at timestamptz not null default now(), decided_at timestamptz);
create index if not exists mg_approvals_pending on public.mg_approvals(status, created_at);
alter table public.mg_approvals enable row level security;
revoke all on public.mg_approvals from public, anon, authenticated;
grant select on public.mg_approvals to authenticated;
drop policy if exists appr_read on public.mg_approvals;
create policy appr_read on public.mg_approvals for select to authenticated using (public.mg_is_staff() or maker = auth.uid());
create or replace function public.mg_appr_immutable() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'Approvals cannot be deleted'; end if;
  if old.status <> 'pending' then raise exception 'Decided approvals cannot be changed'; end if;
  if new.action <> old.action or new.payload <> old.payload or new.maker <> old.maker or new.checker_role <> old.checker_role then raise exception 'Approval request cannot be edited'; end if;
  return new;
end $$;
drop trigger if exists mg_appr_immutable on public.mg_approvals;
create trigger mg_appr_immutable before update or delete on public.mg_approvals for each row execute function public.mg_appr_immutable();

-- internal: create an approval request (called by maker functions, never directly by apps)
create or replace function public.mg_request_approval(p_action text, p_payload jsonb, p_checker_role text, p_summary text, p_note text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare i uuid;
begin
  if exists (select 1 from public.mg_approvals where status = 'pending' and action = p_action and payload = p_payload) then raise exception 'An identical request is already waiting for approval'; end if;
  insert into public.mg_approvals(action, payload, checker_role, summary, maker_note, maker) values (p_action, p_payload, p_checker_role, left(p_summary, 300), p_note, coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'))
    returning id into i;
  perform public.mg_audit('approval', i, 'requested:' || p_action, p_payload);
  return i;
end $$;
revoke execute on function public.mg_request_approval(text, jsonb, text, text, text) from public, anon, authenticated;

-- action executors are registered here by later migrations (16–19): mg_exec_<action>(payload jsonb, approval uuid) returns jsonb
create or replace function public.mg_approval_decide(p_id uuid, p_approve boolean, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.mg_approvals; res jsonb;
begin
  select * into a from public.mg_approvals where id = p_id for update;
  if a.id is null then raise exception 'Approval not found'; end if;
  if a.status <> 'pending' then raise exception 'Already %', a.status; end if;
  if not public.mg_has_role(a.checker_role) then raise exception 'Needs the % role to decide', a.checker_role; end if;
  if a.maker = auth.uid() then raise exception 'Maker-checker: you cannot approve your own request'; end if;
  if not p_approve then
    if coalesce(btrim(p_note), '') = '' then raise exception 'Give a reason for rejecting'; end if;
    update public.mg_approvals set status = 'rejected', checker = auth.uid(), checker_note = p_note, decided_at = now() where id = p_id;
    perform public.mg_audit('approval', p_id, 'rejected:' || a.action, jsonb_build_object('note', p_note));
    execute format('select public.%I($1, $2, false)', 'mg_exec_' || a.action) into res using a.payload, a.id;
    return jsonb_build_object('status', 'rejected');
  end if;
  execute format('select public.%I($1, $2, true)', 'mg_exec_' || a.action) into res using a.payload, a.id;
  update public.mg_approvals set status = 'approved', checker = auth.uid(), checker_note = p_note, decided_at = now(), result = res where id = p_id;
  perform public.mg_audit('approval', p_id, 'approved:' || a.action, coalesce(res, '{}'));
  return jsonb_build_object('status', 'approved', 'result', res);
end $$;
create or replace function public.mg_approval_withdraw(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare a public.mg_approvals;
begin
  select * into a from public.mg_approvals where id = p_id for update;
  if a.maker <> auth.uid() or a.status <> 'pending' then raise exception 'Only the maker can withdraw a pending request'; end if;
  update public.mg_approvals set status = 'withdrawn', decided_at = now() where id = p_id;
  execute format('select public.%I($1, $2, false)', 'mg_exec_' || a.action) using a.payload, a.id;
end $$;

-- staff roles: changed by an admin, approved by a different admin
create or replace function public.mg_set_staff_roles(p_user uuid, p_roles text[], p_note text default null) returns uuid language plpgsql security definer set search_path = public as $$
begin
  if not public.mg_has_role('admin') then raise exception 'Admin only'; end if;
  if p_user = auth.uid() then raise exception 'You cannot change your own roles'; end if;
  if not (p_roles <@ array['admin', 'operations', 'finance', 'verification', 'support', 'privacy']::text[]) then raise exception 'Unknown role'; end if;
  return public.mg_request_approval('staff_roles', jsonb_build_object('user', p_user, 'roles', to_jsonb(p_roles)), 'admin', 'Set roles of ' || p_user || ' to ' || array_to_string(p_roles, ', '), p_note);
end $$;
create or replace function public.mg_exec_staff_roles(p jsonb, a uuid, ok boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare r text[];
begin
  if not ok then return null; end if;
  if (p->>'user')::uuid = auth.uid() then raise exception 'You cannot approve a change to your own roles'; end if;
  r := array(select jsonb_array_elements_text(p->'roles'));
  if cardinality(r) = 0 then update public.mg_staff set active = false where user_id = (p->>'user')::uuid;
  else insert into public.mg_staff(user_id, roles) values ((p->>'user')::uuid, r) on conflict (user_id) do update set roles = excluded.roles, active = true; end if;
  return jsonb_build_object('user', p->>'user', 'roles', p->'roles');
end $$;
revoke execute on function public.mg_exec_staff_roles(jsonb, uuid, boolean) from public, anon, authenticated;
grant select on public.mg_staff to authenticated;
drop policy if exists staff_read on public.mg_staff;
alter table public.mg_staff enable row level security;
create policy staff_read on public.mg_staff for select to authenticated using (user_id = auth.uid() or public.mg_is_staff());
commit;
