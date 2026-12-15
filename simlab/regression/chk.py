# SIMLAB v3.9 regression suite (kept unchanged for v4.0): chk
from playwright.sync_api import sync_playwright
import http.server, threading, functools
H=functools.partial(http.server.SimpleHTTPRequestHandler, directory=__import__('os').path.abspath(__import__('os').path.join(__import__('os').path.dirname(__file__), '..', '..'))); H.log_message=lambda *a:None
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8772),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2); pg=ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.on('dialog', lambda d: d.accept()); ctx.on('page', lambda np: np.close())
    pg.goto('http://127.0.0.1:8772/index.html'); pg.wait_for_timeout(300)
    pg.evaluate("()=>{const v={id:uid(),name:'My Camry',plate:'GWA 818 DZ',odo:120400,odoDate:today()};S.vehicles.push(v);S.drivers.push({id:uid(),name:'Musa',vehicleId:v.id});S.settings.lastPopup=today();save();go('svc','checks')}")
    pg.wait_for_timeout(600); pg.click('#ncheck'); pg.wait_for_timeout(300)
    pg.click('[data-k=jack][data-s=missing]'); pg.click('[data-k=firstaid][data-s=missing]'); pg.click('[data-k=tyres][data-s=faulty]')
    pg.fill('[data-note=tyres]','rear left low'); pg.fill('#cf .dfield:has([name=extExpiry]) .dtext','30/11/2026'); pg.keyboard.press('Tab')
    pg.screenshot(path='chk-form.png'); pg.click('#cf button.or'); pg.wait_for_timeout(500)
    pg.evaluate("closeSheet()"); pg.wait_for_timeout(900); pg.screenshot(path='chk-page.png', full_page=True)
    print(pg.evaluate("reminders().map(r=>r.title+'|'+r.level)"))
    pg.evaluate("go('svc','compliance')"); pg.wait_for_timeout(600); print(pg.inner_text('#sb')[:500])
    b.close()
srv.shutdown(); print('\n'.join(errs) or 'NO ERRORS')
