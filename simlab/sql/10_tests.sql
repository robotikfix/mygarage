-- SIMLAB database tests for MyGarage v4.0 (run by simlab/run.sh after 00_supabase_stub.sql + sql/install.sql)
\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null
create schema if not exists simlab;
create table simlab.results(n serial, area text, test text, pass boolean, detail text);
grant usage on schema simlab to authenticated, service_role, anon; grant insert, select on simlab.results to authenticated, service_role, anon; grant usage on sequence simlab.results_n_seq to authenticated, service_role, anon;
create table simlab.vars(k text primary key, v text); grant all on simlab.vars to authenticated, service_role, anon;
create function simlab.ok(a text, t text, c boolean, d text default null) returns void language sql as $$ insert into simlab.results(area, test, pass, detail) values (a, t, coalesce(c, false), d) $$;
create function simlab.fails(a text, t text, q text, pat text) returns void language plpgsql as $$
begin execute q; perform simlab.ok(a, t, false, 'expected an error, statement succeeded');
exception when others then perform simlab.ok(a, t, sqlerrm ilike '%' || pat || '%', sqlerrm); end $$;
create function simlab.set(k text, v text) returns void language sql as $$ insert into simlab.vars values (k, v) on conflict (k) do update set v = excluded.v $$;
create function simlab.get(k text) returns text language sql as $$ select v from simlab.vars where k = $1 $$;
grant execute on all functions in schema simlab to authenticated, service_role, anon;

-- people
insert into auth.users(id, email) values
 ('a0000000-0000-0000-0000-00000000000a', 'owner.a@test'), ('b0000000-0000-0000-0000-00000000000b', 'owner.b@test'),
 ('d0000000-0000-0000-0000-00000000000d', 'driver.d@test'), ('e0000000-0000-0000-0000-00000000000e', 'driver.e@test'),
 ('50000000-0000-0000-0000-000000000005', 'staff@test'), ('90000000-0000-0000-0000-000000000009', 'provider@test'), ('70000000-0000-0000-0000-000000000007', 'rider@test'), ('60000000-0000-0000-0000-000000000006', 'staff2@test'), ('80000000-0000-0000-0000-000000000008', 'ops@test');
insert into public.mg_staff(user_id, roles) values ('50000000-0000-0000-0000-000000000005', '{admin,operations,finance,verification,support,privacy}'), ('60000000-0000-0000-0000-000000000006', '{admin,operations,finance,verification,support,privacy}'), ('80000000-0000-0000-0000-000000000008', '{operations}');
insert into public.mg_riders values ('70000000-0000-0000-0000-000000000007', 'Rider R', '2348030000007', true);
insert into public.mg_profiles(user_id, display_name, phone, whatsapp_opt_in) values
 ('a0000000-0000-0000-0000-00000000000a', 'Owner A', '2348030000001', true), ('b0000000-0000-0000-0000-00000000000b', 'Owner B', '2348030000002', false);

-- ============ 07 backup ============
set role authenticated; select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
insert into public.mg_backup_keys(wrapped_key, kdf) values (repeat('k', 60), '{"iter":310000}');
insert into public.mg_backup_index(object_id, kind, sha256, size) values ('snapshot', 'snapshot', repeat('a', 64), 1000);
insert into storage.objects(bucket_id, name) values ('mg-backups', 'a0000000-0000-0000-0000-00000000000a/snapshot.bin');
select simlab.fails('07 backup', 'owner cannot write into another owner''s backup folder', $q$insert into storage.objects(bucket_id, name) values ('mg-backups', 'b0000000-0000-0000-0000-00000000000b/x.bin')$q$, 'row-level security');
select set_config('test.uid', 'b0000000-0000-0000-0000-00000000000b', false);
select simlab.ok('07 backup', 'other owner sees no backup keys, index rows or files', (select count(*) from public.mg_backup_keys) + (select count(*) from public.mg_backup_index) + (select count(*) from storage.objects where bucket_id = 'mg-backups') = 0);
select simlab.fails('07 backup', 'invalid object id rejected', $q$insert into public.mg_backup_index(object_id, kind, sha256, size) values ('../evil', 'file', repeat('a', 64), 1)$q$, 'check');

-- ============ 08 invites & assignments ============
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
insert into public.mg_fleet_vehicles(local_id, name, plate, make, model) values ('v1', 'Office Corolla', 'KJA 301 AB', 'Toyota', 'Corolla');
select simlab.set('veh', (select id::text from public.mg_fleet_vehicles where local_id = 'v1'));
select simlab.set('tok', (select token from public.mg_create_invite(simlab.get('veh')::uuid, 'Driver D', '2348030000004', 'd1', 72, 48)));
select simlab.set('tok2', (select token from public.mg_create_invite(simlab.get('veh')::uuid, 'Driver X', null, null, 1, 24)));
select simlab.ok('08 invites', 'token is random and only its hash is stored', not exists (select 1 from public.mg_invites where token_hash = simlab.get('tok')) and length(simlab.get('tok')) >= 40);
select simlab.fails('08 invites', 'owner cannot accept own invite', $q$select * from public.mg_accept_invite(simlab.get('tok'))$q$, 'own invite');
select set_config('test.uid', 'b0000000-0000-0000-0000-00000000000b', false);
select simlab.fails('08 invites', 'other owner cannot invite to a vehicle they do not own', $q$select * from public.mg_create_invite(simlab.get('veh')::uuid, 'X')$q$, 'Not your vehicle');
select set_config('test.uid', 'd0000000-0000-0000-0000-00000000000d', false);
select simlab.set('asg', (select assignment_id::text from public.mg_accept_invite(simlab.get('tok'))));
select simlab.ok('08 invites', 'signed-in driver accepts invite → server creates assignment', simlab.get('asg') is not null);
select set_config('test.uid', 'e0000000-0000-0000-0000-00000000000e', false);
select simlab.fails('08 invites', 'same invite cannot be used again by anyone (global single use)', $q$select * from public.mg_accept_invite(simlab.get('tok'))$q$, 'already used');
select simlab.fails('08 invites', 'unknown token rejected', $q$select * from public.mg_accept_invite('nonsense-token')$q$, 'not found');
reset role; update public.mg_invites set expires_at = now() - interval '1 minute' where token_hash = encode(digest(simlab.get('tok2'), 'sha256'), 'hex'); set role authenticated;
select simlab.fails('08 invites', 'expired invite rejected', $q$select * from public.mg_accept_invite(simlab.get('tok2'))$q$, 'expired');
select simlab.fails('08 invites', 'driver not assigned cannot send records', $q$insert into public.mg_driver_records(id, assignment_id, kind, payload, owner, vehicle_id) values (gen_random_uuid(), simlab.get('asg')::uuid, 'fuel', '{}', 'e0000000-0000-0000-0000-00000000000e', gen_random_uuid())$q$, 'Not assigned');
select set_config('test.uid', 'd0000000-0000-0000-0000-00000000000d', false);
insert into public.mg_driver_records(id, assignment_id, kind, payload, owner, vehicle_id) values ('11111111-0000-0000-0000-000000000001', simlab.get('asg')::uuid, 'incidents', '{"type":"Collision","location":"Chevron"}', 'b0000000-0000-0000-0000-00000000000b', gen_random_uuid());
select simlab.ok('08 records', 'owner and vehicle are set by the server, not the phone', (select owner = 'a0000000-0000-0000-0000-00000000000a' and vehicle_id = simlab.get('veh')::uuid from public.mg_driver_records where id = '11111111-0000-0000-0000-000000000001'));
select simlab.ok('08 records', 'driver can see the assigned vehicle', exists (select 1 from public.mg_fleet_vehicles where id = simlab.get('veh')::uuid));
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.ok('08 records', 'owner receives the driver''s record and can acknowledge it', public.mg_ack_driver_records(array['11111111-0000-0000-0000-000000000001'::uuid]) = 1);
reset role;
select simlab.ok('11 notify', 'driver incident queues a WhatsApp alert to the owner', exists (select 1 from public.mg_notification_outbox where template = 'mg_driver_incident' and recipient_user = 'a0000000-0000-0000-0000-00000000000a' and status = 'queued'));
set role authenticated;

-- ============ 09 registry ============
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.set('doc', public.mg_create_document('vehicle', simlab.get('veh')::uuid, null, 'Insurance (Comprehensive)', 'AXA policy', 'doc1')::text);
select simlab.fails('09 registry', 'version must use the server''s storage path', format($q$select public.mg_add_document_version(%L, 'x/y/v9.pdf', repeat('b', 64), 'application/pdf', 100)$q$, simlab.get('doc')), 'storage path');
select simlab.ok('09 registry', 'version 1 added', public.mg_add_document_version(simlab.get('doc')::uuid, 'a0000000-0000-0000-0000-00000000000a/' || simlab.get('doc') || '/v1.pdf', repeat('b', 64), 'application/pdf', 1000, 'POL-1', 'AXA', current_date - 300, current_date + 7) = 1);
select simlab.ok('09 registry', 'version 2 added (renewal)', public.mg_add_document_version(simlab.get('doc')::uuid, 'a0000000-0000-0000-0000-00000000000a/' || simlab.get('doc') || '/v2.pdf', repeat('c', 64), 'application/pdf', 1200, 'POL-2', 'AXA', current_date, current_date + 7) = 2);
select simlab.ok('09 registry', 'exact retry of version 2 is idempotent (no duplicate version)', public.mg_add_document_version(simlab.get('doc')::uuid, 'a0000000-0000-0000-0000-00000000000a/' || simlab.get('doc') || '/v3.pdf', repeat('c', 64), 'application/pdf', 1200, 'POL-2', 'AXA', current_date, current_date + 7) = 2);
select simlab.fails('09 registry', 'versions cannot be edited', format($q$update public.mg_document_versions set ref_no = 'FORGED' where document_id = %L$q$, simlab.get('doc')), 'permission denied');
insert into storage.objects(bucket_id, name) values ('mg-docs', 'a0000000-0000-0000-0000-00000000000a/' || simlab.get('doc') || '/v2.pdf');
select set_config('test.uid', 'd0000000-0000-0000-0000-00000000000d', false);
select simlab.ok('09 registry', 'assigned driver sees the current document and can read its file', exists (select 1 from public.mg_document_current where id = simlab.get('doc')::uuid and version = 2) and exists (select 1 from storage.objects where bucket_id = 'mg-docs'));
select simlab.ok('10 sync', 'driver manifest lists the assignment and the document', (select jsonb_array_length(m->'assignments') = 1 and jsonb_array_length(m->'documents') = 1 and m->'documents'->0->>'sha256' = repeat('c', 64) from (select public.mg_driver_manifest() m) x));
select set_config('test.uid', 'b0000000-0000-0000-0000-00000000000b', false);
select simlab.ok('09 registry', 'another owner sees nothing', not exists (select 1 from public.mg_documents) and not exists (select 1 from storage.objects where bucket_id = 'mg-docs'));
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.fails('09 registry', 'cancelling needs a reason', format($q$select public.mg_cancel_document(%L, ' ')$q$, simlab.get('doc')), 'reason');
select public.mg_cancel_document(simlab.get('doc')::uuid, 'Policy replaced by new insurer');
select simlab.fails('09 registry', 'cancelled document takes no new versions', format($q$select public.mg_add_document_version(%L, 'a0000000-0000-0000-0000-00000000000a/%s/v3.pdf', repeat('d', 64), 'application/pdf', 5)$q$, simlab.get('doc'), simlab.get('doc')), 'cancelled');
select set_config('test.uid', 'd0000000-0000-0000-0000-00000000000d', false);
select simlab.ok('09 registry', 'driver loses access to a cancelled document and its file', not exists (select 1 from public.mg_documents) and not exists (select 1 from storage.objects where bucket_id = 'mg-docs'));
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select public.mg_reinstate_document(simlab.get('doc')::uuid, 'Cancelled by mistake');
select simlab.ok('09 registry', 'audit trail: created, 2 versions, cancelled, reinstated', (select array_agg(action order by id) = array['created', 'version_added', 'version_added', 'cancelled', 'reinstated'] from public.mg_document_events where document_id = simlab.get('doc')::uuid));
reset role;
select simlab.fails('09 registry', 'audit trail cannot be edited even by direct SQL', format($q$delete from public.mg_document_events where document_id = %L$q$, simlab.get('doc')), 'cannot be changed');
set role authenticated;

-- ============ 11 notifications ============
select simlab.fails('11 notify', 'apps cannot queue arbitrary WhatsApp messages', $q$select public.mg_notify(null, 'mg_x', '[]', null, '[]', '2348000000000')$q$, 'permission denied');
select simlab.fails('11 notify', 'apps cannot run the expiry job', $q$select public.mg_queue_expiry_reminders()$q$, 'permission denied');
set role service_role; select set_config('test.role', 'service_role', false); select set_config('test.uid', '', false);
select simlab.set('n', public.mg_queue_expiry_reminders()::text);
select simlab.ok('11 notify', 'daily job queues expiry reminder 7 days before', simlab.get('n')::int >= 1 and exists (select 1 from public.mg_notification_outbox where template = 'mg_doc_expiry'));
select simlab.ok('11 notify', 'reminder is not duplicated when the job runs twice', public.mg_queue_expiry_reminders() = 0);
select simlab.set('ob', (select id::text from public.mg_outbox_claim(50) where template = 'mg_doc_expiry' limit 1));
select public.mg_outbox_result(simlab.get('ob')::uuid, true, 'wamid.TEST1', null);
select public.mg_wa_status('wamid.TEST1', 'delivered'); select public.mg_wa_status('wamid.TEST1', 'read'); select public.mg_wa_status('wamid.TEST1', 'delivered');
select simlab.ok('11 notify', 'delivery receipts move sent → delivered → read and never backwards', (select status from public.mg_notification_outbox where id = simlab.get('ob')::uuid) = 'read');
reset role; select set_config('test.role', '', false);
select public.mg_notify('b0000000-0000-0000-0000-00000000000b', 'mg_doc_expiry', '[]', 'consent-test');
select simlab.ok('11 notify', 'owner without WhatsApp consent is skipped, not messaged', (select status from public.mg_notification_outbox where dedupe_key = 'consent-test') = 'skipped');

-- ============ 12 delivery ============
set role authenticated; select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.set('del', public.mg_request_delivery('document', simlab.get('doc')::uuid, 'New insurance certificate', 'Mr A', '2348030000001', '12 Admiralty Way, Lekki', 'Lekki')::text);
select simlab.fails('12 delivery', 'owner cannot dispatch', format($q$select public.mg_dispatch(%L, 'assign', '70000000-0000-0000-0000-000000000007')$q$, simlab.get('del')), 'operations role');
select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
select public.mg_dispatch(simlab.get('del')::uuid, 'assign', '70000000-0000-0000-0000-000000000007', 'Morning run');
select set_config('test.uid', '70000000-0000-0000-0000-000000000007', false);
select simlab.fails('12 delivery', 'rider cannot skip Picked up', format($q$select public.mg_rider_update(%L, 'In transit')$q$, simlab.get('del')), 'Cannot go from');
select public.mg_rider_update(simlab.get('del')::uuid, 'Picked up'); select public.mg_rider_update(simlab.get('del')::uuid, 'In transit', null, 6.43, 3.47);
reset role; select simlab.set('code', (select params->>0 from public.mg_notification_outbox where template = 'mg_delivery_otp' order by created_at desc limit 1));
select simlab.ok('12 delivery', 'code goes to the recipient on WhatsApp; only its hash is stored', simlab.get('code') ~ '^[0-9]{6}$' and (select otp_hash <> simlab.get('code') and length(otp_hash) = 64 from public.mg_deliveries where id = simlab.get('del')::uuid));
set role authenticated; select set_config('test.uid', '70000000-0000-0000-0000-000000000007', false);
select simlab.fails('12 delivery', 'proof photo is required', format($q$select public.mg_confirm_delivery(%L, %L, 'Mr A', null)$q$, simlab.get('del'), simlab.get('code')), 'photo');
select simlab.ok('12 delivery', 'wrong code is refused', public.mg_confirm_delivery(simlab.get('del')::uuid, '000000', 'Mr A', simlab.get('del') || '/pod.jpg') = false or simlab.get('code') = '000000');
select simlab.ok('12 delivery', 'right code + photo + name → Delivered', public.mg_confirm_delivery(simlab.get('del')::uuid, simlab.get('code'), 'Mr A', simlab.get('del') || '/pod.jpg', null, 6.43, 3.47));
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.ok('12 delivery', 'owner sees full tracking trail', (select array_agg(status order by id) = array['Pending', 'Assigned', 'Picked up', 'In transit', 'Delivered'] from public.mg_delivery_events where delivery_id = simlab.get('del')::uuid));
select simlab.ok('12 delivery', 'document history records the delivery', exists (select 1 from public.mg_document_events where document_id = simlab.get('doc')::uuid and action = 'delivered'));

-- ============ 13 providers & portal ============
select set_config('test.uid', '90000000-0000-0000-0000-000000000009', false);
select simlab.set('prov', public.mg_apply_provider('Ikate Tyre Hub', 'Tyre & wheel', 'Ikate', '5 Bayo St', '2348030000009')::text);
set role anon; select simlab.ok('13 portal', 'pending provider is not on the public portal', not exists (select 1 from public.mg_public_providers)); set role authenticated;
select simlab.fails('13 portal', 'provider cannot verify itself', format($q$select public.mg_set_provider_status(%L, 'verified')$q$, simlab.get('prov')), 'verification role');
select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
select simlab.fails('13 portal', 'verification needs CAC or ID on file', format($q$select public.mg_set_provider_status(%L, 'verified')$q$, simlab.get('prov')), 'CAC');
select set_config('test.uid', '90000000-0000-0000-0000-000000000009', false);
insert into public.mg_provider_docs(provider_id, kind, storage_path) values (simlab.get('prov')::uuid, 'CAC certificate', simlab.get('prov') || '/cac.pdf');
select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
select simlab.set('apv', public.mg_set_provider_status(simlab.get('prov')::uuid, 'verified')::text);
select simlab.fails('15 maker-checker', 'maker cannot approve their own provider verification', format($q$select public.mg_approval_decide(%L, true)$q$, simlab.get('apv')), 'own request');
set role anon; select simlab.ok('15 maker-checker', 'requested verification has no effect until approved', not exists (select 1 from public.mg_public_providers)); set role authenticated;
select set_config('test.uid', '60000000-0000-0000-0000-000000000006', false);
select public.mg_approval_decide(simlab.get('apv')::uuid, true, 'CAC checked');
select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
set role anon; select simlab.ok('13 portal', 'verified provider appears publicly without private fields', (select count(*) = 1 from public.mg_public_providers) and not exists (select 1 from information_schema.columns where table_name = 'mg_public_providers' and column_name in ('cac_number', 'email', 'applicant'))); set role authenticated;

-- ============ 14 commerce ============
select set_config('test.uid', '90000000-0000-0000-0000-000000000009', false);
insert into public.mg_services_catalog(provider_id, name, price, duration_min) values (simlab.get('prov')::uuid, '3D wheel alignment', 15000, 45);
set role anon; select simlab.ok('14 catalog', 'public portal can read a verified provider''s price list without signing in', exists (select 1 from public.mg_services_catalog where name = '3D wheel alignment')); set role authenticated;
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
insert into public.mg_bookings(provider_id, vehicle, slot_at) values (simlab.get('prov')::uuid, '{"plate":"KJA 301 AB"}', now() + interval '1 day');
select simlab.set('bk', (select id::text from public.mg_bookings limit 1));
select simlab.fails('14 bookings', 'owner cannot mark own booking completed', format($q$select public.mg_booking_set(%L, 'Completed')$q$, simlab.get('bk')), 'Cannot change');
select set_config('test.uid', '90000000-0000-0000-0000-000000000009', false);
select public.mg_booking_set(simlab.get('bk')::uuid, 'Confirmed');
select simlab.fails('14 quotes', 'provider cannot send a quote to someone without a booking', $q$insert into public.mg_quotations(provider_id, owner, items) values (simlab.get('prov')::uuid, 'b0000000-0000-0000-0000-00000000000b', '[{"desc":"x","qty":1,"unit":1}]')$q$, 'must be for a booking');
select simlab.fails('14 quotes', 'quote must match the booking''s customer', $q$insert into public.mg_quotations(provider_id, owner, booking_id, items) values (simlab.get('prov')::uuid, 'b0000000-0000-0000-0000-00000000000b', simlab.get('bk')::uuid, '[{"desc":"x","qty":1,"unit":1}]')$q$, 'does not match');
insert into public.mg_quotations(provider_id, owner, booking_id, items) values (simlab.get('prov')::uuid, 'a0000000-0000-0000-0000-00000000000a', simlab.get('bk')::uuid, '[{"desc":"3D alignment","qty":1,"unit":15000},{"desc":"Balancing","qty":4,"unit":2500.5}]');
select simlab.set('q', (select id::text from public.mg_quotations limit 1));
select simlab.ok('14 quotes', 'server computes subtotal, 7.5% VAT and total', (select subtotal = 25002 and vat = 1875.15 and total = 26877.15 from public.mg_quotations where id = simlab.get('q')::uuid));
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.ok('14 quotes', 'customer cannot see a draft', not exists (select 1 from public.mg_quotations));
select set_config('test.uid', '90000000-0000-0000-0000-000000000009', false);
select public.mg_quote_send(simlab.get('q')::uuid);
update public.mg_quotations set items = '[{"desc":"x","qty":1,"unit":1}]' where id = simlab.get('q')::uuid;
select simlab.ok('14 quotes', 'sent quotation is locked (edit changes nothing)', (select total = 26877.15 from public.mg_quotations where id = simlab.get('q')::uuid));
reset role;
select simlab.ok('14 quotes', 'quote alert has Accept/Decline WhatsApp buttons', (select jsonb_array_length(buttons) = 2 from public.mg_notification_outbox where template = 'mg_quote_ready'));
set role service_role; select set_config('test.role', 'service_role', false);
select simlab.ok('14 quotes', 'WhatsApp button from an unknown number does nothing', public.mg_wa_button('2348099999999', 'QUOTE_ACCEPT:' || simlab.get('q'), 'wamid.in1') = 'unknown sender');
select simlab.ok('14 quotes', 'Accept button from the owner''s opted-in number accepts the quote', public.mg_wa_button('2348030000001', 'QUOTE_ACCEPT:' || simlab.get('q'), 'wamid.in2') like 'Quotation accepted%');
select simlab.ok('14 quotes', 'replayed webhook is ignored', public.mg_wa_button('2348030000001', 'QUOTE_DECLINE:' || simlab.get('q'), 'wamid.in2') = 'duplicate');
reset role; select set_config('test.role', '', false); set role authenticated;
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.fails('14 payments', 'customer cannot insert a payment directly', $q$insert into public.mg_payments(owner, quotation_id, amount_kobo, reference, status) values (auth.uid(), simlab.get('q')::uuid, 1, 'FAKE', 'success')$q$, 'permission denied');
select simlab.set('ref1', (select reference from public.mg_payment_create(simlab.get('q')::uuid, null, 'idem-key-0001')));
select simlab.set('ref2', (select reference from public.mg_payment_create(simlab.get('q')::uuid, null, 'idem-key-0002')));
select simlab.ok('16 idempotency', 'second tap / second tab reuses the open checkout (one payment)', simlab.get('ref1') = simlab.get('ref2') and (select count(*) from public.mg_payments where quotation_id = simlab.get('q')::uuid) = 1);
select simlab.ok('16 idempotency', 'same idempotency key returns the same payment', (select reference from public.mg_payment_create(simlab.get('q')::uuid, null, 'idem-key-0001')) = simlab.get('ref1'));
select simlab.ok('14 payments', 'amount comes from the server (₦26,877.15 = 2,687,715 kobo)', (select amount_kobo = 2687715 from public.mg_payments where reference = simlab.get('ref1')));
select simlab.fails('14 payments', 'customer cannot confirm a payment', format($q$select public.mg_payment_verified(%L, 2687715, now(), 'card', '{}')$q$, simlab.get('ref1')), 'permission denied');
set role service_role; select set_config('test.role', 'service_role', false);
select simlab.ok('14 payments', 'webhook with the wrong amount is rejected', public.mg_payment_verified(simlab.get('ref2'), 100, now(), 'card', '{}') = 'amount mismatch');
reset role; select set_config('test.role', '', false); set role authenticated;
select simlab.set('ref1', (select reference from public.mg_payment_create(simlab.get('q')::uuid, null, 'idem-key-0003')));
set role service_role; select set_config('test.role', 'service_role', false);
select simlab.ok('14 payments', 'verified webhook marks paid', public.mg_payment_verified(simlab.get('ref1'), 2687715, now(), 'card', '{}') = 'ok');
select simlab.ok('14 payments', 'duplicate webhook is idempotent', public.mg_payment_verified(simlab.get('ref1'), 2687715, now(), 'card', '{}') = 'already processed');
reset role; select set_config('test.role', '', false);
select simlab.ok('14 payments', 'quotation Paid, ledger charge written, receipt queued', (select status from public.mg_quotations where id = simlab.get('q')::uuid) = 'Paid' and (select sum(amount_kobo) from public.mg_ledger) = 2687715 and exists (select 1 from public.mg_notification_outbox where template = 'mg_payment_receipt'));
set role authenticated; select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
select simlab.set('pay', (select id::text from public.mg_payments where reference = simlab.get('ref1')));
select simlab.fails('14 refunds', 'refund larger than payment refused', format($q$select public.mg_refund_request(%L, 3000000, 'Customer complaint')$q$, simlab.get('pay')), 'exceeds');
select simlab.set('rf', public.mg_refund_request(simlab.get('pay')::uuid, 500000, 'Balancing not done')::text);
select simlab.ok('15 maker-checker', 'refund waits for a second person', (select status from public.mg_refunds where id = simlab.get('rf')::uuid) = 'awaiting_approval');
select simlab.fails('15 maker-checker', 'finance maker cannot approve own refund', format($q$select public.mg_approval_decide((select approval_id from public.mg_refunds where id = %L), true)$q$, simlab.get('rf')), 'own request');
select set_config('test.uid', '80000000-0000-0000-0000-000000000008', false);
select simlab.fails('15 roles', 'operations staff cannot request refunds', format($q$select public.mg_refund_request(%L, 100, 'xxxx')$q$, simlab.get('pay')), 'finance or support');
select simlab.fails('15 roles', 'operations staff cannot approve a refund', format($q$select public.mg_approval_decide((select approval_id from public.mg_refunds where id = %L), true)$q$, simlab.get('rf')), 'finance role');
select set_config('test.uid', '60000000-0000-0000-0000-000000000006', false);
select public.mg_approval_decide((select approval_id from public.mg_refunds where id = simlab.get('rf')::uuid), true, 'ok');
select simlab.ok('15 maker-checker', 'approved refund goes to Paystack queue', (select status from public.mg_refunds where id = simlab.get('rf')::uuid) = 'pending');
set role service_role; select set_config('test.role', 'service_role', false);
select public.mg_refund_update(simlab.get('rf')::uuid, 'processed', 'RFD-1');
select public.mg_import_settlement('STL-1', now(), 2687715, 40000, jsonb_build_array(jsonb_build_object('reference', simlab.get('ref1'), 'amount', 2687715, 'fees', 40000)), '{}');
select simlab.ok('14 refunds', 'refund webhook with nothing open is ignored', public.mg_refund_webhook(simlab.get('ref1'), 'RFD-9', 'processed') = 'no open refund');
reset role; select set_config('test.role', '', false);
select simlab.ok('14 refunds', 'partial refund → partially_refunded, ledger net ₦21,877.15', (select status from public.mg_payments where id = simlab.get('pay')::uuid) = 'partially_refunded' and (select sum(amount_kobo) from public.mg_ledger) = 2187715);
select simlab.ok('14 reconciliation', 'settled payment reconciles ok', (select recon_status from public.mg_reconciliation where reference = simlab.get('ref1')) = 'ok');

-- ============ 05+14 renewals: Paid only from a verified payment ============
set role authenticated; select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
insert into public.rc_requests(kind, vehicle, items) values ('renewal', '{"plate":"KJA 301 AB"}', '{vlicence}');
select simlab.set('ren', (select id::text from public.rc_requests limit 1));
select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
insert into public.rc_events(request_id, status, amount) values (simlab.get('ren')::uuid, 'Quoted', 25000);
select simlab.fails('05 renewals', 'staff can no longer type Paid', format($q$insert into public.rc_events(request_id, status, payment_ref) values (%L, 'Paid', 'X')$q$, simlab.get('ren')), 'verified payment');
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.set('rref', (select reference from public.mg_payment_create(null, simlab.get('ren')::uuid)));
set role service_role; select set_config('test.role', 'service_role', false);
select public.mg_payment_verified(simlab.get('rref'), 2500000, now(), 'bank_transfer', '{}');
reset role; select set_config('test.role', '', false);
select simlab.ok('05 renewals', 'verified Paystack payment moves the renewal to Paid', (select status from public.rc_requests where id = simlab.get('ren')::uuid) = 'Paid');
select simlab.ok('11 notify', 'renewal status changes notify the owner', (select count(*) from public.mg_notification_outbox where template = 'mg_renewal_status') >= 2);
set role authenticated; select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.fails('05 renewals', 'paid renewal cannot be cancelled by the owner (refund instead)', format($q$insert into public.rc_events(request_id, status) values (%L, 'Cancelled')$q$, simlab.get('ren')), 'Not allowed');

-- ============ 17 offline grants (before the driver is revoked) ============
set role service_role; select set_config('test.role', 'service_role', false);
select simlab.fails('17 offline', 'server refuses an offline authorization longer than 48 h', $q$select public.mg_offline_grant_issue('d0000000-0000-0000-0000-00000000000d', gen_random_uuid(), 'device-0123456789abcd', 'k1', now() + interval '72 hours', 1)$q$, 'longer than 48');
select public.mg_offline_grant_issue('d0000000-0000-0000-0000-00000000000d', '11111111-2222-3333-4444-555555555555', 'device-0123456789abcd', 'k1', now() + interval '48 hours', 1);
reset role; select set_config('test.role', '', false); set role authenticated; select set_config('test.uid', 'd0000000-0000-0000-0000-00000000000d', false);
select simlab.ok('17 offline', 'driver''s phone sees its grant as valid', public.mg_offline_grant_status('11111111-2222-3333-4444-555555555555') = 'valid');
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
-- ============ 08 revoke ============
select public.mg_revoke_assignment(simlab.get('asg')::uuid);
select set_config('test.uid', 'd0000000-0000-0000-0000-00000000000d', false);
select simlab.fails('08 revoke', 'revoked driver can no longer send records', $q$insert into public.mg_driver_records(id, assignment_id, kind, payload, owner, vehicle_id) values (gen_random_uuid(), simlab.get('asg')::uuid, 'fuel', '{}', gen_random_uuid(), gen_random_uuid())$q$, 'Not assigned');
select simlab.ok('08 revoke', 'revoked driver gets an empty manifest (offline authorization cannot be renewed)', (select jsonb_array_length(m->'assignments') = 0 and jsonb_array_length(m->'documents') = 0 from (select public.mg_driver_manifest() m) x));
reset role;
select simlab.fails('06 audit', 'audit log rejects edits', $q$update public.mg_audit_log set action = 'x'$q$, 'append-only');
select simlab.fails('06 audit', 'audit log rejects deletes', $q$delete from public.mg_audit_log$q$, 'append-only');

set role service_role; select set_config('test.role', 'service_role', false);
select simlab.ok('11 notify', 'STOP on WhatsApp withdraws consent', public.mg_wa_optout('2348030000001', 'wamid.stop') = 1);
reset role; select set_config('test.role', '', false);
select public.mg_notify('a0000000-0000-0000-0000-00000000000a', 'mg_doc_expiry', '[]', 'after-stop');
select simlab.ok('11 notify', 'no messages after STOP', (select status from public.mg_notification_outbox where dedupe_key = 'after-stop') = 'skipped');
-- ============ 17 offline grant revoked with the assignment ============
set role authenticated; select set_config('test.uid', 'd0000000-0000-0000-0000-00000000000d', false);
select simlab.ok('17 offline', 'ending the driver''s access revokes the live offline authorization at once', public.mg_offline_grant_status('11111111-2222-3333-4444-555555555555') = 'revoked');
select set_config('test.uid', 'e0000000-0000-0000-0000-00000000000e', false);
select simlab.ok('17 offline', 'another user cannot query someone else''s grant', public.mg_offline_grant_status('11111111-2222-3333-4444-555555555555') = 'unknown');

-- ============ 17 versioned backups with conflict detection ============
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.ok('17 backup', 'first version committed', public.mg_backup_commit(null, 'a0000000-0000-0000-0000-00000000000a/snapshots/00000000-0000-0000-0000-000000000001.bin', repeat('a', 64), 100, 'phone A', 1) = 1);
select simlab.ok('17 backup', 'phone A continues from version 1 → version 2', public.mg_backup_commit(1, 'a0000000-0000-0000-0000-00000000000a/snapshots/00000000-0000-0000-0000-000000000002.bin', repeat('b', 64), 100, 'phone A', 1) = 2);
select simlab.fails('17 backup', 'phone B still on version 1 gets a conflict, not an overwrite', $q$select public.mg_backup_commit(1, 'a0000000-0000-0000-0000-00000000000a/snapshots/00000000-0000-0000-0000-000000000003.bin', repeat('c', 64), 100, 'phone B', 1)$q$, 'backup conflict');
select simlab.fails('17 backup', 'snapshot path must be inside the owner''s folder', $q$select public.mg_backup_commit(2, 'b0000000-0000-0000-0000-00000000000b/snapshots/00000000-0000-0000-0000-000000000004.bin', repeat('c', 64), 100, 'x', 1)$q$, 'check');
select public.mg_backup_commit(s, 'a0000000-0000-0000-0000-00000000000a/snapshots/00000000-0000-0000-0000-0000000000' || lpad(s::text, 2, '0') || '.bin', repeat('d', 64), 100, 'phone A', 1, s = 5) from generate_series(2, 11) s;
select simlab.ok('17 backup', 'last 10 versions kept; older files queued for deletion', (select count(*) from public.mg_backup_versions) = 10 and (select count(*) from public.mg_backup_purge) = 2);
select set_config('test.uid', 'b0000000-0000-0000-0000-00000000000b', false);
select simlab.ok('17 backup', 'another owner sees none of these versions', not exists (select 1 from public.mg_backup_versions));

-- ============ 16 duplicate payments (late checkout completed after a new one) ============
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
insert into public.rc_requests(kind, vehicle, items) values ('renewal', '{"plate":"KJA 301 AB"}', '{roadworthy}');
select simlab.set('ren2', (select id::text from public.rc_requests where items = '{roadworthy}'));
select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
insert into public.rc_events(request_id, status, amount) values (simlab.get('ren2')::uuid, 'Quoted', 10000);
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.set('dA', (select reference from public.mg_payment_create(null, simlab.get('ren2')::uuid, 'dup-key-A1')));
reset role; update public.mg_payments set created_at = now() - interval '40 minutes' where reference = simlab.get('dA'); set role authenticated;
select simlab.set('dB', (select reference from public.mg_payment_create(null, simlab.get('ren2')::uuid, 'dup-key-B1')));
select simlab.ok('16 duplicates', 'stale checkout is superseded by the new one', simlab.get('dA') <> simlab.get('dB') and (select status from public.mg_payments where reference = simlab.get('dA')) = 'superseded');
set role service_role; select set_config('test.role', 'service_role', false);
select simlab.ok('16 duplicates', 'customer completes the OLD checkout → accepted as the payment', public.mg_payment_verified(simlab.get('dA'), 1000000, now(), 'card', '{}') = 'ok');
select simlab.ok('16 duplicates', 'then the NEW checkout too → flagged duplicate', public.mg_payment_verified(simlab.get('dB'), 1000000, now(), 'card', '{}') = 'duplicate');
reset role; select set_config('test.role', '', false);
select simlab.ok('16 duplicates', 'duplicate gets an automatic full refund; order paid once', (select r.status = 'pending' and r.amount_kobo = 1000000 from public.mg_refunds r join public.mg_payments p on p.id = r.payment_id where p.reference = simlab.get('dB'))
  and (select count(*) from public.rc_events where request_id = simlab.get('ren2')::uuid and status = 'Paid') = 1);
select simlab.ok('16 controls', 'finance control flags the duplicate until it is refunded', (select exceptions from public.mg_finance_controls where control = 'duplicate payments not refunded') = 1);
set role service_role; select set_config('test.role', 'service_role', false);
select public.mg_refund_update((select r.id from public.mg_refunds r join public.mg_payments p on p.id = r.payment_id where p.reference = simlab.get('dB')), 'processed', 'RFD-DUP');
reset role; select set_config('test.role', '', false);
select simlab.ok('16 controls', 'after the refund all finance controls are clean', (select sum(exceptions) from public.mg_finance_controls) = 0);
set role authenticated; select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.fails('16 idempotency', 'a paid order cannot be paid again', format($q$select * from public.mg_payment_create(null, %L, 'dup-key-C1')$q$, simlab.get('ren2')), 'Already paid');

-- ============ 01 insurance premium block ============
insert into public.rc_requests(kind, vehicle, items) values ('renewal', '{"plate":"KJA 301 AB"}', '{tpins}');
select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
select simlab.fails('01 insurance', 'staff cannot quote an insurance premium (no premium collection)', $q$insert into public.rc_events(request_id, status, amount) values ((select id from public.rc_requests where items = '{tpins}'), 'Quoted', 15000)$q$, 'licensed-partner checkout');
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.fails('01 insurance', 'insurance checkout refused while sales are not cleared', $q$select * from public.mg_insurance_referral(gen_random_uuid(), 'third_party', '{}')$q$, 'regulatory clearance pending');
select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
select simlab.set('ip', public.mg_insurance_partner_add('Licensed Insurer Ltd', 'insurer', 'NAICOM/INS/0001', current_date + 300, 'manual', 'https://buy.insurer.example/motor')::text);
select simlab.fails('01 insurance', 'activation needs the regulator''s clearance reference', $q$select public.mg_insurance_sales_set(true, '')$q$, 'clearance reference');
select simlab.set('isa', public.mg_insurance_sales_set(true, 'NAICOM/CLR/2027/001')::text);
select simlab.fails('01 insurance', 'the same admin cannot switch insurance sales on alone', format($q$select public.mg_approval_decide(%L, true)$q$, simlab.get('isa')), 'own request');
select set_config('test.uid', '60000000-0000-0000-0000-000000000006', false);
select public.mg_approval_decide(simlab.get('isa')::uuid, true, 'Clearance letter seen');
select public.mg_approval_decide((select id from public.mg_approvals where action = 'insurance_partner' and status = 'pending'), true, 'Licence verified on NAICOM register');
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.ok('01 insurance', 'after clearance + approved partner: customer goes to the insurer''s own checkout', (select checkout_url like 'https://buy.insurer.example/motor?ref=%' from public.mg_insurance_referral(simlab.get('ip')::uuid, 'third_party', '{"plate":"KJA 301 AB"}')));
select simlab.fails('01 insurance', 'insurance premium still cannot be paid through MyGarage', $q$select * from public.mg_payment_create(null, (select id from public.rc_requests where items = '{tpins}'), 'ins-key-001')$q$, 'no confirmed quote');

-- ============ 07 licences per category ============
select set_config('test.uid', '90000000-0000-0000-0000-000000000009', false);
select simlab.set('ins', public.mg_apply_provider('Ikate Insurance Agency', 'Insurance agent', 'Ikate', '9 Bayo St', '2348030000019')::text);
insert into public.mg_provider_docs(provider_id, kind, storage_path) values (simlab.get('ins')::uuid, 'CAC certificate', simlab.get('ins') || '/cac.pdf');
select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
select simlab.fails('07 licences', 'insurance agent cannot be verified without a NAICOM licence', format($q$select public.mg_set_provider_status(%L, 'verified')$q$, simlab.get('ins')), 'NAICOM');
select set_config('test.uid', '90000000-0000-0000-0000-000000000009', false);
insert into public.mg_provider_licences(provider_id, licence_type, licence_number, issuer, expires_on, storage_path) values (simlab.get('ins')::uuid, 'NAICOM licence (agent/broker)', 'NAICOM/AG/123', 'NAICOM', current_date + 200, simlab.get('ins') || '/naicom.pdf');
select simlab.fails('07 licences', 'provider cannot mark its own licence verified', format($q$insert into public.mg_provider_licences(provider_id, licence_type, licence_number, issuer, storage_path, status) values (%L, 'NAICOM licence (agent/broker)', 'X1', 'NAICOM', %L, 'verified')$q$, simlab.get('ins'), simlab.get('ins') || '/x.pdf'), 'row-level security');
select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
select public.mg_licence_review((select id from public.mg_provider_licences where provider_id = simlab.get('ins')::uuid), true);
select simlab.set('apv2', public.mg_set_provider_status(simlab.get('ins')::uuid, 'verified')::text);
select set_config('test.uid', '60000000-0000-0000-0000-000000000006', false);
select public.mg_approval_decide(simlab.get('apv2')::uuid, true, 'ok');
set role anon; select simlab.ok('07 licences', 'licensed agent listed after licence check and second approval', exists (select 1 from public.mg_public_providers where name = 'Ikate Insurance Agency')); set role authenticated;
reset role; update public.mg_provider_licences set expires_on = current_date - 1 where provider_id = simlab.get('ins')::uuid; set role service_role; select set_config('test.role', 'service_role', false);
select public.mg_expire_licences();
reset role; select set_config('test.role', '', false); set role anon;
select simlab.ok('07 licences', 'expired licence → provider disappears from the portal automatically', not exists (select 1 from public.mg_public_providers where name = 'Ikate Insurance Agency')); set role authenticated;

-- ============ 06 commissions, earnings, complaints hold, payouts ============
reset role;
select simlab.ok('06 commission', '10% commission on the pre-VAT price; earnings balance', (select commission_kobo = 250020 and net_kobo = 2687715 - 250020 from public.mg_earnings where kind = 'sale' and payment_id = (select id from public.mg_payments where reference = simlab.get('ref1'))));
select simlab.ok('06 commission', 'refund reverses provider earning and commission proportionally', (select sum(gross_kobo) = 2187715 and sum(gross_kobo) = sum(commission_kobo) + sum(net_kobo) from public.mg_earnings where payment_id = (select id from public.mg_payments where reference = simlab.get('ref1'))));
update public.mg_earnings set available_at = now() - interval '1 day';
set role authenticated; select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.set('cpl', public.mg_complaint_open('Poor workmanship', 'The wheels still pull to the left after alignment.', simlab.get('bk')::uuid, null, null, 'Redo or partial refund')::text);
select set_config('test.uid', '90000000-0000-0000-0000-000000000009', false);
select public.mg_complaint_message(simlab.get('cpl')::uuid, 'Sorry — please bring the car back on Friday.');
select simlab.ok('08 complaints', 'provider sees and answers the complaint', (select count(*) from public.mg_complaint_messages where complaint_id = simlab.get('cpl')::uuid) = 2);
select simlab.fails('06 payouts', 'payout account needs approval (bank-change fraud control)', format($q$select public.mg_payout_create(%L)$q$, simlab.get('prov')), 'finance role');
select simlab.set('pacc', public.mg_set_payout_account(simlab.get('prov')::uuid, 'GTBank', 'Ikate Tyre Hub Ltd', '0123456789')::text);
select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
select public.mg_approval_decide(simlab.get('pacc')::uuid, true, 'Name matches CAC');
select simlab.fails('06 payouts', 'earnings under an open complaint are held', format($q$select public.mg_payout_create(%L)$q$, simlab.get('prov')), 'Nothing available');
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select public.mg_complaint_escalate(simlab.get('cpl')::uuid);
select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
select simlab.set('cres', public.mg_complaint_resolve(simlab.get('cpl')::uuid, 'resolved', 'Partial refund of ₦2,000 for the repeat visit.', 200000)::text);
select set_config('test.uid', '60000000-0000-0000-0000-000000000006', false);
select public.mg_approval_decide((select approval_id from public.mg_refunds where complaint_id = simlab.get('cpl')::uuid), true, 'ok');
set role service_role; select set_config('test.role', 'service_role', false);
select public.mg_refund_update((select id from public.mg_refunds where complaint_id = simlab.get('cpl')::uuid), 'processed', 'RFD-CPL');
reset role; select set_config('test.role', '', false); set role authenticated;
select simlab.ok('08 disputes', 'dispute decided with a refund approved by finance (two people)', (select c.status = 'resolved' and r.status = 'processed' from public.mg_complaints c join public.mg_refunds r on r.id = c.refund_id where c.id = simlab.get('cpl')::uuid));
select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
select simlab.set('po', public.mg_payout_create(simlab.get('prov')::uuid)::text);
select simlab.ok('06 payouts', 'payout = provider share after both refunds', (select amount_kobo from public.mg_payouts where id = simlab.get('po')::uuid) = (select sum(net_kobo) from public.mg_earnings where provider_id = simlab.get('prov')::uuid));
select set_config('test.uid', '60000000-0000-0000-0000-000000000006', false);
select public.mg_approval_decide((select approval_id from public.mg_payouts where id = simlab.get('po')::uuid), true, 'ok');
select public.mg_payout_mark_paid(simlab.get('po')::uuid, 'GTB-TRF-0001');
select simlab.fails('06 payouts', 'nothing can be paid out twice', format($q$select public.mg_payout_create(%L)$q$, simlab.get('prov')), 'Nothing available');
reset role; select simlab.ok('06 controls', 'finance controls clean after payout', (select sum(exceptions) from public.mg_finance_controls) = 0); set role authenticated;
select set_config('test.uid', '90000000-0000-0000-0000-000000000009', false);
select simlab.ok('06 payouts', 'provider sees its statement and payout', (select count(*) from public.mg_payouts) = 1 and (select count(*) from public.mg_earnings) >= 3);

-- ============ 08 reviews ============
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.fails('08 reviews', 'no review before the job is completed', format($q$insert into public.mg_reviews(booking_id, provider_id, rating, body) values (%L, %L, 5, 'great')$q$, simlab.get('bk'), simlab.get('prov')), 'row-level security');
select set_config('test.uid', '90000000-0000-0000-0000-000000000009', false);
select public.mg_booking_set(simlab.get('bk')::uuid, 'In progress'); select public.mg_booking_set(simlab.get('bk')::uuid, 'Completed');
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
insert into public.mg_reviews(booking_id, provider_id, rating, body) values (simlab.get('bk')::uuid, simlab.get('prov')::uuid, 4, 'Good alignment, sorted the complaint quickly.');
select simlab.fails('08 reviews', 'one review per booking', format($q$insert into public.mg_reviews(booking_id, provider_id, rating) values (%L, %L, 1)$q$, simlab.get('bk'), simlab.get('prov')), 'duplicate key');
set role anon; select simlab.ok('08 reviews', 'rating shows on the public portal', (select rating = 4.0 and reviews = 1 from public.mg_public_providers where id = simlab.get('prov')::uuid)); set role authenticated;

-- ============ 15 roles via approval ============
select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
select simlab.fails('15 roles', 'nobody can change their own roles', $q$select public.mg_set_staff_roles('50000000-0000-0000-0000-000000000005', '{admin}')$q$, 'own roles');
select simlab.set('rl', public.mg_set_staff_roles('80000000-0000-0000-0000-000000000008', '{operations,support}')::text);
select set_config('test.uid', '80000000-0000-0000-0000-000000000008', false);
select simlab.fails('15 roles', 'the staff member concerned cannot approve their own promotion', format($q$select public.mg_approval_decide(%L, true)$q$, simlab.get('rl')), 'admin role');
select set_config('test.uid', '60000000-0000-0000-0000-000000000006', false);
select public.mg_approval_decide(simlab.get('rl')::uuid, true, 'ok');
reset role; select simlab.ok('15 roles', 'role change applied after second admin approves', (select roles from public.mg_staff where user_id = '80000000-0000-0000-0000-000000000008') = '{operations,support}');
select simlab.fails('15 approvals', 'decided approvals cannot be altered, even directly', format($q$update public.mg_approvals set status = 'pending' where id = %L$q$, simlab.get('rl')), 'cannot be changed'); set role authenticated;

-- ============ 10 data protection ============
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.ok('10 privacy', 'consent history recorded (opt-in and STOP)', (select array_agg(granted order by id) from public.mg_consents where purpose = 'whatsapp') = '{true,false}');
select simlab.ok('10 privacy', 'customer can export all their server data', (select jsonb_typeof(x->'payments') = 'array' and jsonb_array_length(x->'bookings') = 1 and jsonb_array_length(x->'documents') = 1 from (select public.mg_export_my_data() x) y));
select set_config('test.uid', 'b0000000-0000-0000-0000-00000000000b', false);
select simlab.set('er', public.mg_dsr_open('erasure', 'Please delete my account')::text);
select simlab.fails('10 privacy', 'one open erasure request at a time', $q$select public.mg_dsr_open('erasure')$q$, 'already have');
select set_config('test.uid', '80000000-0000-0000-0000-000000000008', false);
select simlab.fails('10 privacy', 'staff without the privacy role cannot approve erasure', $q$select public.mg_approval_decide((select id from public.mg_approvals where action = 'erasure'), true)$q$, 'privacy role');
select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
select public.mg_approval_decide((select id from public.mg_approvals where action = 'erasure'), true, 'Identity confirmed');
reset role;
select simlab.ok('10 privacy', 'erasure removes profile and queues login + files for removal', not exists (select 1 from public.mg_profiles where user_id = 'b0000000-0000-0000-0000-00000000000b') and exists (select 1 from public.mg_privacy_queue where kind = 'auth_user' and target = 'b0000000-0000-0000-0000-00000000000b'));
set role service_role; select set_config('test.role', 'service_role', false);
select public.mg_privacy_done(id, true, null) from public.mg_privacy_claim(100);
reset role; select set_config('test.role', '', false);
select simlab.ok('10 privacy', 'request completed once files and login are removed', (select status from public.mg_dsr where id = simlab.get('er')::uuid) = 'completed');
insert into public.mg_audit_log(at, entity, action) values (now() - interval '7 years', 'test', 'old');
set role service_role; select set_config('test.role', 'service_role', false);
select simlab.ok('10 retention', 'retention job runs and reports each category', (select public.mg_apply_retention() ? 'audit_log'));
reset role; select set_config('test.role', '', false);
select simlab.ok('10 retention', 'records past retention removed; recent ones kept', not exists (select 1 from public.mg_audit_log where action = 'old') and exists (select 1 from public.mg_audit_log where at > now() - interval '1 day'));
set role authenticated; select set_config('test.uid', '80000000-0000-0000-0000-000000000008', false);
select simlab.set('inc', public.mg_incident_report('Lost phone with admin session', 'A staff phone signed in to admin was lost.', 'high', true, 'names, phone numbers', 12, now() - interval '80 hours')::text);
select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
select simlab.ok('10 incidents', '72-hour regulator deadline tracked (overdue shown)', (select regulator_status from public.mg_incident_deadlines where id = simlab.get('inc')::uuid) = 'OVERDUE');
select simlab.fails('10 incidents', 'personal-data breach cannot be closed before regulator notification', format($q$select public.mg_incident_update(%L, 'closed', 'Sessions revoked', null, null, false)$q$, simlab.get('inc')), 'regulator notification');
select public.mg_incident_update(simlab.get('inc')::uuid, 'closed', 'Sessions revoked', 'No device PIN', 'NDPC/BR/2026/77', true);
select simlab.ok('10 incidents', 'closed after notification recorded', (select status = 'closed' and regulator_notified_at is not null from public.mg_security_incidents where id = simlab.get('inc')::uuid));
reset role;

-- ===== 20 beta feedback (v5.2) =====
set role anon; select set_config('test.uid', '', false);
select simlab.set('fb1', public.mg_feedback_submit('{"client_id":"c-1","kind":"bug","severity":"high","location":"home","body":"The Wallet tab badge does not clear","device":{"app":"5.2","ua":"Simlab UA","page":"wallet"}}')::text);
select simlab.ok('20 feedback', 'anyone (not signed in) can send a report', simlab.get('fb1') is not null);
select simlab.ok('20 feedback', 'retry of the same report returns the same id (no duplicates)', public.mg_feedback_submit('{"client_id":"c-1","kind":"bug","body":"The Wallet tab badge does not clear"}')::text = simlab.get('fb1'));
select simlab.fails('20 feedback', 'empty reports are refused', $q$select public.mg_feedback_submit('{"client_id":"c-2","kind":"bug","body":"x"}')$q$, 'few words');
select simlab.fails('20 feedback', 'unknown report kinds are refused', $q$select public.mg_feedback_submit('{"client_id":"c-3","kind":"spam","body":"buy cheap things now"}')$q$, 'what kind');
select simlab.fails('20 feedback', 'anonymous visitors cannot read reports', $q$select count(*) from public.mg_feedback$q$, 'permission');
reset role; set role authenticated; select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.set('fb2', public.mg_feedback_submit('{"client_id":"c-4","kind":"idea","severity":"critical","body":"Please add tyre pressure log","screenshot_path":"d0000000-0000-0000-0000-00000000000d/x.jpg"}')::text);
select simlab.ok('20 feedback', 'severity only kept for bugs; screenshot from someone else''s folder dropped', (select severity is null and screenshot_path is null and user_id = 'a0000000-0000-0000-0000-00000000000a' from public.mg_feedback where id = simlab.get('fb2')::uuid));
select simlab.ok('20 feedback', 'a signed-in user sees only their own reports', (select count(*) = 1 from public.mg_feedback));
select simlab.fails('20 feedback', 'users cannot change report status', format($q$select public.mg_feedback_update(%L, 'fixed')$q$, simlab.get('fb2')), 'support, operations or admin');
select simlab.fails('20 feedback', 'no direct writes to the table', $q$update public.mg_feedback set status = 'fixed'$q$, 'permission');
select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
select simlab.ok('20 feedback', 'staff see all reports and the summary', (select count(*) >= 2 from public.mg_feedback) and exists (select 1 from public.mg_feedback_summary where kind = 'bug'));
select public.mg_feedback_update(simlab.get('fb1')::uuid, 'triaged', 'p2', 'Dev team', 'Reproduced on Android');
select simlab.ok('20 feedback', 'triage updates status, priority and note; audited', (select status = 'triaged' and priority = 'p2' from public.mg_feedback where id = simlab.get('fb1')::uuid) and exists (select 1 from public.mg_audit_log where entity = 'feedback' and action = 'status:triaged'));
reset role; set role anon; select set_config('test.uid', '', false);
select simlab.fails('20 feedback', 'rate limit: at most 10 anonymous reports an hour from one network address', $q$select public.mg_feedback_submit(jsonb_build_object('client_id', 'r-' || g, 'kind', 'idea', 'body', 'flood test number ' || g, 'device', '{"ua":"Flood UA"}'::jsonb)) from generate_series(1, 11) g$q$, 'Too many');
reset role;

-- ===== 21 security hardening (v5.2 review) =====
reset role;
select simlab.ok('21 hardening', 'every SECURITY DEFINER function has a fixed search_path with pg_temp last (or empty)', not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef
  and not exists (select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) c where c ~ '^search_path=(""|.*pg_temp)$')));
select simlab.ok('21 hardening', 'every table in public has row-level security on', not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity));
insert into public.mg_ledger(entry, amount_kobo, note) values ('fee', 1, 'simlab ledger probe');
select simlab.fails('21 hardening', 'ledger rows cannot be edited, even by the database owner', $q$update public.mg_ledger set amount_kobo = 999 where note = 'simlab ledger probe'$q$, 'append-only');
select simlab.fails('21 hardening', 'ledger rows cannot be deleted, even by the database owner', $q$delete from public.mg_ledger where note = 'simlab ledger probe'$q$, 'append-only');
select simlab.fails('21 hardening', 'ledger cannot be emptied with TRUNCATE', $q$truncate public.mg_ledger cascade$q$, 'append-only');
select simlab.fails('21 hardening', 'audit log cannot be emptied with TRUNCATE', $q$truncate public.mg_audit_log$q$, 'append-only');
set role anon;
select simlab.fails('21 hardening', 'internal settings reader is not callable from outside', $q$select public.mg_setting('insurance_sales')$q$, 'permission');
select simlab.fails('21 hardening', 'not-signed-in callers cannot reach privileged functions (e.g. create a payment)', $q$select public.mg_payment_create(null, null, null)$q$, 'permission');
reset role;
select simlab.ok('21 hardening', 'only the feedback form, the QR scan counter and RLS helpers remain callable without signing in', (select coalesce(array_agg(p.proname::text order by p.proname), '{}') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef and p.prorettype <> 'trigger'::regtype and has_function_privilege('anon', p.oid, 'execute'))
  <@ array['mg_doc_visible', 'mg_feedback_submit', 'mg_scan_hit', 'mg_has_role', 'mg_is_assigned', 'mg_is_provider_member', 'mg_is_staff', 'mg_my_roles', 'mg_provider_compliant']);
set role authenticated; select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.fails('21 hardening', 'signed-in users cannot call it either', $q$select public.mg_setting('insurance_sales')$q$, 'permission');
reset role;

-- ===== 22 v5.2.1 two-user isolation (every table with an owner/user column, checked as unrelated users) =====
reset role;
create or replace function simlab.isolation(victim uuid) returns text[] language plpgsql as $f$
declare r record; n bigint; out text[] := '{}';
begin
  for r in select c.relname as t, a.attname as col from pg_class c join pg_namespace s on s.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid
           where s.nspname = 'public' and c.relkind in ('r', 'v') and a.attnum > 0 and not a.attisdropped
             and a.attname in ('owner', 'user_id', 'customer_id', 'created_by', 'driver_user', 'recipient_user', 'requested_by', 'maker')
             and has_table_privilege(current_user, c.oid, 'select') loop
    execute format('select count(*) from public.%I where %I = $1', r.t, r.col) into n using victim;
    if n > 0 then out := out || (r.t || '.' || r.col || '=' || n); end if;
  end loop;
  return out;
end $f$;
grant usage on schema simlab to authenticated, anon; grant execute on function simlab.isolation(uuid) to authenticated, anon;
select simlab.ok('22 isolation', 'owner A really has data in many tables (so the isolation checks mean something)', (select count(*) >= 8 from unnest(simlab.isolation('a0000000-0000-0000-0000-00000000000a'))));
set role authenticated; select set_config('test.uid', 'b0000000-0000-0000-0000-00000000000b', false);
select simlab.ok('22 isolation', 'another owner (B) sees none of owner A''s rows in any table', simlab.isolation('a0000000-0000-0000-0000-00000000000a') = '{}');
select set_config('test.uid', 'e0000000-0000-0000-0000-00000000000e', false);
select simlab.ok('22 isolation', 'an unassigned driver (E) sees none of owner A''s rows', simlab.isolation('a0000000-0000-0000-0000-00000000000a') = '{}');
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.ok('22 isolation', 'owner A sees none of owner B''s rows', simlab.isolation('b0000000-0000-0000-0000-00000000000b') = '{}');
reset role; set role anon; select set_config('test.uid', '', false);
select simlab.ok('22 isolation', 'a visitor who is not signed in sees no one''s rows', simlab.isolation('a0000000-0000-0000-0000-00000000000a') = '{}' and simlab.isolation('b0000000-0000-0000-0000-00000000000b') = '{}');
select simlab.ok('22 isolation', 'published reviews stay public through the view, without account ids', exists (select 1 from public.mg_public_reviews) and not exists (select 1 from information_schema.columns where table_name = 'mg_public_reviews' and column_name = 'owner'));
reset role;

-- ===== 22 v5.2.1 beta security =====
reset role; set role anon; select set_config('test.uid', '', false);
select set_config('request.headers', '{"x-forwarded-for":"41.58.200.7, 10.0.0.1"}', false);
select simlab.ok('22 rate limit', 'a different network address has its own allowance', public.mg_feedback_submit('{"client_id":"ip2-1","kind":"idea","body":"from another address","device":{"ua":"Flood UA"}}') is not null);
select simlab.fails('22 rate limit', 'changing the phone''s user-agent does not reset the limit (server decides the bucket)', $q$select public.mg_feedback_submit(jsonb_build_object('client_id', 'ua-' || g, 'kind', 'idea', 'body', 'rotate ua ' || g, 'device', jsonb_build_object('ua', 'UA ' || g))) from generate_series(1, 10) g$q$, 'Too many');
select set_config('request.headers', '{"x-forwarded-for":"102.89.3.3"}', false);
select simlab.set('cons1', public.mg_feedback_submit('{"client_id":"cons-1","kind":"bug","body":"no consent given here","contact":"08031234567"}')::text);
select simlab.set('cons2', public.mg_feedback_submit('{"client_id":"cons-2","kind":"bug","body":"consent given here","contact":"08031234567","contact_consent":true}')::text);
reset role;
select simlab.ok('22 consent', 'contact details are dropped without explicit consent', (select contact is null and not contact_consent from public.mg_feedback where id = simlab.get('cons1')::uuid));
select simlab.ok('22 consent', 'contact details are kept only with explicit consent', (select contact = '08031234567' and contact_consent from public.mg_feedback where id = simlab.get('cons2')::uuid));
select simlab.ok('22 rate limit', 'network addresses are stored only as hashes', not exists (select 1 from public.mg_rate_buckets where bucket like '%41.58%' or bucket like '%102.89%') and exists (select 1 from public.mg_rate_buckets where bucket like 'fb:anon:%' and length(bucket) > 60));
select set_config('request.headers', '', false);
set role anon;
select simlab.fails('22 attach', 'screenshots cannot be attached without signing in', $q$select public.mg_feedback_attach('cons-1', 'a0000000-0000-0000-0000-00000000000a/x.jpg')$q$, 'permission');
reset role; set role authenticated; select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.fails('22 attach', 'a screenshot path outside the user''s own folder is refused', $q$select public.mg_feedback_attach('cons-1', 'd0000000-0000-0000-0000-00000000000d/x.jpg')$q$, 'own folder');
select simlab.ok('22 attach', 'a screenshot kept on the phone is attached later to the anonymous report it belongs to', public.mg_feedback_attach('cons-1', 'a0000000-0000-0000-0000-00000000000a/cons-1.jpg'));
select simlab.ok('22 attach', 'it cannot be attached twice or to someone else''s report', not public.mg_feedback_attach('cons-1', 'a0000000-0000-0000-0000-00000000000a/again.jpg'));
reset role;
-- partner callbacks
insert into public.mg_insurance_partners(id, name, kind, naicom_licence, licence_expires, adapter, checkout_url, status) values ('77777777-0000-0000-0000-000000000077', 'Simlab Insurer', 'insurer', 'NAICOM/SIM/1', current_date + 365, 'mycover', 'https://pay.partner.example/', 'approved') on conflict do nothing;
insert into public.mg_insurance_referrals(id, owner, partner_id, product, status) values ('77777777-1111-0000-0000-000000000077', 'a0000000-0000-0000-0000-00000000000a', '77777777-0000-0000-0000-000000000077', 'comprehensive', 'referred') on conflict do nothing;
select set_config('test.uid', '', false); select set_config('test.role', 'service_role', false);
select simlab.ok('22 partner', 'a signed callback is applied once', public.mg_partner_callback('mycover', 'evt-1', '77777777-1111-0000-0000-000000000077', 'quoted', 'mc-1', null) = 'applied');
select simlab.ok('22 partner', 'the same event delivered again is ignored (deduplicated)', public.mg_partner_callback('mycover', 'evt-1', '77777777-1111-0000-0000-000000000077', 'cancelled', null, null) = 'duplicate'
  and (select status from public.mg_insurance_referrals where id = '77777777-1111-0000-0000-000000000077') = 'quoted');
select simlab.ok('22 partner', 'policy issued moves forward', public.mg_partner_callback('mycover', 'evt-2', '77777777-1111-0000-0000-000000000077', 'policy_issued', null, 'POL-1') = 'applied');
select simlab.ok('22 partner', 'an out-of-order "quoted" after the policy is rejected, not applied', public.mg_partner_callback('mycover', 'evt-3', '77777777-1111-0000-0000-000000000077', 'quoted', null, null) = 'rejected_transition'
  and (select status from public.mg_insurance_referrals where id = '77777777-1111-0000-0000-000000000077') = 'policy_issued');
select simlab.ok('22 partner', 'a cancelled policy cannot come back', public.mg_partner_callback('mycover', 'evt-4', '77777777-1111-0000-0000-000000000077', 'cancelled', null, null) = 'applied'
  and public.mg_partner_callback('mycover', 'evt-5', '77777777-1111-0000-0000-000000000077', 'policy_issued', null, null) = 'rejected_transition');
select simlab.fails('22 partner', 'the direct update path enforces the same rules', $q$select public.mg_insurance_referral_update('77777777-1111-0000-0000-000000000077', 'quoted', null, null)$q$, 'Invalid status change');
select simlab.ok('22 partner', 'every event and its outcome is recorded', (select count(*) = 5 from public.mg_partner_events where partner = 'mycover'));

-- ===== 23 v5.3.1 staff MFA =====
reset role; set role authenticated; select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
select set_config('test.aal', 'aal1', false);
select simlab.ok('23 staff MFA', 'admin with a password-only session (aal1) has no roles', public.mg_my_roles() = '{}' and not public.mg_is_staff() and not public.mg_has_role('admin'));
select simlab.ok('23 staff MFA', 'the staff page can still tell the account is staff and needs MFA', public.mg_staff_mfa_state() = '{"staff": true, "aal": "aal1"}'::jsonb);
select simlab.ok('23 staff MFA', 'password-only staff cannot read the staff list', (select count(*) = 0 from public.mg_staff));
select simlab.ok('23 staff MFA', 'password-only staff cannot read other owners'' workshop requests', (select count(*) = 0 from public.mg_requests where owner <> auth.uid()));
select simlab.ok('23 staff MFA', 'password-only staff cannot read the audit log', (select count(*) = 0 from public.mg_audit_log));
select simlab.fails('23 staff MFA', 'password-only staff cannot change staff roles', $q$select public.mg_set_staff_roles('60000000-0000-0000-0000-000000000006', '{support}')$q$, 'Admin only');
select set_config('test.aal', 'aal2', false);
select simlab.ok('23 staff MFA', 'the same admin after the authenticator code (aal2) has all roles back', public.mg_has_role('admin') and public.mg_is_staff() and cardinality(public.mg_my_roles()) = 6);
select simlab.ok('23 staff MFA', 'with MFA the staff list and audit log are readable again', (select count(*) >= 2 from public.mg_staff) and (select count(*) >= 1 from public.mg_audit_log));
select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.ok('23 staff MFA', 'a customer with a second factor is still not staff', not public.mg_is_staff() and public.mg_staff_mfa_state() ->> 'staff' = 'false');
select set_config('test.aal', '', false); reset role;
select simlab.ok('23 staff MFA', 'the requirement is recorded in the audit log', exists (select 1 from public.mg_audit_log where action = 'staff_mfa_required'));

-- ===== 24 v5.3.2 QR scan counter =====
reset role; select set_config('request.headers', '{"cf-connecting-ip":"198.51.100.7"}', false);
set role anon; select set_config('test.uid', '', false);
select simlab.ok('24 scan counter', 'an anonymous scan is counted', public.mg_scan_hit('beta-sq', true));
select public.mg_scan_hit('beta-sq', false); select public.mg_scan_hit('beta-sq', true);
select simlab.fails('24 scan counter', 'a code with odd characters is refused', $q$select public.mg_scan_hit('x''; drop table x', true)$q$, 'Unknown code');
select simlab.fails('24 scan counter', 'anonymous visitors cannot read the counts', $q$select count(*) from public.mg_scan_counts$q$, 'permission');
reset role;
select simlab.ok('24 scan counter', 'opens and first-time phones counted per code and day', (select opens = 3 and new_devices = 2 from public.mg_scan_counts where src = 'beta-sq' and day = current_date));
select simlab.ok('24 scan counter', 'nothing about the person or the phone is stored (only day, code, two numbers)', (select array_agg(attname::text order by attnum) from pg_attribute where attrelid = 'public.mg_scan_counts'::regclass and attnum > 0 and not attisdropped) = array['day', 'src', 'opens', 'new_devices']);
set role anon; select public.mg_scan_hit('beta-sq', false) from generate_series(1, 40); reset role;
select simlab.ok('24 scan counter', 'one network cannot inflate the count: at most 30 an hour', (select opens from public.mg_scan_counts where src = 'beta-sq' and day = current_date) = 30);
select simlab.ok('24 scan counter', 'the network address is kept only as a hash in the rate-limit table', not exists (select 1 from public.mg_rate_buckets where bucket like '%198.51.100.7%') and exists (select 1 from public.mg_rate_buckets where bucket like 'scan:%' and bucket <> 'scan:all'));
set role authenticated; select set_config('test.uid', 'a0000000-0000-0000-0000-00000000000a', false);
select simlab.ok('24 scan counter', 'a customer cannot read the counts', (select count(*) = 0 from public.mg_scan_summary));
select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
select simlab.ok('24 scan counter', 'staff (with MFA) see the summary per code', (select opens = 30 and new_devices = 2 and opens_7d = 30 from public.mg_scan_summary where src = 'beta-sq'));
select set_config('test.aal', 'aal1', false);
select simlab.ok('24 scan counter', 'staff without MFA do not', (select count(*) = 0 from public.mg_scan_summary));
select set_config('test.aal', '', false); reset role; select set_config('request.headers', '', false);
select set_config('test.role', '', false);
reset role;
\o
\pset format aligned
select regexp_replace(area, '^[0-9]+ ', '') as area, test, case when pass then 'PASS' else 'FAIL' end as result, case when pass then '' else detail end as detail from simlab.results order by n;
select count(*) filter (where pass) as passed, count(*) filter (where not pass) as failed from simlab.results;
