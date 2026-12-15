# SIMLAB v3.9 regression suite: sec (v5.2.1: a PIN is now required before papers, IDs or keys are kept — the suite sets one where the app asks)
from playwright.sync_api import sync_playwright
import http.server, threading, functools, urllib.parse, re, json
H=functools.partial(http.server.SimpleHTTPRequestHandler, directory=__import__('os').path.abspath(__import__('os').path.join(__import__('os').path.dirname(__file__), '..', '..'))); H.log_message=lambda *a:None
H.extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.wasm':'application/wasm','.js':'application/javascript'}
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8780),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8780/index.html'
errs=[]; R={}
def mk(b, name):
    ctx=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,accept_downloads=True); pg=ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(name+' PAGEERR '+str(e))); pg.on('console', lambda m: errs.append(name+' '+m.text) if m.type=='error' else None)
    pg.on('dialog', lambda d: d.accept()); pg.add_init_script("window.open=(u)=>{window.__opened=(window.__opened||[]).concat([u]);return null}")
    return ctx,pg
def pin(pg, code='482915'):   # answer the v5.2.1 "Protect this with a PIN" sheet when the app shows it
    if pg.query_selector('#ps'): pg.fill('#ps [name=a]', code); pg.fill('#ps [name=b]', code); pg.click('#ps button'); pg.wait_for_timeout(3000)
PINS={'own':'482915','drv':'730561'}
def unlock(pg, who):   # profiles with a PIN open on the lock screen after every page load
    if pg.query_selector('#lpin'): pg.fill('#lpin', PINS[who]); pg.click('#lgo'); pg.wait_for_timeout(2500)
def last_link(pg, kind):
    t=urllib.parse.unquote(pg.evaluate("window.__opened.slice(-1)[0]").split('text=')[1]); return re.search(r'(http\S+#'+kind+r'=\S+)',t).group(1), t
with sync_playwright() as p:
    b=p.chromium.launch()
    # ---------- 1 migration from v3.8 storage ----------
    octx,own=mk(b,'OWN'); own.goto('http://127.0.0.1:8780/robots.txt')
    own.evaluate("""async()=>{localStorage.setItem('robotik-mygarage-v3', JSON.stringify({ver:3,profile:{name:'Abiodun',phone:'08032516258'},vehicles:[{id:'v1',name:'Office Corolla',make:'Toyota',model:'Corolla',plate:'KJA 301 AB',odo:150000,odoDate:'2026-12-01'}],drivers:[{id:'d1',name:'Musa Ibrahim',phone:'08031112222',vehicleId:'v1'}],docs:[{id:'doc1',vehicleId:'v1',type:'Insurance (Comprehensive)',issuer:'AXA',expiry:'2027-05-01',att:{id:'f1',name:'ins.png',type:'image/png',size:70}}],fuel:[],trips:[],maint:[],expenses:[],settings:{lastPopup:'2099-01-01'}}));
      const c=document.createElement('canvas');c.width=60;c.height=40;c.getContext('2d').fillRect(0,0,30,20);const blob=await new Promise(r=>c.toBlob(r,'image/png'));
      await new Promise((res,rej)=>{const r=indexedDB.open('mygarage-v3-files',1);r.onupgradeneeded=()=>r.result.createObjectStore('files');r.onsuccess=()=>{const t=r.result.transaction('files','readwrite');t.objectStore('files').put(blob,'f1');t.oncomplete=()=>{r.result.close();res()}};});}""")
    own.goto(URL); own.wait_for_timeout(800)
    R['0_secure_screen_for_old_unprotected_papers']=own.is_visible('#secf')
    own.fill('#secf [name=a]','482915'); own.fill('#secf [name=b]','482915'); own.click('#secgo'); own.wait_for_timeout(3500)
    R['0_migrated_encrypted_no_loss']=own.evaluate("async()=>{const raw=localStorage.getItem(SEC.storageKey());return [raw.startsWith('{\"enc\":1'), !raw.includes('Corolla'), S.vehicles.length, S.docs.length, !!(await FILES.get('f1'))]}")
    R['1_migrated']=own.evaluate("async()=>[SEC.active().id, S.vehicles.length, !!(await FILES.get('f1')), localStorage.getItem('robotik-mygarage-v3')===null, (await indexedDB.databases()).map(d=>d.name)]")
    # ---------- 7 injection ----------
    R['7_injection']=own.evaluate("""()=>{const evil={vehicles:[{id:'v1',name:'Office Corolla',plate:'KJA 301 AB',odo:1},{id:'x" onmouseover="alert(1)',name:'Evil',plate:'EVIL'}],fuel:[{id:'f"><img src=x onerror=alert(1)>',vehicleId:'v1',date:'2026-12-01',litres:1,cost:1},{id:'ok1',vehicleId:'v1" x="',date:'2026-12-01',litres:2,cost:2}],drivers:S.drivers,docs:S.docs};
        const c=SEC.cleanData(evil);return [c.vehicles.map(v=>v.id), c.fuel.map(f=>[f.id,f.vehicleId])]}""")
    # ---------- 2 signed driver flow ----------
    own.evaluate("go('more','drivers')"); own.wait_for_timeout(300); own.click('[data-inv]'); own.wait_for_timeout(200)
    join,_=last_link(own,'join')
    dctx,drv=mk(b,'DRV'); drv.goto(join); drv.wait_for_timeout(800); drv.click('#jgo'); drv.wait_for_timeout(400); pin(drv, '730561'); drv.wait_for_timeout(400)
    R['2_driver_secret_ok']=drv.evaluate("!!(S.me && S.me.secret && S.me.secret.length>40)")
    drv.evaluate("openForm('fuel')"); drv.fill('#ff [name=litres]','40'); drv.fill('#ff [name=cost]','46000'); drv.fill('#ff [name=odo]','150300'); drv.click('#ff button.or'); drv.wait_for_timeout(600); drv.click('#os'); drv.wait_for_timeout(500)
    imp,txt=last_link(drv,'imp'); R['8_state_after_send']=drv.evaluate("[unsentCount(),awaitingCount()]")
    # tampered
    body,sig=imp.split('#imp=')[1].split('.'); fake=json.loads(urllib.parse.unquote('')) if False else None
    tam=imp[:-3]+('AAA' if not imp.endswith('AAA') else 'BBB')
    own.goto(tam); own.wait_for_timeout(900); unlock(own,'own'); own.wait_for_timeout(600); R['2_tampered']=own.inner_text('.sheet')[:70].replace('\n',' '); own.evaluate("closeSheet()")
    own.goto(imp); own.wait_for_timeout(900); unlock(own,'own'); own.wait_for_timeout(600); R['2_valid']=own.inner_text('.sheet')[:90].replace('\n',' '); own.click('#igo'); own.wait_for_timeout(500)
    R['2_imported_fuel']=own.evaluate("S.fuel.map(f=>[f.litres,f.fromDriver,f.vehicleId])")
    own.click('#rs'); own.wait_for_timeout(300); ack,_=last_link(own,'ack')
    own.goto(imp); own.wait_for_timeout(900); unlock(own,'own'); own.wait_for_timeout(600); R['2_replay']=own.inner_text('.sheet')[:40].replace('\n',' '); own.evaluate("closeSheet()")
    drv.goto(ack); drv.wait_for_timeout(900); unlock(drv,'drv'); drv.wait_for_timeout(600); R['8_after_receipt']=drv.evaluate("[unsentCount(),awaitingCount(),S.fuel[0].dstate]")
    # ---------- 3 wallet ----------
    own.evaluate("go('more','drivers')"); own.wait_for_timeout(400); own.click('[data-wal]'); own.wait_for_timeout(300)
    with own.expect_download() as dl: own.click('#wgo')
    wpath='/tmp/wallet.json'; dl.value.save_as(wpath)
    R['3_wallet_file_has_plaintext']= 'Corolla' in open(wpath).read() or 'AXA' in open(wpath).read()
    drv.evaluate("go('svc','wallet')"); drv.wait_for_timeout(500); drv.set_input_files('#wfile', wpath); drv.wait_for_timeout(1500)
    R['3_wallet_saved']=drv.evaluate("S.me.wallet"); drv.click('#wopen'); drv.wait_for_timeout(800); R['3_wallet_imgs']=drv.evaluate("document.querySelectorAll('.gallery img').length"); drv.evaluate("closeSheet()")
    # ---------- revoke ----------
    drv.evaluate("openForm('expense')"); drv.fill('#ff [name=amount]','2600'); drv.click('#ff button.or'); drv.wait_for_timeout(600); drv.click('#os'); drv.wait_for_timeout(400); imp2,_=last_link(drv,'imp')
    own.evaluate("go('more','drivers')"); own.wait_for_timeout(300); own.click('[data-rev]'); own.wait_for_timeout(300)
    own.goto(imp2); own.wait_for_timeout(900); unlock(own,'own'); own.wait_for_timeout(600); R['2_after_revoke']=own.inner_text('.sheet')[:80].replace('\n',' '); own.evaluate("closeSheet()")
    # expired invite
    own.evaluate("go('more','drivers')"); own.wait_for_timeout(300); own.click('[data-inv]'); own.wait_for_timeout(200); join2,_=last_link(own,'join')
    code=join2.split('#join=')[1]; pl=drv.evaluate("c=>{const p=SEC.b64d(c);p.exp=Date.now()-1000;return SEC.b64e(p)}", code)
    ectx,e2=mk(b,'EXP'); e2.goto(URL+'#join='+pl); e2.wait_for_timeout(900); R['2_expired_invite']=e2.inner_text('.sheet')[:60].replace('\n',' ')
    # ---------- 1 PIN encryption ----------
    own.evaluate("go('more','settings')"); own.wait_for_timeout(400); own.click('#spin'); own.wait_for_timeout(200)
    own.fill('#ps [name=a]','591846'); own.fill('#ps [name=b]','591846'); own.click('#ps button'); own.wait_for_timeout(3500); PINS['own']='591846'   # change PIN (crash-safe path)
    raw=own.evaluate("localStorage.getItem(SEC.storageKey())"); R['1_storage_encrypted']=raw.startswith('{"enc":1') and 'Corolla' not in raw
    R['1_idb_encrypted']=own.evaluate("""async()=>{const r=await new Promise(res=>{const q=indexedDB.open(SEC.filesDb(),1);q.onsuccess=()=>res(q.result)});return await new Promise(res=>{const g=r.transaction('files').objectStore('files').get('f1');g.onsuccess=()=>res(!!(g.result&&g.result.enc))})}""")
    own.reload(); own.wait_for_timeout(800); R['1_locked_view']=own.inner_text('#view')[:40].replace('\n',' ')
    own.fill('#lpin','111111'); own.click('#lgo'); own.wait_for_timeout(2500); R['1_wrong_pin']=own.inner_text('#lmsg')
    own.fill('#lpin','482915'); own.click('#lgo'); own.wait_for_timeout(2500); R['1_old_pin_refused_after_change']=own.inner_text('#lmsg')
    own.evaluate("localStorage.removeItem('mg3-wait:'+SEC.active().id)")
    own.fill('#lpin','591846'); own.click('#lgo'); own.wait_for_timeout(2500); R['1_unlocked']=own.evaluate("async()=>[S.vehicles.length, S.fuel.length, !!(await FILES.get('f1'))]")
    # ---------- 4 full backup + 5 erase + restore ----------
    own.evaluate("go('more','settings')"); own.wait_for_timeout(400); own.click('#sfull'); own.wait_for_timeout(200)
    own.fill('#pw [name=a]','correct horse battery'); own.fill('#pw [name=b]','correct horse battery')
    with own.expect_download() as dl2: own.click('#pw button')
    bpath='/tmp/full.mgbak'; dl2.value.save_as(bpath); bt=open(bpath).read(); R['4_backup_encrypted']=('Corolla' not in bt) and json.loads(bt)['fmt']=='mgfull1'
    own.evaluate("async()=>{await SEC.eraseEverything()}"); own.wait_for_timeout(500)
    R['5_after_erase']=own.evaluate("async()=>[Object.keys(localStorage).filter(k=>k.startsWith('robotik')).length,(await indexedDB.databases()).map(d=>d.name).filter(n=>n.startsWith('mygarage')), (await caches.keys()).length]")
    own.goto(URL); own.wait_for_timeout(800)
    with own.expect_file_chooser() as fc: own.evaluate("document.querySelector('input[type=file]')&&0"); own.evaluate("restoreBackup()")
    fc.value.set_files(bpath); own.wait_for_timeout(600); pin(own); own.wait_for_timeout(400); own.fill('#pw [name=a]','wrong password!!'); own.click('#pw button'); own.wait_for_timeout(3000)
    own.fill('#pw [name=a]','correct horse battery'); own.click('#pw button'); own.wait_for_timeout(3500)
    R['4_restored']=own.evaluate("async()=>[S.vehicles.length,S.fuel.length,!!(await FILES.get('f1'))]")
    # ---------- 6 renewal: owner can't mark paid ----------
    own.evaluate("go('svc','renew')"); own.wait_for_timeout(400); own.check('.rni[value=vlicence]'); own.click('#rsend'); own.wait_for_timeout(300); own.click('[data-rn]'); own.wait_for_timeout(300)
    R['6_detail']=[own.query_selector('#rnx') is None, 'Not confirmed yet' in own.inner_text('.sheet')]
    own.evaluate("closeSheet()")
    # ---------- OCR under CSP ----------
    own.evaluate("go('svc','scan')"); own.wait_for_timeout(300); own.set_input_files('#sf',__import__('os').path.join(__import__('os').path.dirname(__file__),'fixtures','receipt.jpg')); own.select_option('#st','fuel'); own.click('#sgo')
    own.wait_for_selector('#ff', timeout=120000); own.wait_for_timeout(300); R['ocr_under_csp']={k:own.eval_on_selector(f'#ff [name={k}]','e=>e.value') for k in ['litres','cost']}
    b.close()
srv.shutdown()
for k,v in R.items(): print(k,'=>',v)
print('\n'.join(e for e in errs if 'favicon' not in e and 'status of 404' not in e) or 'NO ERRORS')
