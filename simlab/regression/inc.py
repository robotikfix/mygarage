# SIMLAB v3.9 regression suite (kept unchanged for v4.0): inc
from playwright.sync_api import sync_playwright
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _pin import pin, unlock
import http.server, threading, functools, urllib.parse, re
H=functools.partial(http.server.SimpleHTTPRequestHandler, directory=__import__('os').path.abspath(__import__('os').path.join(__import__('os').path.dirname(__file__), '..', '..'))); H.log_message=lambda *a:None
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8775),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
errs=[]
def mk(b):
    ctx=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2); pg=ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.on('dialog', lambda d: d.accept()); pg.add_init_script("window.open=(u)=>{window.__opened=(window.__opened||[]).concat([u]);return null}")
    return pg
with sync_playwright() as p:
    b=p.chromium.launch()
    own=mk(b); own.goto('http://127.0.0.1:8775/index.html'); own.wait_for_timeout(300)
    own.evaluate("()=>{const v={id:uid(),name:'Office Corolla',make:'Toyota',model:'Corolla',plate:'KJA 301 AB',odo:150000,odoDate:today()};S.vehicles.push(v);S.profile={name:'Abiodun',phone:'08032516258'};S.drivers.push({id:uid(),name:'Musa Ibrahim',phone:'08031112222',vehicleId:v.id});S.docs.push({id:uid(),vehicleId:v.id,type:'Insurance (Comprehensive)',issuer:'AXA Mansard',ref:'POL-7781',expiry:addMonths(today(),5)});S.settings.lastPopup=today();save();go('more','drivers')}")
    own.wait_for_timeout(400); own.click('[data-inv]'); pin(own); own.wait_for_timeout(300)
    link=re.search(r'(http\S+#join=\S+)',urllib.parse.unquote(own.evaluate("window.__opened.slice(-1)[0]").split('text=')[1])).group(1)
    drv=mk(b); drv.goto(link); drv.wait_for_timeout(700); drv.click('#jgo'); pin(drv, '730561'); drv.wait_for_timeout(500)
    drv.evaluate("go('svc','incidents')"); drv.wait_for_timeout(500); drv.screenshot(path='inc-page.png', full_page=True)
    drv.click('#inew'); drv.wait_for_timeout(300)
    drv.fill('#incf [name=location]','Lekki-Epe Expressway by Chevron roundabout'); drv.fill('#incf [name=desc]','Stopped at traffic light; a danfo bus hit the rear bumper.')
    drv.check('.iarea[value="Rear"]'); drv.click('#incf details summary'); drv.fill('#incf [name=oPlate]','LSR 552 XA'); drv.fill('#incf [name=oVehicle]','Danfo bus')
    drv.set_input_files('#ipics',[__import__('os').path.join(__import__('os').path.dirname(__file__),'fixtures','receipt.jpg'),__import__('os').path.join(__import__('os').path.dirname(__file__),'fixtures','rcpt.jpg')]); drv.wait_for_timeout(1500)
    drv.screenshot(path='inc-form.png'); drv.click('#incf button.red'); drv.wait_for_timeout(700)
    print('offer:', drv.inner_text('.sheet')[:60].replace('\n',' ')); drv.click('#os'); drv.wait_for_timeout(300)
    t=urllib.parse.unquote(drv.evaluate("window.__opened.slice(-1)[0]").split('text=')[1]); print(t.split('Tap')[0])
    drv.evaluate("closeSheet()"); drv.wait_for_timeout(800); drv.screenshot(path='inc-report.png', full_page=True)
    link2=re.search(r'(http\S+#imp=\S+)',t).group(1); print('imp link len', len(link2))
    own.goto(link2); own.wait_for_timeout(800); unlock(own); own.wait_for_timeout(600); own.click('#igo'); own.wait_for_timeout(400); own.evaluate('closeSheet()')
    print('owner incidents:', own.evaluate("S.incidents.map(i=>[i.type,i.status,i.fromDriver,i.picCount])"))
    print('owner rem:', own.evaluate("reminders().filter(r=>r.level!=='info').map(r=>r.title)"))
    own.evaluate("go('svc','incidents', S.incidents[0].id)"); own.wait_for_timeout(500); own.click('#iins'); own.wait_for_timeout(300)
    own.screenshot(path='inc-owner.png', full_page=True)
    b.close()
srv.shutdown(); print('\n'.join(errs) or 'NO ERRORS')
