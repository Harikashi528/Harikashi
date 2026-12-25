/* ============================================================
   H-Track — state.js
   Single source of truth: data model, CRUD, derived metrics
   ============================================================ */
(function (global) {
  'use strict';

  var U = global.HT.Utils;
  var db = null;
  var listeners = [];
  var storageListenerInstalled = false;
  var WRITE_LOCK = 'htrack.db.v1.write';

  function emit() { listeners.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } }); }
  function copy(value) { return JSON.parse(JSON.stringify(value)); }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function recordById(list, id) { return list.find(function (record) { return record.id === id; }) || null; }
  function mergeRecords(base, local, remote) {
    var merged = remote.slice();
    var ids = [];
    base.concat(local).forEach(function (record) {
      if (record && ids.indexOf(record.id) === -1) ids.push(record.id);
    });
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i], before = recordById(base, id), after = recordById(local, id);
      if (same(before, after)) continue;
      var current = recordById(remote, id);
      if (!same(before, current) && !same(after, current)) return null;
      var at = merged.findIndex(function (record) { return record.id === id; });
      if (!after) {
        if (at >= 0) merged.splice(at, 1);
      } else if (at >= 0) merged[at] = copy(after);
      else merged.push(copy(after));
    }
    return merged;
  }
  function mergeDatabase(base, local, remote) {
    var merged = copy(remote);
    var lists = ['tasks', 'classes', 'sessions', 'goals'];
    for (var i = 0; i < lists.length; i++) {
      var key = lists[i];
      merged[key] = mergeRecords(base[key] || [], local[key] || [], remote[key] || []);
      if (!merged[key]) return null;
    }
    var settingKeys = ['dailyGoalHours', 'createdAt'];
    for (var j = 0; j < settingKeys.length; j++) {
      var setting = settingKeys[j];
      if (same(base.settings[setting], local.settings[setting])) continue;
      if (!same(base.settings[setting], remote.settings[setting]) &&
          !same(local.settings[setting], remote.settings[setting])) return null;
      merged.settings[setting] = local.settings[setting];
    }
    return merged;
  }
  function notifyConflict() {
    if (global.HT.UI && global.HT.UI.toast) {
      global.HT.UI.toast('تغيّرت البيانات في تبويب آخر؛ حدّثت الشاشة ولم أستبدل التعديل الآخر. أعد المحاولة.', 'err');
    }
  }
  function notifyLockUnavailable() {
    if (global.HT.UI && global.HT.UI.toast) {
      global.HT.UI.toast('لم يُحفظ التغيير: هذا المتصفح لا يدعم قفل الكتابة الآمن بين التبويبات. افتح التطبيق بمتصفح حديث عبر HTTPS.', 'err');
    }
  }
  function transaction(change, failure) {
    var locks = global.navigator && global.navigator.locks;
    if (!global.HT.Store.available || !locks || typeof locks.request !== 'function') {
      notifyLockUnavailable();
      return Promise.resolve(failure);
    }
    return locks.request(WRITE_LOCK, function () {
      db = global.HT.Store.load();
      var previous = copy(db);
      var result;
      try { result = change(); }
      catch (err) { db = previous; throw err; }
      if (result === null || result === false || result === undefined) {
        db = previous;
        return failure;
      }
      var saved = false;
      try { saved = global.HT.Store.save(db) === true; } catch (err) { saved = false; }
      if (!saved) {
        db = previous;
        return failure;
      }
      var persistedRaw = global.HT.Store.exportRaw();
      if (persistedRaw !== JSON.stringify(db)) {
        db = global.HT.Store.load();
        emit();
        notifyConflict();
        return failure;
      }
      emit();
      return result;
    }).catch(function (err) {
      db = global.HT.Store.load();
      emit();
      if (global.HT.UI && global.HT.UI.toast) global.HT.UI.toast('تعذّر إكمال الحفظ الآمن: ' + (err && err.message ? err.message : 'خطأ غير معروف'), 'err');
      return failure;
    });
  }
  function uid() { return U.uid(); }
  function object(value) { return !!value && typeof value === 'object' && !Array.isArray(value); }
  function text(value, nonempty) { return typeof value === 'string' && (!nonempty || !!value.trim()); }
  function number(value, min, max, integer) {
    return typeof value === 'number' && isFinite(value) && value >= min && value <= max && (!integer || Math.floor(value) === value);
  }
  function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    var p = value.split('-').map(Number), d = new Date(p[0], p[1] - 1, p[2]);
    return d.getFullYear() === p[0] && d.getMonth() === p[1] - 1 && d.getDate() === p[2];
  }
  function validTime(value) { return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value); }
  function validPriority(value) { return ['high', 'medium', 'low'].indexOf(value) >= 0; }
  function validCategory(value) { return ['work', 'study', 'other'].indexOf(value) >= 0; }

  var State = {
    init: function () {
      db = global.HT.Store.load();
      if (!storageListenerInstalled && global.addEventListener && global.HT.Store.key) {
        global.addEventListener('storage', function (event) {
          if (event.key !== global.HT.Store.key && event.key !== null) return;
          var latest = global.HT.Store.load();
          if (same(db, latest)) return;
          db = latest;
          emit();
        });
        storageListenerInstalled = true;
      }
      return db;
    },
    get db() { return db; },
    on: function (fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (f) { return f !== fn; }); }; },
    emit: emit,

    /* ---------- tasks ---------- */
    addTask: async function (data) {
      if (!object(data) || !text(data.title, true) ||
          (data.notes !== undefined && !text(data.notes, false)) ||
          (data.priority !== undefined && !validPriority(data.priority)) ||
          (data.date !== undefined && !validDate(data.date))) return null;
      var task = {
        id: uid(), title: data.title.trim(), notes: data.notes === undefined ? '' : data.notes.trim(),
        priority: data.priority === undefined ? 'medium' : data.priority,
        date: data.date === undefined ? U.todayISO() : data.date,
        completed: false, completedAt: null, minutes: 0, createdAt: Date.now()
      };
      return transaction(function () { db.tasks.push(task); return task; }, null);
    },
    updateTask: async function (id, patch) {
      if (!object(patch) ||
          (patch.title !== undefined && !text(patch.title, true)) ||
          (patch.notes !== undefined && !text(patch.notes, false)) ||
          (patch.priority !== undefined && !validPriority(patch.priority)) ||
          (patch.date !== undefined && !validDate(patch.date))) return null;
      return transaction(function () {
        var t = State.getTask(id);
        if (!t) return null;
        if (patch.title !== undefined) t.title = patch.title.trim();
        if (patch.notes !== undefined) t.notes = patch.notes.trim();
        if (patch.priority !== undefined) t.priority = patch.priority;
        if (patch.date !== undefined) t.date = patch.date;
        return t;
      }, null);
    },
    toggleTask: async function (id) {
      return transaction(function () {
        var t = State.getTask(id);
        if (!t) return null;
        t.completed = !t.completed; t.completedAt = t.completed ? Date.now() : null;
        return t;
      }, null);
    },
    logTaskTime: async function (id, minutes) {
      if (!number(minutes, 0, Number.MAX_SAFE_INTEGER, false)) return null;
      return transaction(function () {
        var t = State.getTask(id);
        if (!t || !number(t.minutes, 0, Number.MAX_SAFE_INTEGER, false) || t.minutes + minutes > Number.MAX_SAFE_INTEGER) return null;
        t.minutes += minutes;
        return t;
      }, null);
    },
    removeTask: async function (id) {
      return transaction(function () {
        var i = db.tasks.findIndex(function (t) { return t.id === id; });
        if (i < 0) return null;
        db.tasks.splice(i, 1);
        return true;
      }, false);
    },
    getTask: function (id) { return db.tasks.find(function (t) { return t.id === id; }) || null; },
    tasksFor: function (iso) { return db.tasks.filter(function (t) { return t.date === iso; }); },

    /* ---------- classes (study schedule) ---------- */
    addClass: async function (data) {
      if (!object(data) || !text(data.subject, true) || !number(data.day, 0, 6, true) ||
          (data.start !== undefined && !validTime(data.start)) || (data.end !== undefined && !validTime(data.end)) ||
          (data.room !== undefined && !text(data.room, false)) ||
          (data.color !== undefined && !number(data.color, 0, 3, true))) return null;
      var start = data.start === undefined ? '08:00' : data.start;
      var end = data.end === undefined ? '09:00' : data.end;
      if (start >= end) return null;
      var c = { id: uid(), subject: data.subject.trim(), day: data.day, start: start, end: end,
        room: data.room === undefined ? '' : data.room.trim(), color: data.color === undefined ? 0 : data.color };
      return transaction(function () { db.classes.push(c); return c; }, null);
    },
    updateClass: async function (id, patch) {
      if (!object(patch) ||
          (patch.subject !== undefined && !text(patch.subject, true)) ||
          (patch.day !== undefined && !number(patch.day, 0, 6, true)) ||
          (patch.start !== undefined && !validTime(patch.start)) ||
          (patch.end !== undefined && !validTime(patch.end)) ||
          (patch.room !== undefined && !text(patch.room, false)) ||
          (patch.color !== undefined && !number(patch.color, 0, 3, true))) return null;
      return transaction(function () {
        var c = State.getClass(id);
        if (!c) return null;
        var newStart = patch.start === undefined ? c.start : patch.start;
        var newEnd = patch.end === undefined ? c.end : patch.end;
        if (newStart >= newEnd) return null;
        if (patch.subject !== undefined) c.subject = patch.subject.trim();
        if (patch.day !== undefined) c.day = patch.day;
        if (patch.start !== undefined) c.start = patch.start;
        if (patch.end !== undefined) c.end = patch.end;
        if (patch.room !== undefined) c.room = patch.room.trim();
        if (patch.color !== undefined) c.color = patch.color;
        return c;
      }, null);
    },
    removeClass: async function (id) {
      return transaction(function () {
        var i = db.classes.findIndex(function (c) { return c.id === id; });
        if (i < 0) return null;
        db.classes.splice(i, 1);
        return true;
      }, false);
    },
    getClass: function (id) { return db.classes.find(function (c) { return c.id === id; }) || null; },
    classesFor: function (dayIdx) {
      return db.classes.filter(function (c) { return c.day === dayIdx; })
        .sort(function (a, b) { return U.toMinutes(a.start) - U.toMinutes(b.start); });
    },

    /* ---------- sessions (time tracking) ---------- */
    addSession: async function (data) {
      if (!object(data) ||
          (data.label !== undefined && !text(data.label, false)) ||
          (data.category !== undefined && !validCategory(data.category)) ||
          (data.seconds !== undefined && !number(data.seconds, 0, Number.MAX_SAFE_INTEGER, false)) ||
          (data.date !== undefined && !validDate(data.date)) ||
          (data.startedAt !== undefined && !number(data.startedAt, 0, Number.MAX_SAFE_INTEGER, false)) ||
          (data.endedAt !== undefined && !number(data.endedAt, 0, Number.MAX_SAFE_INTEGER, false))) return null;
      var now = Date.now();
      var s = {
        id: uid(), label: (data.label === undefined ? '' : data.label.trim()) || 'جلسة عمل',
        category: data.category === undefined ? 'work' : data.category,
        seconds: data.seconds === undefined ? 0 : data.seconds,
        date: data.date === undefined ? U.todayISO() : data.date,
        startedAt: data.startedAt === undefined ? now : data.startedAt,
        endedAt: data.endedAt === undefined ? now : data.endedAt
      };
      return transaction(function () { db.sessions.push(s); return s; }, null);
    },
    removeSession: async function (id) {
      return transaction(function () {
        var i = db.sessions.findIndex(function (s) { return s.id === id; });
        if (i < 0) return null;
        db.sessions.splice(i, 1);
        return true;
      }, false);
    },
    clearSessions: async function () {
      return transaction(function () { db.sessions = []; return true; }, false);
    },
    sessionsFor: function (iso) { return db.sessions.filter(function (s) { return s.date === iso; }); },
    sessionsThisWeek: function () {
      var today = U.todayISO();
      var start = U.weekStartISO(today);
      return db.sessions.filter(function (s) { return s.date >= start && s.date <= today; });
    },
    setDailyGoalHours: async function (hours) {
      if (!number(hours, 1, 16, false)) return false;
      return transaction(function () { db.settings.dailyGoalHours = hours; return true; }, false);
    },

    /* ---------- goals ---------- */
    addGoal: async function (data) {
      if (!object(data) || !text(data.title, true) ||
          (data.description !== undefined && !text(data.description, false)) ||
          (data.targetDate !== undefined && !validDate(data.targetDate)) ||
          (data.progress !== undefined && !number(data.progress, 0, 100, false)) ||
          (data.milestones !== undefined && (!Array.isArray(data.milestones) || data.milestones.some(function (m) {
            return !object(m) || !text(m.title, true) || (m.done !== undefined && typeof m.done !== 'boolean');
          })))) return null;
      var now = Date.now();
      var g = {
        id: uid(), title: data.title.trim(), description: data.description === undefined ? '' : data.description.trim(),
        targetDate: data.targetDate === undefined ? U.addDays(U.todayISO(), 30) : data.targetDate,
        progress: data.progress === undefined ? 0 : data.progress,
        milestones: (data.milestones || []).map(function (m) { return { id: uid(), title: m.title.trim(), done: !!m.done }; }),
        createdAt: now, updatedAt: now
      };
      return transaction(function () { db.goals.push(g); return g; }, null);
    },
    updateGoal: async function (id, patch) {
      if (!object(patch) ||
          (patch.title !== undefined && !text(patch.title, true)) ||
          (patch.description !== undefined && !text(patch.description, false)) ||
          (patch.targetDate !== undefined && !validDate(patch.targetDate)) ||
          (patch.progress !== undefined && !number(patch.progress, 0, 100, false))) return null;
      return transaction(function () {
        var g = State.getGoal(id);
        if (!g) return null;
        if (patch.title !== undefined) g.title = patch.title.trim();
        if (patch.description !== undefined) g.description = patch.description.trim();
        if (patch.targetDate !== undefined) g.targetDate = patch.targetDate;
        if (patch.progress !== undefined) g.progress = patch.progress;
        g.updatedAt = Date.now();
        return g;
      }, null);
    },
    setGoalProgress: async function (id, value) {
      if (!number(value, 0, 100, false)) return null;
      return transaction(function () {
        var g = State.getGoal(id);
        if (!g) return null;
        g.progress = Math.round(value); g.updatedAt = Date.now();
        return g;
      }, null);
    },
    addMilestone: async function (id, title) {
      if (!text(title, true)) return null;
      return transaction(function () {
        var g = State.getGoal(id);
        if (!g) return null;
        g.milestones.push({ id: uid(), title: title.trim(), done: false }); g.updatedAt = Date.now();
        return g;
      }, null);
    },
    toggleMilestone: async function (goalId, milestoneId) {
      return transaction(function () {
        var g = State.getGoal(goalId);
        if (!g) return null;
        var m = g.milestones.find(function (x) { return x.id === milestoneId; });
        if (!m) return null;
        m.done = !m.done; g.updatedAt = Date.now();
        return g;
      }, null);
    },
    removeMilestone: async function (goalId, milestoneId) {
      return transaction(function () {
        var g = State.getGoal(goalId);
        if (!g || !g.milestones.some(function (m) { return m.id === milestoneId; })) return null;
        g.milestones = g.milestones.filter(function (m) { return m.id !== milestoneId; }); g.updatedAt = Date.now();
        return g;
      }, null);
    },
    removeGoal: async function (id) {
      return transaction(function () {
        var i = db.goals.findIndex(function (g) { return g.id === id; });
        if (i < 0) return null;
        db.goals.splice(i, 1);
        return true;
      }, false);
    },
    getGoal: function (id) { return db.goals.find(function (g) { return g.id === id; }) || null; },
    activeGoals: function () {
      return db.goals.filter(function (g) { return g.progress < 100; })
        .sort(function (a, b) { return (a.targetDate || '').localeCompare(b.targetDate || ''); });
    },

    /* ---------- derived metrics ---------- */
    achievementMinutes: function () {
      var today = U.todayISO();
      return db.sessions.filter(function (s) { return s.date <= today; })
        .reduce(function (sum, s) { return sum + (s.seconds || 0) / 60; }, 0);
    },
    achievementMinutesOn: function (iso) {
      if (iso > U.todayISO()) return 0;
      return db.sessions.filter(function (s) { return s.date === iso; })
        .reduce(function (sum, s) { return sum + (s.seconds || 0) / 60; }, 0);
    },
    taskLoggedMinutes: function () {
      var today = U.todayISO();
      return db.tasks.filter(function (t) { return t.date <= today; })
        .reduce(function (sum, t) { return sum + (t.minutes || 0); }, 0);
    },
    taskLoggedMinutesOn: function (iso) {
      if (iso > U.todayISO()) return 0;
      return db.tasks.filter(function (t) { return t.date === iso; })
        .reduce(function (sum, t) { return sum + (t.minutes || 0); }, 0);
    },
    completionRate: function (iso) {
      var list = State.tasksFor(iso);
      if (!list.length) return null;
      var done = list.filter(function (t) { return t.completed; }).length;
      return Math.round((done / list.length) * 100);
    },
    taskCounts: function (iso) {
      var list = State.tasksFor(iso);
      return { total: list.length, done: list.filter(function (t) { return t.completed; }).length,
        pending: list.filter(function (t) { return !t.completed; }).length };
    },
    totalDoneTasks: function () { return db.tasks.filter(function (t) { return t.completed; }).length; },
    reset: async function () {
      return transaction(function () {
        db = { version: 1, tasks: [], classes: [], sessions: [], goals: [],
          settings: { dailyGoalHours: 4, createdAt: Date.now() } };
        return true;
      }, false);
    }
  };

  global.HT = global.HT || {};
  global.HT.State = State;
})(window);
