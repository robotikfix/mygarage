# SIMLAB: MyGarage search (v4.2) — services by everyday words, typos, records, quick actions, voice button, no JS errors
from playwright.sync_api import sync_playwright
import http.server, threading, functools, os
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT); H.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8781), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
errs, R = [], {}
SEED = """()=>localStorage.setItem('robotik-mygarage-v3', JSON.stringify({ver:3,profile:{name:'Abiodun'},vehicles:[{id:'v1',name:'Office Corolla',make:'Toyota',model:'Corolla',plate:'KJA 301 AB',odo:150000}],
 drivers:[{id:'d1',name:'Musa Ibrahim',phone:'08031112222',vehicleId:'v1'}],docs:[{id:'doc1',vehicleId:'v1',type:'Insurance (Comprehensive)',issuer:'AXA Mansard',ref:'POL-77',expiry:'2027-05-01'}],
 maint:[{id:'m1',vehicleId:'v1',date:'2026-12-01',title:'Brake pads replacement',kind:'Repair',cost:45000}],fuel:[],trips:[],expenses:[],settings:{lastPopup:'2099-01-01'}}))"""
def top(pg, q):
    pg.fill('#sq', q); pg.wait_for_timeout(150)
    return pg.eval_on_selector_all('.srow b', 'b=>b.slice(0,3).map(x=>x.textContent)')
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto('http://127.0.0.1:8781/manifest.webmanifest'); pg.evaluate(SEED); pg.goto('http://127.0.0.1:8781/index.html'); pg.wait_for_timeout(1200)
    pg.evaluate("closeSheet()")
    R['bar_on_home'] = pg.is_visible('#sbar') and pg.is_visible('#sbtn')
    pg.click('#sbar'); pg.wait_for_timeout(300)
    pg.screenshot(path='/tmp/search-empty.png')
    tests = {'vulcanizer': 'Tyre Connect', 'vulcaniser': 'Tyre Connect', 'accident': 'Accidents & Incidents', 'lastma': 'Accidents & Incidents', 'particulars': 'Insurance & Licences',
             'oil change': None, 'petrol': 'Fuel', 'breakdown': 'Roadside Assist', 'tokunbo': 'Parts Connect', 'insurence': None, 'kja 301': 'Office Corolla · KJA 301 AB',
             'brake pads': 'Brake pads replacement', 'musa': 'Musa Ibrahim', 'axa': 'Insurance (Comprehensive) · AXA Mansard', 'jack': "Driver Checks", 'mechanic near me': 'Garage Finder', 'paystack': 'Cloud, Bookings & Delivery'}
    for q, want in tests.items():
        got = top(pg, q); R[q] = got[:2]
        if want and want not in got[:2]: errs.append(f'search "{q}": expected {want} in top 2, got {got}')
        if not got: errs.append(f'search "{q}": no results')
        if 'Log fuel' in got and q not in ('petrol',): errs.append(f'search "{q}": unrelated "Log fuel" shown')
    top(pg, 'vulcanizer'); pg.screenshot(path='/tmp/search-results.png')
    pg.fill('#sq', 'vulcanizer'); pg.wait_for_timeout(150); pg.click('.srow'); pg.wait_for_timeout(400)
    R['opens_service'] = pg.evaluate("[nav.page, nav.sub]")
    pg.evaluate("go('home')"); pg.click('#sbtn'); pg.wait_for_timeout(200)
    R['recent_remembered'] = pg.inner_text('#sres')[:60].replace('\n', ' ')
    pg.fill('#sq', 'log fuel'); pg.wait_for_timeout(150); pg.keyboard.press('Enter'); pg.wait_for_timeout(400)
    R['enter_runs_action'] = pg.is_visible('#ff')
    pg.evaluate("closeSheet();go('more')"); pg.wait_for_timeout(200); R['bar_on_all_services'] = pg.is_visible('#sbar')
    pg.evaluate("closeSheet();go('home')"); pg.click('#sbtn'); pg.fill('#sq', 'xyzzy'); pg.wait_for_timeout(150); R['nothing_found_offers_whatsapp'] = pg.is_visible('#sask')
    b.close()
srv.shutdown()
for k, v in R.items(): print(k, '=>', v)
print('\n'.join(errs) or 'NO ERRORS')
