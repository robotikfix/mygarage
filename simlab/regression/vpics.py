# SIMLAB: automatic vehicle pictures (v5.5) — drawn from year/make/model/colour when there is no photo, right body shape,
# colour names (incl. Nigerian "ash", "wine"), live preview in the vehicle form, own photo still wins, studio render only with a key
from playwright.sync_api import sync_playwright
import http.server, threading, functools, os
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT); H.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8785), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
errs, R = [], {}
SEED = """()=>localStorage.setItem('robotik-mygarage-v3', JSON.stringify({ver:3,profile:{name:'Abiodun'},
  vehicles:[{id:'v1',name:'Office Corolla',make:'Toyota',model:'Corolla',year:2015,colour:'Silver',plate:'KJA 301 AB',odo:150000},
            {id:'v2',name:'Hilux',make:'Toyota',model:'Hilux',year:2019,colour:'Wine',plate:'KJA 302 AB',odo:90000},
            {id:'v3',name:'Prado',make:'Toyota',model:'Land Cruiser Prado',year:2017,colour:'Ash',plate:'KJA 303 AB',odo:120000}],
  fuel:[],trips:[],maint:[],docs:[],expenses:[],settings:{lastPopup:'2099-01-01',wlOff:true}}))"""
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://127.0.0.1:8785/manifest.webmanifest'); pg.evaluate(SEED); pg.goto('http://127.0.0.1:8785/index.html'); pg.wait_for_timeout(1200)
    pg.evaluate("closeSheet()")
    fam = pg.evaluate("['Land Cruiser Prado','Range Rover Sport','CRV','Rav-4','C300','Santa Fe','Corolla','4Runner','X-Trail','E 350'].map(m=>{const f=MGPIC.family(m);return f.family+(f.range?'/'+f.range:'')}).join(',')")
    R['multi_word_models'] = fam == 'land-cruiser/land-cruiser-prado,range-rover-sport,cr-v,rav4,c-class,santa-fe,corolla,4runner,x-trail,e-class'
    if not R['multi_word_models']: print('FAM', fam)
    R['shape_with_hyphens'] = pg.evaluate("[{make:'Toyota',model:'Land-Cruiser'},{make:'Honda',model:'CRV'},{make:'Nissan',model:'X Trail'},{make:'Toyota',model:'Hi-Lux'}].map(MGPIC.styleOf).join(',')") == 'suv,suv,suv,pickup'
    R['shapes'] = pg.evaluate("S.vehicles.map(v=>MGPIC.styleOf(v)).join(',')") == 'saloon,pickup,suv'
    R['colours'] = pg.evaluate("['Silver','Wine','Ash','pearl white','#123456','unknown'].map(MGPIC.colourHex).join(',')") == '#c3c7cc,#6d1a2a,#7c8289,#f4f5f2,#123456,#9aa3ad'
    R['home_has_picture'] = pg.evaluate("[...document.querySelectorAll('.vpic.autopic img')].length") >= 1
    R['no_key_no_outside_requests'] = pg.evaluate("[...document.querySelectorAll('img.mgpic')].every(i=>i.src.startsWith('data:image/svg+xml'))")
    pg.evaluate("go('vehicles')"); pg.wait_for_timeout(300)
    R['list_pictures'] = pg.evaluate("[...document.querySelectorAll('.autopic img')].length") == 3
    pg.screenshot(path='/tmp/vpics-list.png')
    pg.evaluate("go('vehicles','', 'v2')"); pg.wait_for_timeout(300)
    R['vehicle_page_picture'] = pg.evaluate("!!document.querySelector('#view .autopic img')")
    pg.evaluate("openForm('vehicle')"); pg.wait_for_timeout(300)
    R['colour_visible_in_form'] = pg.is_visible('#ff [name=colour]')
    pg.fill('#ff [name=make]', 'Toyota'); pg.fill('#ff [name=model]', 'Sienna'); pg.fill('#ff [name=year]', '2012'); pg.fill('#ff [name=colour]', 'Blue'); pg.wait_for_timeout(600)
    src = pg.evaluate("decodeURIComponent(document.querySelector('#mgpicprev img').src)")
    R['live_preview_van_blue'] = 'van in Blue' in src and '#1f5fbf' in src
    pg.screenshot(path='/tmp/vpics-form.png')
    pg.evaluate("closeSheet()")
    # own photo still wins
    pg.evaluate("S.vehicles[0].photo={id:'ph1',name:'x.png',type:'image/png'};render()"); pg.wait_for_timeout(300)
    R['own_photo_first'] = pg.evaluate("[...document.querySelectorAll('[data-pv=v1]')].every(e=>!e.classList.contains('autopic') || e.dataset.photo)")
    # with a studio key: real render requested; when the studio has no picture, the drawing is shown instead
    ctx = b.new_context(viewport={'width': 390, 'height': 844}); seen = []
    ctx.route('**/config.js*', lambda r: r.fulfill(status=200, content_type='application/javascript', body="window.MG_CONFIG={email:'robotikfix@gmail.com',url:'',key:'',whatsappNumber:'2348032516258',allowSignup:false,vapidPublicKey:'',aiServer:'',imaginKey:'test-key'};"))
    ctx.route('https://cdn.imagin.studio/**', lambda r: (seen.append(r.request.url), r.fulfill(status=404, body='')))
    p2 = ctx.new_page(); p2.on('pageerror', lambda e: errs.append(str(e)))
    p2.goto('http://127.0.0.1:8785/manifest.webmanifest'); p2.evaluate(SEED); p2.goto('http://127.0.0.1:8785/index.html'); p2.wait_for_timeout(1500); p2.evaluate("closeSheet();go('vehicles')"); p2.wait_for_timeout(1200)
    R['studio_requested_with_details'] = any('customer=test-key' in u and 'make=toyota' in u and 'modelFamily=hilux' in u and 'modelYear=2019' in u and 'paintDescription=wine' in u for u in seen)
    R['studio_missing_falls_back_to_drawing'] = p2.evaluate("[...document.querySelectorAll('.autopic img')].every(i=>i.src.startsWith('data:image/svg+xml'))")
    b.close()
srv.shutdown()
for k, v in R.items(): print(k, '=>', v)
bad = [k for k, v in R.items() if v is False]
print('\n'.join(errs + ['FAILED: ' + k for k in bad]) or 'NO ERRORS')
