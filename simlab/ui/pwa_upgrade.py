# SIMLAB v5.2.1 — installed-app upgrade v5.2 → v5.2.1 on the same phone, with the service worker running (as an installed PWA):
# the phone has v5.2 cached; the new release is published; the app must offer "Update now", switch to v5.2.1, delete every
# old v5.2 cache, keep working offline on the NEW files, and keep the user's data (securing unprotected papers with a PIN).
import os, sys, tempfile, subprocess, threading, http.server
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); PORT = 8788; CUR = {'root': ''}
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=CUR['root'], **k)
    def log_message(s, *a): pass
    def end_headers(s): s.send_header('Cache-Control', 'no-cache'); super().end_headers()
threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1', PORT), H).serve_forever, daemon=True).start()
old = os.path.join(tempfile.gettempdir(), 'mg-pwa-v52')
if not os.path.isdir(old):
    os.makedirs(old); subprocess.run(f'git -C "{ROOT}" archive 7fe10e4 | tar -x -C "{old}"', shell=True, check=True)
    open(os.path.join(old, 'config.js'), 'w').write(open(os.path.join(ROOT, 'config.js')).read())
R = {}; errs = []
with sync_playwright() as p:
    prof = tempfile.mkdtemp(); ctx = p.chromium.launch_persistent_context(prof, headless=True, viewport={'width': 390, 'height': 844}); pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
    CUR['root'] = old; pg.goto(f'http://127.0.0.1:{PORT}/index.html'); pg.wait_for_timeout(1500); pg.reload(); pg.wait_for_timeout(1500)
    R['v5.2 installed and controlled by its service worker'] = pg.evaluate("!!navigator.serviceWorker.controller && VERSION === '5.2'")
    R['v5.2 caches present'] = pg.evaluate("caches.keys()")
    pg.evaluate("""async()=>{S.vehicles.push({id:uid(),name:'Camry LND',plate:'LND 1',odo:1000,odoDate:today()});const c=document.createElement('canvas');c.width=40;c.height=30;
      const bl=await new Promise(r=>c.toBlob(r,'image/png'));await FILES.put('ins1',bl);S.docs.push({id:'d1',vehicleId:S.vehicles[0].id,type:'Insurance (Comprehensive)',expiry:addDays(today(),40),att:{id:'ins1',name:'ins.png',type:'image/png',size:bl.size}});
      for(let i=0;i<40;i++)S.fuel.push({id:'f'+i,vehicleId:S.vehicles[0].id,date:addDays(today(),-i),litres:30,cost:39000,odo:1000-i*10});S.settings.lastPopup=today();save()}""")
    pg.wait_for_timeout(500)
    CUR['root'] = ROOT   # the new release is published
    pg.evaluate("navigator.serviceWorker.getRegistration().then(r=>r.update())"); pg.wait_for_timeout(3000)
    R['"Update now" offered'] = pg.is_visible('#upd')
    pg.click('#updgo'); pg.wait_for_timeout(3500)
    R['running v5.2.1 after the update'] = pg.evaluate("VERSION") == '5.2.1'
    keys = pg.evaluate("caches.keys()"); R['caches after update'] = keys
    R['all v5.2 caches deleted, v5.2.1 caches in place'] = 'mygarage-v5.2.1' in keys and not [k for k in keys if k.endswith('v5.2')]
    R['unprotected paper copy → required "Secure your papers" step'] = pg.is_visible('#secf')
    pg.fill('#secf [name=a]', '739104'); pg.fill('#secf [name=b]', '739104'); pg.click('#secgo'); pg.wait_for_timeout(3500)
    R['data kept and now encrypted'] = pg.evaluate("async()=>S.fuel.length===40 && S.docs.length===1 && !!(await FILES.get('ins1')) && localStorage.getItem(SEC.storageKey()).startsWith('{\"enc\":1')")
    ctx.set_offline(True); pg.reload(); pg.wait_for_timeout(1500)
    R['offline after update: the NEW app shell opens'] = pg.is_visible('#lpin') and pg.evaluate("VERSION") == '5.2.1'
    pg.fill('#lpin', '739104'); pg.click('#lgo'); pg.wait_for_timeout(2500)
    R['offline unlock shows the records'] = pg.evaluate("S.fuel.length") == 40
    ctx.close()
show = {k: v for k, v in R.items() if not isinstance(v, list)}
for k, v in show.items(): print(('PASS ' if v else 'FAIL ') + k)
print('  caches before:', R['v5.2 caches present'], '→ after:', R['caches after update'])
ok = all(show.values()) and not errs
print(f'PWA-UPGRADE: {sum(show.values())} of {len(show)} checks passed')
print('\n'.join(errs) if errs else ('NO ERRORS' if ok else 'FAILED'))
