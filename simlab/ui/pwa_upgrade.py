# SIMLAB v5.3 — installed-app upgrade on the same phone, with the service worker running (as an installed PWA), from
#   v5.2   (no PIN: the new version must ask to secure the unprotected paper copy) and
#   v5.2.1 and v5.3 (PIN set: the new version opens on the PIN lock).
# The phone has the old release cached; the new release is published; the app must offer "Update now", switch to the new
# version, delete every old cache, keep working offline on the NEW files, and keep the user's data.
import os, sys, tempfile, subprocess, threading, http.server
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); PORT = 8788; CUR = {'root': ''}
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=CUR['root'], **k)
    def log_message(s, *a): pass
    def end_headers(s): s.send_header('Cache-Control', 'no-cache'); super().end_headers()
threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1', PORT), H).serve_forever, daemon=True).start()
NEW = open(os.path.join(ROOT, 'sw.js')).read().split("const V = '")[1].split("'")[0]
def tree(commit):
    d = os.path.join(tempfile.gettempdir(), 'mg-pwa-' + commit)
    if not os.path.isdir(d):
        os.makedirs(d); subprocess.run(f'git -C "{ROOT}" archive {commit} | tar -x -C "{d}"', shell=True, check=True)
        open(os.path.join(d, 'config.js'), 'w').write(open(os.path.join(ROOT, 'config.js')).read())
    return d
R = {}; errs = []; CACHES = {}
def run(p, label, commit, oldv, pin):
    prof = tempfile.mkdtemp(); ctx = p.chromium.launch_persistent_context(prof, headless=True, viewport={'width': 390, 'height': 844}); pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(label + ': ' + str(e))); pg.on('dialog', lambda d: d.accept())
    CUR['root'] = tree(commit); pg.goto(f'http://127.0.0.1:{PORT}/index.html'); pg.wait_for_timeout(1500); pg.reload(); pg.wait_for_timeout(1500)
    R[f'{label} installed and controlled by its service worker'] = pg.evaluate(f"!!navigator.serviceWorker.controller && VERSION === '{oldv}'")
    before = pg.evaluate("caches.keys()")
    pg.evaluate("""async()=>{S.vehicles.push({id:uid(),name:'Camry LND',plate:'LND 1',odo:1000,odoDate:today()});const c=document.createElement('canvas');c.width=40;c.height=30;
      const bl=await new Promise(r=>c.toBlob(r,'image/png'));await FILES.put('ins1',bl);S.docs.push({id:'d1',vehicleId:S.vehicles[0].id,type:'Insurance (Comprehensive)',expiry:addDays(today(),40),att:{id:'ins1',name:'ins.png',type:'image/png',size:bl.size}});
      for(let i=0;i<40;i++)S.fuel.push({id:'f'+i,vehicleId:S.vehicles[0].id,date:addDays(today(),-i),litres:30,cost:39000,odo:1000-i*10});S.settings.lastPopup=today();save()}""")
    if pin: pg.evaluate("async()=>{await SEC.setPin('739104',S);save()}")
    pg.wait_for_timeout(500)
    CUR['root'] = ROOT   # the new release is published
    pg.evaluate("navigator.serviceWorker.getRegistration().then(r=>r.update())"); pg.wait_for_timeout(3000)
    R[f'{label}: "Update now" offered'] = pg.is_visible('#upd')
    pg.click('#updgo'); pg.wait_for_timeout(3500)
    R[f'{label}: running v{NEW} after the update'] = pg.evaluate("VERSION") == NEW
    keys = pg.evaluate("caches.keys()"); CACHES[label] = (before, keys)
    R[f'{label}: all old caches deleted, v{NEW} caches in place'] = f'mygarage-v{NEW}' in keys and not [k for k in keys if not k.endswith('v' + NEW)]
    if pin:
        R[f'{label}: PIN profile opens on the PIN lock'] = pg.is_visible('#lpin')
        pg.fill('#lpin', '739104'); pg.click('#lgo'); pg.wait_for_timeout(2500)
    else:
        R[f'{label}: unprotected paper copy → required "Secure your papers" step'] = pg.is_visible('#secf')
        pg.fill('#secf [name=a]', '739104'); pg.fill('#secf [name=b]', '739104'); pg.click('#secgo'); pg.wait_for_timeout(3500)
    R[f'{label}: data kept and encrypted'] = pg.evaluate("async()=>S.fuel.length===40 && S.docs.length===1 && !!(await FILES.get('ins1')) && localStorage.getItem(SEC.storageKey()).startsWith('{\"enc\":1')")
    ctx.set_offline(True); pg.reload(); pg.wait_for_timeout(1500)
    R[f'{label}: offline after update, the NEW app shell opens'] = pg.is_visible('#lpin') and pg.evaluate("VERSION") == NEW
    pg.fill('#lpin', '739104'); pg.click('#lgo'); pg.wait_for_timeout(2500)
    R[f'{label}: offline unlock shows the records and the offline notice'] = pg.evaluate("S.fuel.length") == 40 and pg.is_visible('#net')
    ctx.close()
with sync_playwright() as p:
    run(p, 'v5.2', '7fe10e4', '5.2', False)
    run(p, 'v5.2.1', '7a34292', '5.2.1', True)
    run(p, 'v5.3', '7dab8d0', '5.3', True)
    run(p, 'v5.3.1', 'd90eef0', '5.3.1', True)
    run(p, 'v5.3.2', 'ccecb75', '5.3.2', True)
    run(p, 'v5.4.0', 'a2db611', '5.4.0', True)
    run(p, 'v5.4.1', 'b16cefc', '5.4.1', True)
    run(p, 'v5.5.0', 'a291c6c', '5.5.0', True)
    run(p, 'v5.5.7', '6c87ed4', '5.5.7', True)
    run(p, 'v5.6.0', 'e4b91f0', '5.6.0', True)
for k, v in R.items(): print(('PASS ' if v else 'FAIL ') + k)
for k, (a, b) in CACHES.items(): print(f'  {k} caches before:', a, '→ after:', b)
ok = all(R.values()) and not errs
print(f'PWA-UPGRADE: {sum(R.values())} of {len(R)} checks passed')
print('\n'.join(errs) if errs else ('NO ERRORS' if ok else 'FAILED'))
