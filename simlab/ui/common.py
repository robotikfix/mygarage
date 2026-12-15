# Shared helpers for the v5.2 UI suites: local server, seeded app, page error capture.
import http.server, threading, functools, os, json
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
AXE = os.path.join(ROOT, 'simlab', 'vendor', 'axe.min.js')
def serve(port):
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    H = functools.partial(Q, directory=ROOT)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', port), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); return srv
SEED = """()=>{const v={id:uid(),name:'Toyota Camry',make:'Toyota',model:'Camry',year:2018,plate:'LND 482 KJ',odo:84560,odoDate:today(),serviceKm:5000,serviceMonths:6};S.vehicles.push(v);
 const w={id:uid(),name:'Hilux',make:'Toyota',model:'Hilux',year:2020,plate:'KJA 301 AB',odo:60200,odoDate:today()};S.vehicles.push(w);S.profile.name='Abiodun';S.profile.phone='08032516258';
 const d={id:uid(),name:'Musa Ibrahim',phone:'08031112222',licenceExpiry:addMonths(today(),4),vehicleId:v.id};S.drivers.push(d);
 S.docs.push({id:uid(),vehicleId:v.id,type:'Insurance (Comprehensive)',issuer:'AXA',expiry:addDays(today(),12)});
 S.docs.push({id:uid(),vehicleId:v.id,type:'Vehicle licence',expiry:addMonths(today(),8)});
 S.docs.push({id:uid(),vehicleId:v.id,type:'Roadworthiness',expiry:addDays(today(),-4)});
 S.maint.push({id:uid(),vehicleId:v.id,date:addDays(today(),-13),kind:'Service (oil & filters)',title:'Oil & filter change',odo:84560,cost:38500,workshop:'Robotik Fix'});
 for(let i=0;i<5;i++)S.fuel.push({id:uid(),vehicleId:v.id,date:addDays(today(),-i*6),litres:32,cost:42240,odo:84560-i*310,full:true,station:'Ikate'});
 S.expenses.push({id:uid(),vehicleId:v.id,date:today(),category:'Parking',amount:2000});
 S.settings.lastPopup=today();S.settings.wlOff=true;S.settings.hideInstall=today();S.settings.look='calm';save();}"""
SCREENS = [('home', "go('home')"), ('vehicles', "go('vehicles')"), ('vehicle', "go('vehicles','',S.vehicles[0].id)"), ('wallet', "go('wallet')"),
           ('services', "go('more')"), ('group', "go('more','g-maintenance')"), ('more', "go('account')"), ('records', "go('records','fuel')"),
           ('reports', "go('more','reports')"), ('settings', "go('more','settings')"), ('drivers', "go('more','drivers')"), ('fix', "go('fix')"),
           ('svc-roadside', "go('svc','roadside')"), ('svc-wallet', "go('svc','wallet')"), ('svc-renew', "go('svc','renew')"), ('svc-checks', "go('svc','checks')"),
           ('notifications', "go('home');popupReminders(true)"), ('switcher', "go('home');vehicleSwitcher()"), ('feedback', "go('home');feedbackForm()"),
           ('form-vehicle', "go('vehicles');openForm('vehicle')"), ('form-fuel', "go('home');openForm('fuel')"), ('search', "go('home');document.getElementById('sbar').click()")]
def open_app(p, port, w=390, h=844, look='calm', theme='light', errs=None):
    b = p.chromium.launch(); pg = b.new_context(viewport={'width': w, 'height': h}, bypass_csp=True).new_page()   # bypass only so the test tool (axe) can be injected
    if errs is not None:
        pg.on('pageerror', lambda e: errs.append('PAGEERR ' + str(e)))
        pg.on('console', lambda m: errs.append('CONSOLE ' + m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.on('dialog', lambda d: d.accept())
    pg.goto(f'http://127.0.0.1:{port}/index.html'); pg.wait_for_timeout(500)
    pg.evaluate(SEED); pg.evaluate(f"S.settings.look='{look}';S.settings.theme='{theme}';save();render()"); pg.wait_for_timeout(300)
    return b, pg
def show(pg, js):
    pg.evaluate("()=>{try{closeSheet()}catch(e){}}"); pg.wait_for_timeout(60); pg.evaluate(js); pg.wait_for_timeout(250)
