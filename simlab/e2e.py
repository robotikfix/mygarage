"""SIMLAB end-to-end test: real PostgreSQL + real migrations + real edge-function code (Deno) + the real apps in
headless Chromium (phone size 390x844). Only Paystack and Meta WhatsApp are simulated (recorded by serve.ts).
Owner, driver, Robotik Fix staff, rider and a service provider each use their own browser.

Run: python3 simlab/e2e.py   (needs PostgreSQL 16 on /tmp/pg:5544, Deno, Playwright)  → simlab/results/e2e.json
"""
import base64, hashlib, hmac, json, os, re, subprocess, sys, time, urllib.parse, urllib.request
APPV = open(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)), '..', 'sw.js')).read().split("const V = '")[1].split("'")[0]   # current app version
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
PG = os.environ.get('PGBIN', '/usr/lib/postgresql/16/bin'); DENO = os.environ.get('DENO', 'deno')
PSQL = [PG + '/psql', '-h', '/tmp/pg', '-p', '5544', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt']
GW = 'http://127.0.0.1:8090'; DN = 'http://127.0.0.1:8091'
PS_SECRET, CRON, WA_SECRET = 'sk_test_simlab', 'simlab-cron-secret-0123456789abcdefghij', 'simlab-app-secret'   # fake, local-only test values
RES = []; ERRS = []

def psql(q, db='simlab_e2e'): return subprocess.run(PSQL + ['-d', db, '-c', q], capture_output=True, text=True, check=True).stdout.strip()
def check(area, name, cond, detail=''):
    area = re.sub(r'^\d+ ', '', area)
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
       'WHATSAPP_APP_SECRET': WA_SECRET, 'WHATSAPP_VERIFY_TOKEN': 'simlab-verify', 'OFFLINE_SIGNING_JWK': json.dumps(keys['OFFLINE_SIGNING_JWK']), 'OFFLINE_DATA_SECRET': 'simlab-offline-data-secret-0123456789abcd', 'OFFLINE_PUBLIC_JWK': json.dumps(keys['offlinePublicJwk'])}
procs = [subprocess.Popen([DENO, 'run', '--allow-net', '--allow-env', os.path.join(HERE, 'edge/serve.ts')], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL),
         subprocess.Popen([sys.executable, os.path.join(HERE, 'gateway.py')], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)]
wait_until(lambda: urllib.request.urlopen(GW + '/config.js').status == 200 and urllib.request.urlopen(DN + '/__simlab/state').status == 200, 20)

# staff, rider, owner accounts are created by Robotik Fix (owners cannot self-register in this build: allowSignup false)
owner = signup('owner@simlab.ng'); staff = signup('staff@simlab.ng'); staff2 = signup('finance2@simlab.ng'); ops = signup('ops@simlab.ng'); rider = signup('rider@simlab.ng')
ALL = '{admin,operations,finance,verification,support,privacy}'
psql(f"insert into public.mg_staff(user_id, roles) values ('{staff['user']['id']}', '{ALL}'), ('{staff2['user']['id']}', '{ALL}'), ('{ops['user']['id']}', '{{operations}}'); insert into public.mg_riders values ('{rider['user']['id']}', 'Rider Tunde', '2348030000007', true)")

def mk(b, name, dialogs=None):
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, service_workers='block')
    pg = ctx.new_page(); q = dialogs if dialogs is not None else []
    pg.on('pageerror', lambda e: ERRS.append(name + ' PAGEERR ' + str(e)))
    pg.on('console', lambda m: ERRS.append(name + ' ' + m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.on('dialog', lambda d: d.accept(q.pop(0)) if q and d.type == 'prompt' else d.accept())
    pg.add_init_script("window.open=(u)=>{window.__opened=(window.__opened||[]).concat([u]);return null}")
    return ctx, pg, q
SEED = """async()=>{localStorage.setItem('robotik-mygarage-v3', JSON.stringify({ver:3,profile:{name:'Abiodun',phone:'08030000001'},vehicles:[{id:'v1',name:'Office Corolla',make:'Toyota',model:'Corolla',plate:'KJA 301 AB',odo:150000,odoDate:'2026-12-01'}],
  drivers:[{id:'d1',name:'Musa Ibrahim',phone:'08031112222',vehicleId:'v1'}],docs:[{id:'doc1',vehicleId:'v1',type:'Insurance (Comprehensive)',issuer:'AXA Mansard',ref:'POL-77',issueDate:'2025-12-01',expiry:'2026-11-30',att:{id:'f1',name:'ins.png',type:'image/png',size:70}}],fuel:[],trips:[],maint:[],expenses:[],settings:{lastPopup:'2099-01-01',wlOff:true}}));
  const c=document.createElement('canvas');c.width=60;c.height=40;c.getContext('2d').fillRect(0,0,30,20);const blob=await new Promise(r=>c.toBlob(r,'image/png'));
  await new Promise(res=>{const r=indexedDB.open('mygarage-v3-files',1);r.onupgradeneeded=()=>r.result.createObjectStore('files');r.onsuccess=()=>{const t=r.result.transaction('files','readwrite');t.objectStore('files').put(blob,'f1');t.oncomplete=()=>{r.result.close();res()}};});}"""
# v5.2.1: paper copies, keys and offline papers are only kept in PIN-protected profiles — the flows answer the app's PIN steps
def secure(pg, code):   # the required "Secure your papers" step for profiles that already held paper copies without a PIN
    if pg.query_selector('#secf'): pg.fill('#secf [name=a]', code); pg.fill('#secf [name=b]', code); pg.click('#secgo'); pg.wait_for_timeout(3500)
def pin(pg, code):      # "Protect this with a PIN" sheet
    pg.wait_for_timeout(400)
    if pg.query_selector('#ps'): pg.fill('#ps [name=a]', code); pg.fill('#ps [name=b]', code); pg.click('#ps button'); pg.wait_for_timeout(3500)
def unlock(pg, code):
    if pg.query_selector('#lpin'): pg.fill('#lpin', code); pg.click('#lgo'); pg.wait_for_timeout(2500)
def sign_in_app(pg, email):
    pg.evaluate("closeSheet()"); pg.evaluate("go('fix','account')"); pg.wait_for_timeout(300)
    pg.fill('#lf [name=email]', email); pg.fill('#lf [name=password]', 'Simlab-pass-123'); pg.click('#lf button.or'); pg.wait_for_timeout(900)
def cloud_tab(pg, t): pg.evaluate(f"closeSheet();nav.ctab='{t}';go('svc','cloud')"); pg.wait_for_timeout(1200)
MFA = {}   # staff email -> authenticator secret (what the staff member's phone app would hold)
def totp(secret, t=None):
    import base64, hmac, struct
    k = base64.b32decode(secret + '=' * (-len(secret) % 8)); c = int((t or time.time()) // 30)
    h = hmac.new(k, struct.pack('>Q', c), 'sha1').digest(); o = h[-1] & 15
    return '%06d' % ((struct.unpack('>I', h[o:o + 4])[0] & 0x7fffffff) % 1000000)
def sign_in_web(pg, page, email, mfa=True):
    pg.goto(GW + '/' + page); pg.fill('#lf [name=e]', email); pg.fill('#lf [name=p]', 'Simlab-pass-123'); pg.click('#lf button.or'); pg.wait_for_timeout(1000)
    if mfa and pg.is_visible('#mfac'):   # v5.3.1: staff complete the second step with their authenticator app
        kind = 'setup' if pg.is_visible('#mfasecret') else 'code'
        if kind == 'setup': MFA[email] = pg.inner_text('#mfasecret')
        pg.fill('#mfac', totp(MFA[email])); pg.click('#mf button'); pg.wait_for_timeout(1000); return kind
def wa_state(): return json.loads(urllib.request.urlopen(DN + '/__simlab/state').read())
def cron(fn): return http('POST', '/functions/v1/' + fn, {}, {'x-cron-secret': CRON})

try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    # ---------- owner: v3.9 data upgrades in place, signs in, turns on automatic encrypted backup ----------
    octx, own, oq = mk(b, 'OWNER'); own.goto(GW + '/manifest.webmanifest'); own.evaluate(SEED); own.goto(GW + '/index.html'); own.wait_for_timeout(1200)
    check('v5.2.1 pin', 'old records holding a paper copy without a PIN open on the required "Secure your papers" step', own.is_visible('#secf'))
    secure(own, '480213')
    check('v5.2.1 pin', 'after securing: records encrypted on the phone, nothing lost', own.evaluate("(async()=>[localStorage.getItem(SEC.storageKey()).startsWith('{\"enc\":1'), S.vehicles.length, S.docs.length, !!(await FILES.get('f1'))])()") == [True, 1, 1, True])
    check('baseline', 'v3.9 records, all 32 service tiles intact (31 + v5.4 Robotik AI; v5: flat icons, 6 groups)', own.evaluate("[S.vehicles.length, Object.keys(TILE).length, document.querySelectorAll('.tile .rf3d, .rf3d').length>0]") == [1, 32, True], own.evaluate("[S.vehicles.length, Object.keys(TILE).length]"))
    sign_in_app(own, 'owner@simlab.ng')
    check('auth', 'owner signs in; refresh token kept only inside the PIN-encrypted profile', own.evaluate("!!(CLOUD.token && CLOUD.refresh && S.cloud.session)"))
    cloud_tab(own, 'acct')
    own.fill('#waf [name=ph]', '08030000001'); own.check('#waf [name=ok]'); own.click('#waf button'); own.wait_for_timeout(600)
    check('5 whatsapp', 'owner opts in to WhatsApp alerts (consent stored with time)', psql("select whatsapp_opt_in and opt_in_at is not null from mg_profiles where phone='2348030000001'") == 't')
    own.click('#be'); own.fill('#pw [name=a]', 'my-backup-pass-1'); own.fill('#pw [name=b]', 'my-backup-pass-1'); own.click('#pw button'); own.wait_for_timeout(2500)
    RECOVERY = own.inner_text('#rcode').strip()
    check('1 backup', 'one-time recovery code shown (key recovery without Robotik Fix)', re.fullmatch(r'([A-Z2-9]{5}-){5}[A-Z2-9]{5}', RECOVERY) is not None and own.is_disabled('#rcgo'), RECOVERY)
    own.check('#rcok'); own.click('#rcgo'); own.wait_for_timeout(2500)
    check('1 backup', 'backup on: version 1 + original attachment uploaded and indexed', psql("select count(*) from mg_backup_versions") == '1' and psql("select count(*) from mg_backup_index where kind='file'") == '1', psql("select string_agg(object_id, ',') from mg_backup_index"))
    objs = json.loads(urllib.request.urlopen(GW + '/simlab/objects').read())
    check('1 backup', 'cloud copy is ciphertext (no readable records)', objs and all(not o['plaintext'] for o in objs if o['bucket'] == 'mg-backups'), objs)
    check('1 backup', 'only password- and recovery-wrapped keys are stored on the server', psql("select length(wrapped_key) between 40 and 400 and kdf ? 'salt' and recovery_wrapped is not null from mg_backup_keys") == 't')
    own.evaluate("S.fuel.push({id:crypto.randomUUID(),vehicleId:'v1',date:'2026-12-14',litres:30,cost:34500,odo:150100});save()")
    check('1 backup', 'automatic: a change becomes a new backup version without pressing anything', wait_until(lambda: psql("select max(seq) from mg_backup_versions") == '2', 25))

    # ---------- 3 registry: register, new version on change, history ----------
    cloud_tab(own, 'reg'); own.wait_for_timeout(1500)
    check('3 registry', 'insurance paper registered (version 1) with file in the private bucket', psql("select version from mg_document_current where local_id='doc1'") == '1')
    own.wait_for_timeout(1500); own.evaluate("S.docs[0].issueDate=today();S.docs[0].expiry=new Date(Date.now()+7*864e5+3600e3).toISOString().slice(0,10);S.docs[0].ref='POL-78';save()"); own.evaluate("MGC.syncAll()"); own.wait_for_timeout(2000)
    wait_until(lambda: psql("select count(*) from mg_document_versions") == '2', 25)
    check('3 registry', 'renewed paper becomes version 2; version 1 kept unchanged', psql("select string_agg(version::text||':'||coalesce(ref_no,''), ',' order by version) from mg_document_versions") == '1:POL-77,2:POL-78', [psql("select string_agg(version::text||':'||coalesce(ref_no,''), ',' order by version) from mg_document_versions"), own.evaluate("JSON.stringify([S.docs[0].regId,S.docs[0].regVer,S.docs[0].regError])"), psql("select string_agg(id||':'||current_version||':'||status, ' ; ') from mg_documents"), psql("select string_agg(action||coalesce(version::text,''), ',' order by id) from mg_document_events")])

    # ---------- 2 secure invite → driver accepts on own phone ----------
    cloud_tab(own, 'drv'); print('DRV TAB:', own.inner_text('#cb')[:300]); own.click('[data-si="d1"]'); own.wait_for_timeout(800)
    link = re.search(r'(http\S+#sjoin=[\w.-]+)', urllib.parse.unquote(own.evaluate("window.__opened.slice(-1)[0]"))).group(1)
    check('2 invites', 'owner sends a server-issued invite on WhatsApp; only its hash is stored', psql("select count(*) from mg_invites where used_at is null") == '1' and link.split('=')[-1] not in psql("select token_hash from mg_invites"))
    dctx, drv, dq = mk(b, 'DRIVER'); drv.goto(link); drv.wait_for_timeout(1200)
    drv.fill('#jf [name=email]', 'musa@simlab.ng'); drv.fill('#jf [name=password]', 'Simlab-pass-123'); drv.click('#jf button.or'); drv.wait_for_timeout(2500)
    drv.evaluate("closeSheet();go('svc','wallet')"); drv.wait_for_timeout(600)
    check('v5.2.1 pin', 'driver without a PIN is not given the owner\'s papers (asked to set a PIN instead)', drv.is_visible('#gpin') and drv.evaluate("!S.cloud.dk && !(S.cloud.grant && S.cloud.grant.docs && S.cloud.grant.docs.length)"))
    drv.click('#gpin'); pin(drv, '730561'); drv.wait_for_timeout(2500)
    check('2 invites', 'driver creates account and accepts → server assignment', psql("select count(*) from mg_assignments where status='active'") == '1' and drv.evaluate("!!(S.me && S.me.server && S.me.asg)"))
    xctx, other, _ = mk(b, 'INTRUDER'); other.goto(link); other.wait_for_timeout(900)
    other.fill('#jf [name=email]', 'intruder@simlab.ng'); other.fill('#jf [name=password]', 'Simlab-pass-123'); other.click('#jf button.or'); other.wait_for_timeout(1800)
    check('2 invites', 'same link refused on a second phone (globally single-use)', 'already used' in other.inner_text('.sheet').lower(), other.inner_text('.sheet')[:120]); xctx.close()

    # 5.7.2: somebody already signed in opens an invite → asked first, nothing joined by the link alone
    yctx, sig, _ = mk(b, 'SIGNEDIN'); sig.goto(GW + '/index.html'); sig.wait_for_timeout(900)
    sig.evaluate("(async()=>{const s=x=>x;window.__calls=[];const f=window.fetch;window.fetch=(u,o)=>{if(/mg_accept_invite/.test(String(u)))window.__calls.push(1);return f(u,o)}})()")
    sig.evaluate("(()=>{CLOUD.token='x.y.z';CLOUD.exp=Date.now()+36e5;location.hash='sjoin=abcdefghijklmnop.qrstuv'})()"); sig.wait_for_timeout(1500)
    asked = sig.is_visible('#sjy') and sig.evaluate("window.__calls.length===0 && !(S.me && S.me.server)")
    sig.click('#sjn'); sig.wait_for_timeout(500); check('5.7.2 invite', 'signed-in person is asked before a link makes them a driver; “Not now” joins nothing', asked and sig.evaluate("window.__calls.length===0"))
    sig.evaluate("location.hash='sjoin=abcdefghijklmnop.qrstuv'"); sig.wait_for_timeout(900); sig.click('#sjy'); sig.wait_for_timeout(900); check('5.7.2 invite', 'after “Join as driver” the invite is sent to the server', sig.evaluate("window.__calls.length>0")); yctx.close()

    # ---------- 4 sync + offline authorization ----------
    check('4 offline', 'driver receives a device-bound signed 48 h grant and the paper, encrypted on the phone', drv.evaluate("(async()=>{const g=S.cloud.grant;const f=await FILES.get('reg_'+g.docs[0].id.replace(/-/g,'')+'_v'+g.docs[0].v);const b=new Uint8Array(await f.arrayBuffer());return [Math.round((g.exp-g.iat)/3600), g.docs.length, g.dev===S.cloud.dev, g.aud, !(b[1]===80&&b[2]===78&&b[3]===71)]})()") == [48, 1, True, 'mygarage-driver-papers', True])
    check('4 offline', 'grant registered on the server for audit and revocation', psql("select count(*) from mg_offline_grants where revoked_at is null") == '1')
    check('4 offline', 'same token refused on another phone (device binding)', drv.evaluate("(async()=>{const d=S.cloud.dev;S.cloud.dev='another-phone-0000000';const r=await MGC.verifyGrant(S.cloud.grant.token).then(()=>false,e=>/another phone/.test(e.message));S.cloud.dev=d;return r})()"))
    check('4 offline', 'clock turned back → papers locked', drv.evaluate("(()=>{const m=S.cloud.maxSeen;S.cloud.maxSeen=Date.now()+3600e3;const v=MGC.grantValid();S.cloud.maxSeen=m;return v===false})()"))
    check('4 offline', 'papers open offline from the Vehicle Wallet', drv.evaluate("(()=>{go('svc','wallet');return !!document.querySelector('[data-gd]')})()"))
    check('4 offline', 'tampered grant is rejected by the public key check', drv.evaluate("MGC.verifyGrant(S.cloud.grant.token.replace(/^(.)/, c=>c==='e'?'f':'e')).then(()=>false,()=>true)"))
    drv.evaluate("S.cloud.grant.exp = Math.floor(Date.now()/1000)-10; save()")
    check('4 offline', 'expired grant locks AND wipes the papers and their key', drv.evaluate("(async()=>{const v=MGC.grantValid();await new Promise(r=>setTimeout(r,500));const k=(await FILES.keys()).filter(x=>String(x).startsWith('reg_'));return [v,k.length,!!S.cloud.dk]})()") == [False, 0, False])
    drv.evaluate("MGC.renewGrant(false)"); drv.wait_for_timeout(1500)
    check('4 offline', 'grant renews automatically when online', drv.evaluate("MGC.grantValid()"))
    check('4 offline', 'signing out wipes the owner\'s papers and their key from the phone (v5.2)', drv.evaluate("""(async()=>{const keep={t:CLOUD.token,r:CLOUD.refresh,u:CLOUD.uid,e:CLOUD.email,x:CLOUD.exp,s:JSON.stringify(S.cloud.session||null)};
      signOut(); await new Promise(r=>setTimeout(r,400));
      const left=(await FILES.keys()).filter(k=>String(k).startsWith('reg_')).length, wiped=!S.cloud.grant&&!S.cloud.dk&&left===0;
      const a=await (await fetch(CFG.url+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:CFG.key,'Content-Type':'application/json'},body:JSON.stringify({email:keep.e,password:'Simlab-pass-123'})})).json(); setSession(a);   /* v5.7.1: the old sign-in is cancelled, so sign in again */
      await MGC.renewGrant(true); return wiped && MGC.grantValid();})()"""))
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
    mctx, mpg, _ = mk(b, 'STAFF-NOMFA'); sign_in_web(mpg, 'admin.html', 'staff@simlab.ng', mfa=False)
    check('v5.3.1 staff MFA', 'staff signing in with a password only get the "set up two-step sign-in" screen, not the control centre', mpg.is_visible('#mfac') and mpg.is_visible('#mfasecret') and not mpg.is_visible('#tb'))
    pw = http('POST', '/auth/v1/token?grant_type=password', {'email': 'staff@simlab.ng', 'password': 'Simlab-pass-123'})[1]['access_token']
    check('v5.3.1 staff MFA', 'the database gives a password-only staff session no roles and no other customers\' data', http('POST', '/rest/v1/rpc/mg_my_roles', {}, {'Authorization': 'Bearer ' + pw})[1] == [] and http('GET', '/rest/v1/mg_deliveries?select=id', None, {'Authorization': 'Bearer ' + pw})[1] == [])
    MFA['staff@simlab.ng'] = mpg.inner_text('#mfasecret'); mpg.fill('#mfac', '000000' if totp(MFA['staff@simlab.ng']) != '000000' else '111111'); mpg.click('#mf button'); mpg.wait_for_timeout(800)
    check('v5.3.1 staff MFA', 'a wrong authenticator code is refused', mpg.is_visible('#mfac') and not mpg.is_visible('#tb'))
    mpg.fill('#mfac', totp(MFA['staff@simlab.ng'])); mpg.click('#mf button'); mpg.wait_for_timeout(1200)
    check('v5.3.1 staff MFA', 'with the authenticator code the control centre opens with all roles', mpg.is_visible('#tb') and 'admin' in mpg.inner_text('#app'))
    mctx.close()
    sctx, stf, sq = mk(b, 'STAFF'); kind = sign_in_web(stf, 'admin.html', 'staff@simlab.ng')
    check('v5.3.1 staff MFA', 'next sign-in on another computer asks only for the 6-digit code (no new set-up)', kind == 'code' and stf.is_visible('#tb'))
    stf.click('[data-k=disp]'); stf.wait_for_timeout(900)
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
    check('5 maker-checker', 'verification is only a request until a second officer approves', psql("select status from mg_providers") == 'pending' and psql("select count(*) from mg_approvals where action='provider_status' and status='pending'") == '1')
    stf.click('[data-k=appr]'); stf.wait_for_timeout(900)
    check('5 maker-checker', 'the requester sees no Approve button on their own request', stf.query_selector('[data-ok]') is None and stf.query_selector('[data-w]') is not None)
    s2ctx, stf2, sq2 = mk(b, 'STAFF2'); sign_in_web(stf2, 'admin.html', 'finance2@simlab.ng'); stf2.click('[data-k=appr]'); stf2.wait_for_timeout(900); stf2.click('[data-ok]'); stf2.wait_for_timeout(1200)
    check('7 portal', 'a second officer approves → provider verified', psql("select status from mg_providers") == 'verified')
    octx2, opsp, _ = mk(b, 'OPS'); sign_in_web(opsp, 'admin.html', 'ops@simlab.ng')
    tabsops = opsp.eval_on_selector_all('#tb button', 'b=>b.map(x=>x.dataset.k)')
    check('5 roles', 'operations staff get operations tabs only (no payments, providers, privacy, staff)', 'disp' in tabsops and not ({'pay', 'fin', 'prov', 'priv', 'staff'} & set(tabsops)), tabsops); octx2.close()
    prv.reload(); prv.wait_for_timeout(1200); prv.click('[data-k=services]'); prv.wait_for_timeout(700)
    prv.fill('#sf [name=n]', '3D wheel alignment'); prv.fill('#sf [name=p]', '15000'); prv.fill('#sf [name=d]', '45'); prv.click('#sf button'); prv.wait_for_timeout(900)
    anon.reload(); anon.wait_for_timeout(1200)
    check('7 portal', 'verified provider and price appear on the public portal (no sign-in)', 'Ikate Tyre Hub' in anon.inner_text('#list') and '15,000' in anon.inner_text('#list'))

    # ---------- 9 booking → quotation (WhatsApp buttons) → Paystack → refund → reconciliation ----------
    cloud_tab(own, 'book'); own.fill('#bkf [name=slot]', time.strftime('%Y-%m-%dT10:00', time.localtime(time.time() + 5 * 86400))); own.fill('#bkf [name=notes]', 'Alignment and balancing'); own.click('#bkf button'); own.wait_for_timeout(1200)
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
    own.goto(GW + '/index.html#paid'); own.wait_for_timeout(1500); unlock(own, '480213'); own.wait_for_timeout(1500)
    check('9 commerce', 'back from checkout the app opens Bookings & pay with the paid status', 'success' in own.inner_text('#cb'))
    check('9 commerce', 'forged Paystack webhook rejected', http('POST', '/functions/v1/paystack-webhook', ev, {'x-paystack-signature': 'ab' * 64})[0] == 401)
    sq.extend(['5000', 'Balancing partly done']); stf.click('[data-k=pay]'); stf.wait_for_timeout(1000); stf.click('[data-rf]'); stf.wait_for_timeout(1500)
    check('9 commerce', 'refund request waits for a second finance officer — nothing sent yet', psql("select status from mg_refunds") == 'awaiting_approval' and not any(c['url'].endswith('/refund') for c in wa_state()['paystack']))
    stf2.click('[data-k=appr]'); stf2.wait_for_timeout(900); stf2.click('[data-ok]'); stf2.wait_for_timeout(1200)
    stf.click('[data-k=pay]'); stf.wait_for_timeout(1000); stf.click('[data-send]'); stf.wait_for_timeout(1500)
    check('9 commerce', 'approved refund ₦5,000 sent to Paystack and recorded', psql("select status from mg_refunds") == 'processing' and any(c['url'].endswith('/refund') and c['body']['amount'] == 500000 for c in wa_state()['paystack']))
    ev = json.dumps({'event': 'refund.processed', 'data': {'id': int(psql("select gateway_ref from mg_refunds")), 'transaction_reference': ref}}).encode()
    http('POST', '/functions/v1/paystack-webhook', ev, {'x-paystack-signature': hmac.new(PS_SECRET.encode(), ev, hashlib.sha512).hexdigest()})
    check('9 commerce', 'refund webhook → partially refunded; ledger net ₦21,875', psql("select status from mg_payments where reference='%s'" % ref) == 'partially_refunded' and psql("select sum(amount_kobo) from mg_ledger") == '2187500')
    stf.click('[data-k=pay]'); stf.wait_for_timeout(900)
    check('9 commerce', 'reconciliation view flags the payment as awaiting Paystack settlement', 'awaiting_settlement' in stf.inner_text('#body'))
    s, r = cron('reconcile'); check('9 commerce', 'hourly reconcile job runs (settlement import)', s == 200, r)

    # ---------- 6/8 complaint → provider answer → decision ----------
    own.goto(GW + '/index.html'); own.wait_for_timeout(1200); unlock(own, '480213')
    cloud_tab(own, 'book'); own.click('[data-cpl]'); own.wait_for_timeout(500)
    own.select_option('#cpf [name=c]', 'Poor workmanship'); own.fill('#cpf [name=d]', 'Steering wheel is still off-centre after the alignment.'); own.fill('#cpf [name=o]', 'Redo the alignment'); own.click('#cpf button'); own.wait_for_timeout(1200)
    check('8 complaints', 'customer reports a problem on the booking (7-day answer deadline)', psql("select status||'|'||(sla_due > now() + interval '6 days') from mg_complaints") == 'open|true')
    prv.reload(); prv.wait_for_timeout(1200); prv.click('[data-k=rev]'); prv.wait_for_timeout(900)
    prv.fill('[data-cm] [name=m]', 'Please bring it in on Friday, we will redo it free.'); prv.click('[data-cm] button'); prv.wait_for_timeout(900)
    check('8 complaints', 'provider answers in its dashboard', psql("select count(*) from mg_complaint_messages where role='provider'") == '1')
    sq.extend(['Provider redid the alignment free of charge.', '0']); stf.click('[data-k=care]'); stf.wait_for_timeout(1000); stf.click('[data-res]'); stf.wait_for_timeout(1200)
    cloud_tab(own, 'care')
    check('8 complaints', 'support decides; customer sees the outcome in the app', psql("select status from mg_complaints") == 'resolved' and 'redid the alignment' in own.inner_text('#cb'))

    # ---------- 8 review after the job is completed ----------
    prv.click('[data-k=bookings]'); prv.wait_for_timeout(800); prv.click('[data-s="In progress"]'); prv.wait_for_timeout(900); prv.click('[data-s=Completed]'); prv.wait_for_timeout(900)
    cloud_tab(own, 'book'); own.click('[data-rate]'); own.wait_for_timeout(400); own.check('#rvf input[value="4"]'); own.fill('#rvf [name=t]', 'Fixed the issue quickly after my complaint.'); own.click('#rvf button'); own.wait_for_timeout(1200)
    anon.reload(); anon.wait_for_timeout(1200)
    check('8 reviews', 'verified-customer rating appears on the public portal', '★ 4' in anon.inner_text('#list'), anon.inner_text('#list')[:200])

    # ---------- 6 commission, payout account approval, payout maker-checker ----------
    check('6 commission', '10% commission on the pre-VAT price; provider share recorded', psql("select commission_kobo||'|'||net_kobo from mg_earnings where kind='sale'") == '250000|2437500')
    psql("update mg_earnings set available_at = now() - interval '1 day'")
    prv.click('[data-k=money]'); prv.wait_for_timeout(1000)
    prv.fill('#paf [name=b]', 'GTBank'); prv.fill('#paf [name=n]', 'Ikate Tyre Hub Ltd'); prv.fill('#paf [name=a]', '0123456789'); prv.click('#paf button'); prv.wait_for_timeout(1000)
    stf.click('[data-k=appr]'); stf.wait_for_timeout(900); stf.click('[data-ok]'); stf.wait_for_timeout(1200)
    check('6 payouts', 'provider bank account only usable after Robotik Fix approves it', psql("select count(*) from mg_payout_accounts where approved_at is not null") == '1')
    stf.click('[data-k=fin]'); stf.wait_for_timeout(1500); stf.click('[data-po]'); stf.wait_for_timeout(1200)
    stf2.click('[data-k=appr]'); stf2.wait_for_timeout(900); stf2.click('[data-ok]'); stf2.wait_for_timeout(1200)
    sq.extend(['GTB-TRF-000123']); stf.click('[data-k=fin]'); stf.wait_for_timeout(1500); stf.click('[data-paid]'); stf.wait_for_timeout(1200)
    check('6 payouts', 'payout = provider share after the refund, approved by a second person, marked paid', psql("select status||'|'||amount_kobo from mg_payouts") == 'paid|' + psql("select sum(net_kobo) from mg_earnings"))
    stf.click('[data-k=fin]'); stf.wait_for_timeout(1500)
    check('6 controls', 'all financial controls show 0 exceptions', stf.inner_text('#body').count('0 — OK') == 5, stf.inner_text('#body')[:300])

    # ---------- 1 insurance: no premium collection, clear message ----------
    cloud_tab(own, 'book')
    check('1 insurance', 'app explains insurance is only via licensed insurers after regulatory clearance', 'does not sell insurance' in own.inner_text('#cb'))

    # ---------- 4 payments idempotency ----------
    check('4 payments', 'only one Paystack transaction was ever opened for the quotation', sum(1 for c in wa_state()['paystack'] if c['url'].endswith('/initialize')) == 1)

    # ---------- 10 privacy ----------
    cloud_tab(own, 'priv')
    with own.expect_download() as dl: own.click('#dx')
    data = json.loads(open(dl.value.path()).read())
    check('10 privacy', 'customer downloads all their data (server + phone) in one file', {'payments', 'bookings', 'consents', 'documents'} <= set(data['server']) and data['this_phone']['vehicles'][0]['plate'] == 'KJA 301 AB')
    intr = http('POST', '/auth/v1/token?grant_type=password', {'email': 'intruder@simlab.ng', 'password': 'Simlab-pass-123'})[1]
    http('POST', '/rest/v1/rpc/mg_dsr_open', {'p_kind': 'erasure', 'p_details': 'close my account'}, {'Authorization': 'Bearer ' + intr['access_token']})
    stf.click('[data-k=appr]'); stf.wait_for_timeout(900); stf.click('[data-ok]'); stf.wait_for_timeout(1200)
    s, r = cron('privacy-worker')
    check('10 privacy', 'approved erasure: login anonymised by the privacy worker, request completed', s == 200 and psql(f"select email like 'deleted-%' from auth.users where id='{intr['user']['id']}'") == 't' and psql("select status from mg_dsr where kind='erasure'") == 'completed', r)

    # ---------- 2 revoke ----------
    cloud_tab(own, 'drv'); own.click('[data-ra]'); own.wait_for_timeout(1000)
    drv.evaluate("MGC.renewGrant(true)"); drv.wait_for_timeout(1500)
    check('2 invites', 'owner ends access → driver cannot renew; papers locked and wiped', drv.evaluate("(async()=>[!!S.me.revoked, MGC.grantValid(), (await FILES.keys()).filter(x=>String(x).startsWith('reg_')).length])()") == [True, False, 0])
    check('4 offline', 'server marks the driver\'s live grant revoked', psql("select count(*) from mg_offline_grants where revoked_at is null") == '0')

    # ---------- 1 restore on a new phone, then two phones backing up (conflict → merge) ----------
    nctx, newp, _ = mk(b, 'NEWPHONE'); newp.goto(GW + '/index.html'); newp.wait_for_timeout(900)
    newp.click('#wcr'); newp.fill('#wsf [name=email]', 'owner@simlab.ng'); newp.fill('#wsf [name=password]', 'Simlab-pass-123'); newp.click('#wsf button'); newp.wait_for_timeout(1200)
    newp.fill('#rf [name=p]', 'my-backup-pass-1'); newp.click('#rf button'); pin(newp, '615204'); newp.wait_for_timeout(3000)
    check('v5.2.1 pin', 'restoring a backup that holds papers and the backup key asks for a PIN first', newp.evaluate("!!SEC.active().lock"))
    check('1 backup', 'new phone: records and original photo restored from the encrypted cloud backup', newp.evaluate("(async()=>[S.vehicles.map(v=>v.plate).join(), S.fuel.length>=2, !!(await FILES.get('f1'))])()") == ['KJA 301 AB', True, True])
    own.evaluate("S.fuel.push({id:'own-phone-fuel',vehicleId:'v1',date:'2026-12-15',litres:20,cost:23000});"); own.evaluate("MGC.backupNow(false)"); own.wait_for_timeout(2500)
    newp.evaluate("S.fuel.push({id:'new-phone-fuel',vehicleId:'v1',date:'2026-12-15',litres:10,cost:11500});"); newp.evaluate("MGC.backupNow(false)"); newp.wait_for_timeout(3500)
    check('1 backup', 'two phones back up from the same version → conflict detected, records joined, nothing lost', newp.evaluate("[S.fuel.some(f=>f.id==='own-phone-fuel'), S.fuel.some(f=>f.id==='new-phone-fuel')]") == [True, True] and psql("select merged from mg_backup_versions order by seq desc limit 1") == 't')
    # ---------- 1 forgotten password: recovery code; atomic restore ----------
    rctx2, rec, _ = mk(b, 'RECOVERY'); rec.goto(GW + '/index.html'); rec.wait_for_timeout(900)
    http('POST', '/simlab/corrupt?bucket=mg-backups&path=' + owner['user']['id'] + '/files/f1.bin')
    rec.click('#wcr'); rec.fill('#wsf [name=email]', 'owner@simlab.ng'); rec.fill('#wsf [name=password]', 'Simlab-pass-123'); rec.click('#wsf button'); rec.wait_for_timeout(1200)
    rec.click('details summary'); rec.fill('#rcf [name=c]', RECOVERY.lower()); rec.fill('#rcf [name=n]', 'brand-new-pass-2'); rec.click('#rcf button'); pin(rec, '615205'); rec.wait_for_timeout(3500)
    check('1 backup', 'damaged photo in the cloud → restore refused and the phone left untouched (atomic)', rec.evaluate("(async()=>[S.vehicles.length, (await FILES.keys()).length])()") == [0, 0])
    check('1 backup', 'recovery code reset the forgotten password (key re-wrapped, version 2)', psql("select key_version from mg_backup_keys") == '2')
    http('POST', '/simlab/corrupt?bucket=mg-backups&path=' + owner['user']['id'] + '/files/f1.bin')
    rec.evaluate("closeSheet()"); rec.reload(); rec.wait_for_timeout(900); unlock(rec, '615205')
    rec.click('#wcr'); rec.fill('#wsf [name=email]', 'owner@simlab.ng'); rec.fill('#wsf [name=password]', 'Simlab-pass-123'); rec.click('#wsf button'); rec.wait_for_timeout(1200)
    rec.fill('#rf [name=p]', 'brand-new-pass-2'); rec.click('#rf button'); pin(rec, '615205'); rec.wait_for_timeout(3000)
    check('1 backup', 'with the new password the full backup restores (records + photo)', rec.evaluate("(async()=>[S.vehicles.length, !!(await FILES.get('f1')), S.fuel.some(f=>f.id==='new-phone-fuel')])()") == [1, True, True])

    # ---------- v5.2 beta feedback: from the app to the database, signed in and not signed in ----------
    rec.evaluate("closeSheet();go('account')"); rec.wait_for_timeout(300); rec.click('[data-a=feedback]'); rec.wait_for_timeout(300)
    rec.fill('.sheet textarea[name=text]', 'E2E: wallet badge does not clear'); rec.click('#fbgo'); rec.wait_for_timeout(2000)
    check('v5.2 feedback', 'signed-in report reaches the database with app version and is marked sent on the phone', psql("select count(*) from mg_feedback where body like 'E2E:%' and user_id is not null and app_version = '" + APPV + "'") == '1' and rec.evaluate("S.feedback.slice(-1)[0].status") == 'sent')
    actx = b.new_context(viewport={'width': 390, 'height': 844}); ap = actx.new_page(); ap.on('pageerror', lambda e: ERRS.append('anon ' + str(e)))
    ap.goto(GW + '/index.html'); ap.wait_for_timeout(900)
    ap.evaluate("()=>{S.vehicles.push({id:uid(),name:'Anon car',odo:1});save();render()}"); ap.wait_for_timeout(300)
    ap.evaluate("feedbackForm('idea')"); ap.wait_for_timeout(300); ap.fill('.sheet textarea[name=text]', 'E2E anon: add tyre pressure log'); ap.click('#fbgo'); ap.wait_for_timeout(2000)
    check('v5.2 feedback', 'a tester who never signed in can still send a report (no screenshot, no account)', psql("select count(*) from mg_feedback where body like 'E2E anon:%' and user_id is null and kind = 'idea'") == '1')
    actx.close()

    # ---------- 9 caching: public, private and app pages kept apart ----------
    cctx = b.new_context(viewport={'width': 390, 'height': 844}); cp = cctx.new_page()
    cp.goto(GW + '/index.html'); cp.wait_for_timeout(2500); cp.reload(); cp.wait_for_timeout(1500)
    cp.goto(GW + '/portal.html'); cp.wait_for_timeout(1200); cp.goto(GW + '/admin.html'); cp.wait_for_timeout(1200)
    cached = cp.evaluate("(async()=>{const out=[];for(const n of await caches.keys()){const c=await caches.open(n);for(const r of await c.keys())out.push(n+' '+new URL(r.url).pathname)}return out})()")
    check('9 caching', 'admin and provider pages are never stored on the device', not any(re.search(r'(admin|provider)\.(html|js)$', x) for x in cached) and any('public' in x and x.endswith('/portal.html') for x in cached), cached)
    cctx.set_offline(True)
    cp.goto(GW + '/admin.html'); t_admin = cp.inner_text('body')
    cp.goto(GW + '/portal.html'); t_portal = cp.inner_text('body')
    cp.goto(GW + '/index.html'); cp.wait_for_timeout(800); t_app = cp.title()
    check('9 caching', 'offline: admin shows "never stored", portal shows last copy, app shell still works', 'never stored' in t_admin and 'Verified automotive providers' in t_portal and 'MyGarage' in t_app, [t_admin[:80], t_portal[:60], t_app])
    cctx.close()
    # v5.7.1 sign-out: the sign-in is cancelled on the server, also when the pass had already run out
    def refused(rt): return http('POST', '/auth/v1/token?grant_type=refresh_token', {'refresh_token': rt})[0] == 400
    signup('leaver@simlab.ng')
    for late in (False, True):
        oc, op, _ = mk(b, 'SIGNOUT'); op.goto(GW + '/manifest.webmanifest'); op.evaluate(SEED); op.goto(GW + '/index.html'); op.wait_for_timeout(1500); secure(op, '480213'); seen = []
        op.on('request', lambda r: seen.append(r.url.split('/auth/v1/')[1]) if '/auth/v1/' in r.url else None)
        sign_in_app(op, 'leaver@simlab.ng'); k = op.evaluate('({at: CLOUD.token, rt: CLOUD.refresh})')
        if late: op.evaluate('CLOUD.exp = 1')
        op.evaluate("closeSheet(); go('fix','account')"); op.wait_for_timeout(1200) if late else op.wait_for_timeout(300)
        k = op.evaluate('({at: CLOUD.token, rt: CLOUD.refresh})')
        if late: op.evaluate('CLOUD.exp = 1')
        seen.clear(); op.click('#out'); op.wait_for_timeout(1200)
        check('v5.7.1 sign-out', 'app' + (' with an expired pass' if late else '') + ': the old sign-in is refused by the server and gone from the phone', k['rt'] and refused(k['rt']) and any(x.startswith('logout') for x in seen) and (not late or seen[0].startswith('token')) and not op.evaluate('CLOUD.token || CLOUD.refresh'), (k and bool(k['rt']), seen))
        oc.close()
    oc, op, _ = mk(b, 'SIGNOUT-OFF'); op.goto(GW + '/manifest.webmanifest'); op.evaluate(SEED); op.goto(GW + '/index.html'); op.wait_for_timeout(1500); secure(op, '480213'); sign_in_app(op, 'leaver@simlab.ng')
    op.evaluate("closeSheet(); go('fix','account')"); op.wait_for_timeout(300); oc.set_offline(True); op.click('#out'); op.wait_for_timeout(900)
    check('v5.7.1 sign-out', 'app without internet: cleared at once, and the owner is told the server was not reached', not op.evaluate('CLOUD.token || CLOUD.refresh') and 'not cancelled' in op.inner_text('body'), op.inner_text('body')[-200:]); oc.close()
    for page in ('admin.html', 'provider.html'):
        oc, op, _ = mk(b, 'SIGNOUT-WEB'); sign_in_web(op, page, 'rider@simlab.ng', mfa=False); op.wait_for_timeout(900); rt = op.evaluate('SES.refresh')
        op.evaluate('void signOut()'); op.wait_for_timeout(1500)
        check('v5.7.1 sign-out', page + ': the old sign-in is refused by the server', rt and refused(rt) and not op.evaluate('SES.token'), rt and rt[:6]); oc.close()
    # v5.3.2 QR scan counter: the QR code opens ?src=beta-sq; counted once per open, first-time phones counted once, address cleaned
    qctx, qp, _ = mk(b, 'QR')
    qp.goto(GW + '/index.html?src=beta-sq'); qp.wait_for_timeout(2500)
    check('v5.3.2 scan counter', 'the code is removed from the address after opening (bookmarks and the installed app never count again)', 'src=' not in qp.url)
    qp.goto(GW + '/index.html?src=beta-sq'); qp.wait_for_timeout(2500)
    qp.goto(GW + '/index.html'); qp.wait_for_timeout(2000)
    check('v5.3.2 scan counter', 'two scans on one phone: 2 opens, 1 new phone; a plain open is not counted', psql("select opens || '/' || new_devices from mg_scan_counts where src = 'beta-sq'") == '2/1')
    check('v5.3.2 scan counter', 'the queue on the phone is empty once sent', qp.evaluate("localStorage.getItem('mg-scanq')") == '[]')
    qctx.close()
    b.close()
finally:
    for pr in procs: pr.terminate()

check('quality', 'no JavaScript errors in any browser', not ERRS, ERRS[:5])
os.makedirs(os.path.join(HERE, 'results'), exist_ok=True)
json.dump({'run_at': time.strftime('%Y-%m-%d %H:%M:%S'), 'passed': sum(r['pass'] for r in RES), 'failed': sum(not r['pass'] for r in RES), 'results': RES, 'errors': ERRS}, open(os.path.join(HERE, 'results/e2e.json'), 'w'), indent=1)
print(f"\nE2E: {sum(r['pass'] for r in RES)} passed, {sum(not r['pass'] for r in RES)} failed")
sys.exit(0 if all(r['pass'] for r in RES) else 1)
