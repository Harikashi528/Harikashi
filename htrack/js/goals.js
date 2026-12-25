/* ============================================================
   H-Track — goals.js
   Goals: create, target date, progress tracking, edit, delete
   ============================================================ */
(function (global) {
  'use strict';

  var U = global.HT.Utils, S = global.HT.State, UI = global.HT.UI;

  function init() {
    document.getElementById('btnAddGoal').addEventListener('click', function () { openForm(null); });
    var grid = document.getElementById('goalGrid');

    grid.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var card = e.target.closest('[data-goal-id]');
      if (!card) return;
      var id = card.getAttribute('data-goal-id');
      var act = btn.getAttribute('data-act');

      if (act === 'inc' || act === 'dec') {
        var g = S.getGoal(id);
        if (!g) return;
        var step = btn.getAttribute('data-step') ? Number(btn.getAttribute('data-step')) : 5;
        S.setGoalProgress(id, g.progress + (act === 'inc' ? step : -step));
      } else if (act === 'edit') {
        openForm(S.getGoal(id));
      } else if (act === 'del') {
        remove(S.getGoal(id));
      } else if (act === 'ms-add') {
        openMilestone(S.getGoal(id));
      } else if (act === 'ms-toggle') {
        S.toggleMilestone(id, btn.getAttribute('data-ms-id'));
      } else if (act === 'ms-del') {
        S.removeMilestone(id, btn.getAttribute('data-ms-id'));
      }
    });

    grid.addEventListener('input', function (e) {
      var range = e.target.closest('input[type="range"]');
      if (!range) return;
      var card = e.target.closest('[data-goal-id]');
      if (!card) return;
      var val = Number(range.value);
      var pct = card.querySelector('[data-pct]');
      if (pct) pct.textContent = val + '%';
      var bar = card.querySelector('.progress > span');
      if (bar) bar.style.width = val + '%';
    });

    grid.addEventListener('change', function (e) {
      var range = e.target.closest('input[type="range"]');
      if (!range) return;
      var card = e.target.closest('[data-goal-id]');
      if (!card) return;
      S.setGoalProgress(card.getAttribute('data-goal-id'), Number(range.value));
    });
  }

  function remove(goal) {
    if (!goal) return;
    UI.confirm({
      title: 'حذف الهدف',
      message: 'سيتم حذف «' + goal.title + '» ومؤشراته الفرعية.',
      okLabel: 'حذف', danger: true
    }).then(function (ok) {
      if (!ok) return;
      S.removeGoal(goal.id).then(function (removed) {
        if (removed) UI.toast('تم حذف الهدف', 'ok');
      });
    });
  }

  function openForm(goal) {
    var isEdit = !!goal;
    var body =
      '<div class="form-grid">' +
        '<div class="field span-2"><label for="gTitle">عنوان الهدف</label>' +
          '<input type="text" id="gTitle" maxlength="100" placeholder="مثال: إتمام الكتاب" value="' + U.esc(goal ? goal.title : '') + '"></div>' +
        '<div class="field span-2"><label for="gDesc">الوصف (اختياري)</label>' +
          '<textarea id="gDesc" maxlength="400" placeholder="لماذا هذا الهدف مهم؟">' + U.esc(goal ? goal.description : '') + '</textarea></div>' +
        '<div class="field"><label for="gDate">التاريخ المستهدف</label>' +
          '<input type="date" id="gDate" value="' + U.esc(goal ? goal.targetDate : U.addDays(U.todayISO(), 30)) + '"></div>' +
        '<div class="field"><label for="gProgress">نسبة التقدّم الحالية</label>' +
          '<input type="number" id="gProgress" min="0" max="100" step="5" value="' + (goal ? goal.progress : 0) + '"></div>' +
      '</div>';

    UI.modal({
      title: isEdit ? 'تعديل الهدف' : 'هدف جديد',
      body: body,
      actions: [
        { key: 'cancel', label: 'إلغاء', kind: 'ghost' },
        {
          key: 'save', label: isEdit ? 'حفظ' : 'إنشاء الهدف', kind: 'primary',
          onClick: function (close, wrap) {
            var title = wrap.querySelector('#gTitle').value.trim();
            if (!title) { UI.toast('عنوان الهدف مطلوب', 'err'); return false; }
            var payload = {
              title: title,
              description: wrap.querySelector('#gDesc').value.trim(),
              targetDate: wrap.querySelector('#gDate').value || U.addDays(U.todayISO(), 30),
              progress: U.clamp(Number(wrap.querySelector('#gProgress').value) || 0, 0, 100)
            };
            var saved = isEdit ? S.updateGoal(goal.id, payload) : S.addGoal(payload);
            return saved.then(function (record) {
              if (!record) return false;
              UI.toast(isEdit ? 'تم تحديث الهدف' : 'تم إنشاء الهدف', 'ok');
              return true;
            });
          }
        }
      ]
    });
  }

  function openMilestone(goal) {
    if (!goal) return;
    var body = '<div class="field"><label for="msTitle">الجانب الفرعي</label>' +
      '<input type="text" id="msTitle" maxlength="90" placeholder="مثال: قراءة الفصل الأول"></div>';
    UI.modal({
      title: 'إضافة جانب فرعي',
      body: body,
      actions: [
        { key: 'cancel', label: 'إلغاء', kind: 'ghost' },
        {
          key: 'save', label: 'إضافة', kind: 'primary',
          onClick: function (close, wrap) {
            var v = wrap.querySelector('#msTitle').value.trim();
            if (!v) { UI.toast('اكتب اسم الجانب الفرعي', 'err'); return false; }
            return S.addMilestone(goal.id, v).then(function (record) {
              if (!record) return false;
              UI.toast('تمت الإضافة', 'ok');
              return true;
            });
          }
        }
      ]
    });
  }

  function cardHtml(g) {
    var overdue = g.progress < 100 && g.targetDate && U.daysBetween(U.todayISO(), g.targetDate) < 0;
    var daysLeft = g.targetDate ? U.daysBetween(U.todayISO(), g.targetDate) : null;
    var targetText = g.targetDate
      ? (daysLeft < 0 ? 'تجاوز الموعد بـ ' + Math.abs(daysLeft) + ' يوم' : (daysLeft === 0 ? 'موعده اليوم' : 'باقي ' + daysLeft + ' يوم'))
      : 'بلا تاريخ مستهدف';
    var done = g.progress >= 100;
    var doneMs = (g.milestones || []).filter(function (m) { return m.done; }).length;

    return '<article class="goal-card' + (done ? ' done' : '') + '" data-goal-id="' + g.id + '">' +
      '<h3>' + U.esc(g.title) + '</h3>' +
      (g.description ? '<p class="goal-desc">' + U.esc(g.description) + '</p>' : '') +
      '<div class="goal-meta">' +
        '<span class="goal-pct" data-pct>' + g.progress + '%</span>' +
        '<span class="goal-target">' + U.esc(targetText) + '</span>' +
      '</div>' +
      '<div class="progress"><span style="width:' + g.progress + '%"></span></div>' +
      '<div class="goal-meta" style="margin-top:8px;margin-bottom:0">' +
        '<span class="tiny muted">' + U.esc(U.fmtDateAr(g.targetDate, { noYear: true })) + '</span>' +
        '<span>' + (done ? '<span class="badge badge-done">مكتمل</span>' : (overdue ? '<span class="badge badge-high">متأخر</span>' : '<span class="badge badge-turq">جارٍ</span>')) + '</span>' +
      '</div>' +
      '<div class="goal-controls">' +
        '<button type="button" class="mini-btn" data-act="dec" data-step="5" title="إنقاص 5%"><svg class="ic"><use href="#i-x"/></svg></button>' +
        '<input type="range" min="0" max="100" step="5" value="' + g.progress + '" aria-label="نسبة التقدم">' +
        '<button type="button" class="mini-btn" data-act="inc" data-step="5" title="زيادة 5%"><svg class="ic"><use href="#i-plus"/></svg></button>' +
      '</div>' +
      ((g.milestones && g.milestones.length)
        ? '<div class="milestones">' + g.milestones.map(function (m) {
            return '<label class="milestone' + (m.done ? ' done' : '') + '">' +
              '<input type="checkbox" data-act="ms-toggle" data-ms-id="' + m.id + '"' + (m.done ? ' checked' : '') + '>' +
              '<span>' + U.esc(m.title) + '</span>' +
              '<button type="button" class="mini-btn danger" data-act="ms-del" data-ms-id="' + m.id + '" title="حذف">' +
              '<svg class="ic"><use href="#i-trash"/></svg></button></label>';
          }).join('') + '</div>'
        : '') +
      '<div class="goal-actions">' +
        '<button type="button" class="mini-btn" data-act="ms-add" title="إضافة جانب فرعي"><svg class="ic"><use href="#i-plus"/></svg></button>' +
        '<span class="tiny muted" style="flex:1">' + doneMs + '/' + (g.milestones || []).length + ' جانب فرعي</span>' +
        '<button type="button" class="mini-btn" data-act="edit" title="تعديل"><svg class="ic"><use href="#i-edit"/></svg></button>' +
        '<button type="button" class="mini-btn danger" data-act="del" title="حذف"><svg class="ic"><use href="#i-trash"/></svg></button>' +
      '</div>' +
    '</article>';
  }

  function render() {
    var grid = document.getElementById('goalGrid');
    var goals = S.db.goals.slice().sort(function (a, b) {
      if ((a.progress >= 100) !== (b.progress >= 100)) return a.progress >= 100 ? 1 : -1;
      return (a.targetDate || '').localeCompare(b.targetDate || '');
    });
    if (!goals.length) {
      grid.innerHTML = UI.emptyState('#i-goal', 'لا توجد أهداف بعد',
        'حدّد هدفاً واضحاً بتاريخ مستهدف، وتابع نسبة تقدّمك خطوة بخطوة.');
      return;
    }
    grid.innerHTML = goals.map(cardHtml).join('');
  }

  global.HT = global.HT || {};
  global.HT.Pages = global.HT.Pages || {};
  global.HT.Pages.goals = { init: init, render: render, openForm: openForm };
})(window);
