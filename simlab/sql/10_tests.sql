-- SIMLAB database tests for MyGarage v4.0 (run by simlab/run.sh after 00_supabase_stub.sql + sql/install.sql)
\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null
create schema if not exists simlab;
create table simlab.results(n serial, area text, test text, pass boolean, detail text);
grant usage on schema simlab to authenticated, service_role, anon; grant insert, select on simlab.results to authenticated, service_role, anon; grant usage on sequence simlab.results_n_seq to authenticated, service_role, anon;
create table simlab.vars(k text primary key, v text); grant all on simlab.vars to authenticated, service_role;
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
 ('50000000-0000-0000-0000-000000000005', 'staff@test'), ('90000000-0000-0000-0000-000000000009', 'provider@test'), ('70000000-0000-0000-0000-000000000007', 'rider@test');
insert into public.mg_staff values ('50000000-0000-0000-0000-000000000005');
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
select simlab.fails('12 delivery', 'owner cannot dispatch', format($q$select public.mg_dispatch(%L, 'assign', '70000000-0000-0000-0000-000000000007')$q$, simlab.get('del')), 'Staff only');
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
select simlab.fails('13 portal', 'provider cannot verify itself', format($q$select public.mg_set_provider_status(%L, 'verified')$q$, simlab.get('prov')), 'Staff only');
select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
select simlab.fails('13 portal', 'verification needs CAC or ID on file', format($q$select public.mg_set_provider_status(%L, 'verified')$q$, simlab.get('prov')), 'CAC');
select set_config('test.uid', '90000000-0000-0000-0000-000000000009', false);
insert into public.mg_provider_docs(provider_id, kind, storage_path) values (simlab.get('prov')::uuid, 'CAC certificate', simlab.get('prov') || '/cac.pdf');
select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
select public.mg_set_provider_status(simlab.get('prov')::uuid, 'verified');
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
select simlab.set('ref1', (select reference from public.mg_payment_create(simlab.get('q')::uuid, null)));
select simlab.set('ref2', (select reference from public.mg_payment_create(simlab.get('q')::uuid, null)));
select simlab.ok('14 payments', 'amount comes from the server (₦26,877.15 = 2,687,715 kobo)', (select amount_kobo = 2687715 from public.mg_payments where reference = simlab.get('ref1')));
select simlab.fails('14 payments', 'customer cannot confirm a payment', format($q$select public.mg_payment_verified(%L, 2687715, now(), 'card', '{}')$q$, simlab.get('ref1')), 'permission denied');
set role service_role; select set_config('test.role', 'service_role', false);
select simlab.ok('14 payments', 'webhook with the wrong amount is rejected', public.mg_payment_verified(simlab.get('ref2'), 100, now(), 'card', '{}') = 'amount mismatch');
select simlab.ok('14 payments', 'verified webhook marks paid', public.mg_payment_verified(simlab.get('ref1'), 2687715, now(), 'card', '{}') = 'ok');
select simlab.ok('14 payments', 'duplicate webhook is idempotent', public.mg_payment_verified(simlab.get('ref1'), 2687715, now(), 'card', '{}') = 'already processed');
reset role; select set_config('test.role', '', false);
select simlab.ok('14 payments', 'quotation Paid, ledger charge written, receipt queued', (select status from public.mg_quotations where id = simlab.get('q')::uuid) = 'Paid' and (select sum(amount_kobo) from public.mg_ledger) = 2687715 and exists (select 1 from public.mg_notification_outbox where template = 'mg_payment_receipt'));
set role authenticated; select set_config('test.uid', '50000000-0000-0000-0000-000000000005', false);
select simlab.set('pay', (select id::text from public.mg_payments where reference = simlab.get('ref1')));
select simlab.fails('14 refunds', 'refund larger than payment refused', format($q$select public.mg_refund_request(%L, 3000000, 'Customer complaint')$q$, simlab.get('pay')), 'exceeds');
select simlab.set('rf', public.mg_refund_request(simlab.get('pay')::uuid, 500000, 'Balancing not done')::text);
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
\o
\pset format aligned
select area, test, case when pass then 'PASS' else 'FAIL' end as result, case when pass then '' else detail end as detail from simlab.results order by n;
select count(*) filter (where pass) as passed, count(*) filter (where not pass) as failed from simlab.results;
