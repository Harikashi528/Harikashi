'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

function setup(initialValue) {
  const values = new Map();
  if (initialValue !== undefined) values.set('htrack.db.v1', JSON.stringify(initialValue));
  const localStorage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) {
      if (this.failWrites) throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
      values.set(key, String(value));
    },
    removeItem(key) { values.delete(key); },
    failWrites: false
  };
  const window = { HT: {}, navigator: { locks: { request(_name, callback) { return Promise.resolve().then(callback); } } } };
  const context = vm.createContext({
    window, localStorage, console: { warn() {}, error() {} }, Date, Math, JSON, isFinite,
    Number, String, Object, Array, RegExp
  });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/storage.js'), 'utf8'), context, { filename: 'storage.js' });
  window.HT.Utils = {
    uid: (() => { let id = 0; return () => `test_${++id}`; })(),
    todayISO: () => '2026-12-21',
    addDays: (date, days) => {
      const d = new Date(`${date}T00:00:00`); d.setDate(d.getDate() + days);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    },
    clamp: (n, min, max) => Math.min(max, Math.max(min, n)),
    toMinutes: (time) => { const [h, m] = time.split(':').map(Number); return h * 60 + m; },
    weekStartISO: (date) => {
      const d = new Date(`${date}T00:00:00`);
      d.setDate(d.getDate() - ((d.getDay() + 1) % 7));
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
  };
  vm.runInContext(fs.readFileSync(path.join(root, 'js/state.js'), 'utf8'), context, { filename: 'state.js' });
  const state = window.HT.State;
  state.init();
  return { state, store: window.HT.Store, localStorage, values };
}

test('successful writes return records and emit once', async () => {
  const { state } = setup();
  let emitted = 0;
  state.on(() => emitted++);
  const task = await state.addTask({ title: '  قراءة  ', date: '2026-12-22', priority: 'high' });
  assert.equal(task.title, 'قراءة');
  assert.equal(state.db.tasks.length, 1);
  assert.equal(emitted, 1);
});

test('save failures return failure, do not emit, and roll back the live state', async () => {
  const { state, localStorage } = setup();
  const saved = await state.addTask({ title: 'محفوظ', date: '2026-12-21' });
  const savedJSON = JSON.stringify(state.db);
  let emitted = 0;
  state.on(() => emitted++);
  localStorage.failWrites = true;
  assert.equal(await state.updateTask(saved.id, { title: 'غير محفوظ' }), null);
  assert.equal(await state.addTask({ title: 'لن يحفظ', date: '2026-12-21' }), null);
  assert.equal(await state.removeTask(saved.id), false);
  assert.equal(state.db.tasks[0].title, 'محفوظ');
  assert.equal(JSON.stringify(state.db), savedJSON);
  assert.equal(emitted, 0);
});

test('each record writer validates text, dates, numeric values and enumerated counters', async () => {
  const { state } = setup();
  assert.equal(await state.addTask({ title: ' ', date: '2026-02-30' }), null);
  assert.equal(await state.addTask({ title: 'ok', notes: 3 }), null);
  assert.equal(await state.addTask({ title: 'ok', priority: 'urgent' }), null);
  assert.equal(await state.addClass({ subject: 'رياضيات', day: 7 }), null);
  assert.equal(await state.addClass({ subject: 'رياضيات', day: 1, start: '25:00' }), null);
  assert.equal(await state.addClass({ subject: 'رياضيات', day: 1, color: 4 }), null);
  assert.equal(await state.addSession({ label: 'جلسة', seconds: -1 }), null);
  assert.equal(await state.addSession({ label: 'جلسة', date: 'yesterday' }), null);
  assert.equal(await state.addSession({ category: 'invalid' }), null);
  assert.equal(await state.addGoal({ title: 'هدف', targetDate: '2026-02-29' }), null);
  assert.equal(await state.addGoal({ title: 'هدف', progress: 101 }), null);
  assert.equal(await state.addGoal({ title: 'هدف', milestones: [{ title: 12 }] }), null);
  assert.equal(state.db.tasks.length + state.db.classes.length + state.db.sessions.length + state.db.goals.length, 0);
});

test('updates validate before mutation and preserve allowed existing values', async () => {
  const { state } = setup();
  const task = await state.addTask({ title: 'مهمة', date: '2026-12-21', notes: 'ملاحظة', priority: 'low' });
  assert.equal(await state.updateTask(task.id, { date: '' }), null);
  assert.equal(state.getTask(task.id).date, '2026-12-21');
  const cls = await state.addClass({ subject: 'لغة', day: 6, start: '07:30', end: '08:30', color: 3 });
  assert.equal(await state.updateClass(cls.id, { color: -1 }), null);
  assert.deepEqual(JSON.parse(JSON.stringify(state.getClass(cls.id))), {
    id: cls.id, subject: 'لغة', day: 6, start: '07:30', end: '08:30', room: '', color: 3
  });
  const session = await state.addSession({ category: 'other', seconds: 2.5, date: '2026-12-21', startedAt: 0, endedAt: 5 });
  assert.equal(session.seconds, 2.5);
  assert.equal(session.startedAt, 0);
  const goal = await state.addGoal({ title: 'هدف', progress: 65, targetDate: '2027-01-15' });
  assert.equal(goal.progress, 65);
  assert.equal((await state.setGoalProgress(goal.id, 65.5)).progress, 66);
  assert.equal(await state.setGoalProgress(goal.id, 100.5), null);
});

test('restore keeps valid records and repairs bad optional fields independently', async () => {
  const raw = {
    version: 1,
    tasks: [
      { id: 't-ok', title: 'مهمة سليمة', date: '2026-12-21', priority: 'high', minutes: 14, notes: 99 },
      { id: 't-bad', title: 'تاريخ غير صالح', date: '2026-02-30' }
    ],
    classes: [{ id: 'c-ok', subject: 'علوم', day: 4, start: 'bad', end: '09:00', color: 99, room: null }],
    sessions: [{ id: 's-ok', date: '2026-12-20', seconds: -8, category: 'bad', label: 5, startedAt: 0, endedAt: 10 }],
    goals: [{ id: 'g-ok', title: 'هدف سليم', targetDate: 'bad', progress: 55,
      milestones: [{ id: 'm-ok', title: 'مرحلة', done: true }, { id: 'bad', title: 5 }] }],
    settings: { dailyGoalHours: 4 }
  };
  const { state } = setup(raw);
  assert.equal(state.db.tasks.length, 1);
  assert.equal(state.db.tasks[0].title, 'مهمة سليمة');
  assert.equal(state.db.tasks[0].notes, '');
  assert.equal(state.db.tasks[0].minutes, 14);
  assert.equal(state.db.classes.length, 1);
  assert.equal(state.db.classes[0].subject, 'علوم');
  assert.equal(state.db.classes[0].start, '08:00');
  assert.equal(state.db.classes[0].color, 0);
  assert.equal(state.db.sessions.length, 1);
  assert.equal(state.db.sessions[0].seconds, 0);
  assert.equal(state.db.sessions[0].startedAt, 0);
  assert.equal(state.db.goals.length, 1);
  assert.equal(state.db.goals[0].progress, 55);
  assert.equal(state.db.goals[0].milestones.length, 1);
});

test('raw legacy data is backed up before a later successful normalized write', async () => {
  const raw = { version: 1, tasks: [{ id: 'legacy', title: 'مهمة قديمة', date: '2026-12-21', notes: null }] };
  const rawText = JSON.stringify(raw);
  const { state, values } = setup(raw);
  assert.equal(values.get('htrack.db.v1'), rawText, 'loading alone leaves the saved bytes untouched');

  assert.ok(await state.addTask({ title: 'مهمة جديدة', date: '2026-12-21' }));
  assert.equal(values.get('htrack.db.v1.backup'), rawText, 'the original is preserved before normalized data replaces it');
  assert.equal(JSON.parse(values.get('htrack.db.v1')).tasks[0].notes, '');
});

test('bulk actions and reset report persistence outcomes', async () => {
  const { state, localStorage } = setup();
  const session = await state.addSession({ label: 'جلسة' });
  assert.ok(session);
  assert.equal(await state.clearSessions(), true);
  assert.equal(state.db.sessions.length, 0);
  const task = await state.addTask({ title: 'محفوظ' });
  localStorage.failWrites = true;
  assert.equal(await state.reset(), false);
  assert.equal(state.db.tasks[0].id, task.id);
});

test('week session helper excludes future dates and daily goal changes are atomic', async () => {
  const { state, localStorage } = setup({
    sessions: [
      { id: 'before', label: 'قبل', category: 'work', seconds: 10, date: '2026-12-18', startedAt: 1, endedAt: 2 },
      { id: 'this-week', label: 'هذا الأسبوع', category: 'work', seconds: 20, date: '2026-12-20', startedAt: 1, endedAt: 2 },
      { id: 'future', label: 'مستقبل', category: 'work', seconds: 30, date: '2026-12-22', startedAt: 1, endedAt: 2 }
    ]
  });
  assert.deepEqual(state.sessionsThisWeek().map(session => session.id), ['this-week']);
  assert.equal(await state.setDailyGoalHours(6), true);
  assert.equal(state.db.settings.dailyGoalHours, 6);
  localStorage.failWrites = true;
  assert.equal(await state.setDailyGoalHours(8), false);
  assert.equal(state.db.settings.dailyGoalHours, 6);
  assert.equal(await state.setDailyGoalHours(20), false);
});

test('timer and task minutes are independent and future-dated values are excluded', async () => {
  const { state } = setup({
    sessions: [
      { id: 'today-session', label: 'اليوم', category: 'work', seconds: 300, date: '2026-12-21', startedAt: 1, endedAt: 2 },
      { id: 'future-session', label: 'مستقبل', category: 'work', seconds: 3600, date: '2026-12-22', startedAt: 1, endedAt: 2 }
    ],
    tasks: [
      { id: 'today-task', title: 'مهمة اليوم', date: '2026-12-21', minutes: 30 },
      { id: 'future-task', title: 'مهمة المستقبل', date: '2026-12-22', minutes: 120 }
    ]
  });
  assert.equal(state.achievementMinutes(), 5);
  assert.equal(state.achievementMinutesOn('2026-12-21'), 5);
  assert.equal(state.achievementMinutesOn('2026-12-22'), 0);
  assert.equal(state.taskLoggedMinutes(), 30);
  assert.equal(state.taskLoggedMinutesOn('2026-12-21'), 30);
  assert.equal(state.taskLoggedMinutesOn('2026-12-22'), 0);
});

test('Store.save reports boolean outcomes and keeps the last persisted value on failure', async () => {
  const { state, store, localStorage, values } = setup();
  await state.addTask({ title: 'ثابت', date: '2026-12-21' });
  const previouslySaved = values.get('htrack.db.v1');
  assert.equal(store.save(state.db), true);
  localStorage.failWrites = true;
  assert.equal(store.save({ tasks: [] }), false);
  assert.equal(values.get('htrack.db.v1'), previouslySaved);
});
