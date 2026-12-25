/* ============================================================
   H-Track — schedule.js
   Weekly study timetable (Saturday → Friday), class CRUD
   ============================================================ */
(function (global) {
  'use strict';

  var U = global.HT.Utils, S = global.HT.State, UI = global.HT.UI;
  var SLOT_MIN = 1;
  var SLOT_H = 1;            /* one pixel per minute */
  var COLORS = ['0', '1', '2', '3'];

  function init() {
    document.getElementById('btnAddClass').addEventListener('click', function () { openForm(null); });
    var tt = document.getElementById('timetable');
    tt.addEventListener('click', function (e) {
      var block = e.target.closest('[data-class-id]');
      if (!block) return;
      openForm(S.getClass(block.getAttribute('data-class-id')));
    });
  }

  function dayLabel(idx) { return U.dayName(idx); }

  function intervalsOverlap(startA, endA, startB, endB) {
    return startA < endB && startB < endA;
  }

  function findConflict(start, end, classes, excludedId) {
    var startMin = U.toMinutes(start), endMin = U.toMinutes(end);
    return classes.find(function (c) {
      if (excludedId !== null && excludedId !== undefined && c.id === excludedId) return false;
      return intervalsOverlap(startMin, endMin, U.toMinutes(c.start), U.toMinutes(c.end));
    }) || null;
  }

  function openForm(cls) {
    var isEdit = !!cls;
    var dayOptions = [0, 1, 2, 3, 4, 5, 6].map(function (d) {
      var sel = cls && cls.day === d ? ' selected' : (!cls && d === U.dayIndex(new Date()) ? ' selected' : '');
      return '<option value="' + d + '"' + sel + '>' + U.dayName(d) + '</option>';
    }).join('');

    var body =
      '<div class="form-grid">' +
        '<div class="field span-2"><label for="cSubject">المادة</label>' +
          '<input type="text" id="cSubject" maxlength="80" placeholder="مثال: الرياضيات المتقدمة" value="' + U.esc(cls ? cls.subject : '') + '"></div>' +
        '<div class="field span-2"><label for="cDay">اليوم</label><select id="cDay">' + dayOptions + '</select></div>' +
        '<div class="field"><label for="cStart">وقت البداية</label><input type="time" id="cStart" value="' + U.esc(cls ? cls.start : '08:00') + '"></div>' +
        '<div class="field"><label for="cEnd">وقت النهاية</label><input type="time" id="cEnd" value="' + U.esc(cls ? cls.end : '09:30') + '"></div>' +
        '<div class="field span-2"><label for="cRoom">المعلّم / القاعة (اختياري)</label>' +
          '<input type="text" id="cRoom" maxlength="60" placeholder="مثال: القاعة 3" value="' + U.esc(cls ? cls.room : '') + '"></div>' +
        '<div class="field span-2"><label>لون الحصة</label><div class="chips" id="cColors">' +
          COLORS.map(function (c, i) {
            var active = cls ? String(cls.color) === c : i === 0;
            var names = ['فيروزي', 'أزرق', 'ذهبي', 'أسود فاخر'];
            return '<button type="button" class="chip' + (active ? ' is-active' : '') + '" data-color="' + c + '">' + names[i] + '</button>';
          }).join('') +
        '</div></div>' +
      '</div>';

    var selectedColor = cls ? String(cls.color) : '0';

    var m = UI.modal({
      title: isEdit ? 'تعديل الحصة' : 'إضافة حصة',
      body: body,
      actions: [
        { key: 'cancel', label: 'إلغاء', kind: 'ghost' },
        {
          key: 'save', label: isEdit ? 'حفظ' : 'إضافة الحصة', kind: 'primary',
          onClick: function (close, wrap) {
            var subject = wrap.querySelector('#cSubject').value.trim();
            if (!subject) { UI.toast('اسم المادة مطلوب', 'err'); wrap.querySelector('#cSubject').focus(); return false; }
            var start = wrap.querySelector('#cStart').value;
            var end = wrap.querySelector('#cEnd').value;
            if (!start || !end) { UI.toast('حدد وقت البداية والنهاية', 'err'); return false; }
            if (U.toMinutes(end) <= U.toMinutes(start)) { UI.toast('وقت النهاية يجب أن يكون بعد البداية', 'err'); return false; }
            var day = Number(wrap.querySelector('#cDay').value);
            var conflict = findConflict(start, end, S.classesFor(day), isEdit ? cls.id : null);
            var payload = {
              subject: subject, day: day, start: start, end: end,
              room: wrap.querySelector('#cRoom').value.trim(), color: Number(selectedColor)
            };
            var saved = isEdit ? S.updateClass(cls.id, payload) : S.addClass(payload);
            return saved.then(function (record) {
              if (!record) return false;
              UI.toast(isEdit ? 'تم تحديث الحصة' : 'تمت إضافة الحصة', 'ok');
              if (conflict) UI.toast('تنبيه: يوجد تداخل مع «' + conflict.subject + '»', 'info');
              return true;
            });
          }
        },
        (isEdit ? { key: 'del', label: 'حذف', kind: 'danger', onClick: function () {
          UI.confirm({
            title: 'حذف الحصة',
            message: 'سيتم حذف حصة «' + cls.subject + '» من الجدول.',
            okLabel: 'حذف', danger: true
          }).then(function (ok) {
            if (ok) return S.removeClass(cls.id).then(function (removed) {
              if (removed) UI.toast('تم حذف الحصة', 'ok');
            });
          });
          return true;
        } } : null)
      ].filter(Boolean)
    });

    if (m) {
      m.root.addEventListener('click', function (e) {
        var chip = e.target.closest('[data-color]');
        if (!chip) return;
        U.$$('#cColors .chip', m.root).forEach(function (c) { c.classList.remove('is-active'); });
        chip.classList.add('is-active');
        selectedColor = chip.getAttribute('data-color');
      });
    }
  }

  function render() {
    var meta = document.getElementById('scheduleMeta');
    var tt = document.getElementById('timetable');
    var classes = S.db.classes;
    var totalMinutes = classes.reduce(function (s, c) { return s + (U.toMinutes(c.end) - U.toMinutes(c.start)); }, 0);
    var daysSet = {}; classes.forEach(function (c) { daysSet[c.day] = true; });
    var dayCount = Object.keys(daysSet).length;

    meta.innerHTML =
      '<div class="stat-mini"><span>عدد الحصص</span><strong>' + classes.length + '</strong></div>' +
      '<div class="stat-mini"><span>ساعات الدراسة الأسبوعية</span><strong>' + U.toHours(totalMinutes) + '<span class="unit"> س</span></strong></div>' +
      '<div class="stat-mini"><span>أيام فيها حصص</span><strong>' + dayCount + '<span class="unit"> من 7</span></strong></div>' +
      '<div class="stat-mini"><span>متوسط الحصة</span><strong>' + (classes.length ? U.toHours(totalMinutes / classes.length) : 0) + '<span class="unit"> س</span></strong></div>';

    if (!classes.length) {
      tt.style.gridTemplateColumns = '1fr';
      tt.style.gridTemplateRows = 'auto';
      tt.style.minWidth = '0';
      tt.innerHTML = UI.emptyState('#i-book', 'الجدول فارغ',
        'أضف حصصك الدراسية لتظهر في جدول أسبوعي من السبت إلى الجمعة.');
      var oldList = document.querySelector('.timetable-wrap .day-list');
      if (oldList) oldList.remove();
      return;
    }

    /* time range */
    var minStart = Infinity, maxEnd = 0;
    classes.forEach(function (c) {
      minStart = Math.min(minStart, U.toMinutes(c.start));
      maxEnd = Math.max(maxEnd, U.toMinutes(c.end));
    });
    var startMin = Math.floor(minStart / 60) * 60;
    var endMin = Math.ceil(maxEnd / 60) * 60;
    if (endMin - startMin < 8 * 60) endMin = startMin + 8 * 60;
    var slots = Math.round((endMin - startMin) / SLOT_MIN);

    var weekStart = U.weekStart(new Date());
    var todayIdx = U.dayIndex(new Date());

    var html = '';
    html += '<div class="tt-head" style="grid-column:1;grid-row:1">الأيام</div>';
    for (var d = 0; d < 7; d++) {
      var date = new Date(weekStart.getTime());
      date.setDate(date.getDate() + d);
      var isToday = d === todayIdx;
      html += '<div class="tt-head' + (isToday ? ' today' : '') + '" style="grid-column:' + (d + 2) + ';grid-row:1">' +
        '<div class="d-name">' + U.dayName(d) + '</div>' +
        '<div class="d-date">' + date.getDate() + '/' + (date.getMonth() + 1) + '</div></div>';
    }

    /* time gutter */
    for (var s = 0; s < slots; s++) {
      var mins = startMin + s * SLOT_MIN;
      if (mins % 60 === 0) {
        var label = U.fmtTimeAr(U.pad(Math.floor(mins / 60)) + ':00');
        html += '<div class="tt-time" style="grid-column:1;grid-row:' + (s + 2) + '">' + label + '</div>';
      }
    }

    /* day columns background */
    for (var c2 = 0; c2 < 7; c2++) {
      html += '<div class="tt-col' + (c2 === todayIdx ? ' today' : '') + '" style="grid-column:' + (c2 + 2) + ';grid-row:2/' + (slots + 2) + '"></div>';
    }

    /* class blocks with lane packing */
    for (var day = 0; day < 7; day++) {
      var list = S.classesFor(day);
      var lanes = [];
      list.forEach(function (cl) {
        var lane = 0;
        while (lanes[lane] !== undefined && lanes[lane] > U.toMinutes(cl.start)) lane++;
        lanes[lane] = U.toMinutes(cl.end);
        var rowStart = Math.round((U.toMinutes(cl.start) - startMin) / SLOT_MIN) + 2;
        var rowEnd = Math.round((U.toMinutes(cl.end) - startMin) / SLOT_MIN) + 2;
        var shift = lane * 20;
        html += '<div class="tt-block c' + (cl.color % 4) + '" data-class-id="' + cl.id + '" title="' + U.esc(cl.subject + ' — ' + cl.start + ' إلى ' + cl.end) + '" ' +
          'style="grid-column:' + (day + 2) + ';grid-row:' + rowStart + '/' + rowEnd + ';' +
          'margin-inline-start:' + (6 + shift) + 'px;margin-inline-end:6px;' +
          (lane ? 'border-inline-end:2px solid rgba(255,255,255,.35);' : '') + '">' +
          '<div class="tt-subject">' + U.esc(cl.subject) + '</div>' +
          '<div class="tt-time">' + U.esc(cl.start) + ' – ' + U.esc(cl.end) + '</div>' +
          (cl.room ? '<div class="tt-room">' + U.esc(cl.room) + '</div>' : '') +
          '</div>';
      });
    }

    tt.style.gridTemplateColumns = '64px repeat(7, minmax(104px, 1fr))';
    tt.style.gridTemplateRows = '52px repeat(' + slots + ', ' + SLOT_H + 'px)';
    tt.style.minWidth = '';
    tt.innerHTML = html;

    /* per-day list for narrow screens */
    var wrap = document.querySelector('.timetable-wrap');
    var old = wrap.querySelector('.day-list');
    if (old) old.remove();
    var listHtml = '<div class="day-list" style="padding:16px 18px;border-top:1px solid var(--line);display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(210px,1fr))">';
    for (var dd = 0; dd < 7; dd++) {
      var dl = S.classesFor(dd);
      var mins = dl.reduce(function (a, c) { return a + (U.toMinutes(c.end) - U.toMinutes(c.start)); }, 0);
      listHtml += '<div class="stat-mini" style="min-width:0"><span>' + U.dayName(dd) + ' — ' + dl.length + ' حصص · ' + U.toHours(mins) + ' س</span>' +
        (dl.length ? dl.map(function (c) {
          return '<strong style="font-size:13px;font-weight:600;display:block;color:var(--txt-2)">' + U.esc(c.subject) + ' <span class="tiny muted">' + c.start + '–' + c.end + '</span></strong>';
        }).join('') : '<strong style="font-size:13px;font-weight:600;display:block;color:var(--txt-3)">— راحة —</strong>') +
        '</div>';
    }
    listHtml += '</div>';
    wrap.insertAdjacentHTML('beforeend', listHtml);
  }

  global.HT = global.HT || {};
  global.HT.Pages = global.HT.Pages || {};
  global.HT.Pages.schedule = { init: init, render: render, openForm: openForm, intervalsOverlap: intervalsOverlap, findConflict: findConflict };
})(window);
