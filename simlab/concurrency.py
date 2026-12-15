"""SIMLAB concurrency tests: many real database sessions hit the same row at the same moment.
Each scenario starts N threads that wait on a barrier, then fire together. PostgreSQL 16, real migrations, RLS on.
Run: python3 simlab/concurrency.py   (needs PostgreSQL on /tmp/pg:5544)  → exit 0 when all pass
"""
import json, os, subprocess, sys, threading, uuid
import psycopg2

PG = os.environ.get('PGBIN', '/usr/lib/postgresql/16/bin'); ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB = 'simlab_conc'; DSN = f'host=/tmp/pg port=5544 user=postgres dbname={DB}'
PSQL = [PG + '/psql', '-h', '/tmp/pg', '-p', '5544', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt']
RES = []
def check(name, cond, detail=''):
    RES.append({'test': name, 'pass': bool(cond), 'detail': '' if cond else str(detail)[:300]}); print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else '  ← ' + str(detail)[:200]), flush=True)
def sh(q, db=DB): return subprocess.run(PSQL + ['-d', db, '-c', q], capture_output=True, text=True, check=True).stdout.strip()
env = {**os.environ, 'PGOPTIONS': '-c client_min_messages=warning'}
sh(f'drop database if exists {DB}', 'postgres'); sh(f'create database {DB}', 'postgres')
for f in ('simlab/sql/00_supabase_stub.sql', 'sql/install.sql'): subprocess.run(PSQL + ['-d', DB, '-f', os.path.join(ROOT, f)], check=True, env=env, capture_output=True)

def as_user(role, uid, q, args=()):
    c = psycopg2.connect(DSN); c.autocommit = False
    try:
        with c.cursor() as cur:
            cur.execute(f'set local role {role}'); cur.execute("select set_config('test.uid', %s, true), set_config('test.role', %s, true)", (uid or '', 'service_role' if role == 'service_role' else ''))
            cur.execute(q, args); r = cur.fetchall() if cur.description else None
        c.commit(); return ('ok', r)
    except psycopg2.Error as e:
        c.rollback(); return ('err', e.diag.message_primary or str(e))
    finally: c.close()
def burst(n, fn):
    bar = threading.Barrier(n); out = [None] * n
    def run(i): bar.wait(); out[i] = fn(i)
    ts = [threading.Thread(target=run, args=(i,)) for i in range(n)]
    [t.start() for t in ts]; [t.join() for t in ts]; return out

OWN, DRV0, STAFF, STAFF2 = (str(uuid.UUID(int=i)) for i in (0xA, 0xD00, 0x5, 0x6))
drivers = [str(uuid.UUID(int=0xD00 + i)) for i in range(10)]
sh(f"insert into auth.users(id, email) values ('{OWN}', 'o@x'), ('{STAFF}', 's@x'), ('{STAFF2}', 's2@x')" + ''.join(f", ('{d}', 'd{i}@x')" for i, d in enumerate(drivers)))
sh(f"insert into mg_staff(user_id, roles) values ('{STAFF}', '{{admin,operations,finance,verification,support,privacy}}'), ('{STAFF2}', '{{admin,operations,finance,verification,support,privacy}}')")

# 1. ten phones open the same driver invite at the same moment → exactly one assignment
st, r = as_user('authenticated', OWN, "insert into mg_fleet_vehicles(local_id, name) values ('v1', 'Car') returning id"); vid = r[0][0]
st, r = as_user('authenticated', OWN, 'select token from mg_create_invite(%s, %s)', (vid, 'Driver')); tok = r[0][0]
out = burst(10, lambda i: as_user('authenticated', drivers[i], 'select * from mg_accept_invite(%s)', (tok,)))
check('invite: 10 simultaneous accepts → exactly 1 succeeds', sum(o[0] == 'ok' for o in out) == 1 and sh('select count(*) from mg_assignments') == '1', out)

# 2. twenty simultaneous "Pay" taps on one renewal → one payment row, everyone gets the same reference
st, r = as_user('authenticated', OWN, "insert into rc_requests(kind, vehicle, items) values ('renewal', '{}', '{vlicence}') returning id"); ren = r[0][0]
as_user('authenticated', STAFF, "insert into rc_events(request_id, status, amount) values (%s, 'Quoted', 25000)", (ren,))
out = burst(20, lambda i: as_user('authenticated', OWN, 'select reference from mg_payment_create(null, %s, %s)', (ren, f'tap-key-{i:04d}')))
refs = {o[1][0][0] for o in out if o[0] == 'ok'}
check('payments: 20 simultaneous taps → 1 payment, 1 reference', len(refs) == 1 and sh(f"select count(*) from mg_payments where renewal_id = '{ren}'") == '1', out[:3])
ref = refs.pop()

# 3. Paystack delivers the same webhook 10 times at once → paid once, one ledger line, one receipt
out = burst(10, lambda i: as_user('service_role', None, "select mg_payment_verified(%s, 2500000, now(), 'card', '{}')", (ref,)))
vals = sorted(o[1][0][0] for o in out if o[0] == 'ok')
check('webhook: 10 simultaneous deliveries → processed once', vals.count('ok') == 1 and vals.count('already processed') == 9 and sh(f"select count(*) from mg_ledger") == '1' and sh(f"select count(*) from rc_events where request_id = '{ren}' and status = 'Paid'") == '1', vals)

# 4. two different checkouts for the same order both paid at the same moment → one order payment + one automatic refund
st, r = as_user('authenticated', OWN, "insert into rc_requests(kind, vehicle, items) values ('renewal', '{}', '{hackney}') returning id"); ren2 = r[0][0]
as_user('authenticated', STAFF, "insert into rc_events(request_id, status, amount) values (%s, 'Quoted', 5000)", (ren2,))
ra = as_user('authenticated', OWN, 'select reference from mg_payment_create(null, %s, %s)', (ren2, 'two-tabs-A'))[1][0][0]
sh(f"update mg_payments set created_at = now() - interval '1 hour' where reference = '{ra}'")
rb = as_user('authenticated', OWN, 'select reference from mg_payment_create(null, %s, %s)', (ren2, 'two-tabs-B'))[1][0][0]
out = burst(2, lambda i: as_user('service_role', None, "select mg_payment_verified(%s, 500000, now(), 'card', '{}')", ((ra, rb)[i],)))
vals = sorted(o[1][0][0] for o in out)
check('duplicates: two checkouts paid simultaneously → 1 ok + 1 duplicate auto-refunded', vals == ['duplicate', 'ok'] and sh(f"select count(*) from mg_refunds where status = 'pending' and reason like 'Automatic refund%'") == '1', vals)

# 5. finance clerks request refunds on the same payment at once → total never exceeds the payment
pid = sh(f"select id from mg_payments where reference = '{ref}'")
out = burst(8, lambda i: as_user('authenticated', STAFF, 'select mg_refund_request(%s, 1000000, %s)', (pid, f'Refund request {i}')))
check('refunds: 8 simultaneous ₦10,000 requests on ₦25,000 → at most 2 accepted', sum(o[0] == 'ok' for o in out) == 2 and int(sh(f"select sum(amount_kobo) from mg_refunds where payment_id = '{pid}' and status <> 'rejected'")) <= 2500000, out)

# 6. two checkers approve the same request at the same moment → it executes once
appr = sh(f"select approval_id from mg_refunds where payment_id = '{pid}' order by created_at limit 1")
out = burst(2, lambda i: as_user('authenticated', STAFF2, 'select mg_approval_decide(%s, true, %s)', (appr, 'ok')))
check('approvals: double approval → executed once', sum(o[0] == 'ok' for o in out) == 1 and sh(f"select count(*) from mg_audit_log where action = 'approved:refund'") == '1', out)

# 7. two phones back up at once from the same version → one wins, the other gets a conflict (no silent overwrite)
as_user('authenticated', OWN, "select mg_backup_commit(null, %s, %s, 10, 'p', 0)", (f'{OWN}/snapshots/{uuid.uuid4()}.bin', 'a' * 64))
out = burst(6, lambda i: as_user('authenticated', OWN, "select mg_backup_commit(1, %s, %s, 10, %s, 0)", (f'{OWN}/snapshots/{uuid.uuid4()}.bin', 'b' * 64, f'phone {i}')))
check('backups: 6 phones commit on top of v1 at once → 1 new version, 5 conflicts', sum(o[0] == 'ok' for o in out) == 1 and sum('backup conflict' in str(o[1]) for o in out) == 5 and sh('select max(seq) from mg_backup_versions') == '2', out)

# 8. delivery code: 10 simultaneous wrong guesses cannot exceed the attempt limit
dl = as_user('authenticated', OWN, "select mg_request_delivery('other', null, 'Papers', 'Mr A', '2348030000001', '12 Admiralty Way', 'Lekki')")[1][0][0]
RID = drivers[5]; sh(f"insert into mg_riders values ('{RID}', 'Rider', '2348030000007', true)")
as_user('authenticated', STAFF, "select mg_dispatch(%s, 'assign', %s, null)", (dl, RID))
as_user('authenticated', RID, "select mg_rider_update(%s, 'Picked up')", (dl,)); as_user('authenticated', RID, "select mg_rider_update(%s, 'In transit')", (dl,))
code = sh("select params->>0 from mg_notification_outbox where template = 'mg_delivery_otp'")
wrong = '000000' if code != '000000' else '111111'
burst(10, lambda i: as_user('authenticated', RID, "select mg_confirm_delivery(%s, %s, 'X', %s)", (dl, wrong, f'{dl}/p.jpg')))
st, r = as_user('authenticated', RID, "select mg_confirm_delivery(%s, %s, 'X', %s)", (dl, code, f'{dl}/p.jpg'))
check('delivery code: brute force in parallel is capped — even the right code is refused after 5 failures', sh(f"select otp_attempts >= 5 and status = 'In transit' from mg_deliveries where id = '{dl}'") == 't' and not (st == 'ok' and r[0][0] is True), (st, r))

# 9. v5.2.1: 40 anonymous beta reports from ONE network address at the same moment → exactly 10 accepted (atomic limit)
def anon_fb(i):
    c = psycopg2.connect(DSN); c.autocommit = False
    try:
        with c.cursor() as cur:
            cur.execute('set local role anon'); cur.execute("select set_config('test.uid', '', true), set_config('request.headers', %s, true)", ('{"x-forwarded-for":"197.210.9.9"}',))
            cur.execute('select public.mg_feedback_submit(%s::jsonb)', (json.dumps({'client_id': f'burst-{i}', 'kind': 'idea', 'body': f'burst report number {i}'}),))
        c.commit(); return 'ok'
    except psycopg2.Error as e: c.rollback(); return 'limited' if 'Too many' in (e.diag.message_primary or '') else 'error: ' + str(e)
out = burst(40, anon_fb)
check('9 feedback: 40 simultaneous anonymous reports from one address → exactly 10 accepted, 30 refused, no errors', out.count('ok') == 10 and out.count('limited') == 30, out)
out = burst(10, lambda i: as_user('anon', '', "select public.mg_feedback_submit('{\"client_id\":\"same-tap\",\"kind\":\"bug\",\"body\":\"double tap report\"}')"))
ids = {o[1][0][0] for o in out if o[0] == 'ok'}
check('9 feedback: the same report sent 10 times at once is stored once', len(ids) == 1 and sh("select count(*) from mg_feedback where client_id = 'same-tap'") == '1', out[:3])
# 10. v5.2.1: a partner sends the same callback 10 times at once → applied exactly once
sh("insert into mg_insurance_partners(id, name, kind, naicom_licence, licence_expires, adapter, checkout_url, status) values ('77777777-0000-0000-0000-000000000077', 'P', 'insurer', 'NAICOM/1', current_date + 300, 'mycover', 'https://p.example/', 'approved')")
sh(f"insert into mg_insurance_referrals(id, owner, partner_id, product) values ('77777777-1111-0000-0000-000000000077', '{OWN}', '77777777-0000-0000-0000-000000000077', 'comprehensive')")
out = burst(10, lambda i: as_user('service_role', '', "select public.mg_partner_callback('mycover', 'evt-dup', '77777777-1111-0000-0000-000000000077', 'policy_issued', null, 'POL-1')"))
res = [o[1][0][0] if o[0] == 'ok' else o[1] for o in out]
check('10 partner: the same callback 10 times at once → applied once, 9 duplicates, one audit entry', res.count('applied') == 1 and res.count('duplicate') == 9 and sh("select count(*) from mg_audit_log where entity = 'insurance_referral' and action = 'partner:policy_issued'") == '1', res)

sh(f'drop database {DB}', 'postgres')
os.makedirs(os.path.join(ROOT, 'simlab/results'), exist_ok=True)
json.dump({'passed': sum(r['pass'] for r in RES), 'failed': sum(not r['pass'] for r in RES), 'results': RES}, open(os.path.join(ROOT, 'simlab/results/concurrency.json'), 'w'), indent=1)
print(f"\nCONCURRENCY: {sum(r['pass'] for r in RES)} passed, {sum(not r['pass'] for r in RES)} failed")
sys.exit(0 if all(r['pass'] for r in RES) else 1)
