# SIMLAB v3.9 regression suite (kept unchanged for v4.0): link
from playwright.sync_api import sync_playwright
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _pin import pin, unlock
import http.server, threading, functools, urllib.parse, re
H=functools.partial(http.server.SimpleHTTPRequestHandler, directory=__import__('os').path.abspath(__import__('os').path.join(__import__('os').path.dirname(__file__), '..', '..'))); H.log_message=lambda *a:None
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8773),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
errs=[]; opened=[]
def mk(b):
    ctx=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2); pg=ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.on('dialog', lambda d: d.accept())
    pg.add_init_script("window.open=(u)=>{window.__opened=(window.__opened||[]).concat([u]);return null}")
    return pg
with sync_playwright() as p:
    b=p.chromium.launch()
    own=mk(b); own.goto('http://127.0.0.1:8773/index.html'); own.wait_for_timeout(300)
    own.evaluate("()=>{const v={id:uid(),name:'Office Corolla',make:'Toyota',model:'Corolla',plate:'KJA 301 AB',odo:150000,odoDate:today(),serviceKm:5000,serviceMonths:6};S.vehicles.push(v);S.profile={name:'Abiodun',phone:'08032516258'};S.drivers.push({id:uid(),name:'Musa Ibrahim',phone:'08031112222',vehicleId:v.id});S.docs.push({id:uid(),vehicleId:v.id,type:'Insurance (Third party)',expiry:addMonths(today(),5)});S.settings.lastPopup=today();save();go('home')}")
    own.wait_for_timeout(1200); own.screenshot(path='home-all.png', full_page=True)
    own.evaluate("go('more','drivers')"); own.wait_for_timeout(300); own.click('[data-inv]'); pin(own); own.wait_for_timeout(300)
    wa=own.evaluate("window.__opened.slice(-1)[0]"); txt=urllib.parse.unquote(wa.split('text=')[1]); print('INVITE TO', wa.split('?')[0]); 
    link=re.search(r'(http\S+#join=\S+)',txt).group(1); print('link len',len(link))
    drv=mk(b); drv.goto(link); drv.wait_for_timeout(800); drv.screenshot(path='join.png')
    drv.click('#jgo'); pin(drv, '730561'); drv.wait_for_timeout(500)
    drv.evaluate("openForm('fuel')"); drv.fill('#ff [name=litres]','40'); drv.fill('#ff [name=cost]','46000'); drv.fill('#ff [name=odo]','150300'); drv.click('#ff button.or'); drv.wait_for_timeout(700)
    print('offer sheet:', drv.inner_text('.sheet')[:80].replace('\n',' ')); drv.click('#ol'); drv.wait_for_timeout(200)
    drv.evaluate("checkForm()"); drv.wait_for_timeout(300); drv.click('[data-k=jack][data-s=missing]'); drv.click('#cf button.or'); drv.wait_for_timeout(700)
    drv.click('#os'); drv.wait_for_timeout(300)
    wa2=drv.evaluate("window.__opened.slice(-1)[0]"); txt2=urllib.parse.unquote(wa2.split('text=')[1]); print('SEND TO', wa2.split('?')[0]); print(txt2.split('Tap')[0])
    drv.evaluate("go('home')"); drv.wait_for_timeout(1200); drv.screenshot(path='driver-home.png')
    link2=re.search(r'(http\S+#imp=\S+)',txt2).group(1)
    own.goto(link2); own.wait_for_timeout(800); unlock(own); own.wait_for_timeout(600); own.screenshot(path='import.png'); own.click('#igo'); own.wait_for_timeout(400)
    print('owner fuel:', own.evaluate("S.fuel.length"), 'checks:', own.evaluate("S.checks.length"), 'odo:', own.evaluate("S.vehicles[0].odo"))
    print('owner rem:', own.evaluate("reminders().filter(r=>r.level!=='info').map(r=>r.title)"))
    b.close()
srv.shutdown(); print('\n'.join(errs) or 'NO ERRORS')
