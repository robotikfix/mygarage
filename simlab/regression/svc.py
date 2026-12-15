# SIMLAB v3.9 regression suite (kept unchanged for v4.0): svc
import sys
from playwright.sync_api import sync_playwright
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _pin import pin, unlock
import http.server, threading, functools
H=functools.partial(http.server.SimpleHTTPRequestHandler, directory=__import__('os').path.abspath(__import__('os').path.join(__import__('os').path.dirname(__file__), '..', '..'))); H.log_message=lambda *a:None
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8768),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':390,'height':844},device_scale_factor=2)
    pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e)))
    pg.on('console', lambda m: errs.append('CONSOLE '+m.text) if m.type=='error' else None)
    pg.on('dialog', lambda d: d.accept())
    pg.goto('http://127.0.0.1:8768/index.html'); pg.wait_for_timeout(400)
    pg.evaluate("""()=>{const v={id:uid(),name:'My Camry',make:'Toyota',model:'Camry',year:2016,plate:'GWA 818 DZ',odo:120400,odoDate:today(),serviceKm:5000,serviceMonths:6,tyreSize:'215/60R16',colour:'Silver'};S.vehicles.push(v);S.profile.name='Abiodun';
     const d={id:uid(),name:'Musa Ibrahim',phone:'08031112222',licenceExpiry:addDays(today(),-3),vehicleId:v.id};S.drivers.push(d);
     S.docs.push({id:uid(),vehicleId:v.id,type:'Insurance (Comprehensive)',issuer:'AXA Mansard',expiry:addDays(today(),20)});
     S.docs.push({id:uid(),vehicleId:v.id,type:'Vehicle licence',expiry:addMonths(today(),6)});
     S.maint.push({id:uid(),vehicleId:v.id,date:addMonths(today(),-3),kind:'Service (oil & filters)',title:'Oil & filter service',odo:117000,cost:60000,workshop:'Robotik Fix'});
     for(let i=0;i<8;i++)S.fuel.push({id:uid(),vehicleId:v.id,date:addDays(today(),-i*9),litres:45,cost:52000,odo:120400-i*(i<3?380:470),full:true});
     S.orders.push({id:uid(),vehicleId:v.id,kind:'Part',title:'Front brake pads',status:'Quoted',amount:38000,supplier:'Robotik Fix',date:today()});
     S.ddocs.push({id:uid(),driverId:d.id,type:'Guarantor form',ref:'G-12'});
     S.garages.push({id:uid(),name:'Mama Tunde Vulcanizer',phone:'0802',area:'Ikate',rating:'★★★★'});
     S.settings.lastPopup=today();save();}""")
    pg.evaluate("async()=>{await SEC.setPin('482915',S);location.reload()}"); pg.wait_for_timeout(1200); unlock(pg)
    pg.wait_for_timeout(900)
    pg.screenshot(path='/tmp/s-home.png', full_page=True)
    pg.evaluate("go('more')"); pg.wait_for_timeout(200); pg.screenshot(path='/tmp/s-all.png', full_page=True)
    for k in ['roadside','parts','tyres','orders','hub','wallet','ddocs','glovebox','compliance','scan','intel','passport','women','finder']:
        pg.evaluate(f"go('svc','{k}')"); pg.wait_for_timeout(250); pg.screenshot(path=f'/tmp/s-{k}.png', full_page=True)
    for k in ['drivers','reminders','reports','info','settings']:
        pg.evaluate(f"go('more','{k}')"); pg.wait_for_timeout(120)
    # interactions
    pg.evaluate("go('svc','tyres')"); pg.fill('#dot','2319'); pg.click('#dotb'); pg.wait_for_timeout(100)
    pg.evaluate("go('svc','orders')"); pg.click('[data-oid]'); pg.wait_for_timeout(150); pg.click('#onext'); pg.wait_for_timeout(150)
    pg.evaluate("closeSheet();go('svc','compliance')"); pg.click('[data-cf]'); pg.wait_for_timeout(150); pg.evaluate("closeSheet()")
    pg.evaluate("go('svc','hub')"); pg.click('[data-hub]'); pg.wait_for_timeout(150); pg.evaluate("closeSheet()")
    pg.evaluate("go('svc','wallet')"); pg.click('[data-wt]'); pg.wait_for_timeout(150); pg.evaluate("closeSheet()")
    pg.evaluate("openForm('glove')"); pg.fill('#ff [name=title]','Owner manual'); pg.click('#ff button.or'); pg.wait_for_timeout(150)
    pg.evaluate("openForm('ddoc')"); pg.click('#ff button.or'); pg.wait_for_timeout(150)
    pg.evaluate("go('more','g-emergency')"); pg.wait_for_timeout(150); pg.click('.tile[data-tile=roadside]'); pg.wait_for_timeout(150)
    print('page now', pg.evaluate("nav.page+'/'+nav.sub"), 'orders', pg.evaluate("S.orders.map(o=>o.status)"), 'glove', pg.evaluate("S.glovebox.length"), 'ddocs',pg.evaluate("S.ddocs.length"))
    b.close()
srv.shutdown()
print('\n'.join(errs) or 'NO ERRORS')
