"""SIMLAB end-to-end test: real PostgreSQL + real migrations + real edge-function code (Deno) + the real apps in
headless Chromium (phone size 390x844). Only Paystack and Meta WhatsApp are simulated (recorded by serve.ts).
Owner, driver, Robotik Fix staff, rider and a service provider each use their own browser.

Run: python3 simlab/e2e.py   (needs PostgreSQL 16 on /tmp/pg:5544, Deno, Playwright)  → simlab/results/e2e.json
"""
import base64, hashlib, hmac, json, os, re, subprocess, sys, time, urllib.parse, urllib.request
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
PG = os.environ.get('PGBIN', '/usr/lib/postgresql/16/bin'); DENO = os.environ.get('DENO', 'deno')
PSQL = [PG + '/psql', '-h', '/tmp/pg', '-p', '5544', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt']
GW = 'http://127.0.0.1:8090'; DN = 'http://127.0.0.1:8091'
PS_SECRET, CRON, WA_SECRET = 'sk_test_simlab', 'simlab-cron', 'simlab-app-secret'
RES = []; ERRS = []

def psql(q, db='simlab_e2e'): return subprocess.run(PSQL + ['-d', db, '-c', q], capture_output=True, text=True, check=True).stdout.strip()
def check(area, name, cond, detail=''):
    RES.append({'area': area, 'test': name, 'pass': bool(cond), 'detail': '' if cond else str(detail)[:300]}); print(('PASS ' if cond else 'FAIL ') + area + ' — ' + name + ('' if cond else '  ← ' + str(detail)[:200]), flush=True)
def http(method, path, body=None, headers=None):
    data = body if isinstance(body, bytes) else (json.dumps(body).encode() if body is not None else None)
    req = urllib.request.Request(GW + path, data=data, method=method, headers={'Content-Type': 'application/json', 'apikey': 'simlab-anon-key', **(headers or {})})
    try:
        with urllib.request.urlopen(req) as r: t = r.read(); return r.status, (json.loads(t) if t else None)
    except urllib.error.HTTPError as e: t = e.read(); return e.code, (json.loads(t) if t else None)
def signup(email): return http('POST', '/auth/v1/signup', {'email': email, 'password': 'Simlab-pass-123'})[1]
def wait_until(fn, t=8.0):
    end = time.time() + t
    while time.time() < end:
        try:
            v = fn()
            if v: return v
        except Exception: pass
        time.sleep(0.25)
    return fn()

# ---------- 1. fresh database with the real migrations ----------
psql('drop database if exists simlab_e2e', 'postgres'); psql('create database simlab_e2e', 'postgres')
for f in ('simlab/sql/00_supabase_stub.sql', 'sql/install.sql'):
    subprocess.run(PSQL + ['-d', 'simlab_e2e', '-f', os.path.join(ROOT, f)], capture_output=True, text=True, check=True, env={**os.environ, 'PGOPTIONS': '-c client_min_messages=warning'})
keys = json.loads(subprocess.run([DENO, 'run', '--quiet', os.path.join(HERE, 'edge/genkeys.ts')], capture_output=True, text=True, check=True, env={**os.environ, 'DENO_NO_UPDATE_CHECK': '1'}).stdout)
env = {**os.environ, 'DENO_NO_UPDATE_CHECK': '1', 'MYGARAGE_ORIGIN': GW, 'PAYSTACK_SECRET_KEY': PS_SECRET, 'CRON_SECRET': CRON, 'WHATSAPP_PHONE_NUMBER_ID': '1555000', 'WHATSAPP_ACCESS_TOKEN': 'EAAsimlab',
       'WHATSAPP_APP_SECRET': WA_SECRET, 'WHATSAPP_VERIFY_TOKEN': 'simlab-verify', 'OFFLINE_SIGNING_JWK': json.dumps(keys['OFFLINE_SIGNING_JWK']), 'OFFLINE_PUBLIC_JWK': json.dumps(keys['offlinePublicJwk'])}
procs = [subprocess.Popen([DENO, 'run', '--allow-net', '--allow-env', os.path.join(HERE, 'edge/serve.ts')], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL),
         subprocess.Popen([sys.executable, os.path.join(HERE, 'gateway.py')], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)]
wait_until(lambda: urllib.request.urlopen(GW + '/config.js').status == 200 and urllib.request.urlopen(DN + '/__simlab/state').status == 200, 20)

# staff, rider, owner accounts are created by Robotik Fix (owners cannot self-register in this build: allowSignup false)
owner = signup('owner@simlab.ng'); staff = signup('staff@simlab.ng'); rider = signup('rider@simlab.ng')
psql(f"insert into public.mg_staff values ('{staff['user']['id']}'); insert into public.mg_riders values ('{rider['user']['id']}', 'Rider Tunde', '2348030000007', true)")

def mk(b, name, dialogs=None):
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, service_workers='block')
    pg = ctx.new_page(); q = dialogs if dialogs is not None else []
    pg.on('pageerror', lambda e: ERRS.append(name + ' PAGEERR ' + str(e)))
    pg.on('console', lambda m: ERRS.append(name + ' ' + m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.on('dialog', lambda d: d.accept(q.pop(0)) if q and d.type == 'prompt' else d.accept())
    pg.add_init_script("window.open=(u)=>{window.__opened=(window.__opened||[]).concat([u]);return null}")
    return ctx, pg, q
SEED = """async()=>{localStorage.setItem('robotik-mygarage-v3', JSON.stringify({ver:3,profile:{name:'Abiodun',phone:'08030000001'},vehicles:[{id:'v1',name:'Office Corolla',make:'Toyota',model:'Corolla',plate:'KJA 301 AB',odo:150000,odoDate:'2026-12-01'}],
  drivers:[{id:'d1',name:'Musa Ibrahim',phone:'08031112222',vehicleId:'v1'}],docs:[{id:'doc1',vehicleId:'v1',type:'Insurance (Comprehensive)',issuer:'AXA Mansard',ref:'POL-77',issueDate:'2025-12-01',expiry:'2026-11-30',att:{id:'f1',name:'ins.png',type:'image/png',size:70}}],fuel:[],trips:[],maint:[],expenses:[],settings:{lastPopup:'2099-01-01'}}));
  const c=document.createElement('canvas');c.width=60;c.height=40;c.getContext('2d').fillRect(0,0,30,20);const blob=await new Promise(r=>c.toBlob(r,'image/png'));
  await new Promise(res=>{const r=indexedDB.open('mygarage-v3-files',1);r.onupgradeneeded=()=>r.result.createObjectStore('files');r.onsuccess=()=>{const t=r.result.transaction('files','readwrite');t.objectStore('files').put(blob,'f1');t.oncomplete=()=>{r.result.close();res()}};});}"""
def sign_in_app(pg, email):
    pg.evaluate("closeSheet()"); pg.evaluate("go('fix','account')"); pg.wait_for_timeout(300)
    pg.fill('#lf [name=email]', email); pg.fill('#lf [name=password]', 'Simlab-pass-123'); pg.click('#lf button.or'); pg.wait_for_timeout(900)
def cloud_tab(pg, t): pg.evaluate(f"closeSheet();nav.ctab='{t}';go('svc','cloud')"); pg.wait_for_timeout(1200)
def sign_in_web(pg, page, email):
    pg.goto(GW + '/' + page); pg.fill('#lf [name=e]', email); pg.fill('#lf [name=p]', 'Simlab-pass-123'); pg.click('#lf button.or'); pg.wait_for_timeout(1000)
def wa_state(): return json.loads(urllib.request.urlopen(DN + '/__simlab/state').read())
def cron(fn): return http('POST', '/functions/v1/' + fn, {}, {'x-cron-secret': CRON})

try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    # ---------- owner: v3.9 data upgrades in place, signs in, turns on automatic encrypted backup ----------
    octx, own, oq = mk(b, 'OWNER'); own.goto(GW + '/manifest.webmanifest'); own.evaluate(SEED); own.goto(GW + '/index.html'); own.wait_for_timeout(1200)
    check('baseline', 'v3.9 records, 29 original service tiles and 3D interface intact', own.evaluate("[S.vehicles.length, Object.keys(TILE).length, document.querySelectorAll('.tile .rf3d, .rf3d').length>0]") == [1, 30, True], own.evaluate("[S.vehicles.length, Object.keys(TILE).length]"))
    sign_in_app(own, 'owner@simlab.ng')
    check('auth', 'owner signs in; session refresh token kept', own.evaluate("!!(CLOUD.token && CLOUD.refresh && S.cloud.session)"))
    cloud_tab(own, 'acct')
    own.fill('#waf [name=ph]', '08030000001'); own.check('#waf [name=ok]'); own.click('#waf button'); own.wait_for_timeout(600)
    check('5 whatsapp', 'owner opts in to WhatsApp alerts (consent stored with time)', psql("select whatsapp_opt_in and opt_in_at is not null from mg_profiles where phone='2348030000001'") == 't')
    own.click('#be'); own.fill('#pw [name=a]', 'my-backup-pass-1'); own.fill('#pw [name=b]', 'my-backup-pass-1'); own.click('#pw button'); own.wait_for_timeout(2500)
    check('1 backup', 'backup on: snapshot + original attachment uploaded and indexed', psql("select count(*) from mg_backup_index") == '2', psql("select string_agg(object_id, ',') from mg_backup_index"))
    objs = json.loads(urllib.request.urlopen(GW + '/simlab/objects').read())
    check('1 backup', 'cloud copy is ciphertext (no readable records)', objs and all(not o['plaintext'] for o in objs if o['bucket'] == 'mg-backups'), objs)
    check('1 backup', 'only the password-wrapped key is stored on the server', psql("select length(wrapped_key) between 40 and 400 and kdf ? 'salt' from mg_backup_keys") == 't')
    own.evaluate("S.fuel.push({id:crypto.randomUUID(),vehicleId:'v1',date:'2026-12-14',litres:30,cost:34500,odo:150100});save()")
    first = psql("select updated_at from mg_backup_index where object_id='snapshot'")
    check('1 backup', 'automatic: a change is backed up without pressing anything', wait_until(lambda: psql("select updated_at from mg_backup_index where object_id='snapshot'") != first, 25))

    # ---------- 3 registry: register, new version on change, history ----------
    cloud_tab(own, 'reg'); own.wait_for_timeout(1500)
    check('3 registry', 'insurance paper registered (version 1) with file in the private bucket', psql("select version from mg_document_current where local_id='doc1'") == '1')
    own.wait_for_timeout(1500); own.evaluate("S.docs[0].issueDate='2026-12-01';S.docs[0].expiry='2026-12-21';S.docs[0].ref='POL-78';save()"); own.evaluate("MGC.syncAll()"); own.wait_for_timeout(2000)
    wait_until(lambda: psql("select count(*) from mg_document_versions") == '2', 25)
    check('3 registry', 'renewed paper becomes version 2; version 1 kept unchanged', psql("select string_agg(version::text||':'||coalesce(ref_no,''), ',' order by version) from mg_document_versions") == '1:POL-77,2:POL-78', [psql("select string_agg(version::text||':'||coalesce(ref_no,''), ',' order by version) from mg_document_versions"), own.evaluate("JSON.stringify([S.docs[0].regId,S.docs[0].regVer,S.docs[0].regError])"), psql("select string_agg(id||':'||current_version||':'||status, ' ; ') from mg_documents"), psql("select string_agg(action||coalesce(version::text,''), ',' order by id) from mg_document_events")])

    # ---------- 2 secure invite → driver accepts on own phone ----------
    cloud_tab(own, 'drv'); print('DRV TAB:', own.inner_text('#cb')[:300]); own.click('[data-si="d1"]'); own.wait_for_timeout(800)
    link = re.search(r'(http\S+#sjoin=[\w.-]+)', urllib.parse.unquote(own.evaluate("window.__opened.slice(-1)[0]"))).group(1)
    check('2 invites', 'owner sends a server-issued invite on WhatsApp; only its hash is stored', psql("select count(*) from mg_invites where used_at is null") == '1' and link.split('=')[-1] not in psql("select token_hash from mg_invites"))
    dctx, drv, dq = mk(b, 'DRIVER'); drv.goto(link); drv.wait_for_timeout(1200)
    drv.fill('#jf [name=email]', 'musa@simlab.ng'); drv.fill('#jf [name=password]', 'Simlab-pass-123'); drv.click('#jf button.or'); drv.wait_for_timeout(2500)
    check('2 invites', 'driver creates account and accepts → server assignment', psql("select count(*) from mg_assignments where status='active'") == '1' and drv.evaluate("!!(S.me && S.me.server && S.me.asg)"))
    xctx, other, _ = mk(b, 'INTRUDER'); other.goto(link); other.wait_for_timeout(900)
    other.fill('#jf [name=email]', 'intruder@simlab.ng'); other.fill('#jf [name=password]', 'Simlab-pass-123'); other.click('#jf button.or'); other.wait_for_timeout(1800)
    check('2 invites', 'same link refused on a second phone (globally single-use)', 'already used' in other.inner_text('.sheet').lower(), other.inner_text('.sheet')[:120]); xctx.close()

    # ---------- 4 sync + offline authorization ----------
    check('4 offline', 'driver receives signed 48 h offline grant and the verified paper file', drv.evaluate("(async()=>{const g=S.cloud.grant;const f=await FILES.get('reg_'+g.docs[0].id.replace(/-/g,'')+'_v'+g.docs[0].version);return [Math.round((g.exp-g.iat)/3600), g.docs.length, !!f]})()") == [48, 1, True])
    check('4 offline', 'papers open offline from the Vehicle Wallet', drv.evaluate("(()=>{go('svc','wallet');return !!document.querySelector('[data-gd]')})()"))
    check('4 offline', 'tampered grant is rejected by the public key check', drv.evaluate("MGC.verifyGrant(S.cloud.grant.token.replace(/^(.)/, c=>c==='e'?'f':'e')).then(()=>false,()=>true)"))
    drv.evaluate("S.cloud.grant.exp = Math.floor(Date.now()/1000)-10; save()")
    check('4 offline', 'expired grant hides the papers until renewed', drv.evaluate("!MGC.grantValid()"))
    drv.evaluate("MGC.renewGrant(false)"); drv.wait_for_timeout(1500)
    check('4 offline', 'grant renews automatically when online', drv.evaluate("MGC.grantValid()"))
    drv.evaluate("""S.fuel.push({id:crypto.randomUUID(),vehicleId:S.me.vehicleId,date:'2026-12-14',litres:40,cost:46000,odo:150300,byDriver:true,dstate:'pending'});
      S.incidents.push({id:crypto.randomUUID(),vehicleId:S.me.vehicleId,date:'2026-12-14',time:'08:10',type:'Collision with another vehicle',location:'Chevron roundabout',injuries:'No',drivable:'Yes',desc:'Minor scratch',byDriver:true,dstate:'pending'});save()""")
    drv.evaluate("MGC.pushDriverRecords()"); drv.wait_for_timeout(1200)
    check('4 sync', 'driver records reach the server automatically (owner/vehicle set by server)', psql("select count(*) from mg_driver_records r join mg_fleet_vehicles v on v.id=r.vehicle_id where v.local_id='v1'") == '2')
    own.evaluate("MGC.pullDriverRecords(true)"); own.wait_for_timeout(1200)
    check('4 sync', 'owner receives fuel + incident from Musa and acknowledges', own.evaluate("[S.fuel.filter(f=>f.fromDriver==='Musa Ibrahim').length, S.incidents.length]") == [1, 1] and psql("select count(*) from mg_driver_records where acked_at is null") == '0')
    drv.evaluate("MGC.pushDriverRecords()"); drv.wait_for_timeout(900)
    check('4 sync', "driver's phone shows them as received by the owner", drv.evaluate("S.fuel.concat(S.incidents).filter(r=>r.byDriver).every(r=>r.dstate==='acked')"))

    # ---------- 5 WhatsApp: outbox → wa-send → receipts ----------
    psql("select mg_queue_expiry_reminders()", ) if False else None
    s, r = cron('notify-cron'); check('5 whatsapp', 'daily job queues the 7-day insurance expiry reminder', s == 200 and r['queued'] >= 1, r)
    s, r = cron('wa-send'); st = wa_state()
    tpls = sorted({m['template']['name'] for m in st['whatsapp'] if m.get('type') == 'template'})
    check('5 whatsapp', 'wa-send delivers approved templates via the Cloud API (incident alert, expiry reminder)', s == 200 and {'mg_driver_incident', 'mg_doc_expiry'} <= set(tpls), tpls)
    wamid = psql("select wa_message_id from mg_notification_outbox where template='mg_doc_expiry'")
    body = json.dumps({'entry': [{'changes': [{'value': {'statuses': [{'id': wamid, 'status': 'read'}]}}]}]}).encode()
    sig = 'sha256=' + hmac.new(WA_SECRET.encode(), body, hashlib.sha256).hexdigest()
    http('POST', '/functions/v1/wa-webhook', body, {'x-hub-signature-256': sig})
    check('5 whatsapp', 'read receipt from Meta updates the message status', psql(f"select status from mg_notification_outbox where wa_message_id='{wamid}'") == 'read')
    check('5 whatsapp', 'forged webhook rejected', http('POST', '/functions/v1/wa-webhook', body, {'x-hub-signature-256': 'sha256=00'})[0] == 401)

    # ---------- 6 delivery with OTP + photo proof ----------
    cloud_tab(own, 'del'); own.fill('#dlf [name=desc]', 'New insurance certificate'); own.fill('#dlf [name=phone]', '08030000001'); own.fill('#dlf [name=addr]', '12 Admiralty Way, Lekki Phase 1'); own.fill('#dlf [name=area]', 'Lekki'); own.click('#dlf button'); own.wait_for_timeout(1000)
    check('6 delivery', 'owner requests delivery of the registered paper', psql("select status from mg_deliveries") == 'Pending')
    sctx, stf, sq = mk(b, 'STAFF'); sign_in_web(stf, 'admin.html', 'staff@simlab.ng'); stf.click('[data-k=disp]'); stf.wait_for_timeout(900)
    stf.select_option('[data-r]', rider['user']['id']); stf.wait_for_timeout(900)
    rctx, rid, rq = mk(b, 'RIDER'); sign_in_web(rid, 'admin.html', 'rider@simlab.ng'); rid.wait_for_timeout(600)
    rid.click('[data-v="Picked up"]'); rid.wait_for_timeout(800); rid.click('[data-v="In transit"]'); rid.wait_for_timeout(900)
    code = psql("select params->>0 from mg_notification_outbox where template='mg_delivery_otp'")
    png = '/tmp/simlab-pod.png'; open(png, 'wb').write(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='))
    rid.fill('[data-c] [name=code]', '000000' if code != '000000' else '111111'); rid.fill('[data-c] [name=n]', 'Mr Abiodun'); rid.set_input_files('[data-c] [name=ph]', png); rid.click('[data-c] button.or'); rid.wait_for_timeout(1200)
    check('6 delivery', 'wrong code refused', psql("select status from mg_deliveries") == 'In transit')
    rid.reload(); rid.wait_for_timeout(1200)
    rid.fill('[data-c] [name=code]', code); rid.fill('[data-c] [name=n]', 'Mr Abiodun'); rid.set_input_files('[data-c] [name=ph]', png); rid.click('[data-c] button.or'); rid.wait_for_timeout(1500)
    check('6 delivery', 'code from receiver\'s WhatsApp + photo → Delivered with proof', psql("select status||'|'||pod_name||'|'||(pod_photo_path is not null) from mg_deliveries") == 'Delivered|Mr Abiodun|true')
    cloud_tab(own, 'del'); check('6 delivery', 'owner sees the tracking trail', 'Delivered' in own.inner_text('#cb') and 'Picked up' in own.inner_text('#cb'))

    # ---------- 7 provider onboarding, verification, public portal ----------
    pctx, prv, pq = mk(b, 'PROVIDER'); prv.goto(GW + '/provider.html'); prv.click('#su') if False else None
    prv.fill('#lf [name=e]', 'ikate.tyres@simlab.ng'); prv.fill('#lf [name=p]', 'Simlab-pass-123'); prv.click('#su'); prv.wait_for_timeout(1200)
    prv.fill('#af [name=n]', 'Ikate Tyre Hub'); prv.select_option('#af [name=c]', 'Tyre & wheel'); prv.fill('#af [name=a]', 'Ikate'); prv.fill('#af [name=ad]', '5 Bayo Street, Ikate'); prv.fill('#af [name=p]', '08030000009'); prv.click('#af button'); prv.wait_for_timeout(1500)
    actx, anon, _ = mk(b, 'PUBLIC'); anon.goto(GW + '/portal.html'); anon.wait_for_timeout(1200)
    check('7 portal', 'unverified applicant is not public', 'Ikate Tyre Hub' not in anon.inner_text('#list'))
    stf.click('[data-k=prov]'); stf.wait_for_timeout(900); stf.click('[data-s=verified]'); stf.wait_for_timeout(900)
    check('7 portal', 'staff cannot verify without CAC/ID on file', psql("select status from mg_providers") == 'pending')
    prv.set_input_files('#df [name=f]', png); prv.click('#df button'); prv.wait_for_timeout(1200)
    stf.click('[data-k=prov]'); stf.wait_for_timeout(900); stf.click('[data-s=verified]'); stf.wait_for_timeout(900)
    check('7 portal', 'staff verifies after reviewing the CAC certificate', psql("select status from mg_providers") == 'verified')
    prv.reload(); prv.wait_for_timeout(1200); prv.click('[data-k=services]'); prv.wait_for_timeout(700)
    prv.fill('#sf [name=n]', '3D wheel alignment'); prv.fill('#sf [name=p]', '15000'); prv.fill('#sf [name=d]', '45'); prv.click('#sf button'); prv.wait_for_timeout(900)
    anon.reload(); anon.wait_for_timeout(1200)
    check('7 portal', 'verified provider and price appear on the public portal (no sign-in)', 'Ikate Tyre Hub' in anon.inner_text('#list') and '15,000' in anon.inner_text('#list'))

    # ---------- 9 booking → quotation (WhatsApp buttons) → Paystack → refund → reconciliation ----------
    cloud_tab(own, 'book'); own.fill('#bkf [name=slot]', '2026-12-20T10:00'); own.fill('#bkf [name=notes]', 'Alignment and balancing'); own.click('#bkf button'); own.wait_for_timeout(1200)
    check('9 commerce', 'owner books the verified provider', psql("select status from mg_bookings") == 'Requested')
    prv.click('[data-k=bookings]'); prv.wait_for_timeout(800); prv.click('[data-s=Confirmed]'); prv.wait_for_timeout(900); prv.click('[data-q]'); prv.wait_for_timeout(1200)
    prv.fill('#lines .ds', '3D alignment'); prv.fill('#lines .qt', '1'); prv.fill('#lines .up', '15000'); prv.click('#add'); prv.fill('#lines .row:nth-child(2) .ds', 'Balancing'); prv.fill('#lines .row:nth-child(2) .qt', '4'); prv.fill('#lines .row:nth-child(2) .up', '2500')
    prv.click('#save'); prv.wait_for_timeout(1000); prv.click('[data-send]'); prv.wait_for_timeout(1000)
    check('9 commerce', 'quotation totals computed by server: ₦25,000 + 7.5% VAT = ₦26,875', psql("select subtotal||'|'||vat||'|'||total||'|'||status from mg_quotations") == '25000.00|1875.00|26875.00|Sent')
    cron('wa-send'); qmsg = [m for m in wa_state()['whatsapp'] if m.get('template', {}).get('name') == 'mg_quote_ready']
    check('5 whatsapp', 'quotation sent on WhatsApp with Accept/Decline quick-reply buttons', qmsg and len([c for c in qmsg[0]['template']['components'] if c['type'] == 'button']) == 2)
    cloud_tab(own, 'book'); own.click('[data-qa]'); own.wait_for_timeout(1000)
    check('9 commerce', 'owner accepts the quotation in the app', psql("select status from mg_quotations") == 'Accepted')
    cloud_tab(own, 'book'); own.click('[data-pq]'); own.wait_for_timeout(2000)
    check('9 commerce', 'Pay opens Paystack checkout for the server amount (2,687,500 kobo)', '/simlab/checkout' in own.url and any(c['body'] and c['body'].get('amount') == 2687500 for c in wa_state()['paystack']), own.url)
    ref = psql("select reference from mg_payments where status='initialized'")
    ev = json.dumps({'event': 'charge.success', 'data': {'reference': ref, 'amount': 1}}).encode()
    s, _ = http('POST', '/functions/v1/paystack-webhook', ev, {'x-paystack-signature': hmac.new(PS_SECRET.encode(), ev, hashlib.sha512).hexdigest()})
    check('9 commerce', 'signed Paystack webhook (re-verified with Paystack) marks paid; ledger + receipt', s == 200 and psql("select status from mg_payments where reference='%s'" % ref) == 'success' and psql("select status from mg_quotations") == 'Paid' and psql("select sum(amount_kobo) from mg_ledger") == '2687500')
    own.goto(GW + '/index.html#paid'); own.wait_for_timeout(1500)
    check('9 commerce', 'back from checkout the app opens Bookings & pay with the paid status', 'success' in own.inner_text('#cb'))
    check('9 commerce', 'forged Paystack webhook rejected', http('POST', '/functions/v1/paystack-webhook', ev, {'x-paystack-signature': 'ab' * 64})[0] == 401)
    sq.extend(['5000', 'Balancing partly done']); stf.click('[data-k=pay]'); stf.wait_for_timeout(1000); stf.click('[data-rf]'); stf.wait_for_timeout(1500)
    check('9 commerce', 'staff refund ₦5,000 sent to Paystack and recorded', psql("select status from mg_refunds") == 'processing' and any(c['url'].endswith('/refund') and c['body']['amount'] == 500000 for c in wa_state()['paystack']))
    ev = json.dumps({'event': 'refund.processed', 'data': {'id': int(psql("select gateway_ref from mg_refunds")), 'transaction_reference': ref}}).encode()
    http('POST', '/functions/v1/paystack-webhook', ev, {'x-paystack-signature': hmac.new(PS_SECRET.encode(), ev, hashlib.sha512).hexdigest()})
    check('9 commerce', 'refund webhook → partially refunded; ledger net ₦21,875', psql("select status from mg_payments where reference='%s'" % ref) == 'partially_refunded' and psql("select sum(amount_kobo) from mg_ledger") == '2187500')
    stf.click('[data-k=pay]'); stf.wait_for_timeout(900)
    check('9 commerce', 'reconciliation view flags the payment as awaiting Paystack settlement', 'awaiting_settlement' in stf.inner_text('#body'))
    s, r = cron('reconcile'); check('9 commerce', 'hourly reconcile job runs (settlement import)', s == 200, r)

    # ---------- 2 revoke ----------
    cloud_tab(own, 'drv'); own.click('[data-ra]'); own.wait_for_timeout(1000)
    drv.evaluate("MGC.renewGrant(true)"); drv.wait_for_timeout(1500)
    check('2 invites', 'owner ends access → driver cannot renew; papers locked', drv.evaluate("[!!S.me.revoked, MGC.grantValid()]") == [True, False])

    # ---------- 1 restore on a new phone ----------
    nctx, newp, _ = mk(b, 'NEWPHONE'); newp.goto(GW + '/index.html'); newp.wait_for_timeout(900)
    newp.click('#wcr'); newp.fill('#wsf [name=email]', 'owner@simlab.ng'); newp.fill('#wsf [name=password]', 'Simlab-pass-123'); newp.click('#wsf button'); newp.wait_for_timeout(1200)
    newp.fill('#pw [name=a]', 'my-backup-pass-1'); newp.click('#pw button'); newp.wait_for_timeout(3000)
    check('1 backup', 'new phone: records and original photo restored from the encrypted cloud backup', newp.evaluate("(async()=>[S.vehicles.map(v=>v.plate).join(), S.fuel.length>=2, !!(await FILES.get('f1'))])()") == ['KJA 301 AB', True, True])
    b.close()
finally:
    for pr in procs: pr.terminate()

check('quality', 'no JavaScript errors in any browser', not ERRS, ERRS[:5])
os.makedirs(os.path.join(HERE, 'results'), exist_ok=True)
json.dump({'run_at': time.strftime('%Y-%m-%d %H:%M:%S'), 'passed': sum(r['pass'] for r in RES), 'failed': sum(not r['pass'] for r in RES), 'results': RES, 'errors': ERRS}, open(os.path.join(HERE, 'results/e2e.json'), 'w'), indent=1)
print(f"\nE2E: {sum(r['pass'] for r in RES)} passed, {sum(not r['pass'] for r in RES)} failed")
sys.exit(0 if all(r['pass'] for r in RES) else 1)
