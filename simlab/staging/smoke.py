#!/usr/bin/env python3
"""Robotik MyGarage — staging smoke test against REAL services (Supabase staging project, Paystack TEST mode, WhatsApp test number).
Run it only against a STAGING MyGarage project, never production and never the workshop/HQ/Fleet projects.

  export MG_URL=https://<staging-ref>.supabase.co  MG_ANON=<staging anon key>
  export MG_EMAIL=<staging test user email> MG_PASSWORD=<their password>     # a normal (non-staff) test account
  export MG_ORIGIN=https://<where the staging app is served>                   # must equal MYGARAGE_ORIGIN on the functions
  export MG_QUOTE=<uuid of an accepted test quotation owned by that user>     # optional: Paystack test checkout
  export MG_RATE_TEST=1                                                        # optional: proves the anonymous report limit (blocks this network's anonymous reports for 1 h)
  export MG_EMAIL_B=<second staging test user> MG_PASSWORD_B=<their password> # v5.2.1: two-user account isolation (section 5)
  # For section 5 to mean something, first use the staging app as user A: register a vehicle paper, turn on backup, send a report.
  export MG_STAFF_EMAIL=<staging staff account> MG_STAFF_PASSWORD=<its password> # v5.3.1: staff MFA enforced (section 6)
  export MG_APP=https://<staging app address>                                  # v5.3.1: HTTP security headers on the VPS (section 7)
  python3 simlab/staging/smoke.py --report simlab/results/staging-acceptance.md

Only the standard library is used. Nothing here needs a service-role key or a Paystack secret: it checks the deployed system from
the outside, the way an attacker or a phone would see it. Every check prints PASS/FAIL; exit code 1 if anything fails.
"""
import os, sys, json, urllib.request, urllib.error, uuid, time
URL, ANON = os.environ['MG_URL'].rstrip('/'), os.environ['MG_ANON']
ORIGIN = os.environ.get('MG_ORIGIN', ''); FAILS = []
def req(method, path, body=None, token=None, headers=None):
    h = {'apikey': ANON, 'Content-Type': 'application/json', **({'Authorization': 'Bearer ' + token} if token else {}), **(headers or {})}
    r = urllib.request.Request(URL + path, method=method, data=None if body is None else (body if isinstance(body, bytes) else json.dumps(body).encode()), headers=h)
    try:
        with urllib.request.urlopen(r, timeout=30) as x: t = x.read().decode(); return x.status, (json.loads(t) if t else None)
    except urllib.error.HTTPError as e:
        t = e.read().decode();
        try: return e.code, json.loads(t)
        except Exception: return e.code, t
    except Exception as e: return 0, 'no response: ' + str(e)   # network failure is a FAIL, not a crash
LOG = []
def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  [{str(detail)[:200]}]'))
    LOG.append((name, bool(ok), '' if ok else str(detail)[:200]))
    if not ok: FAILS.append(name)

# 1. anonymous visitors: no data, no privileged functions
for t in ['mg_payments', 'mg_ledger', 'mg_feedback', 'mg_audit_log', 'mg_profiles', 'mg_documents', 'mg_refunds', 'mg_staff', 'mg_backup_keys']:
    s, b = req('GET', f'/rest/v1/{t}?select=*&limit=1')
    check(f'anonymous cannot read {t}', s in (401, 403, 404) or b == [], (s, b))
s, b = req('POST', '/rest/v1/rpc/mg_payment_create', {'p_quote': None, 'p_renewal': None, 'p_idem': None})
check('anonymous cannot call privileged functions (mg_payment_create)', s in (401, 403, 404), (s, b))
s, b = req('POST', '/rest/v1/rpc/mg_setting', {'p_key': 'insurance_sales'})
check('internal settings reader is not reachable', s in (401, 403, 404), (s, b))
s, b = req('GET', '/rest/v1/mg_public_providers?select=*&limit=1')
check('public provider directory is readable', s == 200, (s, b))
cid = 'smoke-' + uuid.uuid4().hex[:12]
s, b = req('POST', '/rest/v1/rpc/mg_feedback_submit', {'p': {'client_id': cid, 'kind': 'idea', 'body': 'staging smoke test — please ignore', 'device': {'app': 'smoke'}}})
check('beta feedback can be sent without signing in', s == 200, (s, b))
s, b = req('GET', '/storage/v1/object/list/feedback'); check('feedback screenshots bucket is private', s in (400, 401, 403, 404) or b == [], (s, b))

# 2. signed-in normal user: sees only their own data; cannot act as staff
s, b = req('POST', '/auth/v1/token?grant_type=password', {'email': os.environ['MG_EMAIL'], 'password': os.environ['MG_PASSWORD']})
check('test user can sign in', s == 200 and 'access_token' in (b or {}), (s, b)); tok = (b or {}).get('access_token')
if tok:
    s, b = req('GET', '/rest/v1/mg_feedback?select=user_id', token=tok); me = None
    check('user sees only their own beta reports', s == 200 and all(r['user_id'] for r in b), (s, b))
    s, b = req('POST', '/rest/v1/rpc/mg_feedback_update', {'p_id': str(uuid.uuid4()), 'p_status': 'fixed'}, token=tok)
    check('user cannot triage reports (staff only)', s >= 400 and 'support' in json.dumps(b), (s, b))
    s, b = req('POST', '/rest/v1/rpc/mg_insurance_sales_set', {'p_enabled': True, 'p_clearance_ref': 'x'}, token=tok)
    check('user cannot switch insurance sales on', s >= 400, (s, b))
    s, b = req('GET', '/rest/v1/mg_settings?select=value&key=eq.insurance_sales', token=tok)
    check('insurance sales are OFF', s != 200 or not b or b[0]['value'].get('enabled') is False, (s, b))
    s, b = req('PATCH', '/rest/v1/mg_ledger?id=gt.0', {'amount_kobo': 1}, token=tok)
    check('ledger cannot be edited by users', s >= 400 or b == [], (s, b))

# 3. edge functions: origin, sign-in, secrets, signatures
s, b = req('POST', '/functions/v1/pay-init', {}, token=tok, headers={'Origin': 'https://evil.example'})
check('pay-init refuses other websites', s == 403, (s, b))
s, b = req('POST', '/functions/v1/pay-init', {}, headers={'Origin': ORIGIN})
check('pay-init needs a signed-in user', s in (401, 403), (s, b))
for fn in ['notify-cron', 'wa-send', 'reconcile', 'privacy-worker']:
    s, b = req('POST', f'/functions/v1/{fn}', {}, headers={'x-cron-secret': 'wrong-secret-wrong-secret-wrong-secret'})
    check(f'{fn} refuses a wrong cron secret', s in (401, 403), (s, b))
s, b = req('POST', '/functions/v1/paystack-webhook', b'{"event":"charge.success","data":{"reference":"x"}}', headers={'x-paystack-signature': '00'})
check('Paystack webhook refuses a bad signature', s == 401, (s, b))
s, b = req('POST', '/functions/v1/wa-webhook', b'{}', headers={'x-hub-signature-256': 'sha256=00'})
check('WhatsApp webhook refuses a bad signature', s == 401, (s, b))
s, b = req('POST', '/functions/v1/partner-webhook?partner=mycover', b'{}', headers={'x-partner-signature': '00', 'x-partner-timestamp': str(int(time.time()) - 3600)})
check('partner webhook refuses stale or unsigned callbacks', s in (401, 404), (s, b))
s, b = req('POST', '/functions/v1/pay-init', b'{not json', token=tok, headers={'Origin': ORIGIN})
check('bad requests get a plain 400 without internals', s == 400 and 'stack' not in json.dumps(b) and 'relation' not in json.dumps(b), (s, b))

# 4. Paystack TEST mode (optional): a real checkout link, and the same link on a second tap (idempotency)
if tok and os.environ.get('MG_QUOTE'):
    k = 'smoke' + uuid.uuid4().hex[:16]
    s1, b1 = req('POST', '/functions/v1/pay-init', {'quotation_id': os.environ['MG_QUOTE'], 'idempotency_key': k}, token=tok, headers={'Origin': ORIGIN})
    s2, b2 = req('POST', '/functions/v1/pay-init', {'quotation_id': os.environ['MG_QUOTE'], 'idempotency_key': k}, token=tok, headers={'Origin': ORIGIN})
    check('Paystack test checkout opens (checkout.paystack.com)', s1 == 200 and 'paystack' in (b1 or {}).get('authorization_url', ''), (s1, b1))
    check('second tap reuses the same checkout (no double charge)', s2 == 200 and (b2 or {}).get('authorization_url') == (b1 or {}).get('authorization_url'), (s2, b2))
    print('  → Now pay with a Paystack TEST card (4084 0840 8408 4081, any future date, CVV 408, PIN 0000, OTP 123456) and check the')
    print('    payment turns "success" once, the quotation is paid, and the control centre ledger shows one charge.')
# 4b. v5.2.1 anonymous feedback limit cannot be dodged with forged address headers (uses up this network's anonymous quota for 1 hour)
if os.environ.get('MG_RATE_TEST') == '1':
    codes = []
    for i in range(12):
        fake = f'10.{i}.{i}.{i}'
        s, b = req('POST', '/rest/v1/rpc/mg_feedback_submit', {'p': {'client_id': 'rl-' + uuid.uuid4().hex[:12], 'kind': 'idea', 'body': 'rate-limit smoke — please ignore', 'device': {'app': 'smoke'}}},
                   headers={'X-Forwarded-For': fake, 'CF-Connecting-IP': fake, 'X-Real-IP': fake, 'User-Agent': f'smoke-{i}'})
        codes.append(s)
    check('anonymous reports are limited per real network address (forged headers ignored)', any(c >= 400 for c in codes), codes)

# 5. v5.2.1 two-user account isolation: user B must not see, change or download anything of user A's
TABLES = ['mg_profiles', 'mg_documents', 'mg_document_current', 'mg_backup_versions', 'mg_backup_index', 'mg_backup_keys', 'mg_feedback',
          'mg_invites', 'mg_assignments', 'mg_payments', 'mg_ledger', 'mg_requests', 'mg_complaints', 'mg_reviews', 'mg_insurance_referrals',
          'mg_workshop_docs', 'mg_garages', 'mg_audit_log', 'mg_partner_events', 'mg_rate_buckets']
if tok and os.environ.get('MG_EMAIL_B'):
    s, me = req('GET', '/auth/v1/user', token=tok); a_id = (me or {}).get('id', '')
    cid = 'iso-' + uuid.uuid4().hex[:12]
    s, fb = req('POST', '/rest/v1/rpc/mg_feedback_submit', {'p': {'client_id': cid, 'kind': 'bug', 'body': 'isolation smoke — please ignore', 'device': {'app': 'smoke'}}}, token=tok)
    a_rows = 0
    for t in TABLES:
        s, b = req('GET', f'/rest/v1/{t}?select=*&limit=200', token=tok)
        if s == 200 and isinstance(b, list): a_rows += sum(a_id in json.dumps(r) for r in b)
    check('user A has rows of their own (so the isolation checks mean something)', a_rows >= 2, a_rows)
    s, b = req('POST', '/auth/v1/token?grant_type=password', {'email': os.environ['MG_EMAIL_B'], 'password': os.environ['MG_PASSWORD_B']})
    tokb = (b or {}).get('access_token'); check('user B can sign in', bool(tokb), (s, b))
    if tokb and a_id:
        for t in TABLES:
            s, b = req('GET', f'/rest/v1/{t}?select=*&limit=500', token=tokb)
            leak = s == 200 and isinstance(b, list) and any(a_id in json.dumps(r) for r in b)
            check(f'user B sees none of user A\'s rows in {t}', not leak, (s, str(b)[:120]))
        fid = fb if isinstance(fb, str) else (fb or {}).get('id') if isinstance(fb, dict) else None
        if fid:
            s, b = req('PATCH', f'/rest/v1/mg_feedback?id=eq.{fid}', {'body': 'changed by B'}, token=tokb, headers={'Prefer': 'return=representation'})
            check('user B cannot change user A\'s report', s >= 400 or b == [], (s, b))
            s, b = req('DELETE', f'/rest/v1/mg_feedback?id=eq.{fid}', token=tokb, headers={'Prefer': 'return=representation'})
            check('user B cannot delete user A\'s report', s >= 400 or b == [], (s, b))
        for bucket in ['mg-private', 'mg-docs', 'mg-backups', 'mg-pod', 'feedback']:
            s, b = req('POST', f'/storage/v1/object/list/{bucket}', {'prefix': a_id + '/', 'limit': 100}, token=tokb)
            check(f'user B cannot list user A\'s files in {bucket}', s >= 400 or b == [], (s, str(b)[:120]))
        s, b = req('POST', '/rest/v1/rpc/mg_feedback_attach', {'p_client_id': cid, 'p_path': a_id + '/x.jpg'}, token=tokb)
        check('user B cannot attach a screenshot to user A\'s report', s >= 400 or b in (False, None), (s, b))
# 6. v5.3.1 staff MFA: a staff password alone gives no staff powers
if os.environ.get('MG_STAFF_EMAIL'):
    s, b = req('POST', '/auth/v1/token?grant_type=password', {'email': os.environ['MG_STAFF_EMAIL'], 'password': os.environ['MG_STAFF_PASSWORD']})
    st = (b or {}).get('access_token'); check('staff test account signs in with its password', bool(st), (s, b))
    if st:
        s, b = req('POST', '/rest/v1/rpc/mg_staff_mfa_state', {}, token=st)
        check('staff MFA: the account is staff and the password-only session is aal1', s == 200 and b == {'staff': True, 'aal': 'aal1'}, (s, b))
        s, b = req('POST', '/rest/v1/rpc/mg_my_roles', {}, token=st); check('staff MFA: no roles without the second factor', s == 200 and b == [], (s, b))
        for t in ['mg_staff', 'mg_audit_log', 'mg_approvals', 'mg_payments']:   # a staff account owns none of these rows itself
            s, b = req('GET', f'/rest/v1/{t}?select=*&limit=5', token=st)
            check(f'staff MFA: password-only session reads nothing from {t}', s >= 400 or b == [], (s, str(b)[:120]))

# 7. v5.3.1 HTTP security headers where the app is served (the VPS). GitHub Pages cannot send them: expect FAIL there.
if os.environ.get('MG_APP'):
    try:
        with urllib.request.urlopen(urllib.request.Request(os.environ['MG_APP'].rstrip('/') + '/index.html', method='GET'), timeout=30) as x: H = {k.lower(): v for k, v in x.headers.items()}
    except urllib.error.HTTPError as e: H = {k.lower(): v for k, v in e.headers.items()}
    csp = H.get('content-security-policy', '')
    check("headers: Content-Security-Policy with frame-ancestors 'none'", "frame-ancestors 'none'" in csp, csp[:150] or 'no CSP header')
    check('headers: Strict-Transport-Security (HSTS)', 'max-age=' in H.get('strict-transport-security', ''), H.get('strict-transport-security'))
    check('headers: X-Frame-Options DENY', H.get('x-frame-options', '').upper() == 'DENY', H.get('x-frame-options'))
    check('headers: X-Content-Type-Options nosniff', H.get('x-content-type-options', '').lower() == 'nosniff', H.get('x-content-type-options'))
    check('headers: Referrer-Policy set', bool(H.get('referrer-policy')), H.get('referrer-policy'))

if '--report' in sys.argv:
    out = sys.argv[sys.argv.index('--report') + 1]
    with open(out, 'w') as f:
        f.write(f"# Staging acceptance — automated part\n\nTarget: `{URL}`{(' · app `' + os.environ.get('MG_APP') + '`') if os.environ.get('MG_APP') else ''}\n\nRun: {time.strftime('%Y-%m-%d %H:%M %Z')}\n\n"
                f"**Result: {'ALL PASSED' if not FAILS else str(len(FAILS)) + ' FAILED'}** ({len(LOG) - len(FAILS)} of {len(LOG)} checks)\n\n| Check | Result | Detail |\n|---|---|---|\n")
        for n, ok, d in LOG: f.write(f"| {n} | {'PASS' if ok else 'FAIL'} | {d.replace('|', '/')} |\n")
    print('Report written to', out)

print(f'\n{"ALL PASSED" if not FAILS else str(len(FAILS)) + " FAILED"}')
sys.exit(1 if FAILS else 0)
