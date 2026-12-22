from playwright.sync_api import sync_playwright
URL = 'https://1rwl1yc2pij3o.space.mcode.io/index.html'
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_context(viewport={'width':1440,'height':950}).new_page()
    failed = []
    pg.on('requestfailed', lambda r: failed.append((r.url[:90], r.failure)))
    pg.goto(URL, wait_until='networkidle')
    pg.wait_for_timeout(2500)
    for u, f in failed:
        print('FAILED:', u, '|', f)
    print('total failed:', len(failed))
    # check the font actually applied
    font = pg.evaluate("""() => getComputedStyle(document.querySelector('.hero h1')).fontFamily""")
    print('hero font-family:', font)
    print('fonts loaded:', pg.evaluate("() => document.fonts ? document.fonts.size : -1"))
    b.close()
