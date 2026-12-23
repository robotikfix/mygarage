# SIMLAB v5.2 — phone-data upgrade with realistic history. Real users' records live on their phones, so the upgrade that matters
# is old app → new app on the same phone (same web address, same storage). For each earlier release (v3.0, v3.9, v4.4, v5.1):
# run that release's real code, fill it the way a 2-year user would (3 vehicles, 600+ records, unicode and long text,
# photos and paper copies, drivers, settings, a PIN-locked profile from v3.9 on), then open v5.2 on the same storage and check
# that every record, field and file is still there and readable, nothing is duplicated and nothing errors.
# v5.2.1: a profile that kept paper copies WITHOUT a PIN must first be secured (required PIN, encrypted in place) — checked too.
import os, sys, subprocess, tempfile, http.server, threading, functools, json
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
PORT = 8786; CUR = {'root': ROOT}
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=CUR['root'], **k)
    def log_message(s, *a): pass
    def end_headers(s): s.send_header('Cache-Control', 'no-store'); super().end_headers()
srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
NEW = open(os.path.join(ROOT, 'sw.js')).read().split("const V = '")[1].split("'")[0]
RELEASES = [('v3.0', '6a509df', False), ('v3.9', '6350e5b', True), ('v4.4', 'ec7aff9', True), ('v5.1', '9055708', True), ('v5.2', '7fe10e4', False), ('v5.2 (PIN)', '7fe10e4', True), ('v5.2.1 (PIN)', '7a34292', True), ('v5.3 (PIN)', '7dab8d0', True), ('v5.3.1 (PIN)', 'd90eef0', True), ('v5.3.2 (PIN)', 'ccecb75', True), ('v5.4.0 (PIN)', 'a2db611', True), ('v5.4.1 (PIN)', 'b16cefc', True), ('v5.5.0 (PIN)', 'a291c6c', True), ('v5.5.7 (PIN)', '6c87ed4', True), ('v5.6.0 (PIN)', 'e4b91f0', True)]
def tree(commit):
    d = os.path.join(tempfile.gettempdir(), 'mg-up-' + commit)
    if not os.path.isdir(d):
        os.makedirs(d); subprocess.run(f'git -C "{ROOT}" archive {commit} | tar -x -C "{d}"', shell=True, check=True)
        open(os.path.join(d, 'config.js'), 'w').write(open(os.path.join(ROOT, 'config.js')).read())
    return d
FILL = r"""async () => {
  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1)), day = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
  const png = async (txt) => { const c = document.createElement('canvas'); c.width = 64; c.height = 48; const x = c.getContext('2d'); x.fillStyle = '#123'; x.fillRect(0, 0, 64, 48); x.fillStyle = '#fff'; x.fillText(txt, 4, 24); return await new Promise(r => c.toBlob(r, 'image/png')); };
  const att = async (label) => { const id = uid().replace(/-/g, ''); const b = await png(label); await FILES.put(id, b); return { id, name: label + '.png', type: 'image/png', size: b.size }; };
  const names = ['Toyota Camry “Mummy’s car”', 'Hilux — Site 2 / Ìkòyí', 'Lexus GX 460 <b>VIP</b> & co'];
  for (let i = 0; i < 3; i++) S.vehicles.push({ id: uid(), name: names[i], make: ['Toyota', 'Toyota', 'Lexus'][i], model: ['Camry', 'Hilux', 'GX 460'][i], year: 2015 + i, plate: ['LND 482 KJ', 'KJA 301 AB', 'ABC 123 XY'][i], odo: 80000 + i * 10000, odoDate: day(3), serviceKm: 5000, serviceMonths: 6, notes: 'Long note '.repeat(60), photo: await att('car' + i) });
  const vs = S.vehicles;
  for (let i = 0; i < 360; i++) S.fuel.push({ id: uid(), vehicleId: vs[i % 3].id, date: day(i * 2), litres: rnd(20, 70), cost: rnd(20, 90) * 1000, odo: 80000 - i * 150, full: i % 4 !== 0, station: ['Ikate', 'Lekki Phase 1', 'Àjàh Total'][i % 3] });
  for (let i = 0; i < 120; i++) S.maint.push({ id: uid(), vehicleId: vs[i % 3].id, date: day(i * 6), kind: 'Service (oil & filters)', title: 'Job #' + i + ' — brake pads ‘front’', odo: 70000 + i * 100, cost: rnd(5, 300) * 1000, workshop: 'Robotik Fix', notes: i % 10 ? '' : 'x'.repeat(1500), ...(i % 15 ? {} : { att: await att('inv' + i) }) });
  for (let i = 0; i < 90; i++) S.trips.push({ id: uid(), vehicleId: vs[i % 3].id, date: day(i * 3), from: 'Lekki', to: 'V/I', km: rnd(5, 80), purpose: 'Client', cost: rnd(0, 20) * 500 });
  for (let i = 0; i < 60; i++) S.expenses.push({ id: uid(), vehicleId: vs[i % 3].id, date: day(i * 5), category: ['Parking', 'Tolls', 'Washing', 'Fines'][i % 4], amount: rnd(1, 50) * 500, notes: '' });
  const types = ['Insurance (Comprehensive)', 'Vehicle licence', 'Roadworthiness', 'Proof of ownership'];
  for (let i = 0; i < 24; i++) S.docs.push({ id: uid(), vehicleId: vs[i % 3].id, type: types[i % 4], issuer: 'Issuer ' + i, ref: 'REF/' + i, issueDate: day(400 - i), expiry: i % 4 === 3 ? '' : day(-rnd(-30, 300)), cost: rnd(5, 90) * 1000, ...(i % 3 ? {} : { att: await att('doc' + i) }) });
  if (Array.isArray(S.drivers)) for (let i = 0; i < 4; i++) S.drivers.push({ id: uid(), name: 'Driver ' + ['Musa', 'Chidi', 'Ọlá', 'Grace'][i], phone: '0803111222' + i, licenceExpiry: day(-100 * i), vehicleId: vs[i % 3].id });
  S.profile = Object.assign(S.profile || {}, { name: 'Abiodun Test', phone: '08032516258' });
  S.settings = Object.assign(S.settings || {}, { remindDays: 21, theme: 'dark' });
  save(); await new Promise(r => setTimeout(r, 800));
  const files = [S.vehicles.map(v => v.photo), S.maint.map(m => m.att), S.docs.map(d => d.att)].flat().filter(Boolean).map(a => a.id);
  const pick = s => (S[s] || []).slice(0, 5).map(r => JSON.stringify(r));
  return { counts: Object.fromEntries(['vehicles', 'fuel', 'maint', 'trips', 'expenses', 'docs', 'drivers'].map(s => [s, (S[s] || []).length])), files, sample: Object.fromEntries(['vehicles', 'fuel', 'maint', 'docs', 'trips', 'expenses', 'drivers'].map(s => [s, pick(s)])), profile: S.profile.name, remindDays: S.settings.remindDays };
}"""
CHECK = r"""async (want) => {
  const out = { counts: {}, missingFields: [], files: 0, filesBad: [], dup: 0 };
  for (const [s, n] of Object.entries(want.counts)) { out.counts[s] = (S[s] || []).length; const ids = (S[s] || []).map(r => r.id); out.dup += ids.length - new Set(ids).size; }
  for (const [s, rows] of Object.entries(want.sample)) for (const j of rows) { const o = JSON.parse(j), r = (S[s] || []).find(x => x.id === o.id);
    if (!r) { out.missingFields.push(s + ':' + o.id + ' missing'); continue; }
    for (const [k, v] of Object.entries(o)) if (JSON.stringify(r[k]) !== JSON.stringify(v)) out.missingFields.push(s + '.' + k + ' changed'); }
  for (const id of want.files) { try { const b = await FILES.get(id); if (b && b.size > 50) out.files++; else out.filesBad.push(id); } catch (e) { out.filesBad.push(id + ' ' + e.message); } }
  out.profile = S.profile.name; out.remindDays = S.settings.remindDays; out.version = VERSION; out.homeOk = (go('home'), document.querySelectorAll('.vhero').length >= 1);
  return out;
}"""
results = []; allok = True
with sync_playwright() as p:
    for label, commit, pin in RELEASES:
        prof = tempfile.mkdtemp(); errs = []
        ctx = p.chromium.launch_persistent_context(prof, headless=True, service_workers='block'); pg = ctx.new_page()
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
        CUR['root'] = tree(commit); pg.goto(f'http://127.0.0.1:{PORT}/index.html'); pg.wait_for_timeout(900)
        want = pg.evaluate(FILL)
        if pin: pg.evaluate("async () => { await SEC.setPin('2580', S); }"); pg.wait_for_timeout(300)
        old_errs = list(errs); errs.clear()
        CUR['root'] = ROOT; pg.goto(f'http://127.0.0.1:{PORT}/index.html'); pg.wait_for_timeout(1200)
        locked = pg.evaluate("!!(SEC.st && SEC.st.locked)")
        secured = None
        if pin:
            pg.fill('#lpin', '2580'); pg.click('#lgo'); pg.wait_for_timeout(1500)
        else:   # unprotected profile with paper copies → the required "Secure your papers" step, then everything must still be there
            secured = pg.is_visible('#secf')
            pg.fill('#secf [name=a]', '483916'); pg.fill('#secf [name=b]', '483916'); pg.click('#secgo'); pg.wait_for_timeout(5000)
            secured = secured and pg.evaluate("(()=>{const r=localStorage.getItem(SEC.storageKey());return r.startsWith('{\"enc\":1') && !r.includes('Camry')})()")
        got = pg.evaluate(CHECK, want)
        ok = (got['counts'] == want['counts'] and not got['missingFields'] and got['files'] == len(want['files']) and not got['dup']
              and got['profile'] == want['profile'] and got['remindDays'] == want['remindDays'] and got['version'] == NEW and got['homeOk'] and not errs and (locked == pin) and (pin or secured))
        allok &= ok; total = sum(want['counts'].values())
        print(('PASS ' if ok else 'FAIL ') + f"{label} → v{NEW}: {total} records, {len(want['files'])} photos/copies, {'PIN-locked profile unlocked with the same PIN, ' if pin else 'unprotected papers secured with a new PIN and encrypted, '}"
              + ('all kept' if ok else json.dumps({k: got[k] for k in ('counts', 'missingFields', 'files', 'filesBad', 'dup', 'homeOk')})[:600] + (' errors: ' + '; '.join(errs[:3]) if errs else '')))
        if old_errs: print(f'  note: the old {label} app itself logged {len(old_errs)} error(s) while being filled: {old_errs[0][:120]}')
        ctx.close()
print('UPGRADE-DATA: ' + (f'all {len(RELEASES)} upgrade scenarios ({len(set(c for _, c, _ in RELEASES))} releases) passed without loss' if allok else 'data loss or errors found'))
print('NO ERRORS' if allok else 'FAILED')
