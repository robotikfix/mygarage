# SIMLAB v5.1: Colour / Calm looks — random 50/50 assignment, body class, Settings switch, both looks render every main screen without errors
import http.server, threading, functools, os
from playwright.sync_api import sync_playwright
H=functools.partial(http.server.SimpleHTTPRequestHandler, directory=os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))); H.log_message=lambda *a:None
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8771),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
errs=[]; R={}
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':390,'height':844})
    pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e)))
    pg.on('console', lambda m: errs.append('CONSOLE '+m.text) if m.type=='error' else None)
    pg.goto('http://127.0.0.1:8771/index.html'); pg.wait_for_timeout(500)
    pg.evaluate("()=>{S.vehicles.push({id:uid(),name:'Test Car',plate:'ABC 123 XY',odo:1000,odoDate:today()});S.settings.lastPopup=today();S.settings.wlOff=true;delete S.settings.look;save();render()}")
    R['assigned'] = pg.evaluate("[S.settings.look, document.body.classList.contains('colour')]")
    R['assign_ok'] = R['assigned'][0] in ('colour','calm') and R['assigned'][1] == (R['assigned'][0]=='colour')
    picks = pg.evaluate("()=>{let c=0;for(let i=0;i<2000;i++){delete S.settings.look;render();if(S.settings.look==='colour')c++;}return c}")
    R['split_about_half'] = 850 < picks < 1150; R['colour_picks_of_2000'] = picks
    for look in ('colour','calm'):
        pg.evaluate(f"S.settings.look='{look}';save();render()")
        for js in ["go('home')","go('more')","go('more','g-papers')","go('vehicles','',S.vehicles[0].id)","go('account')","go('records','fuel')","go('more','settings')"]:
            pg.evaluate(js); pg.wait_for_timeout(80)
        R[look+'_class'] = pg.evaluate("document.body.classList.contains('colour')") == (look=='colour')
    pg.evaluate("go('more','settings')"); pg.wait_for_timeout(100)
    pg.select_option('select[name=look]','colour'); pg.click('#sf button.or'); pg.wait_for_timeout(150)
    R['settings_switch'] = pg.evaluate("[S.settings.look, document.body.classList.contains('colour')]") == ['colour', True]
    R['persists_reload'] = (pg.reload(), pg.wait_for_timeout(500), pg.evaluate("S.settings.look"))[2] == 'colour'
for k,v in R.items(): print(k, v)
ok = all(v for k,v in R.items() if k not in ('assigned','colour_picks_of_2000'))
print('\n'.join(errs) if errs else ('NO ERRORS' if ok else 'FAILED'))
