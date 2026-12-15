# SIMLAB v5.2.1 — VPS security headers: serve MyGarage with exactly the headers in deploy/vps/security-headers.json (as Caddy/nginx
# will) and check them in a real browser: every page carries them, the app and dashboards still work under the stricter header
# CSP, and another website cannot frame them (frame-ancestors 'none' + X-Frame-Options DENY). Also checks the generated configs.
import os, sys, json, subprocess, threading, http.server, functools
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from common import ROOT, SEED
CFG = json.load(open(os.path.join(ROOT, 'deploy/vps/security-headers.json')))
local = lambda c: c.replace(' upgrade-insecure-requests', '').replace('https://SUPABASE_HOST', 'https://test.supabase.co')   # plain-http test server
def headers_for(path):
    p = path.split('?')[0].lstrip('/') or 'index.html'
    web = p in CFG['web_pages'] or p.startswith('web/')
    h = dict(CFG['common']); h['Content-Security-Policy'] = local(CFG['csp_web'] if web else CFG['csp_app']); h['Cache-Control'] = CFG['cache'].get(p, CFG['cache']['default'])
    return h
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def log_message(s, *a): pass
    def end_headers(s):
        for k, v in headers_for(s.path).items(): s.send_header(k, v)
        super().end_headers()
class Evil(http.server.BaseHTTPRequestHandler):   # another website that tries to frame MyGarage
    def log_message(s, *a): pass
    def do_GET(s):
        b = ('<!doctype html><title>evil</title><iframe id="f" src="http://127.0.0.1:8796' + s.path + '" width="400" height="600"></iframe>').encode()
        s.send_response(200); s.send_header('Content-Type', 'text/html'); s.send_header('Content-Length', str(len(b))); s.end_headers(); s.wfile.write(b)
for port, h in ((8796, H), (8797, Evil)): threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1', port), h).serve_forever, daemon=True).start()
R = {}; errs = []
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 390, 'height': 844})
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.on('pageerror', lambda e: errs.append(str(e)))
    resp = pg.goto('http://127.0.0.1:8796/index.html'); pg.wait_for_timeout(700)
    hh = {k.lower(): v for k, v in resp.headers.items()}
    R['app_has_all_security_headers'] = all(k.lower() in hh for k in CFG['common']) and "frame-ancestors 'none'" in hh.get('content-security-policy', '')
    pg.evaluate(SEED); pg.evaluate("render()"); pg.wait_for_timeout(300)
    for js in ["go('home')", "go('wallet')", "go('more')", "go('account')", "go('svc','roadside')", "go('more','reports')"]: pg.evaluate(js); pg.wait_for_timeout(150)
    R['app_works_under_header_csp'] = pg.evaluate("document.querySelectorAll('#nav button').length") == 5 and not [e for e in errs if 'Content Security Policy' in e or 'Refused' in e]
    for page in CFG['web_pages']:
        r = pg.goto(f'http://127.0.0.1:8796/{page}'); pg.wait_for_timeout(500); h2 = {k.lower(): v for k, v in r.headers.items()}
        R[f'{page}_headers'] = "frame-ancestors 'none'" in h2.get('content-security-policy', '') and h2.get('x-frame-options') == 'DENY'
    R['web_pages_work_under_header_csp'] = not [e for e in errs if 'Content Security Policy' in e or 'Refused to' in e]
    for target in ['/index.html', '/admin.html', '/portal.html']:
        ev = b.new_page(); ev.goto('http://127.0.0.1:8797' + target); ev.wait_for_timeout(900)
        fr = [f for f in ev.frames if f != ev.main_frame][0]
        try: loaded = bool(fr.evaluate("!!document.querySelector('#view, main, header')"))
        except Exception: loaded = False
        R[f'framing_blocked{target}'] = not loaded; ev.close()
    cc = {pth: {k.lower(): v for k, v in pg.request.get('http://127.0.0.1:8796/' + pth).headers.items()}.get('cache-control') for pth in ('sw.js', 'admin.html', 'web/admin.js', 'app.js')}
    R['cache_rules'] = cc['sw.js'] == 'no-cache' and cc['admin.html'] == 'no-store' and cc['web/admin.js'] == 'no-store' and cc['app.js'].startswith('public')
    b.close()
subprocess.run([sys.executable, os.path.join(ROOT, 'deploy/vps/gen.py'), 'mygarage.example.ng', 'ref.supabase.co'], check=True, capture_output=True)
caddy = open(os.path.join(ROOT, 'deploy/vps/Caddyfile.mygarage')).read(); ng = open(os.path.join(ROOT, 'deploy/vps/nginx-mygarage.conf')).read()
R['generated_configs_match_the_source'] = all(v in caddy and v in ng for v in CFG['common'].values()) and caddy.count("frame-ancestors 'none'") >= 2 and ng.count("frame-ancestors 'none'") >= 5
subprocess.run([sys.executable, os.path.join(ROOT, 'deploy/vps/gen.py'), 'mygarage.robotikfix.com.ng', 'PROJECT_REF.supabase.co'], check=True, capture_output=True)
for k, v in R.items(): print(('PASS ' if v else 'FAIL ') + k)
ok = all(R.values())
print(f'HEADERS: {sum(R.values())} of {len(R)} checks passed')
print('\n'.join(errs) if errs and not ok else ('NO ERRORS' if ok else 'FAILED'))
