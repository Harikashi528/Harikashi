/* ============================================================
   H-Track — storage.js
   LocalStorage persistence layer with graceful failure handling
   ============================================================ */
(function (global) {
  'use strict';

  var KEY = 'htrack.db.v1';
  var BACKUP_KEY = 'htrack.db.v1.backup';
  var available = (function () {
    try {
      var t = '__htrack_probe__';
      localStorage.setItem(t, '1');
      localStorage.removeItem(t);
      return true;
    } catch (e) { return false; }
  })();

  function defaults() {
    return {
      version: 1,
      tasks: [],
      classes: [],
      sessions: [],
      goals: [],
      settings: { dailyGoalHours: 4, createdAt: Date.now() }
    };
  }

  function isText(value, nonempty) {
    return typeof value === 'string' && (!nonempty || !!value.trim());
  }
  function isNumber(value, min, max) {
    return typeof value === 'number' && isFinite(value) && value >= min && value <= max;
  }
  function isDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    var p = value.split('-').map(Number), d = new Date(p[0], p[1] - 1, p[2]);
    return d.getFullYear() === p[0] && d.getMonth() === p[1] - 1 && d.getDate() === p[2];
  }
  function isTime(value) {
    return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
  }
  function validId(value) { return isText(value, true); }
  function fallback(value, test, defaultValue) { return test(value) ? value : defaultValue; }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  function normalizedTask(item) {
    if (!item || typeof item !== 'object' || Array.isArray(item) || !validId(item.id) ||
        !isText(item.title, true) || !isDate(item.date)) return null;
    return {
      id: item.id,
      title: item.title.trim(),
      notes: fallback(item.notes, function (v) { return isText(v, false); }, ''),
      priority: ['high', 'medium', 'low'].indexOf(item.priority) >= 0 ? item.priority : 'medium',
      date: item.date,
      completed: typeof item.completed === 'boolean' ? item.completed : false,
      completedAt: item.completedAt === null || isNumber(item.completedAt, 0, Number.MAX_SAFE_INTEGER) ? item.completedAt : null,
      minutes: fallback(item.minutes, function (v) { return isNumber(v, 0, Number.MAX_SAFE_INTEGER); }, 0),
      createdAt: fallback(item.createdAt, function (v) { return isNumber(v, 0, Number.MAX_SAFE_INTEGER); }, Date.now())
    };
  }
  function normalizedClass(item) {
    if (!item || typeof item !== 'object' || Array.isArray(item) || !validId(item.id) || !isText(item.subject, true)) return null;
    var day = isNumber(item.day, 0, 6) && Math.floor(item.day) === item.day ? item.day : 0;
    var start = fallback(item.start, isTime, '08:00');
    var end = fallback(item.end, isTime, '09:00');
    if (start >= end) { start = '08:00'; end = '09:00'; }
    return {
      id: item.id,
      subject: item.subject.trim(),
      day: day,
      start: start,
      end: end,
      room: fallback(item.room, function (v) { return isText(v, false); }, ''),
      color: isNumber(item.color, 0, 3) && Math.floor(item.color) === item.color ? item.color : 0
    };
  }
  function normalizedSession(item) {
    if (!item || typeof item !== 'object' || Array.isArray(item) || !validId(item.id) || !isDate(item.date)) return null;
    return {
      id: item.id,
      label: fallback(item.label, function (v) { return isText(v, true); }, 'جلسة عمل').trim(),
      category: ['work', 'study', 'other'].indexOf(item.category) >= 0 ? item.category : 'work',
      seconds: fallback(item.seconds, function (v) { return isNumber(v, 0, Number.MAX_SAFE_INTEGER); }, 0),
      date: item.date,
      startedAt: fallback(item.startedAt, function (v) { return isNumber(v, 0, Number.MAX_SAFE_INTEGER); }, 0),
      endedAt: fallback(item.endedAt, function (v) { return isNumber(v, 0, Number.MAX_SAFE_INTEGER); }, 0)
    };
  }
  function normalizedGoal(item) {
    if (!item || typeof item !== 'object' || Array.isArray(item) || !validId(item.id) || !isText(item.title, true)) return null;
    var milestones = Array.isArray(item.milestones) ? item.milestones.reduce(function (list, m) {
      if (m && typeof m === 'object' && validId(m.id) && isText(m.title, true)) {
        list.push({ id: m.id, title: m.title.trim(), done: typeof m.done === 'boolean' ? m.done : false });
      }
      return list;
    }, []) : [];
    return {
      id: item.id,
      title: item.title.trim(),
      description: fallback(item.description, function (v) { return isText(v, false); }, ''),
      targetDate: isDate(item.targetDate) ? item.targetDate : todayISO(),
      progress: fallback(item.progress, function (v) { return isNumber(v, 0, 100); }, 0),
      milestones: milestones,
      createdAt: fallback(item.createdAt, function (v) { return isNumber(v, 0, Number.MAX_SAFE_INTEGER); }, Date.now()),
      updatedAt: fallback(item.updatedAt, function (v) { return isNumber(v, 0, Number.MAX_SAFE_INTEGER); }, Date.now())
    };
  }

  function normalize(raw) {
    var base = defaults();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
    var cleaners = { tasks: normalizedTask, classes: normalizedClass, sessions: normalizedSession, goals: normalizedGoal };
    Object.keys(cleaners).forEach(function (key) {
      base[key] = Array.isArray(raw[key]) ? raw[key].map(cleaners[key]).filter(Boolean) : [];
    });
    var settings = raw.settings && typeof raw.settings === 'object' && !Array.isArray(raw.settings) ? raw.settings : {};
    base.settings.dailyGoalHours = isNumber(settings.dailyGoalHours, 1, 16) ? settings.dailyGoalHours : 4;
    base.settings.createdAt = isNumber(settings.createdAt, 0, Number.MAX_SAFE_INTEGER) ? settings.createdAt : base.settings.createdAt;
    base.version = isNumber(raw.version, 1, Number.MAX_SAFE_INTEGER) ? raw.version : 1;
    return base;
  }

  var Store = {
    available: available,

    load: function () {
      if (!available) return defaults();
      try {
        var raw = localStorage.getItem(KEY);
        if (!raw) return defaults();
        return normalize(JSON.parse(raw));
      } catch (err) {
        console.warn('[H-Track] تعذّر قراءة البيانات المحفوظة:', err);
        return defaults();
      }
    },

    snapshot: function () {
      if (!available) return { raw: null, db: defaults() };
      try {
        var raw = localStorage.getItem(KEY);
        if (!raw) return { raw: null, db: defaults() };
        return { raw: raw, db: normalize(JSON.parse(raw)) };
      } catch (err) {
        console.warn('[H-Track] تعذّر قراءة نسخة التخزين للمزامنة:', err);
        return { raw: localStorage.getItem(KEY), db: defaults(), invalid: true };
      }
    },

    compareAndSave: function (db, expectedRaw) {
      if (!available) return false;
      try {
        if (localStorage.getItem(KEY) !== expectedRaw) return null;
        if (!Store.save(db)) return false;
        return localStorage.getItem(KEY) === JSON.stringify(db) ? true : null;
      } catch (err) { return false; }
    },

    save: function (db) {
      if (!available) {
        console.warn('[H-Track] التخزين المحلي غير متاح — لن تُحفظ التغييرات.');
        return false;
      }
      try {
        var previousRaw = localStorage.getItem(KEY);
        if (previousRaw !== null && localStorage.getItem(BACKUP_KEY) === null) {
          var needsBackup = false;
          try {
            var parsed = JSON.parse(previousRaw);
            needsBackup = JSON.stringify(parsed) !== JSON.stringify(normalize(parsed));
          } catch (parseError) { needsBackup = true; }
          if (needsBackup) localStorage.setItem(BACKUP_KEY, previousRaw);
        }
        localStorage.setItem(KEY, JSON.stringify(db));
        return true;
      } catch (err) {
        console.error('[H-Track] فشل الحفظ:', err);
        var quota = err && (err.name === 'QuotaExceededError' || err.code === 22);
        if (global.HT && global.HT.UI && global.HT.UI.toast) {
          global.HT.UI.toast(quota ? 'مساحة التخزين ممتلئة — لم يُحفظ التغيير.' : 'تعذّر حفظ البيانات محلياً.', 'err');
        }
        return false;
      }
    },

    clear: function () {
      if (!available) return true;
      try { localStorage.removeItem(KEY); return true; }
      catch (err) { return false; }
    },

    /* raw backup / restore */
    exportRaw: function () {
      if (!available) return null;
      return localStorage.getItem(KEY);
    },
    exportBackupRaw: function () {
      if (!available) return null;
      return localStorage.getItem(BACKUP_KEY);
    },
    key: KEY
  };

  global.HT = global.HT || {};
  global.HT.Store = Store;
})(window);
