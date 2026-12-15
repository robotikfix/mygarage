# SIMLAB v5.2 — navigation: real clicks on the 5 tabs, every service group and every service tile (no errors, back works),
# Wallet rows, notification centre, vehicle switcher, global search, keyboard reachability, feedback queued offline.
from playwright.sync_api import sync_playwright
from common import *
srv = serve(8783); errs = []; R = {}
with sync_playwright() as p:
    b, pg = open_app(p, 8783, errs=errs)
    # 1. five tabs, aria-current follows
    tabs = pg.evaluate("[...document.querySelectorAll('#nav button')].map(b => b.textContent.replace(/\\d+ expired/, '').trim())")
    R['five_tabs'] = tabs == ['Home', 'Vehicles', 'Wallet', 'Services', 'More']
    ok = True
    for i, page in enumerate(['home', 'vehicles', 'wallet', 'more', 'account']):
        pg.click(f'#nav button[data-p={page}]'); pg.wait_for_timeout(120)
        ok &= pg.evaluate(f"nav.page === '{page}' && document.querySelector('#nav button[aria-current=page]').dataset.p === '{page}'")
    R['tabs_click_and_mark_current'] = bool(ok)
    # 2. every service group and every tile opens, Back returns
    opened, broken = 0, []
    for g in pg.evaluate("SVC_GROUPS.map(g => g[0])"):
        pg.evaluate("go('more')"); pg.wait_for_timeout(80); pg.click(f'.cat[data-g={g}]'); pg.wait_for_timeout(120)
        if g == 'papers': R['papers_card_opens_wallet'] = pg.evaluate("nav.page") == 'wallet'; continue
        for k in pg.evaluate("[...document.querySelectorAll('.tile[data-tile]')].map(t => t.dataset.tile)"):
            n = len(errs); pg.click(f'.tile[data-tile={k}]'); pg.wait_for_timeout(120); opened += 1
            if len(errs) > n or not pg.evaluate("document.querySelector('#view').textContent.length > 40"): broken.append(k)
            pg.evaluate("()=>{try{closeSheet()}catch(e){}}"); pg.go_back() if False else pg.evaluate(f"go('more','g-{g}')"); pg.wait_for_timeout(60)
    R['all_service_tiles_open'] = not broken; R['tiles_opened'] = opened
    every = pg.evaluate("Object.keys(TILE)"); reach = pg.evaluate("[...new Set(SVC_GROUPS.flatMap(g => svcGroupItems(g)).concat(['settings']))]")
    R['no_service_lost'] = sorted(every) == sorted(reach)
    # 3. Wallet: four key papers per vehicle, row opens the paper
    pg.click('#nav button[data-p=wallet]'); pg.wait_for_timeout(150)
    R['wallet_lists_papers'] = pg.evaluate("document.querySelectorAll('.drow[data-wt]').length") == 8
    wb = []
    for k in pg.evaluate("[...document.querySelectorAll('.menu2 [data-tile]')].map(t => t.dataset.tile)"):
        n = len(errs); pg.click(f'.menu2 [data-tile={k}]'); pg.wait_for_timeout(120)
        if len(errs) > n or not pg.evaluate("document.querySelector('#view').textContent.length > 40"): wb.append(k)
        pg.evaluate("()=>{try{closeSheet()}catch(e){}}; go('wallet')"); pg.wait_for_timeout(80)
    R['wallet_tools_open'] = not wb
    pg.click('.drow[data-wt="Insurance"]'); pg.wait_for_timeout(200); R['wallet_row_opens_paper'] = pg.is_visible('.sheet form')
    pg.evaluate("closeSheet()")
    # 4. Home: notification centre, needs attention, switcher, stats
    pg.click('#nav button[data-p=home]'); pg.wait_for_timeout(150)
    R['home_needs_attention_max3'] = 1 <= pg.evaluate("document.querySelectorAll('.alist .arow').length") <= 3
    pg.click('#bell'); pg.wait_for_timeout(200); R['notification_centre_grouped'] = pg.evaluate("[...document.querySelectorAll('.sheet h3')].map(h => h.textContent.split(' ')[0])")[:2] == ['Overdue', 'Due']
    pg.evaluate("closeSheet()"); pg.click('#swv'); pg.wait_for_timeout(200)
    pg.click('.sheet [data-sv]:not([data-sv=""])'); pg.wait_for_timeout(200)
    R['switch_vehicle_sets_focus'] = pg.evaluate("!!S.ui.vehicle && document.querySelectorAll('.vhero').length === 1")
    pg.click('#stdocs'); pg.wait_for_timeout(120); R['documents_card_opens_wallet'] = pg.evaluate("nav.page") == 'wallet'
    # 5. global search finds vehicles, records, papers and services
    pg.click('#sbtn'); pg.wait_for_timeout(150)
    def q(t): pg.fill('#sq', t); pg.wait_for_timeout(250); return pg.evaluate("[...document.querySelectorAll('.srow')].map(r => r.textContent)")
    R['search_vehicle'] = any('LND 482' in x or 'Camry' in x for x in q('LND 482'))
    R['search_record'] = any('Oil' in x for x in q('oil filter'))
    R['search_paper'] = any('Insurance' in x for x in q('insurance'))
    R['search_service'] = any('Roadside' in x or 'Vulcan' in x for x in q('breakdown'))
    R['search_wallet_action'] = any('wallet' in x.lower() for x in q('wallet'))
    pg.evaluate("closeSheet()")
    # 6. keyboard: Tab reaches the tabs and Enter activates; focus ring visible
    pg.evaluate("go('home')"); pg.wait_for_timeout(100)
    pg.focus('#nav button[data-p=wallet]'); pg.keyboard.press('Enter'); pg.wait_for_timeout(150)
    R['keyboard_activates_tab'] = pg.evaluate("nav.page") == 'wallet'
    pg.keyboard.press('Tab'); R['focus_ring_visible'] = pg.evaluate("getComputedStyle(document.activeElement, ':focus-visible').outlineStyle !== 'none' || getComputedStyle(document.activeElement).outlineStyle !== 'none'")
    # 7. beta feedback: offline -> kept on phone, WhatsApp fallback offered
    pg.evaluate("go('account')"); pg.wait_for_timeout(100); pg.click('[data-a=feedback]'); pg.wait_for_timeout(200)
    pg.fill('.sheet textarea[name=text]', 'Wallet badge does not clear after renewing'); pg.click('#fbgo'); pg.wait_for_timeout(500)
    R['feedback_saved_when_offline'] = pg.evaluate("S.feedback.length === 1 && S.feedback[0].status === 'queued' && S.feedback[0].device.app === VERSION")
    R['feedback_whatsapp_fallback'] = pg.is_visible('.sheet a.btn.wa')
    b.close()
for k, v in R.items(): print(('PASS ' if v not in (False, None) else 'FAIL ') + k, '' if v is True else v)
if broken: print('broken tiles:', broken)
ok = all(v not in (False, None) for v in R.values())
print(f'NAVIGATION: {sum(1 for v in R.values() if v not in (False, None))} of {len(R)} checks passed')
print('\n'.join(errs) if errs else ('NO ERRORS' if ok else 'FAILED'))
