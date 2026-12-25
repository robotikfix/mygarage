# SIMLAB v5.2 — accessibility: axe-core (WCAG 2.0/2.1/2.2 A + AA rules) on every main screen, both looks, light and dark, plus the web pages.
import sys, json
from playwright.sync_api import sync_playwright
from common import *
srv = serve(8781); errs = []; rows = []; fails = 0
TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
axe = open(AXE).read()
def run_axe(pg):
    pg.add_script_tag(content=axe)
    return pg.evaluate("async t => { const r = await axe.run(document, { runOnly: { type: 'tag', values: t }, resultTypes: ['violations'] }); return r.violations.map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, html: v.nodes.slice(0,2).map(x => x.html.slice(0,120)) })); }", TAGS)
with sync_playwright() as p:
    for look, theme in [('calm', 'light'), ('calm', 'dark'), ('colour', 'light'), ('colour', 'dark')]:
        b, pg = open_app(p, 8781, look=look, theme=theme, errs=errs)
        for name, js in SCREENS:
            show(pg, js); v = run_axe(pg)
            rows.append((f'{look}/{theme}', name, v)); fails += len(v)
        b.close()
    b = p.chromium.launch()
    for page in ['portal.html', 'privacy.html', 'cookies.html', 'provider.html', 'admin.html']:
        for scheme in ['light', 'dark']:
            pg = b.new_context(color_scheme=scheme, bypass_csp=True).new_page(); pg.goto(f'http://127.0.0.1:8781/{page}'); pg.wait_for_timeout(700)
            v = run_axe(pg); rows.append((f'web/{scheme}', page, v)); fails += len(v); pg.context.close()
    b.close()
screens = len(rows)
for ctx, name, v in rows:
    print(('PASS ' if not v else 'FAIL ') + f'{ctx} {name}' + ('' if not v else ' — ' + '; '.join(f"{x['id']} ({x['impact']}, {x['n']}): {x['html']}" for x in v)))
print(f'A11Y: {screens - sum(1 for r in rows if r[2])} of {screens} screens with no WCAG 2.2 A/AA violations (axe-core rules)')
print('\n'.join(errs) if errs else ('NO ERRORS' if not fails else 'FAILED'))
