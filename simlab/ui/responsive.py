# SIMLAB v5.2 — responsive layout: phones, tablets, laptops, desktops. No sideways scrolling, navigation always reachable,
# header controls on screen, touch targets at least 24x24 px (WCAG 2.2 2.5.8) — on every main screen.
from playwright.sync_api import sync_playwright
from common import *
srv = serve(8782); errs = []; out = []; bad = 0
SIZES = [('small Android', 320, 640), ('Android', 360, 780), ('iPhone', 390, 844), ('large phone', 430, 932), ('tablet portrait', 768, 1024), ('tablet landscape', 1024, 768), ('laptop', 1280, 800), ('desktop', 1440, 900)]
CHECK = """() => {
  const vw = innerWidth, over = document.scrollingElement.scrollWidth - vw;
  const nav = document.querySelector('#nav'), nr = nav.getBoundingClientRect();
  const navOk = nav.querySelectorAll('button').length === 5 && nr.width > 0 && nr.left >= 0 && nr.right <= vw + 1;
  const hdr = ['#bell', '#me', '#brand'].every(s => { const r = document.querySelector(s).getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= vw + 1; });
  const small = [...document.querySelectorAll('#view button, #view a, nav button, header button, .sheet button, .sheet a')].filter(e => { const r = e.getBoundingClientRect(); if (!r.width || !r.height) return false; const cs = getComputedStyle(e); if (cs.display === 'inline' && e.closest('p,.small,td,li')) return false; return r.width < 24 || r.height < 24; }).map(e => (e.id || e.className || e.tagName) + ' ' + (e.textContent || '').trim().slice(0, 20));
  return { over, navOk, hdr, small: small.slice(0, 5), smallN: small.length };
}"""
with sync_playwright() as p:
    for label, w, h in SIZES:
        b, pg = open_app(p, 8782, w=w, h=h, errs=errs); fails = []
        for name, js in SCREENS:
            show(pg, js); r = pg.evaluate(CHECK)
            if r['over'] > 1: fails.append(f'{name}: {r["over"]}px sideways scroll')
            if not r['navOk']: fails.append(f'{name}: navigation not fully on screen')
            if not r['hdr']: fails.append(f'{name}: header controls off screen')
            if r['smallN']: fails.append(f'{name}: {r["smallN"]} targets under 24px {r["small"]}')
        b.close(); bad += len(fails)
        print(('PASS ' if not fails else 'FAIL ') + f'{label} {w}x{h}: {len(SCREENS)} screens' + ('' if not fails else ' — ' + '; '.join(fails[:6])))
print(f'RESPONSIVE: {len(SIZES) - sum(1 for _ in [] )} sizes x {len(SCREENS)} screens checked')
print('\n'.join(errs) if errs else ('NO ERRORS' if not bad else 'FAILED'))
