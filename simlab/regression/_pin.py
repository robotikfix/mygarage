# v5.2.1 helpers for the older suites: the app now asks for a PIN before it keeps papers, IDs or keys, and PIN profiles open locked.
def pin(pg, code='482915'):
    pg.wait_for_timeout(300)
    if pg.query_selector('#ps'): pg.fill('#ps [name=a]', code); pg.fill('#ps [name=b]', code); pg.click('#ps button'); pg.wait_for_timeout(3000)
def unlock(pg, code='482915'):
    if pg.query_selector('#lpin'): pg.fill('#lpin', code); pg.click('#lgo'); pg.wait_for_timeout(2500)
