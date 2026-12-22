'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const storageSource = fs.readFileSync(path.join(root, 'js/storage.js'), 'utf8');
const stateSource = fs.readFileSync(path.join(root, 'js/state.js'), 'utf8');

function sharedStorage() {
  const values = new Map();
  return {
    values,
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); }
  };
}

function createTab(storage, tabName) {
  const windowListeners = {};
  const toasts = [];
  const window = {
    HT: { UI: { toast(message) { toasts.push(message); } } },
    addEventListener(type, fn) { (windowListeners[type] ||= []).push(fn); }
  };
  const context = vm.createContext({
    window, localStorage: storage, console: { warn() {}, error() {} }, Date, Math, JSON, isFinite,
    Number, String, Object, Array, RegExp
  });
  vm.runInContext(storageSource, context, { filename: `${tabName}-storage.js` });
  window.HT.Utils = {
    uid: (() => { let id = 0; return () => `${tabName}_${++id}`; })(),
    todayISO: () => '2026-12-21',
    addDays: (date, days) => {
      const d = new Date(`${date}T00:00:00`); d.setDate(d.getDate() + days);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    },
    clamp: (n, min, max) => Math.min(max, Math.max(min, n)),
    toMinutes: (time) => { const [h, m] = time.split(':').map(Number); return h * 60 + m; },
    weekStartISO: (date) => {
      const d = new Date(`${date}T00:00:00`); d.setDate(d.getDate() - ((d.getDay() + 1) % 7));
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
  };
  vm.runInContext(stateSource, context, { filename: `${tabName}-state.js` });
  const state = window.HT.State;
  state.init();
  return {
    state, toasts, windowListeners,
    fireStorage(key = 'htrack.db.v1') {
      for (const fn of windowListeners.storage || []) fn({ key, newValue: storage.getItem(key) });
    }
  };
}

test('separate tab writes merge disjoint records instead of replacing the database snapshot', () => {
  const storage = sharedStorage();
  const tabA = createTab(storage, 'tabA');
  const tabB = createTab(storage, 'tabB');

  assert.ok(tabA.state.addTask({ title: 'مهمة من التبويب الأول', date: '2026-12-21' }));
  assert.ok(tabB.state.addGoal({ title: 'هدف من التبويب الثاني' }));

  const persisted = JSON.parse(storage.getItem('htrack.db.v1'));
  assert.deepEqual(persisted.tasks.map(x => x.title), ['مهمة من التبويب الأول']);
  assert.deepEqual(persisted.goals.map(x => x.title), ['هدف من التبويب الثاني']);
});

test('a stale edit to the same record is rejected and the tab refreshes to the saved value', () => {
  const storage = sharedStorage();
  const seed = createTab(storage, 'seed');
  const task = seed.state.addTask({ title: 'عنوان أصلي', date: '2026-12-21' });
  const tabA = createTab(storage, 'tabA');
  const tabB = createTab(storage, 'tabB');

  assert.ok(tabA.state.updateTask(task.id, { title: 'تعديل التبويب الأول' }));
  assert.equal(tabB.state.updateTask(task.id, { title: 'تعديل التبويب الثاني' }), null);
  assert.equal(tabB.state.getTask(task.id).title, 'تعديل التبويب الأول');
  assert.ok(tabB.toasts.some(message => message.includes('تبويب')));
  assert.equal(JSON.parse(storage.getItem('htrack.db.v1')).tasks[0].title, 'تعديل التبويب الأول');
});

test('storage events refresh another tab and notify its render listeners', () => {
  const storage = sharedStorage();
  const tabA = createTab(storage, 'tabA');
  const tabB = createTab(storage, 'tabB');
  let emitted = 0;
  tabB.state.on(() => emitted++);

  tabA.state.addTask({ title: 'مزامنة التبويبات', date: '2026-12-21' });
  tabB.fireStorage();

  assert.equal(tabB.state.db.tasks.length, 1);
  assert.equal(tabB.state.db.tasks[0].title, 'مزامنة التبويبات');
  assert.equal(emitted, 1);
});

test('clearSessions and reset preserve records concurrently added in another tab', () => {
  const storage = sharedStorage();
  const seed = createTab(storage, 'seed');
  const oldSession = seed.state.addSession({ label: 'جلسة سابقة', date: '2026-12-20', seconds: 60 });
  assert.ok(oldSession);
  const clearTab = createTab(storage, 'clearTab');
  const remoteTab = createTab(storage, 'remoteTab');

  const newSession = remoteTab.state.addSession({ label: 'جلسة متزامنة', date: '2026-12-21', seconds: 30 });
  assert.ok(newSession);
  assert.equal(clearTab.state.clearSessions(), true);
  assert.deepEqual(JSON.parse(storage.getItem('htrack.db.v1')).sessions.map(s => s.id), [newSession.id]);

  const resetTab = createTab(storage, 'resetTab');
  const otherTab = createTab(storage, 'otherTab');
  const concurrentGoal = otherTab.state.addGoal({ title: 'هدف جديد بالتبويب الآخر' });
  assert.ok(concurrentGoal);
  assert.equal(resetTab.state.reset(), true);
  const persisted = JSON.parse(storage.getItem('htrack.db.v1'));
  assert.deepEqual(persisted.sessions.map(s => s.id), []);
  assert.deepEqual(persisted.goals.map(g => g.id), [concurrentGoal.id]);
});
