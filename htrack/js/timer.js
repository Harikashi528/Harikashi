/* ============================================================
   H-Track — timer.js
   Work/study timer: start, pause, resume, stop & save, history
   ============================================================ */
(function (global) {
  'use strict';

  var U = global.HT.Utils, S = global.HT.State, UI = global.HT.UI;
  var KEY = 'htrack.timer.v1';
  var state = { status: 'idle', elapsed: 0, segStart: 0, startedAt: null, category: 'work', label: '' };
  var ticker = null;

  var CATEGORY = { work: 'عمل', study: 'دراسة', other: 'أخرى' };
  var CATEGORY_COLOR = { work: '#2ee0c0', study: '#7fd8ff', other: '#d8b26a' };

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
    catch (e) {
      UI.toast('تعذّر حفظ حالة المؤقت محلياً؛ قد لا تُستعاد بعد إعادة التحميل.', 'err');
      return false;
    }
  }
  function restore() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return;
      var now = Date.now();
      var elapsed = Number(data.elapsed);
      var segStart = Number(data.segStart);
      var startedAt = Number(data.startedAt);
      state.status = ['idle', 'running', 'paused'].indexOf(data.status) > -1 ? data.status : 'idle';
      state.elapsed = isFinite(elapsed) && elapsed >= 0 ? elapsed : 0;
      state.segStart = isFinite(segStart) && segStart > 0 && segStart <= now ? segStart : 0;
      state.category = ['work', 'study', 'other'].indexOf(data.category) > -1 ? data.category : 'work';
      state.label = typeof data.label === 'string' ? data.label : '';
      if (state.status === 'idle') {
        state.elapsed = 0;
        state.segStart = 0;
        state.startedAt = null;
      } else {
        if (!isFinite(startedAt) || startedAt <= 0 || startedAt > now) {
          /* Older saved timers lack startedAt: infer the best available start. */
          startedAt = state.status === 'running' && state.segStart ?
            state.segStart - state.elapsed * 1000 : now - state.elapsed * 1000;
        }
        state.startedAt = isFinite(startedAt) && startedAt > 0 ? startedAt : now;
        if (state.status === 'running' && !state.segStart) state.status = 'paused';
        if (state.status === 'paused') state.segStart = 0;
      }
      save();
    } catch (e) { /* ignore */ }
  }

  function elapsedSeconds() {
    var base = state.elapsed;
    if (state.status === 'running') base += (Date.now() - state.segStart) / 1000;
    return Math.max(0, Math.round(base));
  }

  function init() {
    restore();
    var cat = document.getElementById('timerCategory');
    var note = document.getElementById('timerNote');
    if (cat) cat.value = state.category;
    if (note) note.value = state.label;

    cat.addEventListener('change', function () {
      var previous = state.category;
      state.category = cat.value;
      if (!save()) { state.category = previous; cat.value = previous; }
    });
    note.addEventListener('input', function () {
      var previous = state.label;
      state.label = note.value;
      if (!save()) { state.label = previous; note.value = previous; }
    });

    document.getElementById('btnTimerStart').addEventListener('click', function () {
      if (state.status === 'running') { UI.toast('المؤقت يعمل بالفعل', 'info'); return; }
      var previous = { status: state.status, elapsed: state.elapsed, segStart: state.segStart, startedAt: state.startedAt };
      var message;
      if (state.status === 'paused') {
        state.status = 'running';
        state.segStart = Date.now();
        message = 'استئناف الجلسة';
      } else {
        state.status = 'running';
        state.elapsed = 0;
        state.segStart = Date.now();
        state.startedAt = state.segStart;
        message = 'بدأت الجلسة';
      }
      if (!save()) {
        state.status = previous.status;
        state.elapsed = previous.elapsed;
        state.segStart = previous.segStart;
        state.startedAt = previous.startedAt;
        tick();
        return;
      }
      UI.toast(message, 'ok');
      tick();
    });

    document.getElementById('btnTimerPause').addEventListener('click', function () {
      if (state.status !== 'running') { UI.toast('المؤقت متوقف حالياً', 'info'); return; }
      var previous = { status: state.status, elapsed: state.elapsed, segStart: state.segStart };
      state.elapsed = elapsedSeconds();
      state.status = 'paused';
      state.segStart = 0;
      if (!save()) {
        state.status = previous.status;
        state.elapsed = previous.elapsed;
        state.segStart = previous.segStart;
        tick();
        return;
      }
      tick();
      UI.toast('تم الإيقاف المؤقت', 'info');
    });

    document.getElementById('btnTimerStop').addEventListener('click', function () {
      var secs = elapsedSeconds();
      if (secs < 1) { UI.toast('لا توجد مدة مسجّلة لإنهائها', 'err'); return; }
      var label = (document.getElementById('timerNote').value || '').trim() || CATEGORY[state.category];
      S.addSession({
        label: label,
        category: state.category,
        seconds: secs,
        /* A session spanning midnight belongs to its local start date. */
        date: U.toISO(new Date(state.startedAt || (Date.now() - secs * 1000))),
        startedAt: state.startedAt || (Date.now() - secs * 1000),
        endedAt: Date.now()
      }).then(function (savedSession) {
        if (!savedSession) return;
        state.status = 'idle';
        state.elapsed = 0;
        state.segStart = 0;
        state.startedAt = null;
        if (!save()) {
          try { localStorage.removeItem(KEY); } catch (e) { /* the prior active snapshot may remain unavailable to clear */ }
          tick();
          UI.toast('حُفظت الجلسة، لكن تعذّر حفظ حالة المؤقت النهائية.', 'err');
          return;
        }
        tick();
        UI.toast('تم تسجيل الجلسة: ' + U.fmtClock(secs), 'ok');
      });
    });

    document.getElementById('btnClearSessions').addEventListener('click', function () {
      if (!S.db.sessions.length) { UI.toast('السجل فارغ بالفعل', 'info'); return; }
      UI.confirm({
        title: 'مسح سجل الجلسات',
        message: 'سيتم حذف جميع الجلسات المحفوظة نهائياً. هل تريد المتابعة؟',
        okLabel: 'مسح الكل', danger: true
      }).then(function (ok) {
        if (!ok) return;
        S.clearSessions().then(function (cleared) {
          if (cleared) UI.toast('تم مسح السجل', 'ok');
        });
      });
    });

    document.getElementById('sessionList').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-del-session]');
      if (!btn) return;
      S.removeSession(btn.getAttribute('data-del-session')).then(function (removed) {
        if (removed) UI.toast('تم حذف الجلسة', 'ok');
      });
    });

    tick();
    ticker = setInterval(tick, 1000);
  }

  function tick() {
    var secs = elapsedSeconds();
    var disp = document.getElementById('timerDisplay');
    if (disp) disp.textContent = U.fmtClock(secs);

    var labelEl = document.getElementById('timerLabel');
    if (labelEl) {
      if (state.status === 'running') labelEl.textContent = 'جارٍ تسجيل الوقت · ' + CATEGORY[state.category];
      else if (state.status === 'paused') labelEl.textContent = 'متوقف مؤقتاً';
      else labelEl.textContent = 'جاهز للبدء';
    }

    var card = document.querySelector('.timer-card');
    if (card) card.classList.toggle('is-running', state.status === 'running');

    var startBtn = document.getElementById('btnTimerStart');
    if (startBtn) {
      var span = startBtn.querySelector('span');
      if (span) span.textContent = state.status === 'paused' ? 'استئناف' : 'ابدأ';
    }
    var pauseBtn = document.getElementById('btnTimerPause');
    if (pauseBtn) pauseBtn.disabled = state.status !== 'running';
    var stopBtn = document.getElementById('btnTimerStop');
    if (stopBtn) stopBtn.disabled = secs < 1;

    /* ring → progress toward the daily goal */
    var goalMin = (S.db.settings && S.db.settings.dailyGoalHours ? S.db.settings.dailyGoalHours : 4) * 60;
    var today = U.todayISO();
    var liveToday = state.startedAt && U.toISO(new Date(state.startedAt)) === today ? secs / 60 : 0;
    var todayMin = S.achievementMinutesOn(today) + liveToday;
    var pct = goalMin ? Math.min(100, Math.round((todayMin / goalMin) * 100)) : 0;
    if (global.HT.Charts) global.HT.Charts.ring(document.getElementById('timerRing'), pct, { lineWidth: 12, ticks: true });

    var hint = document.getElementById('timerHint');
    if (hint) {
      hint.textContent = 'الهدف اليومي: ' + (S.db.settings.dailyGoalHours || 4) + ' ساعات · سُجّل اليوم ' +
        U.fmtHoursLabel(todayMin) + ' (' + pct + '%)';
    }
  }

  function renderStats() {
    var host = document.getElementById('timerStats');
    if (!host) return;
    var todaySessions = S.sessionsFor(U.todayISO());
    var todaySec = todaySessions.reduce(function (s, x) { return s + x.seconds; }, 0);
    var today = U.todayISO();
    var weekStart = U.weekStartISO(today);
    var weekSessions = S.sessionsThisWeek().filter(function (x) { return x.date >= weekStart && x.date <= today; });
    var weekSec = weekSessions.reduce(function (s, x) { return s + x.seconds; }, 0);
    var pastSessions = S.db.sessions.filter(function (session) { return session.date <= today; });
    var avg = todaySessions.length ? todaySec / todaySessions.length : 0;
    var goal = S.db.settings.dailyGoalHours || 4;

    host.innerHTML =
      UI.statCard({ label: 'وقت اليوم', value: U.fmtHoursLabel(todaySec / 60), sub: 'الهدف ' + goal + ' س', icon: '#i-clock' }) +
      UI.statCard({ label: 'هذا الأسبوع', value: U.fmtHoursLabel(weekSec / 60), sub: weekSessions.length + ' جلسة', icon: '#i-stats', accent: 'accent-gold' }) +
      UI.statCard({ label: 'جلسات اليوم', value: String(todaySessions.length), sub: 'متوسط ' + U.fmtClock(avg), icon: '#i-timer' }) +
      UI.statCard({ label: 'إجمالي السجل', value: U.fmtHoursLabel(pastSessions.reduce(function (s, x) { return s + x.seconds; }, 0) / 60), sub: pastSessions.length + ' جلسة حتى اليوم', icon: '#i-flag' });
  }

  function renderList() {
    var host = document.getElementById('sessionList');
    if (!host) return;
    var sessions = S.db.sessions.slice().sort(function (a, b) { return (b.endedAt || 0) - (a.endedAt || 0); });
    if (!sessions.length) {
      host.innerHTML = UI.emptyState('#i-timer', 'لا توجد جلسات محفوظة',
        'ابدأ المؤقت وسجّل جلساتك — ستُحفظ هنا مع مجموع الساعات اليومية والأسبوعية.');
      return;
    }
    host.innerHTML = sessions.slice(0, 40).map(function (s) {
      return '<div class="list-row session-row">' +
        '<div class="row-main">' +
          '<div class="row-title">' + U.esc(s.label) + ' — ' + U.fmtClock(s.seconds) + '</div>' +
          '<div class="row-sub">' +
            '<span class="badge" style="color:' + CATEGORY_COLOR[s.category] + ';background:rgba(255,255,255,.05)">' + CATEGORY[s.category] + '</span>' +
            '<span>' + U.esc(U.relDayLabel(s.date)) + '</span>' +
            '<span>' + U.esc(U.fmtDateTimeAr(s.endedAt || s.startedAt || Date.now())) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="row-actions">' +
          '<button type="button" class="mini-btn danger" data-del-session="' + s.id + '" title="حذف الجلسة"><svg class="ic"><use href="#i-trash"/></svg></button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function render() { renderStats(); renderList(); }

  global.HT = global.HT || {};
  global.HT.Timer = { init: init, render: render, tick: tick, state: state };
})(window);
