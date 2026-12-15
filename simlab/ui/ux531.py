# SIMLAB v5.3.1 — final beta corrections 1–5, in headless Chromium on a 390 × 844 phone:
#  1 Vehicle Care Score (renamed)  2 safety needs a recorded inspection  3 no full points for papers missing a required expiry
#  4 prominent warnings for unresolved critical defects  5 suggested expiry dates must be confirmed
from playwright.sync_api import sync_playwright
from common import *
PORT = 8792; srv = serve(PORT); errs = []; R = {}; AX = []
axe = open(AXE).read(); TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
def run_axe(pg, name):
    pg.add_script_tag(content=axe)
    v = pg.evaluate("async t => { const r = await axe.run(document, { runOnly: { type: 'tag', values: t }, resultTypes: ['violations'] }); return r.violations.map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, html: v.nodes.slice(0, 2).map(n => n.html.slice(0, 140)) })) }", TAGS)
    AX.append((name, v))
def check(k, v): R[k] = bool(v)
SEED = """()=>{S.vehicles=[{id:'v1',name:'Corolla',plate:'KJA 412 BC',odo:90000,odoDate:today()}];S.docs=[];S.maint=[];S.checks=[];S.incidents=[];
  S.settings.firstVehicle=addDays(today(),-10);S.settings.lastPopup=today();S.settings.setupHidden=today();S.settings.lastFullBackup=today();save();render()}"""
def part(pg, k): return pg.evaluate(f"vHealthParts(V('v1')).parts.find(p=>p.k==='{k}').got")
N = [0]
def good_check(days, bad=None):
    N[0] += 1
    return f"""()=>{{const items={{}};for(const [k] of CHECK_ALL)items[k]={{s:'ok'}};{f"items['{bad[0]}']={{s:'{bad[1]}',n:'{bad[2]}'}};" if bad else ''}
      S.checks.push({{id:uid(),vehicleId:'v1',date:addDays(today(),-{days}),time:'{N[0]:02d}:00',items}});save();render()}}"""
with sync_playwright() as p:
    for theme in ['light', 'dark']:
        b = p.chromium.launch(); pg = b.new_context(viewport={'width': 390, 'height': 844}, bypass_csp=True, color_scheme=theme).new_page()
        pg.on('pageerror', lambda e: errs.append('PAGEERR ' + str(e))); pg.on('dialog', lambda d: d.accept())
        pg.goto(f'http://127.0.0.1:{PORT}/index.html'); pg.wait_for_timeout(500); pg.evaluate(SEED); pg.evaluate(f"S.settings.theme='{theme}';save();render()"); pg.wait_for_timeout(300)
        if theme == 'dark':   # only the defect banner needs checking in dark mode
            pg.evaluate(good_check(1, ('brakes', 'faulty', 'pulls to the left'))); pg.evaluate("go('home')"); pg.wait_for_timeout(300); run_axe(pg, 'critical defect banner (dark)'); b.close(); continue
        # ---- 1 rename ----
        t = pg.inner_text('#view')
        check('1 Home says "Care score", nowhere "Health score"', 'Care score' in t and 'Health score' not in t and 'health score' not in t)
        pg.evaluate("healthSheet(V('v1'))"); pg.wait_for_timeout(200)
        check('1 breakdown is titled "Vehicle Care Score"', 'Vehicle Care Score' in pg.inner_text('#scrim h2')); pg.evaluate("closeSheet()")
        pg.evaluate("go('vehicles','', 'v1')"); pg.wait_for_timeout(200)
        check('1 vehicle page shows "Vehicle Care Score"', 'Vehicle Care Score' in pg.inner_text('#view') and 'Health score' not in pg.inner_text('#view'))
        pg.evaluate("go('svc','intel')"); pg.wait_for_timeout(300)
        check('1 Vehicle intelligence uses the same Care Score (one score everywhere)', 'Vehicle Care Score' in pg.inner_text('#view') and pg.evaluate("healthScore(V('v1'))===vHealth(V('v1'))"))
        # ---- 2 safety ----
        check("2 no driver's check recorded → safety 0 of 20 (was 20)", part(pg, 'safety') == 0 and "No driver's check" in pg.evaluate("vHealthParts(V('v1')).parts[2].tip"))
        pg.evaluate(good_check(60)); check('2 only an old check (60 days) → safety 10 of 20', part(pg, 'safety') == 10)
        pg.evaluate(good_check(2)); check('2 recent check with no problems → safety 20 of 20', part(pg, 'safety') == 20)
        pg.evaluate(good_check(1, ('wipers', 'faulty', ''))); check('2 a minor problem → 15 of 20', part(pg, 'safety') == 15)
        # ---- 4 critical defects ----
        pg.evaluate(good_check(0, ('brakes', 'faulty', 'pulls to the left'))); pg.evaluate("go('home')"); pg.wait_for_timeout(300)
        check('4 critical defect (brakes) → safety 0 of 20', part(pg, 'safety') == 0)
        check('4 red "Do not drive until fixed" banner at the top of Home, announced to screen readers', pg.is_visible('.critb[role=alert]') and 'Brakes feel normal' in pg.inner_text('.critb') and pg.evaluate("document.querySelector('.critb').getBoundingClientRect().top < 200"))
        check('4 vehicle card says "Do not drive"', 'Do not drive' in pg.inner_text('.vhero'))
        check('4 first item in Needs attention, marked overdue', pg.evaluate("reminders().filter(r=>r.level==='overdue')[0].key.startsWith('crit:')") and 'Do not drive' in pg.inner_text('.alist'))
        check('4 the bell counts it', pg.inner_text('#belldot') != '' and not pg.evaluate("document.getElementById('belldot').hidden"))
        run_axe(pg, 'critical defect banner')
        pg.click('[data-cfix]'); pg.wait_for_timeout(300)
        check('4 "Book the repair" opens Robotik Fix with the defect written in', 'Brakes feel normal' in pg.input_value('#af [name=q]') and pg.evaluate("document.querySelector('#af [name=kind]').value") == 'Fault report')
        pg.evaluate("go('vehicles','','v1')"); pg.wait_for_timeout(200)
        check('4 the banner is also on the vehicle page', pg.is_visible('.critb'))
        pg.click('[data-cdone]'); pg.wait_for_timeout(300)
        check('4 "Mark as fixed" clears the warning and restores safety points', not pg.is_visible('.critb') and part(pg, 'safety') == 20 and not pg.evaluate("reminders().some(r=>r.key.startsWith('crit:'))"))
        pg.evaluate(good_check(0, ('tyres', 'missing', 'spare flat'))); pg.evaluate("go('home')"); pg.wait_for_timeout(200)
        check("4 a new driver's check that finds a defect brings the warning back", pg.is_visible('.critb'))
        pg.evaluate(good_check(0)); pg.evaluate("go('home')"); pg.wait_for_timeout(200)
        check("4 a later all-OK driver's check resolves it", not pg.is_visible('.critb'))
        # ---- 3 missing expiry ----
        pg.evaluate("S.docs.push({id:'d1',vehicleId:'v1',type:'Insurance (Comprehensive)',issueDate:addDays(today(),-10),expiry:''},{id:'d2',vehicleId:'v1',type:'Proof of ownership',issueDate:addDays(today(),-900),expiry:''});save()")
        check('3 insurance without an expiry date earns 3 of 10, proof of ownership (no expiry) earns 10', part(pg, 'papers') == 13)
        check('3 it does not count as valid in the paper count', pg.evaluate("papersState('v1').ok") == 1 and pg.evaluate("papersState('v1').noexp") == 1)
        pg.evaluate("go('wallet')"); pg.wait_for_timeout(200)
        check('3 Wallet shows "Add expiry" on that paper', 'Add expiry' in pg.inner_text('#view'))
        pg.evaluate("go('svc','compliance')"); pg.wait_for_timeout(300)
        check('3 Compliance centre says "Expiry date missing"', 'Expiry date missing' in pg.inner_text('#view'))
        check('3 a reminder asks for the expiry date', pg.evaluate("reminders().some(r=>r.key==='noexp:d1' && r.level==='soon')"))
        check('3 the setup checklist does not tick it off', pg.evaluate("!setupItems(V('v1')).find(x=>x.k==='p:Insurance').done"))
        # ---- 5 suggested expiry must be confirmed ----
        pg.evaluate("closeSheet();openForm('doc',null,{vehicleId:'v1',type:'Vehicle licence'})"); pg.wait_for_timeout(300)
        pg.fill('#ff .dfield:has([name=issueDate]) .dtext', '01/12/2026'); pg.keyboard.press('Tab'); pg.wait_for_timeout(200)
        check('5 suggested expiry filled and clearly marked as a suggestion, with a confirm button', pg.input_value('#ff [name=expiry]') == '2027-11-30' and 'Suggested' in pg.inner_text('#ff [data-fk=expiry] .fmsg') and pg.is_visible('#ff .fconfirm button'))
        run_axe(pg, 'suggested expiry awaiting confirmation')
        pg.click('#ff button.or'); pg.wait_for_timeout(300)
        check('5 saving without confirming is stopped', pg.evaluate("!S.docs.some(d=>d.type==='Vehicle licence')") and 'Confirm the suggested' in pg.inner_text('#ff [data-fk=expiry] .fmsg'))
        pg.click('#ff .fconfirm button'); pg.click('#ff button.or'); pg.wait_for_timeout(500)
        check('5 after "Yes, the paper says 30/11/2027" it saves', pg.evaluate("S.docs.some(d=>d.type==='Vehicle licence' && d.expiry==='2027-11-30')"))
        pg.evaluate("closeSheet();openForm('doc',null,{vehicleId:'v1',type:'Roadworthiness certificate'})"); pg.wait_for_timeout(300)
        pg.fill('#ff .dfield:has([name=issueDate]) .dtext', '01/12/2026'); pg.keyboard.press('Tab'); pg.wait_for_timeout(150)
        pg.fill('#ff .dfield:has([name=expiry]) .dtext', '31/05/2027'); pg.keyboard.press('Tab'); pg.click('#ff button.or'); pg.wait_for_timeout(500)
        check('5 typing the date from the paper replaces the suggestion; no extra confirmation needed', pg.evaluate("S.docs.some(d=>d.type.startsWith('Roadworthiness') && d.expiry==='2027-05-31')"))
        pg.evaluate("closeSheet();const d=S.docs.find(x=>x.type==='Vehicle licence');remAction({act:'renew',ref:d.id,vehicleId:'v1'})"); pg.wait_for_timeout(300)
        check('5 renewal forms that pre-fill a new expiry also ask for confirmation', pg.is_visible('#ff .fconfirm button'))
        pg.click('#ff button.or'); pg.wait_for_timeout(300)
        check('5 …and do not save until confirmed', pg.evaluate("S.docs.filter(d=>d.type==='Vehicle licence').length") == 1)
        b.close()
for k, v in R.items(): print(('PASS ' if v else 'FAIL ') + k)
for name, v in AX: print(('PASS ' if not v else 'FAIL ') + f'axe {name}' + ('' if not v else ' — ' + '; '.join(f"{x['id']} ({x['impact']}, {x['n']}): {x['html']}" for x in v)))
n = len(R) + len(AX); good = sum(R.values()) + sum(1 for _, v in AX if not v)
print(f'UX-5.3.1: {good} of {n} checks passed ({len(AX)} screens checked with axe-core)')
print('\n'.join(errs) if errs else ('NO ERRORS' if good == n else 'FAILED'))
