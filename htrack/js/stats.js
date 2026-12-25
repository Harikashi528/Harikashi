/* ============================================================
   H-Track — stats.js
   KPIs + charts: hours, completion rate, tasks, distribution
   ============================================================ */
(function (global) {
  'use strict';

  var U = global.HT.Utils, S = global.HT.State, UI = global.HT.UI;
  var C = global.HT.Charts.colors;

  function init() {
    document.getElementById('btnResetData').addEventListener('click', function () {
      UI.confirm({
        title: 'تصفير كل البيانات',
        message: 'سيتم حذف جميع المهام والحصص والجلسات والأهداف نهائياً من التخزين المحلي. لا يمكن التراجع.',
        okLabel: 'تصفير نهائي', danger: true
      }).then(function (ok) {
        if (!ok) return;
        S.reset().then(function (reset) {
          if (reset) UI.toast('تم تصفير البيانات', 'ok');
        });
      });
    });
  }

  function lastDays(n) {
    var out = [];
    for (var i = n - 1; i >= 0; i--) out.push(U.addDays(U.todayISO(), -i));
    return out;
  }

  function renderKpis() {
    var host = document.getElementById('statsKpis');
    var totalDone = S.totalDoneTasks();
    var totalMin = S.achievementMinutes();
    var taskMin = S.taskLoggedMinutes();
    var today = U.todayISO();
    var weekStart = U.weekStartISO(today);
    var weekDone = S.db.tasks.filter(function (t) {
      var completedDate = t.completedAt ? U.toISO(new Date(t.completedAt)) : t.date;
      return t.completed && completedDate >= weekStart && completedDate <= today;
    }).length;

    var days7 = lastDays(7);
    var rates = days7.map(function (d) { return S.completionRate(d); }).filter(function (r) { return r !== null; });
    var dailyRate = rates.length ? Math.round(rates.reduce(function (a, b) { return a + b; }, 0) / rates.length) : 0;

    var weekSessions = S.db.sessions.filter(function (s) { return s.date >= weekStart && s.date <= today; });
    var weekMin = weekSessions.reduce(function (s, x) { return s + x.seconds; }, 0) / 60;
    var weekRate = totalMin ? Math.round((weekMin / totalMin) * 100) : 0;

    host.innerHTML =
      UI.statCard({ label: 'المهام المنجزة', value: String(totalDone), sub: weekDone + ' هذا الأسبوع · متوسط يومي ' + dailyRate + '%', icon: '#i-tasks' }) +
      UI.statCard({ label: 'ساعات المؤقت', value: U.toHours(totalMin).toFixed(1), unit: 'س', sub: 'الجلسات المسجلة حتى اليوم', icon: '#i-clock', accent: 'accent-gold' }) +
      UI.statCard({ label: 'وقت المهام المسجّل', value: U.toHours(taskMin).toFixed(1), unit: 'س', sub: 'معروض مستقلاً عن المؤقت', icon: '#i-tasks' }) +
      UI.statCard({ label: 'المؤقت هذا الأسبوع', value: U.toHours(weekMin).toFixed(1), unit: 'س', sub: weekSessions.length + ' جلسة · ' + weekRate + '% من الإجمالي', icon: '#i-goal', accent: 'accent-gold' });
  }

  function renderCharts() {
    var days7 = lastDays(7);

    global.HT.Charts.bars(document.getElementById('chartHours'), days7.map(function (d) {
      var hasActivity = S.sessionsFor(d).length;
      return { label: U.dayShort(U.dayIndex(d)), value: hasActivity ? Math.round(S.achievementMinutesOn(d) / 6) / 10 : null };
    }), { valueFormat: function (v) { return v + ' س'; } });

    var days14 = lastDays(14);
    global.HT.Charts.line(document.getElementById('chartCompletion'), days14.map(function (d) {
      var r = S.completionRate(d);
      return { label: U.dayShort(U.dayIndex(d)), value: r };
    }), { max: 100 });

    global.HT.Charts.bars(document.getElementById('chartTasks'), days7.map(function (d) {
      var tasks = S.tasksFor(d);
      return { label: U.dayShort(U.dayIndex(d)), value: tasks.length ? tasks.filter(function (t) { return t.completed; }).length : null };
    }), {});

    var today = U.todayISO();
    var sessionsToDate = S.db.sessions.filter(function (s) { return s.date <= today; });
    var slices = ['work', 'study', 'other'].map(function (cat) {
      var sec = sessionsToDate.filter(function (s) { return s.category === cat; })
        .reduce(function (s, x) { return s + x.seconds; }, 0);
      return {
        label: cat === 'work' ? 'عمل' : cat === 'study' ? 'دراسة' : 'أخرى',
        value: Math.round(sec / 60) / 10,
        color: cat === 'work' ? C.turq : cat === 'study' ? C.blue : C.gold
      };
    });
    var totalSec = sessionsToDate.reduce(function (s, x) { return s + x.seconds; }, 0);
    global.HT.Charts.donut(document.getElementById('chartDonut'), slices, {
      centerValue: (Math.round(totalSec / 360) / 10),
      centerLabel: 'ساعة من المؤقت'
    });

    var byDay = [0, 1, 2, 3, 4, 5, 6].map(function (d) {
      var mins = 0;
      var hasActivity = false;
      sessionsToDate.forEach(function (s) {
        if (U.dayIndex(s.date) === d) { mins += s.seconds / 60; hasActivity = true; }
      });
      return { label: U.dayName(d), value: hasActivity ? Math.round(mins / 6) / 10 : null };
    });
    global.HT.Charts.hbars(document.getElementById('chartWeekday'), byDay, {
      valueFormat: function (v) { return v === null ? '—' : v + ' س'; }
    });
  }

  function renderGoalList() {
    var host = document.getElementById('statsGoalList');
    var goals = S.db.goals.slice().sort(function (a, b) { return b.progress - a.progress; });
    if (!goals.length) {
      host.innerHTML = UI.emptyState('#i-goal', 'لا توجد أهداف', 'أنشئ هدفاً لتتبّع نسبة تقدّمك هنا.');
      return;
    }
    host.innerHTML = goals.map(function (g) {
      return '<div class="list-row">' +
        '<div class="row-main">' +
          '<div class="row-title">' + U.esc(g.title) + '</div>' +
          '<div class="progress" style="margin-top:7px"><span style="width:' + g.progress + '%"></span></div>' +
          '<div class="row-sub"><span>' + g.progress + '%</span><span>' + U.esc(U.fmtDateAr(g.targetDate, { short: true })) + '</span></div>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function render() { renderKpis(); renderCharts(); renderGoalList(); }

  global.HT = global.HT || {};
  global.HT.Pages = global.HT.Pages || {};
  global.HT.Pages.stats = { init: init, render: render };
})(window);
