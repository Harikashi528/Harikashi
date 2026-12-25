'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const storageSource = fs.readFileSync(path.join(root, 'js/storage.js'), 'utf8');
const stateSource = fs.readFileSync(path.join(root, 'js/state.js'), 'utf8');

function sharedLocks() {
  const queues = new Map();
  return {
    request(name, callback) {
      const previous = queues.get(name) || Promise.resolve();
      let release;
      const held = new Promise(resolve => { release = resolve; });
      const queued = previous.then(() => held);
      queues.set(name, queued);
      return previous.then(callback).finally(() => {
        release();
        if (queues.get(name) === queued) queues.delete(name);
      });
    }
  };
}

function sharedStorage() {
  const values = new Map();
  return {
    values,
    locks: sharedLocks(),
    failWrites: false,
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) {
      if (this.failWrites) throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
      values.set(key, String(value));
    },
    removeItem(key) { values.delete(key); }
  };
}

function createTab(storage, tabName, options = {}) {
  const windowListeners = {};
  const toasts = [];
  const window = {
    HT: { UI: { toast(message) { toasts.push(message); } } },
    addEventListener(type, fn) { (windowListeners[type] ||= []).push(fn); }
  };
  if (!options.withoutLocks) window.navigator = { locks: storage.locks };
  const context = vm.createContext({
    window, localStorage: storage, console: { warn() {}, error() {} }, Date, Math, JSON, isFinite,
    Number, String, Object, Array, RegExp, Promise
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
    toMinutes: time => { const [h, m] = time.split(':').map(Number); return h * 60 + m; },
    weekStartISO: date => {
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

test('simultaneous writes from two tabs serialize and retain both disjoint records', async () => {
  const storage = sharedStorage();
  const tabA = createTab(storage, 'tabA');
  const tabB = createTab(storage, 'tabB');

  const [task, goal] = await Promise.all([
    tabA.state.addTask({ title: 'مهمة من التبويب الأول', date: '2026-12-21' }),
    tabB.state.addGoal({ title: 'هدف من التبويب الثاني' })
  ]);
  assert.ok(task);
  assert.ok(goal);
  const persisted = JSON.parse(storage.getItem('htrack.db.v1'));
  assert.deepEqual(persisted.tasks.map(x => x.title), ['مهمة من التبويب الأول']);
  assert.deepEqual(persisted.goals.map(x => x.title), ['هدف من التبويب الثاني']);
});

test('interleaved writes queued while a lock is held preserve all records', async () => {
  const storage = sharedStorage();
  const tabA = createTab(storage, 'writerA');
  const tabB = createTab(storage, 'writerB');
  let letFirstFinish;
  const firstGate = new Promise(resolve => { letFirstFinish = resolve; });
  let entered = false;
  const originalRequest = storage.locks.request.bind(storage.locks);
  let delayFirst = true;
  storage.locks.request = (name, callback) => originalRequest(name, async () => {
    if (delayFirst) {
      delayFirst = false;
      entered = true;
      await firstGate;
    }
    return callback();
  });

  const first = tabA.state.addTask({ title: 'أثناء القفل', date: '2026-12-21' });
  while (!entered) await new Promise(resolve => setImmediate(resolve));
  const second = tabB.state.addGoal({ title: 'بعد انتظار القفل' });
  await new Promise(resolve => setImmediate(resolve));
  let secondSettled = false;
  second.then(() => { secondSettled = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(secondSettled, false, 'the competing tab must wait for the exclusive lock');
  letFirstFinish();
  assert.ok(await first);
  assert.ok(await second);

  const persisted = JSON.parse(storage.getItem('htrack.db.v1'));
  assert.equal(persisted.tasks.length, 1);
  assert.equal(persisted.goals.length, 1);
});

test('a stale tab re-reads the latest database under the lock before writing', async () => {
  const storage = sharedStorage();
  const tabA = createTab(storage, 'tabA');
  const tabB = createTab(storage, 'tabB');
  const [task, goal] = await Promise.all([
    tabA.state.addTask({ title: 'مهمة', date: '2026-12-21' }),
    tabB.state.addGoal({ title: 'هدف' })
  ]);
  assert.ok(task && goal);
  const edited = await tabA.state.updateTask(task.id, { title: 'تعديل محفوظ' });
  assert.equal(edited.title, 'تعديل محفوظ');
  const persisted = JSON.parse(storage.getItem('htrack.db.v1'));
  assert.equal(persisted.tasks[0].title, 'تعديل محفوظ');
  assert.equal(persisted.goals[0].title, 'هدف', 'a tab with a stale in-memory snapshot does not replace another collection');
});

test('storage events refresh another tab and notify its render listeners', async () => {
  const storage = sharedStorage();
  const tabA = createTab(storage, 'tabA');
  const tabB = createTab(storage, 'tabB');
  let emitted = 0;
  tabB.state.on(() => emitted++);

  await tabA.state.addTask({ title: 'مزامنة التبويبات', date: '2026-12-21' });
  tabB.fireStorage();

  assert.equal(tabB.state.db.tasks.length, 1);
  assert.equal(tabB.state.db.tasks[0].title, 'مزامنة التبويبات');
  assert.equal(emitted, 1);
});

test('clearSessions affects only sessions while a concurrent disjoint goal remains; reset clears all', async () => {
  const storage = sharedStorage();
  const tabA = createTab(storage, 'tabA');
  const tabB = createTab(storage, 'tabB');
  const [session, goal] = await Promise.all([
    tabA.state.addSession({ label: 'جلسة', date: '2026-12-21', seconds: 30 }),
    tabB.state.addGoal({ title: 'هدف متزامن' })
  ]);
  assert.ok(session && goal);
  assert.equal(await tabA.state.clearSessions(), true);
  let persisted = JSON.parse(storage.getItem('htrack.db.v1'));
  assert.deepEqual(persisted.sessions, []);
  assert.deepEqual(persisted.goals.map(g => g.id), [goal.id]);
  assert.equal(await tabB.state.reset(), true);
  persisted = JSON.parse(storage.getItem('htrack.db.v1'));
  assert.deepEqual(persisted.tasks, []);
  assert.deepEqual(persisted.goals, []);
  assert.deepEqual(persisted.sessions, []);
});

test('writes fail safely when Web Locks is unavailable', async () => {
  const storage = sharedStorage();
  const tab = createTab(storage, 'noLocks', { withoutLocks: true });
  const result = await tab.state.addTask({ title: 'لا يكتب دون قفل', date: '2026-12-21' });
  assert.equal(result, null);
  assert.equal(storage.getItem('htrack.db.v1'), null);
  assert.equal(tab.state.db.tasks.length, 0);
  assert.ok(tab.toasts.some(message => message.includes('لا يدعم قفل الكتابة الآمن')));
});

test('storage write failures do not publish unsaved data or success', async () => {
  const storage = sharedStorage();
  const tab = createTab(storage, 'storageFailure');
  storage.failWrites = true;
  const result = await tab.state.addGoal({ title: 'تعذر حفظه' });
  assert.equal(result, null);
  assert.equal(storage.getItem('htrack.db.v1'), null);
  assert.equal(tab.state.db.goals.length, 0);
});
