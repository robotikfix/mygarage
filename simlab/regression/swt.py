# SIMLAB v3.9 regression suite (kept unchanged for v4.0): swt
from playwright.sync_api import sync_playwright
import http.server, threading, functools
H=functools.partial(http.server.SimpleHTTPRequestHandler, directory=__import__('os').path.abspath(__import__('os').path.join(__import__('os').path.dirname(__file__), '..', '..'))); H.log_message=lambda *a:None
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8781),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(); pg=ctx.new_page()
    pg.goto('http://localhost:8781/index.html'); pg.wait_for_timeout(2500); pg.reload(); pg.wait_for_timeout(1500)
    print('controlled:', pg.evaluate("!!navigator.serviceWorker.controller"))
    ctx.set_offline(True)
    print('missing png offline:', pg.evaluate("fetch('nope.png').then(r=>'got '+r.status+' '+r.headers.get('content-type')).catch(e=>'error (correct)')"))
    print('missing js offline :', pg.evaluate("fetch('other.js').then(r=>'got '+r.status).catch(e=>'error (correct)')"))
    pg.goto('http://localhost:8781/index.html'); pg.wait_for_timeout(1000); print('offline app shell:', pg.title())
    ctx.set_offline(False)
    print('404 online not cached:', pg.evaluate("fetch('nope2.png').then(async r=>r.status+' cached='+!!(await caches.match('nope2.png')))"))
    b.close()
srv.shutdown()
