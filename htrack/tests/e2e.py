#!/usr/bin/env python3
# H-Track - end-to-end functional test (Playwright)
import os, sys, json
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:8099/index.html'
results = []

def check(name, cond, extra=''):
    ok = bool(cond)
    results.append((name, ok, extra))
    line = ('PASS  ' if ok else 'FAIL  ') + name
    if extra and not ok:
        line += '  -> ' + str(extra)
    print(line)

def main():
    with sync_playwright() as p:
        launch_options = {}
        chromium_path = os.environ.get('CHROMIUM_PATH', '/usr/bin/chromium')
        if os.path.exists(chromium_path):
            launch_options.update(executable_path=chromium_path, args=['--no-sandbox', '--disable-dev-shm-usage'])
        browser = p.chromium.launch(**launch_options)
        ctx = browser.new_context(viewport={'width': 1440, 'height': 950}, locale='ar-SA')
        page = ctx.new_page()

        console_errors = []
        page.on('console', lambda m: console_errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: console_errors.append('PAGEERROR: ' + str(e)))

        page.goto(BASE)
        page.wait_for_timeout(900)

        check('App boots and renders hero', page.locator('#heroGreeting').inner_text().strip() != '')
        check('Sidebar nav has 6 items', page.locator('#mainNav .nav-item').count() == 6, page.locator('#mainNav .nav-item').count())

        for key in ['tasks', 'schedule', 'timer', 'goals', 'stats', 'home']:
            page.click('#mainNav .nav-item[data-page=' + key + ']')
            page.wait_for_timeout(350)
            active = page.locator('.page.is-active').get_attribute('data-page')
            check('Navigate to ' + key, active == key, active)
            cls = page.locator('#mainNav .nav-item[data-page=' + key + ']').get_attribute('class') or ''
            check('Nav active state ' + key, 'is-active' in cls)

        # ---- tasks ----
        page.click('#mainNav .nav-item[data-page=tasks]')
        page.wait_for_timeout(250)
        page.click('#btnAddTask')
        page.wait_for_timeout(300)
        page.fill('#fTitle', 'مراجعة تقرير المشروع')
        page.fill('#fNotes', 'ملاحظات داخلية')
        page.select_option('#fPriority', 'high')
        page.click('.modal [data-act=save]')
        page.wait_for_timeout(350)
        check('Task added', page.locator('#taskList .task-card').count() == 1, page.locator('#taskList .task-card').count())
        check('Task title visible', 'مراجعة تقرير المشروع' in page.locator('#taskList').inner_text())
        check('Priority badge shown', page.locator('#taskList .badge-high').count() == 1)

        page.click('#taskList .task-card [data-act=edit]')
        page.wait_for_timeout(300)
        page.fill('#fTitle', 'مراجعة تقرير المشروع معدّل')
        page.click('.modal [data-act=save]')
        page.wait_for_timeout(350)
        check('Task edited', 'معدّل' in page.locator('#taskList').inner_text())

        page.click('#taskList .task-card .task-check')
        page.wait_for_timeout(300)
        check('Task toggled to done', page.locator('#taskList .task-card.is-done').count() == 1)
        check('Done badge appears', page.locator('#taskList .badge-done').count() == 1)

        page.click('#taskList .task-card [data-act=time]')
        page.wait_for_timeout(300)
        page.fill('#fMinutes', '45')
        page.click('.modal [data-act=save]')
        page.wait_for_timeout(350)
        check('Time logged on task', '45 د' in page.locator('#taskList').inner_text(), page.locator('#taskList').inner_text()[:120])
        check('Summary shows counts', 'منجزة' in page.locator('#taskSummary').inner_text())

        page.click('#taskStatusFilter .chip[data-status=pending]')
        page.wait_for_timeout(300)
        check('Status filter works', page.locator('#taskList .task-card').count() == 0)
        page.click('#taskStatusFilter .chip[data-status=all]')
        page.wait_for_timeout(250)

        # ---- schedule ----
        page.click('#mainNav .nav-item[data-page=schedule]')
        page.wait_for_timeout(300)
        page.click('#btnAddClass')
        page.wait_for_timeout(300)
        page.fill('#cSubject', 'الرياضيات المتقدمة')
        page.select_option('#cDay', '0')
        page.fill('#cStart', '08:07')
        page.fill('#cEnd', '09:23')
        page.fill('#cRoom', 'القاعة 3')
        page.click('.modal [data-act=save]')
        page.wait_for_timeout(400)
        check('Class added to timetable', page.locator('.tt-block').count() == 1, page.locator('.tt-block').count())
        check('Class subject rendered', 'الرياضيات المتقدمة' in page.locator('#timetable').inner_text())
        minute_rows = page.locator('.tt-block').evaluate("node => [node.style.gridRowStart, node.style.gridRowEnd].join('/')")
        check('Class position preserves exact minutes', minute_rows == '9/85', minute_rows)
        check('Schedule stats updated', 'ساعات الدراسة' in page.locator('#scheduleMeta').inner_text())

        page.click('#btnAddClass')
        page.wait_for_timeout(300)
        page.fill('#cSubject', 'حصة خاطئة')
        page.fill('#cStart', '10:00')
        page.fill('#cEnd', '09:00')
        page.click('.modal [data-act=save]')
        page.wait_for_timeout(300)
        check('Invalid time rejected', page.locator('.modal').count() == 1)
        page.click('.modal [data-act=cancel]')
        page.wait_for_timeout(250)

        page.click('.tt-block')
        page.wait_for_timeout(300)
        page.fill('#cSubject', 'الرياضيات المعدّلة')
        page.click('.modal [data-act=save]')
        page.wait_for_timeout(400)
        check('Class edited', 'الرياضيات المعدّلة' in page.locator('#timetable').inner_text())

        page.click('.tt-block')
        page.wait_for_timeout(300)
        page.click('.modal [data-act=del]')
        page.wait_for_timeout(350)
        page.click('.modal-backdrop:last-child [data-act=ok]')
        page.wait_for_timeout(400)
        check('Class deleted', page.locator('.tt-block').count() == 0, page.locator('.tt-block').count())

        # ---- goals ----
        page.click('#mainNav .nav-item[data-page=goals]')
        page.wait_for_timeout(300)
        page.click('#btnAddGoal')
        page.wait_for_timeout(300)
        page.fill('#gTitle', 'إتمام كتاب مدرّس')
        page.fill('#gDesc', 'فصل واحد كل أسبوع')
        page.fill('#gProgress', '25')
        page.click('.modal [data-act=save]')
        page.wait_for_timeout(400)
        check('Goal created', page.locator('#goalGrid .goal-card').count() == 1)
        check('Goal progress shown', '25%' in page.locator('#goalGrid').inner_text())

        page.click('#goalGrid .goal-card [data-act=inc]')
        page.wait_for_timeout(300)
        check('Progress +5 works', '30%' in page.locator('#goalGrid').inner_text(), page.locator('#goalGrid').inner_text()[:150])

        page.click('#goalGrid .goal-card [data-act=edit]')
        page.wait_for_timeout(300)
        page.fill('#gTitle', 'إتمام كتاب مدرّس نهائي')
        page.click('.modal [data-act=save]')
        page.wait_for_timeout(400)
        check('Goal edited', 'نهائي' in page.locator('#goalGrid').inner_text())

        page.click('#goalGrid .goal-card [data-act=ms-add]')
        page.wait_for_timeout(300)
        page.fill('#msTitle', 'قراءة الفصل الأول')
        page.click('.modal [data-act=save]')
        page.wait_for_timeout(400)
        check('Milestone added', page.locator('#goalGrid .milestone').count() == 1)

        # ---- timer ----
        page.click('#mainNav .nav-item[data-page=timer]')
        page.wait_for_timeout(300)
        page.fill('#timerNote', 'جلسة اختبار')
        page.click('#btnTimerStart')
        page.wait_for_timeout(2200)
        disp = page.locator('#timerDisplay').inner_text()
        check('Timer counts up', disp != '00:00:00', disp)
        page.click('#btnTimerPause')
        page.wait_for_timeout(400)
        frozen = page.locator('#timerDisplay').inner_text()
        page.wait_for_timeout(1500)
        check('Timer pauses', page.locator('#timerDisplay').inner_text() == frozen)
        page.click('#btnTimerStart')
        page.wait_for_timeout(1200)
        page.click('#btnTimerStop')
        page.wait_for_timeout(500)
        check('Session saved', page.locator('#sessionList .session-row').count() == 1, page.locator('#sessionList .session-row').count())
        check('Session label stored', 'جلسة اختبار' in page.locator('#sessionList').inner_text())
        check('Timer stats rendered', page.locator('#timerStats .stat-card').count() == 4)

        # ---- stats ----
        page.click('#mainNav .nav-item[data-page=stats]')
        page.wait_for_timeout(800)
        check('Stats KPI cards', page.locator('#statsKpis .stat-card').count() == 4)
        painted = page.evaluate("""() => {
            const ids = ['chartHours','chartCompletion','chartTasks','chartDonut','chartWeekday'];
            return ids.every(function(id){
                const c = document.getElementById(id);
                if (!c || !c.width) return false;
                const d = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
                for (let i = 3; i < d.length; i += 40) if (d[i] > 0) return true;
                return false;
            });
        }""")
        check('Charts painted', painted)
        check('Goal stats list rendered', page.locator('#statsGoalList .list-row').count() >= 1)

        # ---- persistence ----
        ls = page.evaluate("() => localStorage.getItem('htrack.db.v1')")
        check('Data written to localStorage', bool(ls) and 'مراجعة تقرير المشروع' in ls)

        page.reload()
        page.wait_for_timeout(1100)
        page.click('#mainNav .nav-item[data-page=tasks]')
        page.wait_for_timeout(450)
        check('Task survives reload', page.locator('#taskList .task-card').count() == 1, page.locator('#taskList .task-card').count())
        check('Logged time survives reload', '45 د' in page.locator('#taskList').inner_text())
        page.click('#mainNav .nav-item[data-page=goals]')
        page.wait_for_timeout(400)
        check('Goal survives reload', page.locator('#goalGrid .goal-card').count() == 1)
        page.click('#mainNav .nav-item[data-page=timer]')
        page.wait_for_timeout(400)
        check('Session survives reload', page.locator('#sessionList .session-row').count() == 1)

        # ---- deletes ----
        page.click('#mainNav .nav-item[data-page=tasks]')
        page.wait_for_timeout(350)
        page.click('#taskList .task-card [data-act=del]')
        page.wait_for_timeout(350)
        page.click('.modal-backdrop:last-child [data-act=ok]')
        page.wait_for_timeout(400)
        check('Task deleted', page.locator('#taskList .task-card').count() == 0)
        check('Empty state after delete', page.locator('#taskList .empty').count() == 1)

        page.click('#mainNav .nav-item[data-page=goals]')
        page.wait_for_timeout(350)
        page.click('#goalGrid .goal-card [data-act=del]')
        page.wait_for_timeout(350)
        page.click('.modal-backdrop:last-child [data-act=ok]')
        page.wait_for_timeout(400)
        check('Goal deleted', page.locator('#goalGrid .goal-card').count() == 0)

        # ---- failed persistence ----
        page.click('#mainNav .nav-item[data-page=tasks]')
        page.wait_for_timeout(350)
        page.evaluate("""() => {
            window.__htrackOriginalSetItem = Storage.prototype.setItem;
            Storage.prototype.setItem = function(key, value) {
                if (key === 'htrack.db.v1') throw new DOMException('quota', 'QuotaExceededError');
                return window.__htrackOriginalSetItem.call(this, key, value);
            };
        }""")
        page.click('#btnAddTask')
        page.wait_for_timeout(250)
        page.fill('#fTitle', 'محاولة لا تحفظ')
        page.click('.modal [data-act=save]')
        page.wait_for_timeout(350)
        check('Failed save keeps the form open', page.locator('.modal').count() == 1)
        check('Failed save does not add the task', page.locator('#taskList .task-card').count() == 0)
        toast_text = page.locator('#toasts').inner_text()
        check('Failed save shows an error', 'مساحة التخزين ممتلئة' in toast_text)
        check('Failed save does not announce success', 'تمت إضافة المهمة' not in toast_text)
        page.evaluate("""() => {
            Storage.prototype.setItem = window.__htrackOriginalSetItem;
            delete window.__htrackOriginalSetItem;
        }""")
        page.click('.modal [data-act=cancel]')
        page.wait_for_timeout(250)

        real_errors = [e for e in console_errors if 'favicon' not in e.lower()
                       and '[H-Track] فشل الحفظ: QuotaExceededError' not in e]
        check('No console/page errors', len(real_errors) == 0, real_errors[:4])

        # ---- real cross-tab storage events ----
        tab_b = ctx.new_page()
        tab_b.goto(BASE)
        tab_b.wait_for_timeout(900)
        page.evaluate("""() => {
            window.__lockHeld = false;
            window.__holdWriteLock = navigator.locks.request('htrack.db.v1.write', async () => {
                window.__lockHeld = true;
                await new Promise(resolve => { window.__releaseWriteLock = resolve; });
            });
        }""")
        page.wait_for_function('window.__lockHeld === true')
        page.evaluate("""() => {
            window.__writeA = window.HT.State.addTask({title:'مزامنة تبويب A', date:window.HT.Utils.todayISO()});
            window.__writeADone = false;
            window.__writeA.then(() => { window.__writeADone = true; });
        }""")
        tab_b.evaluate("""() => {
            window.__writeB = window.HT.State.addGoal({title:'هدف تبويب B'});
            window.__writeBDone = false;
            window.__writeB.then(() => { window.__writeBDone = true; });
        }""")
        page.wait_for_timeout(150)
        check('Concurrent tab write waits for the exclusive lock', not tab_b.evaluate('() => window.__writeBDone'))
        page.evaluate('() => window.__releaseWriteLock()')
        page.evaluate('() => window.__holdWriteLock')
        page.evaluate('async () => await window.__writeA')
        tab_b.evaluate('async () => await window.__writeB')
        page.wait_for_timeout(350)
        check('Second tab receives storage update', tab_b.evaluate("() => window.HT.State.db.tasks.some(t => t.title === 'مزامنة تبويب A')"))
        check('First tab receives storage update', page.evaluate("() => window.HT.State.db.goals.some(g => g.title === 'هدف تبويب B')"))
        persisted_cross_tab = page.evaluate("() => JSON.parse(localStorage.getItem('htrack.db.v1'))")
        check('Both truly concurrent writes remain in persisted data',
              any(t['title'] == 'مزامنة تبويب A' for t in persisted_cross_tab['tasks']) and
              any(g['title'] == 'هدف تبويب B' for g in persisted_cross_tab['goals']))

        # ---- screenshots ----
        screenshot_dir = os.environ.get('H_TRACK_E2E_SCREENSHOTS', '/tmp/htrack-e2e/screenshots')
        os.makedirs(screenshot_dir, exist_ok=True)
        diag = page.evaluate("""() => {
            const nav = document.querySelector('#mainNav .nav-item');
            const r = nav.getBoundingClientRect();
            const cx = r.left + r.width/2, cy = r.top + r.height/2;
            const hit = document.elementFromPoint(cx, cy);
            return { rect:[r.top,r.bottom,r.left,r.right], hit: hit ? hit.tagName+'.'+String(hit.className).slice(0,60) : null,
                     scrollY: window.scrollY, docH: document.documentElement.scrollHeight, winH: window.innerHeight, winW: window.innerWidth,
                     visual: window.visualViewport ? [window.visualViewport.pageLeft, window.visualViewport.pageTop, window.visualViewport.width, window.visualViewport.height] : null,
                     modals: document.querySelectorAll('.modal-backdrop').length, toasts: document.querySelectorAll('.toast').length };
        }""")
        print('DIAG:', json.dumps(diag, ensure_ascii=False))
        page.click('#mainNav .nav-item[data-page=home]')
        page.wait_for_timeout(500)
        seeded = page.evaluate("""() => {
            const b = document.getElementById('btnSeedDemo');
            if (b && b.style.display !== 'none') { b.click(); return true; }
            return false;
        }""")
        page.wait_for_timeout(900)
        for key in ['home', 'tasks', 'schedule', 'timer', 'goals', 'stats']:
            page.evaluate("""(k) => document.querySelector('#mainNav .nav-item[data-page=' + k + ']').click()""", key)
            page.wait_for_timeout(900)
            page.screenshot(path=os.path.join(screenshot_dir, key + '.png'), full_page=True)

        page.set_viewport_size({'width': 390, 'height': 844})
        page.wait_for_timeout(700)
        page.evaluate("() => document.querySelector('#mainNav .nav-item[data-page=home]').click()")
        page.wait_for_timeout(900)
        page.screenshot(path=os.path.join(screenshot_dir, 'mobile-home.png'), full_page=True)
        page.evaluate("() => document.querySelector('.tabbar .tab[data-page=tasks]').click()")
        page.wait_for_timeout(900)
        page.screenshot(path=os.path.join(screenshot_dir, 'mobile-tasks.png'), full_page=True)

        browser.close()

    failed = [r for r in results if not r[1]]
    print('')
    print('=== %d/%d passed ===' % (len(results) - len(failed), len(results)))
    if failed:
        print('FAILED:')
        for f in failed:
            print(' -', f[0], '|', f[2])
        sys.exit(1)
    print('ALL GREEN')

main()
