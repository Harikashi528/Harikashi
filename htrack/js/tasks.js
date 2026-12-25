/* ============================================================
   H-Track — tasks.js
   Daily tasks: add / edit / delete / complete / log time / priority
   ============================================================ */
(function (global) {
  'use strict';

  var U = global.HT.Utils, S = global.HT.State, UI = global.HT.UI;
  var PRIORITY = { high: 'عالية', medium: 'متوسطة', low: 'منخفضة' };
  var ORDER = { high: 0, medium: 1, low: 2 };
  var filters = { date: '', priority: 'all', status: 'all', q: '' };

  function init() {
    filters.date = U.todayISO();
    var dateInput = document.getElementById('taskDate');
    if (dateInput) dateInput.value = filters.date;

    dateInput.addEventListener('change', function () {
      filters.date = dateInput.value || U.todayISO();
      render();
    });

    var search = document.getElementById('taskSearch');
    search.addEventListener('input', U.debounce(function () {
      filters.q = search.value.trim();
      render();
    }, 200));

    U.$$('#taskPriorityFilter .chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        U.$$('#taskPriorityFilter .chip').forEach(function (c) { c.classList.remove('is-active'); });
        chip.classList.add('is-active');
        filters.priority = chip.getAttribute('data-priority');
        render();
      });
    });

    U.$$('#taskStatusFilter .chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        U.$$('#taskStatusFilter .chip').forEach(function (c) { c.classList.remove('is-active'); });
        chip.classList.add('is-active');
        filters.status = chip.getAttribute('data-status');
        render();
      });
    });

    document.getElementById('btnAddTask').addEventListener('click', function () { openForm(null); });

    var list = document.getElementById('taskList');
    list.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var id = btn.getAttribute('data-id');
      var act = btn.getAttribute('data-act');
      if (act === 'toggle') S.toggleTask(id);
      else if (act === 'edit') openForm(S.getTask(id));
      else if (act === 'time') openTime(S.getTask(id));
      else if (act === 'del') remove(S.getTask(id));
    });
  }

  function remove(task) {
    if (!task) return;
    UI.confirm({
      title: 'حذف المهمة',
      message: 'سيتم حذف «' + task.title + '» نهائياً مع وقتِها المسجّل.',
      okLabel: 'حذف', danger: true
    }).then(function (ok) {
      if (!ok) return;
      S.removeTask(task.id).then(function (removed) {
        if (removed) UI.toast('تم حذف المهمة', 'ok');
      });
    });
  }

  function openForm(task) {
    var isEdit = !!task;
    var body =
      '<div class="form-grid">' +
        '<div class="field span-2"><label for="fTitle">عنوان المهمة</label>' +
          '<input type="text" id="fTitle" maxlength="120" placeholder="مثال: مراجعة الفصل الثالث" value="' + U.esc(task ? task.title : '') + '"></div>' +
        '<div class="field span-2"><label for="fNotes">ملاحظات (اختياري)</label>' +
          '<textarea id="fNotes" maxlength="500" placeholder="تفاصيل إضافية عن المهمة">' + U.esc(task ? task.notes : '') + '</textarea></div>' +
        '<div class="field"><label for="fPriority">الأولوية</label><select id="fPriority">' +
          ['high', 'medium', 'low'].map(function (p) {
            var sel = task && task.priority === p ? ' selected' : (!task && p === 'medium' ? ' selected' : '');
            return '<option value="' + p + '"' + sel + '>' + PRIORITY[p] + '</option>';
          }).join('') +
        '</select></div>' +
        '<div class="field"><label for="fDate">التاريخ</label><input type="date" id="fDate" value="' + U.esc(task ? task.date : filters.date) + '"></div>' +
      '</div>';

    UI.modal({
      title: isEdit ? 'تعديل المهمة' : 'مهمة جديدة',
      body: body,
      actions: [
        { key: 'cancel', label: 'إلغاء', kind: 'ghost' },
        {
          key: 'save', label: isEdit ? 'حفظ التعديلات' : 'إضافة المهمة', kind: 'primary',
          onClick: function (close, wrap) {
            var title = wrap.querySelector('#fTitle').value.trim();
            if (!title) {
              UI.toast('عنوان المهمة مطلوب', 'err');
              wrap.querySelector('#fTitle').focus();
              return false;
            }
            var payload = {
              title: title,
              notes: wrap.querySelector('#fNotes').value.trim(),
              priority: wrap.querySelector('#fPriority').value,
              date: wrap.querySelector('#fDate').value || U.todayISO()
            };
            var saved = isEdit ? S.updateTask(task.id, payload) : S.addTask(payload);
            return saved.then(function (record) {
              if (!record) return false;
              UI.toast(isEdit ? 'تم حفظ التعديلات' : 'تمت إضافة المهمة', 'ok');
              return true;
            });
          }
        }
      ]
    });
  }

  function openTime(task) {
    if (!task) return;
    var current = task.minutes || 0;
    var body =
      '<div style="display:flex;flex-direction:column;gap:14px">' +
        '<div class="field"><label>الوقت المسجّل حالياً</label>' +
          '<div style="font-size:26px;font-weight:800;color:var(--turq)">' + U.fmtDuration(current) + '</div></div>' +
        '<div class="field"><label>إضافة سريعة</label><div class="chips">' +
          [15, 30, 45, 60, 90].map(function (m) {
            return '<button type="button" class="chip" data-add="' + m + '">+' + m + ' د</button>';
          }).join('') +
        '</div></div>' +
        '<div class="field"><label for="fMinutes">إضافة دقيقة محددة</label>' +
          '<input type="number" id="fMinutes" min="1" max="600" step="1" value="15"></div>' +
      '</div>';

    var m = UI.modal({
      title: 'تسجيل وقت الإنجاز',
      body: body,
      actions: [
        { key: 'cancel', label: 'إلغاء', kind: 'ghost' },
        {
          key: 'save', label: 'تسجيل الوقت', kind: 'primary',
          onClick: function (close, wrap) {
            var mins = Number(wrap.querySelector('#fMinutes').value);
            if (!mins || mins <= 0) { UI.toast('أدخل مدة صحيحة', 'err'); return false; }
            return S.logTaskTime(task.id, mins).then(function (record) {
              if (!record) return false;
              UI.toast('تم تسجيل ' + U.fmtDuration(mins), 'ok');
              return true;
            });
          }
        }
      ]
    });

    if (m) {
      m.root.addEventListener('click', function (e) {
        var chip = e.target.closest('[data-add]');
        if (!chip) return;
        var add = Number(chip.getAttribute('data-add'));
        var input = m.root.querySelector('#fMinutes');
        input.value = add;
        var label = m.root.querySelector('.field > div');
        label.textContent = 'سيُضاف ' + U.fmtDuration(current + add) + ' إجمالاً';
      });
    }
  }

  function rowHtml(task) {
    var time = task.minutes ? U.fmtDuration(task.minutes) : '';
    return '<article class="task-card p-' + task.priority + (task.completed ? ' is-done' : '') + '" data-id="' + task.id + '">' +
      '<button type="button" class="task-check" data-act="toggle" data-id="' + task.id + '" aria-label="تحديد كمكتملة">' +
        '<svg class="ic"><use href="#i-check"/></svg></button>' +
      '<div class="task-main">' +
        '<div class="task-title">' + U.esc(task.title) + '</div>' +
        (task.notes ? '<div class="task-notes">' + U.esc(task.notes) + '</div>' : '') +
        '<div class="task-meta">' +
          '<span class="badge badge-' + task.priority + '">' + PRIORITY[task.priority] + '</span>' +
          (task.completed ? '<span class="badge badge-done">منجزة</span>' : '<span class="badge badge-turq">قيد التنفيذ</span>') +
          (time ? '<span class="badge badge-gold">⏱ ' + U.esc(time) + '</span>' : '') +
          '<span class="tiny muted">' + U.esc(U.fmtDateAr(task.date, { short: true })) + '</span>' +
        '</div>' +
      '</div>' +
      '<div class="task-actions">' +
        '<button type="button" class="mini-btn" data-act="time" data-id="' + task.id + '" title="تسجيل وقت الإنجاز"><svg class="ic"><use href="#i-clock"/></svg></button>' +
        '<button type="button" class="mini-btn" data-act="edit" data-id="' + task.id + '" title="تعديل"><svg class="ic"><use href="#i-edit"/></svg></button>' +
        '<button type="button" class="mini-btn danger" data-act="del" data-id="' + task.id + '" title="حذف"><svg class="ic"><use href="#i-trash"/></svg></button>' +
      '</div>' +
    '</article>';
  }

  function visibleTasks() {
    var q = filters.q.toLowerCase();
    return S.tasksFor(filters.date)
      .filter(function (t) {
        if (filters.priority !== 'all' && t.priority !== filters.priority) return false;
        if (filters.status === 'pending' && t.completed) return false;
        if (filters.status === 'done' && !t.completed) return false;
        if (q && (t.title + ' ' + (t.notes || '')).toLowerCase().indexOf(q) === -1) return false;
        return true;
      })
      .sort(function (a, b) {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        if (ORDER[a.priority] !== ORDER[b.priority]) return ORDER[a.priority] - ORDER[b.priority];
        return (a.createdAt || 0) - (b.createdAt || 0);
      });
  }

  function render() {
    var listEl = document.getElementById('taskList');
    var sumEl = document.getElementById('taskSummary');
    var all = S.tasksFor(filters.date);
    var done = all.filter(function (t) { return t.completed; }).length;
    var minutes = all.reduce(function (s, t) { return s + (t.minutes || 0); }, 0);
    var rate = all.length ? Math.round((done / all.length) * 100) : 0;

    sumEl.innerHTML =
      '<span class="summary-pill"><span class="dot"></span>إجمالي المهام <b>' + all.length + '</b></span>' +
      '<span class="summary-pill"><span class="dot" style="background:var(--ok)"></span>منجزة <b>' + done + '</b></span>' +
      '<span class="summary-pill"><span class="dot" style="background:var(--warn)"></span>متبقية <b>' + (all.length - done) + '</b></span>' +
      '<span class="summary-pill"><span class="dot" style="background:var(--gold)"></span>نسبة الإنجاز <b>' + rate + '%</b></span>' +
      '<span class="summary-pill"><span class="dot"></span>وقت مسجّل <b>' + U.fmtDuration(minutes) + '</b></span>';

    var visible = visibleTasks();
    if (!visible.length) {
      listEl.innerHTML = UI.emptyState('#i-tasks',
        all.length ? 'لا توجد مهام مطابقة للفلاتر' : 'لا توجد مهام في هذا اليوم',
        all.length ? 'جرّب تغيير الفلتر أو مسح البحث.' : 'ابدأ بإضافة أول مهمة لك — كل خطوة صغيرة تُبنى بها العادة.');
      return;
    }
    listEl.innerHTML = visible.map(rowHtml).join('');
  }

  global.HT = global.HT || {};
  global.HT.Pages = global.HT.Pages || {};
  global.HT.Pages.tasks = { init: init, render: render, rowHtml: rowHtml, openForm: openForm };
})(window);
