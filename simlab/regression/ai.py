# SIMLAB: Robotik AI (v5.4) — built-in answers offline, warning-light lookup, local AI (mock Ollama) with consent,
# photo check on the vision model, manuals library with page citations, accident-claim draft, nothing removed
from playwright.sync_api import sync_playwright
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); from _pin import pin
import http.server, threading, functools, os, json, re, tempfile
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT); H.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8783), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
errs, R, calls = [], {}, []
SEED = """()=>localStorage.setItem('robotik-mygarage-v3', JSON.stringify({ver:3,profile:{name:'Abiodun',phone:'08030000001'},
  vehicles:[{id:'v1',name:'Office Corolla',make:'Toyota',model:'Corolla',year:2015,plate:'KJA 301 AB',odo:150000,odoDate:'2026-12-10'}],
  docs:[{id:'d1',vehicleId:'v1',type:'Insurance (Comprehensive)',issuer:'AXA Mansard',ref:'POL-77',issueDate:'2025-12-01',expiry:'2026-11-30'}],
  fuel:[{id:'f1',vehicleId:'v1',date:'2026-12-02',litres:40,cost:46000,odo:149500,full:true},{id:'f2',vehicleId:'v1',date:'2026-12-09',litres:35,cost:40250,odo:149920,full:true}],
  maint:[{id:'m1',vehicleId:'v1',date:'2026-10-01',kind:'Service (oil & filters)',title:'Oil service',cost:45000,odo:145000}],trips:[],expenses:[],
  incidents:[{id:'i1',vehicleId:'v1',type:'Collision',date:'2026-12-12',time:'08:30',location:'Lekki toll gate',desc:'A bus hit the rear bumper in traffic.',areas:['Rear bumper'],drivable:'Yes',police:'Not reported',other:{name:'Bus driver',plate:'LND 555 XY'},witness:{},pics:[],status:'Reported'}],
  settings:{lastPopup:'2099-01-01',wlOff:true}}))"""
def vec(t):
    v = [0] * 32
    for w in re.findall('[a-z]+', t.lower()):
        h = 0
        for c in w: h = (h * 31 + ord(c)) % 32
        v[h] += 1
    return v
def ollama(route):
    u = route.request.url; body = json.loads(route.request.post_data or '{}'); calls.append(u.split('11434')[1] + ' ' + body.get('model', ''))
    ok = lambda o: route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(o))
    if u.endswith('/api/tags'): return ok({'models': [{'name': 'phi4-mini:latest'}, {'name': 'qwen2.5vl:7b'}, {'name': 'nomic-embed-text:latest'}]})
    if u.endswith('/api/embed'): return ok({'embeddings': [vec(x) for x in body['input']]})
    last = body['messages'][-1]
    if last.get('images'): return ok({'message': {'content': 'PHOTO-OK: amber check engine light'}})
    c = last['content']
    return ok({'message': {'content': 'MOCK ' + ('records-seen ' if 'KJA 301 AB' in c else '') + ('cites [1] ' if 'Manual passages' in c else '') + ('DRAFT letter' if c.startswith('DRAFT') else '')}})
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 390, 'height': 844}); ctx.route('http://localhost:11434/**', ollama); pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://127.0.0.1:8783/manifest.webmanifest'); pg.evaluate(SEED); pg.goto('http://127.0.0.1:8783/index.html'); pg.wait_for_timeout(1200)
    pg.evaluate("closeSheet()")
    R['tile_added_nothing_removed'] = pg.evaluate("!!TILE.ai && !!TILE.warnlights && Object.keys(TILE).length === 32 && HOME_TILES.includes('ai')")
    pg.evaluate("go('svc','ai')"); pg.wait_for_timeout(400)
    pg.click('[data-ait=papers]'); R['builtin_papers'] = 'Insurance (Comprehensive) — expires' in pg.inner_text('#aiout') and 'overdue' in pg.inner_text('#aiout')
    pg.fill('#aiq', 'The oil light came on, what do I do?'); pg.click('#aigo'); pg.wait_for_timeout(300)
    R['builtin_warning_light'] = 'Engine oil pressure' in pg.inner_text('#aiout') and 'Pidgin' in pg.inner_text('#aiout')
    pg.fill('#aiq', 'how is my fuel consumption'); pg.click('#aigo'); pg.wait_for_timeout(300); R['builtin_fuel'] = '12.0 km per litre' in pg.inner_text('#aiout')
    R['no_ai_calls_in_builtin_mode'] = not any('/api/chat' in c for c in calls)
    # manuals
    f = os.path.join(tempfile.gettempdir(), 'corolla-manual.txt'); open(f, 'w').write('[page 210] Tyre pressure front 2.3 bar, rear 2.3 bar. [page 211] Spare tyre: temporary, max 80 km/h.')
    pg.set_input_files('#aimf', f); pin(pg); pg.wait_for_timeout(1500)
    pg.wait_for_timeout(800); R['manual_added'] = pg.evaluate("(S.aiLib||[]).some(x=>x.name==='corolla-manual.txt')") and 'corolla-manual.txt' in pg.inner_text('#aiml') and pg.is_checked('#ailib')
    pg.fill('#aiq', 'tyre pressure front'); pg.click('#aigo'); pg.wait_for_timeout(400); R['builtin_manual_page'] = 'page 210' in pg.inner_text('#aiout')
    # local AI: consent first
    pg.select_option('#aimode', 'ollama'); pg.fill('#aiq', 'anything due?'); pg.click('#aigo'); pg.wait_for_timeout(500)
    R['consent_required'] = 'Tick the box' in pg.inner_text('#aist') and not any('/api/chat' in c for c in calls)
    pg.check('#aicons'); pg.fill('#aiq', 'what is the tyre pressure and what is due?'); pg.click('#aigo'); pg.wait_for_timeout(1500)
    out = pg.inner_text('#aiout'); R['local_ai_records_and_manual'] = 'records-seen' in out and 'cites [1]' in out and 'corolla-manual.txt, page 210' in out and 'phi4-mini' in pg.inner_text('#aist')
    png = os.path.join(tempfile.gettempdir(), 'dash.png'); pg.screenshot(path=png, clip={'x': 0, 'y': 0, 'width': 120, 'height': 80})
    pg.set_input_files('#aiph', png); pg.wait_for_timeout(500); pg.click('#aigo'); pg.wait_for_timeout(1200)
    R['photo_on_vision_model'] = 'PHOTO-OK' in pg.inner_text('#aiout') and any('/api/chat qwen2.5vl:7b' in c for c in calls)
    pg.click('#ainoph'); pg.click('#aiclaim'); pg.wait_for_timeout(1200)
    R['claim_draft_ai'] = 'DRAFT letter' in pg.inner_text('#aiout')
    pg.select_option('#aimode', 'rules'); pg.click('#aiclaim'); pg.wait_for_timeout(300)
    t = pg.inner_text('#aiout'); R['claim_draft_builtin'] = t.startswith('DRAFT') and 'AXA Mansard' in t and 'POL-77' in t and 'Lekki toll gate' in t and 'LND 555 XY' in t
    R['records_unchanged'] = pg.evaluate("S.incidents.length===1 && S.incidents[0].status==='Reported' && S.vehicles.length===1")
    pg.screenshot(path='/tmp/mg-ai.png', full_page=True)
    b.close()
srv.shutdown()
for k, v in R.items(): print(k, '=>', v)
bad = [k for k, v in R.items() if v is False]
print('\n'.join(errs + ['FAILED: ' + k for k in bad]) or 'NO ERRORS')
