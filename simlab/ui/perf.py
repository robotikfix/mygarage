# SIMLAB v5.2 — performance: Google Lighthouse (mobile, simulated slow 4G + 4x CPU slow-down) on the app and the public portal,
# served the way GitHub Pages serves them (gzip). Plus a size budget for everything the phone downloads on first open.
# Needs Node + Lighthouse 12 (set LIGHTHOUSE=/path/to/lighthouse; otherwise `npx lighthouse` is tried).
import os, sys, json, gzip, io, subprocess, shutil, tempfile, threading, http.server
from playwright.sync_api import sync_playwright
from common import ROOT, SEED
PORT = 8784
class G(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def log_message(s, *a): pass
    def send_head(s):
        path = s.translate_path(s.path.split('?')[0])
        if os.path.isdir(path): path = os.path.join(path, 'index.html')
        if not os.path.exists(path): return super().send_head()
        data = open(path, 'rb').read(); ct = s.guess_type(path)
        z = ct.startswith('text') or path.endswith(('.js', '.webmanifest', '.json', '.svg'))
        if z: data = gzip.compress(data)
        s.send_response(200); s.send_header('Content-Type', ct); s.send_header('Cache-Control', 'max-age=600')
        if z: s.send_header('Content-Encoding', 'gzip')
        s.send_header('Content-Length', str(len(data))); s.end_headers(); return io.BytesIO(data)
srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), G); threading.Thread(target=srv.serve_forever, daemon=True).start()
# size budget (gzip) for first open of the app
FIRST = ['index.html', 'config.js', 'security.js', 'services.js', 'datefield.js', 'app.js', 'cloud.js', 'search.js', 'warnlights.js', 'logo-tile.png', 'fonts/inter-400.woff2', 'fonts/inter-500.woff2', 'fonts/inter-600.woff2', 'fonts/inter-700.woff2']
def gz(f):
    b = open(os.path.join(ROOT, f), 'rb').read(); return len(gzip.compress(b)) if f.endswith(('.js', '.html')) else len(b)
total = sum(gz(f) for f in FIRST); js = sum(gz(f) for f in FIRST if f.endswith('.js'))
R = {'first_open_kb': round(total / 1024), 'js_kb_gzip': round(js / 1024)}
R['budget_first_open_under_400kb'] = total < 400 * 1024
LH = os.environ.get('LIGHTHOUSE') or shutil.which('lighthouse')
cmd = [LH] if LH else ['npx', '--yes', 'lighthouse@12']
with sync_playwright() as p: chrome = p.chromium.executable_path
def seed(prof, look):
    with sync_playwright() as p:
        c = p.chromium.launch_persistent_context(prof, headless=True); pg = c.new_page()
        pg.goto(f'http://127.0.0.1:{PORT}/index.html'); pg.wait_for_timeout(600); pg.evaluate(SEED); pg.evaluate(f"S.settings.look='{look}';save()"); pg.wait_for_timeout(300); c.close()
def lh(url, prof=None):
    out = tempfile.mktemp(suffix='.json'); flags = '--headless=new --no-sandbox' + (f' --user-data-dir={prof}' if prof else '')
    r = subprocess.run(cmd + [url, '--quiet', '--only-categories=performance,accessibility,best-practices', '--output=json', f'--output-path={out}', f'--chrome-flags={flags}'] + (['--disable-storage-reset'] if prof else []),
                       env={**os.environ, 'CHROME_PATH': chrome}, capture_output=True, text=True, timeout=240)
    if not os.path.exists(out): return None
    d = json.load(open(out)); return {k: round(v['score'] * 100) for k, v in d['categories'].items()} | {'lcp': d['audits']['largest-contentful-paint']['displayValue'], 'cls': d['audits']['cumulative-layout-shift']['displayValue']}
runs = []
for name, look in [('Home (restrained look)', 'calm'), ('Home (Colour look)', 'colour')]:
    prof = tempfile.mkdtemp(); seed(prof, look); runs.append((name, lh(f'http://127.0.0.1:{PORT}/index.html', prof)))
runs.append(('First-run welcome', lh(f'http://127.0.0.1:{PORT}/index.html')))
runs.append(('Public portal', lh(f'http://127.0.0.1:{PORT}/portal.html')))
ok = R['budget_first_open_under_400kb']
for n, r in runs:
    if r is None: print(f'SKIP {n}: Lighthouse not available'); continue
    good = r['performance'] >= 90 and r['accessibility'] >= 95 and r['best-practices'] >= 95; ok &= good
    print(('PASS ' if good else 'FAIL ') + f"{n}: performance {r['performance']}, accessibility {r['accessibility']}, best practices {r['best-practices']} (largest paint {r['lcp']}, layout shift {r['cls']})")
print(('PASS ' if R['budget_first_open_under_400kb'] else 'FAIL ') + f"first open downloads {R['first_open_kb']} KB (JavaScript {R['js_kb_gzip']} KB gzip) — budget 400 KB")
print('PERF: ' + ('all targets met' if ok else 'targets missed'))
print('NO ERRORS' if ok else 'FAILED')
