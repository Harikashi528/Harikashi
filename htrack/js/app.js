/* ============================================================
   H-Track — app.js
   Bootstrap: state, pages, clock, drawer, shortcuts, service worker
   ============================================================ */
(function (global) {
  'use strict';

  var U = global.HT.Utils, S = global.HT.State, UI = global.HT.UI;

  function clock() {
    var now = new Date();
    var c = document.getElementById('sideClock');
    if (c) c.textContent = U.pad(now.getHours()) + ':' + U.pad(now.getMinutes());
    var d = document.getElementById('sideDate');
    if (d) d.textContent = U.fmtDateAr(U.toISO(now), { short: true });
    var pill = document.getElementById('todayPill');
    if (pill) {
      var span = pill.querySelector('span');
      if (span) span.textContent = U.fmtDateAr(U.toISO(now), { short: true });
    }
  }

  /* ---------- demo data (only offered when the app is empty) ---------- */
  async function seedDemo() {
    var today = U.todayISO();
    async function requireSaved(value) {
      var result = await value;
      if (!result) throw new Error('تعذر حفظ سجل البيانات التجريبية.');
      return result;
    }
    var tasks = [
      { title: 'مراجعة مخرجات المشروع', notes: 'فحص آخر 3 مهام من قائمة العمل', priority: 'high', date: today },
      { title: 'قراءة الفصل الثالث', notes: '', priority: 'high', date: today },
      { title: 'تمرين رياضيات', notes: '20 مسألة', priority: 'medium', date: today },
      { title: 'ترتيب المكتب', notes: '', priority: 'low', date: today }
    ];
    try {
      for (var i = 0; i < tasks.length; i++) await requireSaved(S.addTask(tasks[i]));
      var created = S.tasksFor(today);
      if (created[1]) await requireSaved(S.toggleTask(created[1].id));
      if (created[0]) { await requireSaved(S.toggleTask(created[0].id)); await requireSaved(S.logTaskTime(created[0].id, 45)); }

      await requireSaved(S.addClass({ subject: 'الرياضيات المتقدمة', day: 0, start: '08:00', end: '09:30', room: 'القاعة 3', color: 0 }));
      await requireSaved(S.addClass({ subject: 'اللغة الإنجليزية', day: 0, start: '10:00', end: '11:00', room: 'القاعة 1', color: 1 }));
      await requireSaved(S.addClass({ subject: 'الفيزياء', day: 1, start: '08:30', end: '10:00', room: 'مختبر 2', color: 2 }));
      await requireSaved(S.addClass({ subject: 'البرمجة', day: 2, start: '14:00', end: '16:00', room: 'مختبر 1', color: 3 }));
      await requireSaved(S.addClass({ subject: 'مراجعة عامة', day: 4, start: '17:00', end: '18:30', room: 'مكتبة', color: 0 }));

      await requireSaved(S.addSession({ label: 'عمل على المشروع', category: 'work', seconds: 5400, date: U.addDays(today, -1), startedAt: Date.now() - 90000000, endedAt: Date.now() - 84600000 }));
      await requireSaved(S.addSession({ label: 'مراجعة الفصل', category: 'study', seconds: 2700, date: today, startedAt: Date.now() - 3600000, endedAt: Date.now() - 900000 }));

    /* history across the week so charts and averages are meaningful */
    var history = [
      { d: -6, label: 'قراءة وتلخيص', cat: 'study', sec: 3600 },
      { d: -5, label: 'جلسة تركيز', cat: 'work', sec: 7200 },
      { d: -5, label: 'مراجعة بطاقات', cat: 'study', sec: 1800 },
      { d: -4, label: 'تحليل بيانات', cat: 'work', sec: 5400 },
      { d: -3, label: 'كتابة مسودّة', cat: 'work', sec: 4500 },
      { d: -2, label: 'محاضرات مسجّلة', cat: 'study', sec: 6300 },
      { d: -2, label: 'متابعة البريد', cat: 'other', sec: 1500 },
      { d: -1, label: 'مراجعة عام', cat: 'study', sec: 3000 },
      { d: 0, label: 'عمليّة', cat: 'work', sec: 2400 }
    ];
    for (var hi = 0; hi < history.length; hi++) {
      var h = history[hi];
      var day = U.addDays(today, h.d);
      await requireSaved(S.addSession({ label: h.label, category: h.cat, seconds: h.sec, date: day, startedAt: Date.now() - 7200000, endedAt: Date.now() - 3600000 }));
      var t = await requireSaved(S.addTask({ title: h.label, notes: '', priority: h.cat === 'study' ? 'medium' : 'high', date: day }));
      if (h.d % 2 === 0) { await requireSaved(S.toggleTask(t.id)); await requireSaved(S.logTaskTime(t.id, 25 + (Math.abs(h.d) * 5))); }
      var t2 = await requireSaved(S.addTask({ title: 'ترتيب الأولويات', notes: '', priority: 'low', date: day }));
      if (h.d % 3 === 0) { await requireSaved(S.toggleTask(t2.id)); await requireSaved(S.logTaskTime(t2.id, 15)); }
    }

      await requireSaved(S.addGoal({ title: 'إتمام كتاب مدرّس', description: 'قراءة وتطبيق فصل واحد كل أسبوع', targetDate: U.addDays(today, 21), progress: 40 }));
      await requireSaved(S.addGoal({ title: 'الوصول إلى 4 ساعات إنجاز يومياً', description: 'الحفاظ على متوسط يومي ثابت', targetDate: U.addDays(today, 45), progress: 65 }));
    } catch (err) {
      UI.toast('تعذّر إكمال حفظ البيانات التجريبية.', 'err');
      return;
    }

    UI.toast('تمت تعبئة بيانات تجريبية للتجربة', 'ok');
  }

  function updateSeedButton() {
    var btn = document.getElementById('btnSeedDemo');
    if (!btn) return;
    var empty = !S.db.tasks.length && !S.db.classes.length && !S.db.sessions.length && !S.db.goals.length;
    btn.style.display = empty ? '' : 'none';
  }

  function init() {
    S.init();

    /* page modules */
    var pages = global.HT.Pages;
    pages.home.init();
    pages.tasks.init();
    pages.schedule.init();
    pages.goals.init();
    pages.stats.init();
    pages.timer = { init: function () { global.HT.Timer.init(); }, render: function () { global.HT.Timer.render(); } };
    pages.timer.init();

    /* re-render on any state change */
    S.on(function () {
      global.HT.Router.renderCurrent();
      pages.home.render();
      global.HT.Timer.tick();
      updateSeedButton();
    });

    global.HT.Router.init();
    updateSeedButton();
    clock();
    setInterval(clock, 1000);

    /* top bar quick add */
    document.getElementById('btnQuickAdd').addEventListener('click', function () {
      pages.tasks.openForm(null);
    });

    var seedBtn = document.getElementById('btnSeedDemo');
    if (seedBtn) seedBtn.addEventListener('click', seedDemo);

    /* in-app navigation buttons */
    document.addEventListener('click', function (e) {
      var t = e.target.closest('[data-nav]');
      if (!t) return;
      e.preventDefault();
      global.HT.Router.go(t.getAttribute('data-nav'));
    });

    /* mobile drawer */
    var sidebar = document.getElementById('sidebar');
    var backdrop = document.getElementById('drawerBackdrop');
    document.getElementById('btnMenu').addEventListener('click', function () {
      sidebar.classList.add('is-open');
      backdrop.hidden = false;
    });
    backdrop.addEventListener('click', function () { global.HT.Router.closeDrawer(); });

    /* keyboard shortcuts */
    document.addEventListener('keydown', function (e) {
      var tag = (e.target && e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('.modal-backdrop')) return;
      var key = e.key.toLowerCase();
      if (key === 'n') { e.preventDefault(); pages.tasks.openForm(null); }
      else if (key === 't') { e.preventDefault(); global.HT.Router.go('timer'); }
      else if (key === 'h') { e.preventDefault(); global.HT.Router.go('home'); }
      else if (key === 'g') { e.preventDefault(); global.HT.Router.go('goals'); }
      else if (key >= '1' && key <= '6') {
        e.preventDefault();
        global.HT.Router.go(['home', 'tasks', 'schedule', 'timer', 'goals', 'stats'][Number(key) - 1]);
      }
    });

    /* daily goal setting */
    var goalInput = document.getElementById('dailyGoalHours');
    if (goalInput) {
      goalInput.value = S.db.settings.dailyGoalHours || 4;
      goalInput.addEventListener('change', function () {
        var v = U.clamp(Number(goalInput.value) || 4, 1, 16);
      goalInput.value = v;
        S.setDailyGoalHours(v).then(function (saved) {
          if (!saved) {
            goalInput.value = S.db.settings.dailyGoalHours || 4;
            return;
          }
          UI.toast('تم تحديث الهدف اليومي إلى ' + v + ' ساعات', 'ok');
        });
      });
    }

    if (!global.HT.Store.available) {
      UI.toast('التخزين المحلي غير متاح في هذا المتصفح — لن تُحفظ التغييرات.', 'err');
    }

    /* offline support (works only on http/https) */
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () { /* optional */ });
      });
    }
  }

  global.HT = global.HT || {};
  global.HT.App = { init: init, seedDemo: seedDemo };

  document.addEventListener('DOMContentLoaded', function () {
    try { init(); }
    catch (err) {
      console.error('[H-Track] fatal init error', err);
      document.body.insertAdjacentHTML('afterbegin',
        '<div style="padding:16px;background:#3a1420;color:#ffd9dd;border-bottom:1px solid #ff5d6b">تعذّر تشغيل التطبيق: ' +
        U.esc(err && err.message ? err.message : String(err)) + '</div>');
    }
  });
})(window);
