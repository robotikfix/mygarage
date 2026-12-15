# SIMLAB: dashboard warning lights (v4.4) — owner once a day, driver 3 a day (one per slot), auto-close 20 s, open-source icons, no repeats until all seen, English + Pidgin, guide page, search, turn off
from playwright.sync_api import sync_playwright
import http.server, threading, functools, os, json
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT); H.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8782), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
errs, R = [], {}
SEED = """()=>localStorage.setItem('robotik-mygarage-v3', JSON.stringify({ver:3,profile:{name:'Abiodun'},vehicles:[{id:'v1',name:'Office Corolla',plate:'KJA 301 AB',odo:150000}],fuel:[],trips:[],maint:[],expenses:[],settings:{lastPopup:'2099-01-01'}}))"""
def at(pg, hour):   # move the phone clock to a given hour today
    pg.evaluate(f"(()=>{{const R=Date;const t=new R();t.setHours({hour},5,0,0);const off=t-new R();window.Date=class extends R{{constructor(...a){{super(...(a.length?a:[R.now()+off]))}}static now(){{return R.now()+off}}}}}})()")
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto('http://127.0.0.1:8782/manifest.webmanifest'); pg.evaluate(SEED); pg.goto('http://127.0.0.1:8782/index.html'); pg.wait_for_timeout(1000)
    pg.evaluate("closeSheet()"); at(pg, 8); pg.evaluate("S.settings.wl=null"); pg.evaluate("MGW.maybeShow(true)"); pg.wait_for_timeout(300)
    txt = pg.inner_text('.sheet'); R['morning_popup'] = 'ENGLISH' in txt and 'PIDGIN' in txt and pg.query_selector('.sheet svg') is not None
    pg.screenshot(path='/tmp/wl-popup.png')
    pg.evaluate("closeSheet()"); pg.evaluate("MGW.maybeShow(true)"); pg.wait_for_timeout(200)
    R['not_twice_in_morning'] = pg.query_selector('#scrim') is None
    at(pg, 14); pg.evaluate("MGW.maybeShow(true)"); pg.wait_for_timeout(200); R['owner_only_once_a_day'] = pg.query_selector('#scrim') is None
    # driver phone: three a day
    pg.evaluate("S.me={driverId:'me',vehicleId:'v1'};S.owner={name:'Boss'};S.settings.wl=null"); at(pg, 8); pg.evaluate("MGW.maybeShow(true)"); pg.wait_for_timeout(200)
    R['driver_morning'] = pg.query_selector('#scrim') is not None; pg.evaluate("closeSheet()")
    at(pg, 14); pg.evaluate("MGW.maybeShow(true)"); pg.wait_for_timeout(200); R['driver_afternoon'] = pg.query_selector('#scrim') is not None; pg.evaluate("closeSheet()")
    at(pg, 19); pg.evaluate("MGW.maybeShow(true)"); pg.wait_for_timeout(200); R['driver_evening'] = pg.query_selector('#scrim') is not None; pg.evaluate("closeSheet()")
    at(pg, 20); pg.evaluate("MGW.maybeShow(true)"); pg.wait_for_timeout(200); R['driver_only_3_a_day'] = pg.query_selector('#scrim') is None
    at(pg, 2); pg.evaluate("MGW.maybeShow(true)"); pg.wait_for_timeout(200); R['quiet_at_night'] = pg.query_selector('#scrim') is None
    # auto close (20 s in the app; shortened here so the test is quick) — manual opens stay until closed
    pg.evaluate("MGW._setAutoClose(1500);S.settings.wl=null"); at(pg, 9); pg.evaluate("MGW.maybeShow(true)"); pg.wait_for_timeout(300)
    R['countdown_shown'] = 'Closes by itself in 20 seconds' in pg.inner_text('.sheet')
    pg.wait_for_timeout(1700); R['auto_closes'] = pg.query_selector('#scrim') is None
    pg.evaluate("MGW.show('oil', false)"); pg.wait_for_timeout(1800); R['manual_open_stays'] = pg.query_selector('#scrim') is not None; pg.evaluate("closeSheet()")
    pg.evaluate("MGW._setAutoClose(20000);S.me=null;S.owner=null")
    n = pg.evaluate("MGW.list.length")
    seen = pg.evaluate(f"(()=>{{S.settings.wl={{day:'',shown:[],seen:[]}};const ids=[];for(let i=0;i<{n};i++){{MGW.show(null,false);ids.push(S.settings.wl.seen.slice(-1)[0])}}closeSheet();return ids}})()")
    R['no_repeat_until_all_seen'] = len(set(seen)) == n
    R['signs'] = n; R['all_have_pidgin'] = pg.evaluate("MGW.list.every(x=>x[6].length>30)")
    pg.evaluate("go('svc','warnlights')"); pg.wait_for_timeout(300)
    R['guide_cells'] = len(pg.query_selector_all('[data-wl]'))
    R['mdi_icons_used'] = pg.eval_on_selector_all('.wlico svg[viewBox="0 0 24 24"]', 'e=>e.length')
    R['licence_credit_shown'] = 'Material Design Icons' in pg.inner_text('#view'); pg.screenshot(path='/tmp/wl-guide.png', full_page=False)
    pg.click('[data-wl=oil]'); pg.wait_for_timeout(200); R['guide_opens_sign'] = 'Engine oil pressure' in pg.inner_text('.sheet'); pg.evaluate("closeSheet()")
    pg.evaluate("go('home')"); pg.click('#sbtn'); pg.fill('#sq', 'check engine'); pg.wait_for_timeout(150)
    R['search_finds_sign'] = pg.eval_on_selector_all('.srow b', 'b=>b.slice(0,2).map(x=>x.textContent)')
    pg.evaluate("closeSheet()"); pg.evaluate("go('svc','warnlights')"); pg.uncheck('#wlon'); at(pg, 9); pg.evaluate("S.settings.wl.day='x'"); pg.evaluate("MGW.maybeShow(true)"); pg.wait_for_timeout(200)
    R['turn_off_respected'] = pg.query_selector('#scrim') is None
    pg.evaluate("closeSheet();S.settings.wlOff=false;S.settings.wl.day='x';go('svc','fuel')"); at(pg, 10); pg.wait_for_timeout(200); pg.evaluate("MGW.maybeShow()"); pg.wait_for_timeout(200)
    R['never_interrupts_other_screens'] = pg.query_selector('#scrim') is None
    R['tile_present'] = pg.evaluate("!!TILE.warnlights && Object.keys(TILE).length")
    b.close()
srv.shutdown()
for k, v in R.items(): print(k, '=>', v)
bad = [k for k, v in R.items() if v is False]
if 'Check engine light' not in str(R['search_finds_sign']): bad.append('search_finds_sign')
print('\n'.join(errs + ['FAILED: ' + k for k in bad]) or 'NO ERRORS')
