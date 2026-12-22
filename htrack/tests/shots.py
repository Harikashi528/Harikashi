#!/usr/bin/env python3
# H-Track - screenshot capture with seeded demo data
import os, sys
from playwright.sync_api import sync_playwright

OUT = '/workspace/htrack/screenshots'
os.makedirs(OUT, exist_ok=True)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1440, 'height': 950}, locale='ar-SA', device_scale_factor=1)
    pg = ctx.new_page()
    pg.goto('http://127.0.0.1:8099/index.html')
    pg.wait_for_timeout(900)
    pg.evaluate("() => { localStorage.removeItem('htrack.db.v1'); localStorage.removeItem('htrack.timer.v1'); }")
    pg.reload()
    pg.wait_for_timeout(1000)
    pg.evaluate("() => window.HT.App.seedDemo()")
    pg.wait_for_timeout(1000)

    for key in ['home', 'tasks', 'schedule', 'timer', 'goals', 'stats']:
        pg.evaluate("""(k) => document.querySelector('#mainNav .nav-item[data-page=' + k + ']').click()""", key)
        pg.wait_for_timeout(950)
        pg.screenshot(path=OUT + '/' + key + '.png', full_page=True)
        print('shot', key)

    pg.set_viewport_size({'width': 390, 'height': 844})
    pg.wait_for_timeout(700)
    for key in ['home', 'tasks', 'schedule', 'stats']:
        pg.evaluate("""(k) => document.querySelector('#mainNav .nav-item[data-page=' + k + ']').click()""", key)
        pg.wait_for_timeout(900)
        pg.screenshot(path=OUT + '/mobile-' + key + '.png', full_page=True)
        print('shot mobile', key)

    # open a modal for visual review
    pg.set_viewport_size({'width': 1440, 'height': 950})
    pg.wait_for_timeout(500)
    pg.evaluate("""() => document.querySelector('#mainNav .nav-item[data-page=tasks]').click()""")
    pg.wait_for_timeout(700)
    pg.evaluate("() => document.getElementById('btnAddTask').click()")
    pg.wait_for_timeout(700)
    pg.screenshot(path=OUT + '/modal-task.png')
    print('shot modal')
    b.close()
print('done')
