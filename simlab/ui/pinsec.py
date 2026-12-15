# SIMLAB v5.2.1 — new client security controls, tested in a real browser:
#  2 PIN required before paper copies are kept   3 interrupted encryption resumes without loss   4 no refresh token or key in
#  unprotected storage   5 automatic lock + failed-PIN back-off   7/8 feedback: screenshot kept encrypted until sent, explicit consent
import os, sys, json
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from common import serve, SEED
srv = serve(8787); R = {}; errs = []
def newpage(b):
    pg = b.new_context(viewport={'width': 390, 'height': 844}).new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.goto('http://127.0.0.1:8787/index.html'); pg.wait_for_timeout(600); pg.evaluate(SEED); pg.evaluate("render()"); pg.wait_for_timeout(200); return pg
PNG = os.path.join(os.path.dirname(__file__), '..', 'regression', 'fixtures', 'receipt.jpg')
with sync_playwright() as p:
    b = p.chromium.launch()
    # ---- 2 gate: a paper copy needs a PIN; refusing keeps nothing ----
    pg = newpage(b)
    pg.evaluate("openForm('doc', null, {vehicleId: S.vehicles[0].id})"); pg.wait_for_timeout(200)
    pg.set_input_files('#ff input[type=file]', PNG); pg.click('#ff button.or'); pg.wait_for_timeout(500)
    R['2_pin_asked_before_copy_is_kept'] = pg.is_visible('#ps')
    pg.evaluate("closeSheet()"); pg.wait_for_timeout(600)
    R['2_refusing_keeps_no_copy'] = pg.evaluate("async()=>(await FILES.keys()).length===0 && !S.docs.some(d=>d.att)")
    pg.evaluate("openForm('doc', null, {vehicleId: S.vehicles[0].id})"); pg.wait_for_timeout(200)
    pg.set_input_files('#ff input[type=file]', PNG); pg.click('#ff button.or'); pg.wait_for_timeout(500)
    pg.fill('#ps [name=a]', '583920'); pg.fill('#ps [name=b]', '583920'); pg.click('#ps button'); pg.wait_for_timeout(4000)
    R['2_copy_kept_encrypted_after_pin'] = pg.evaluate("""async()=>{const d=S.docs.find(x=>x.att); if(!d) return false; const raw=await new Promise(res=>{const q=indexedDB.open(SEC.filesDb(),1);q.onsuccess=()=>{const g=q.result.transaction('files').objectStore('files').get(d.att.id);g.onsuccess=()=>res(g.result)}});
      return !!(raw && raw.enc && raw.kid) && localStorage.getItem(SEC.storageKey()).startsWith('{"enc":1') && !!(await FILES.get(d.att.id))}""")
    R['2_pin_cannot_be_removed_while_papers_are_kept'] = (pg.evaluate("go('more','settings')"), pg.wait_for_timeout(300), pg.click('#sunpin'), pg.wait_for_timeout(300), pg.evaluate("!!SEC.active().lock"))[-1]
    # ---- 4 refresh tokens / keys never in unprotected storage ----
    pg.evaluate("setSession({access_token:'AT-123', refresh_token:'RT-SECRET-PIN', expires_in:3600, user:{id:'u1', email:'a@b.c'}})"); pg.wait_for_timeout(400)
    R['4_with_pin_refresh_token_only_inside_encrypted_profile'] = pg.evaluate("!JSON.stringify(localStorage).includes('RT-SECRET-PIN') && !JSON.stringify(sessionStorage).includes('RT-SECRET-PIN') && S.cloud.session.refresh==='RT-SECRET-PIN'")
    q = newpage(b)
    q.evaluate("setSession({access_token:'AT-9', refresh_token:'RT-SECRET-NOPIN', expires_in:3600, user:{id:'u2', email:'x@y.z'}})"); q.wait_for_timeout(400)
    R['4_without_pin_refresh_token_never_written'] = q.evaluate("!JSON.stringify(localStorage).includes('RT-SECRET-NOPIN') && !JSON.stringify(sessionStorage).includes('RT-SECRET-NOPIN')")
    q.evaluate("S.cloud = Object.assign(S.cloud||{}, {backupKey:'BK-LEGACY-KEY'}); save()"); q.reload(); q.wait_for_timeout(800)
    R['3_legacy_key_without_pin_forces_secure_step'] = q.is_visible('#secf')
    # ---- 3 interrupted encryption: the phone dies half-way → finish with the new PIN, nothing lost ----
    q.evaluate("""async()=>{const ids=[];for(let i=0;i<6;i++){const c=document.createElement('canvas');c.width=40;c.height=30;const bl=await new Promise(r=>c.toBlob(r,'image/png'));const id='att'+i;await SEC.FILESTORE.put(id,bl);ids.push(id)}
       S.docs.push(...ids.map((id,i)=>({id:'dz'+i,vehicleId:S.vehicles[0].id,type:'Vehicle licence',att:{id,name:id+'.png',type:'image/png',size:10}})));save();}""")
    q.evaluate("""async()=>{let n=0;const put=SEC.FILESTORE.put;const realTx=null;
       // simulate the phone dying after 3 files have been re-sealed
       const orig=IDBObjectStore.prototype.put; IDBObjectStore.prototype.put=function(v,k){ if(v&&v.enc&&v.kid){ if(++n>3) throw new Error('power cut'); } return orig.call(this,v,k); };
       try{ await SEC.setPin('604917', S); }catch(e){} IDBObjectStore.prototype.put=orig; }""")
    q.reload(); q.wait_for_timeout(900)
    R['3_interrupted_migration_detected'] = q.is_visible('#secf') and 'Finish securing' in q.inner_text('#view')
    q.fill('#secf [name=a]', '111222'); q.click('#secgo'); q.wait_for_timeout(2500)
    R['3_wrong_pin_cannot_finish'] = 'not the new PIN' in q.inner_text('#secm')
    q.fill('#secf [name=a]', '604917'); q.click('#secgo'); q.wait_for_timeout(4000)
    R['3_resumed_with_no_loss'] = q.evaluate("""async()=>{let ok=0;for(let i=0;i<6;i++){const b=await FILES.get('att'+i);if(b&&b.size>20)ok++}
       return ok===6 && S.docs.filter(d=>d.att).length===6 && S.cloud.backupKey==='BK-LEGACY-KEY' && !!SEC.active().lock && !SEC.active().lockNext && localStorage.getItem(SEC.storageKey()+':next')===null}""")
    # ---- 5 automatic lock and failed-PIN back-off ----
    q.evaluate("S.settings.autoLock=1; save(); lastUse=Date.now()-2*60000"); q.wait_for_timeout(16500)
    R['5_auto_lock_after_inactivity'] = q.is_visible('#lpin') and q.evaluate("SEC.st.key===null")
    for i in range(5): q.fill('#lpin', '000000'); q.click('#lgo'); q.wait_for_timeout(1700)
    q.fill('#lpin', '604917'); q.click('#lgo'); q.wait_for_timeout(1500)
    R['5_backoff_after_5_wrong_pins_even_the_right_pin_waits'] = q.is_visible('#lpin') and 'Wait' in q.inner_text('#lmsg')
    q.evaluate("localStorage.removeItem('mg3-wait:'+SEC.active().id)"); q.fill('#lpin', '604917'); q.click('#lgo'); q.wait_for_timeout(2500)
    R['5_unlocks_after_the_wait'] = q.evaluate("!SEC.st.locked && S.docs.filter(d=>d.att).length===6")
    # ---- 7/8 feedback ----
    pg.evaluate("go('account'); feedbackForm('bug')"); pg.wait_for_timeout(300)
    R['8_contact_consent_unticked_by_default'] = pg.evaluate("!document.querySelector('.sheet [name=contact]').checked")
    pg.fill('.sheet textarea[name=text]', 'Screenshot of the wallet badge'); pg.set_input_files('.sheet input[name=shot]', PNG); pg.click('#fbgo'); pg.wait_for_timeout(2500)
    R['8_no_contact_without_consent'] = pg.evaluate("const f=S.feedback.slice(-1)[0]; f.contact==='' && f.consent===false")
    R['7_screenshot_kept_encrypted_until_sent'] = pg.evaluate("""async()=>{const f=S.feedback.slice(-1)[0]; if(!(f.shot&&f.shot.pending)) return false;
       const raw=await new Promise(res=>{const q=indexedDB.open(SEC.filesDb(),1);q.onsuccess=()=>{const g=q.result.transaction('files').objectStore('files').get(f.shot.id);g.onsuccess=()=>res(g.result)}});
       return !!(raw&&raw.enc) && !!(await FILES.get(f.shot.id))}""")
    pg.reload(); pg.wait_for_timeout(800); pg.fill('#lpin', '583920'); pg.click('#lgo'); pg.wait_for_timeout(2500)
    R['7_screenshot_survives_restart'] = pg.evaluate("async()=>{const f=S.feedback.slice(-1)[0]; return !!(f.shot && await FILES.get(f.shot.id))}")
    b.close()
for k, v in R.items(): print(('PASS ' if v else 'FAIL ') + k)
ok = all(R.values()) and not [e for e in errs if 'power cut' not in e]
print(f'PIN-SECURITY: {sum(bool(v) for v in R.values())} of {len(R)} checks passed')
print('\n'.join(e for e in errs if 'power cut' not in e) if not ok else 'NO ERRORS')
