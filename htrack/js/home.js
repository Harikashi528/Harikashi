/* ============================================================
   H-Track — home.js
   Dashboard: greeting, today's summary, hours, completion, goals
   ============================================================ */
(function (global) {
  'use strict';

  var U = global.HT.Utils, S = global.HT.State, UI = global.HT.UI;

  function init() {
    /* nothing to bind — home renders from state */
  }

  function render() {
    var now = new Date();
    var today = U.todayISO();
    var greet = document.getElementById('heroGreeting');
    if (greet) greet.textContent = U.greetingFor(now.getHours()) + ' — جاهز للإنجاز';

    var dateEl = document.getElementById('heroDate');
    if (dateEl) dateEl.textContent = U.fmtDateAr(today) + ' · ' + U.fmtTimeAr(U.pad(now.getHours()) + ':' + U.pad(now.getMinutes()));

    var counts = S.taskCounts(today);
    var rate = counts.total ? Math.round((counts.done / counts.total) * 100) : 0;
    var mins = S.achievementMinutesOn(today);
    var goal = S.db.settings.dailyGoalHours || 4;

    var pctEl = document.getElementById('homeRingPct');
    if (pctEl) pctEl.textContent = rate + '%';
    global.HT.Charts.ring(document.getElementById('homeRing'), rate, { lineWidth: 15, ticks: true });

    var host = document.getElementById('homeStats');
    if (host) {
      host.innerHTML =
        UI.statCard({ label: 'ساعات المؤقت اليوم', value: U.toHours(mins).toFixed(1), unit: 'س', sub: 'الهدف اليومي ' + goal + ' س', icon: '#i-clock', accent: 'accent-gold' }) +
        UI.statCard({ label: 'المهام المنجزة', value: String(counts.done), sub: 'من ' + counts.total + ' مهمة اليوم', icon: '#i-tasks' }) +
        UI.statCard({ label: 'نسبة إكمال المهام', value: rate + '%', sub: counts.pending ? counts.pending + ' مهمة متبقية' : 'كل المهام أُنجزت', icon: '#i-stats' }) +
        UI.statCard({ label: 'الأهداف النشطة', value: String(S.activeGoals().length), sub: 'إجمالي ' + S.db.goals.length + ' هدف', icon: '#i-goal' });
    }

    /* today tasks */
    var tasksHost = document.getElementById('homeTasks');
    if (tasksHost) {
      var list = S.tasksFor(today).sort(function (a, b) {
        var o = { high: 0, medium: 1, low: 2 };
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return o[a.priority] - o[b.priority];
      });
      if (!list.length) {
        tasksHost.innerHTML = UI.emptyState('#i-tasks', 'لا توجد مهام اليوم',
          'حوّل أهدافك إلى مهام صغيرة قابلة للإنجاز — ابدأ بمهمة واحدة.');
      } else {
        tasksHost.innerHTML = list.slice(0, 5).map(global.HT.Pages.tasks.rowHtml).join('');
      }
    }

    /* goals */
    var goalsHost = document.getElementById('homeGoals');
    if (goalsHost) {
      var goals = S.activeGoals();
      if (!goals.length) {
        goalsHost.innerHTML = UI.emptyState('#i-goal', 'لا توجد أهداف نشطة',
          S.db.goals.length ? 'كل أهدافك مكتملة — أنشئ هدفاً جديداً.' : 'حدّد هدفاً واحداً واضحاً وتابع تقدمه.');
      } else {
        goalsHost.innerHTML = goals.slice(0, 5).map(function (g) {
          return '<div class="list-row">' +
            '<div class="row-main">' +
              '<div class="row-title">' + U.esc(g.title) + '</div>' +
              '<div class="progress" style="margin-top:7px"><span style="width:' + g.progress + '%"></span></div>' +
              '<div class="row-sub"><span>' + g.progress + '%</span><span>' + U.esc(U.fmtDateAr(g.targetDate, { short: true })) + '</span></div>' +
            '</div>' +
          '</div>';
        }).join('');
      }
    }

    /* today schedule */
    var schHost = document.getElementById('homeSchedule');
    if (schHost) {
      var dayIdx = U.dayIndex(new Date());
      var classes = S.classesFor(dayIdx);
      if (!classes.length) {
        schHost.innerHTML = UI.emptyState('#i-book', 'لا توجد حصص اليوم',
          'راجع جدول الأسبوع للاطلاع على حصص الأيام الأخرى، أو أضف حصة جديدة.');
      } else {
        schHost.innerHTML = classes.map(function (c) {
          return '<div class="list-row">' +
            '<div class="row-main">' +
              '<div class="row-title">' + U.esc(c.subject) + '</div>' +
              '<div class="row-sub"><span>' + U.esc(U.fmtTimeAr(c.start)) + ' — ' + U.esc(U.fmtTimeAr(c.end)) + '</span>' +
              (c.room ? '<span>' + U.esc(c.room) + '</span>' : '') + '</div>' +
            '</div>' +
            '<span class="badge badge-turq">' + U.toHours(U.toMinutes(c.end) - U.toMinutes(c.start)) + ' س</span>' +
          '</div>';
        }).join('');
      }
    }
  }

  global.HT = global.HT || {};
  global.HT.Pages = global.HT.Pages || {};
  global.HT.Pages.home = { init: init, render: render };
})(window);
