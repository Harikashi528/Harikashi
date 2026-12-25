'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const timerSource = fs.readFileSync(path.join(root, 'js/timer.js'), 'utf8');
const scheduleSource = fs.readFileSync(path.join(root, 'js/schedule.js'), 'utf8');
const statsSource = fs.readFileSync(path.join(root, 'js/stats.js'), 'utf8');

function dateISO(value) {
  const d = value instanceof Date ? value : new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function weekStartISO(iso) {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 1) % 7));
  return dateISO(d);
}
function dayIndex(iso) { return (new Date(`${iso}T00:00:00`).getDay() + 1) % 7; }

function makeTimerContext(options = {}) {
  let now = options.now ?? new Date(2026, 11, 21, 23, 59, 30).getTime();
  const storage = options.storage || new Map();
  if (options.savedState !== undefined && !storage.has('htrack.timer.v1')) {
    storage.set('htrack.timer.v1', JSON.stringify(options.savedState));
  }
  const sessions = options.sessions || [];
  const sessionCards = [];
  const toastMessages = [];
  const elements = new Map();
  const ui = {
    toast(message) { toastMessages.push(message); },
    confirm() { return Promise.resolve(false); },
    statCard(card) { sessionCards.push(card); return `<card>${card.label}|${card.value}|${card.sub}</card>`; },
    emptyState() { return '<empty>'; }
  };
  class FakeDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  function element(id) {
    if (!elements.has(id)) {
      const handlers = {};
      const span = { textContent: '' };
      elements.set(id, {
        id, value: '', textContent: '', innerHTML: '', disabled: false,
        handlers, addEventListener(type, fn) { handlers[type] = fn; },
        querySelector(selector) { return selector === 'span' ? span : null; },
        _span: span,
        classList: { toggle() {} },
        remove() {},
        insertAdjacentHTML() {}
      });
    }
    return elements.get(id);
  }
  const U = {
    todayISO: () => dateISO(new FakeDate()),
    toISO: dateISO,
    weekStartISO,
    fmtClock(seconds) {
      const s = Math.max(0, Math.floor(seconds || 0));
      return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60]
        .map(x => String(x).padStart(2, '0')).join(':');
    },
    fmtHoursLabel(minutes) { return `${Math.round(minutes / 6) / 10} س`; },
    fmtDateTimeAr(ts) { return String(ts); },
    relDayLabel(date) { return date; },
    esc(value) { return String(value ?? ''); }
  };
  const S = {
    db: { settings: { dailyGoalHours: 4 }, sessions },
    addSession(data) { if (options.failSessionSave) return Promise.resolve(null); sessions.push(data); return Promise.resolve(data); },
    sessionsFor(date) { return sessions.filter(s => s.date === date); },
    sessionsThisWeek() { const start = weekStartISO(U.todayISO()); return sessions.filter(s => s.date >= start); },
    achievementMinutesOn() { return 0; },
    clearSessions() { sessions.length = 0; return Promise.resolve(true); },
    removeSession() { return Promise.resolve(true); }
  };
  const window = { HT: { Utils: U, State: S, UI: ui, Charts: { ring() {} } } };
  const sandbox = {
    window, document: {
      getElementById: element,
      querySelector(selector) { return selector === '.timer-card' ? element('timerCard') : null; }
    },
    localStorage: {
      getItem(key) { return storage.has(key) ? storage.get(key) : null; },
      setItem(key, value) {
        if (key === 'htrack.timer.v1' && options.failTimerSave && options.failTimerSave.value) {
          throw new Error('timer storage failure');
        }
        storage.set(key, value);
      },
      removeItem(key) { storage.delete(key); }
    },
    Date: FakeDate, setInterval() { return 1; }, clearInterval() {}, console,
    JSON, Math, Number, String, Array, Object, isFinite
  };
  vm.runInNewContext(timerSource, sandbox, { filename: 'timer.js' });
  return {
    window, storage, sessions, sessionCards, toastMessages, elements,
    advance(ms) { now += ms; }, now() { return now; },
    init() { window.HT.Timer.init(); }, render() { window.HT.Timer.render(); },
    click(id) { const el = element(id); assert.equal(typeof el.handlers.click, 'function', `${id} click handler exists`); return el.handlers.click(); },
    state() { return window.HT.Timer.state; },
    saved() { return JSON.parse(storage.get('htrack.timer.v1')); }
  };
}

test('timer persists the original start timestamp across pause, reload, resume, and midnight stop', async () => {
  const storage = new Map();
  const ctx = makeTimerContext({ storage, now: new Date(2026, 11, 21, 23, 59, 30).getTime() });
  const originalStart = ctx.now();
  ctx.init();
  await ctx.click('btnTimerStart');
  assert.equal(ctx.state().startedAt, originalStart);
  assert.equal(ctx.saved().startedAt, originalStart);

  ctx.advance(10_000);
  await ctx.click('btnTimerPause');
  assert.equal(ctx.state().status, 'paused');
  assert.equal(ctx.state().elapsed, 10);
  assert.equal(ctx.state().startedAt, originalStart);

  ctx.advance(25_000); // Jan 22, 00:00:05 local time
  const reloaded = makeTimerContext({ storage, now: ctx.now() });
  reloaded.init();
  assert.equal(reloaded.state().status, 'paused');
  assert.equal(reloaded.state().elapsed, 10);
  assert.equal(reloaded.state().startedAt, originalStart);

  await reloaded.click('btnTimerStart');
  assert.equal(reloaded.state().startedAt, originalStart);
  reloaded.advance(30_000);
  const runningReload = makeTimerContext({ storage, now: reloaded.now() });
  runningReload.init();
  assert.equal(runningReload.state().status, 'running');
  assert.equal(runningReload.state().startedAt, originalStart);
  assert.equal(runningReload.state().elapsed, 10);
  assert.equal(runningReload.state().segStart, reloaded.now() - 30_000);

  runningReload.advance(35_000);
  await runningReload.click('btnTimerStop');
  assert.equal(runningReload.sessions.length, 1);
  assert.equal(runningReload.sessions[0].seconds, 75);
  assert.equal(runningReload.sessions[0].startedAt, originalStart);
  assert.equal(runningReload.sessions[0].endedAt, runningReload.now());
  assert.equal(runningReload.sessions[0].date, '2026-12-21', 'the session is assigned to its local start date across midnight');
  assert.equal(runningReload.state().status, 'idle');
  assert.equal(runningReload.state().startedAt, null);
});

test('timer restoration sanitizes invalid status and numeric/category values', async () => {
  const ctx = makeTimerContext({
    now: new Date(2026, 11, 21, 12).getTime(),
    savedState: { status: 'broken', elapsed: -25, segStart: 'bad', startedAt: 'bad', category: 'unsafe', label: 123 }
  });
  ctx.init();
  assert.equal(ctx.state().status, 'idle');
  assert.equal(ctx.state().elapsed, 0);
  assert.equal(ctx.state().segStart, 0);
  assert.equal(ctx.state().startedAt, null);
  assert.equal(ctx.state().category, 'work');
  assert.equal(ctx.state().label, '');
});

test('a failed session save keeps the timer state and does not announce a recorded session', async () => {
  const ctx = makeTimerContext({ failSessionSave: true, now: new Date(2026, 11, 21, 12).getTime() });
  ctx.init();
  await ctx.click('btnTimerStart');
  ctx.advance(2_000);
  await ctx.click('btnTimerStop');

  assert.equal(ctx.sessions.length, 0);
  assert.equal(ctx.state().status, 'running');
  assert.ok(ctx.state().startedAt);
  assert.equal(ctx.toastMessages.some(message => message.startsWith('تم تسجيل الجلسة:')), false);
});

test('a failed timer-state write does not announce a successful start', async () => {
  const failTimerSave = { value: true };
  const ctx = makeTimerContext({ failTimerSave, now: new Date(2026, 11, 21, 12).getTime() });
  ctx.init();
  await ctx.click('btnTimerStart');

  assert.equal(ctx.state().status, 'idle');
  assert.equal(ctx.toastMessages.includes('بدأت الجلسة'), false);
  assert.ok(ctx.toastMessages.some(message => message.includes('تعذّر حفظ حالة المؤقت')));
});

test('if the timer reset cannot persist after the session is saved, it clears the stale timer snapshot', async () => {
  const failTimerSave = { value: false };
  const ctx = makeTimerContext({ failTimerSave, now: new Date(2026, 11, 21, 12).getTime() });
  ctx.init();
  await ctx.click('btnTimerStart');
  ctx.advance(2_000);
  failTimerSave.value = true;
  await ctx.click('btnTimerStop');

  assert.equal(ctx.sessions.length, 1, 'the session record remains saved');
  assert.equal(ctx.state().status, 'idle');
  assert.equal(ctx.storage.has('htrack.timer.v1'), false, 'the older running snapshot is removed');
  assert.equal(ctx.toastMessages.some(message => message.startsWith('تم تسجيل الجلسة:')), false);
  assert.ok(ctx.toastMessages.some(message => message.includes('حُفظت الجلسة، لكن')));
});

test('timer weekly summary excludes future-dated sessions', async () => {
  const today = '2026-12-21';
  const ctx = makeTimerContext({
    now: new Date(2026, 11, 21, 12).getTime(),
    sessions: [
      { id: 'this-week', date: '2026-12-19', seconds: 600, label: 'A', category: 'work' },
      { id: 'future', date: '2026-12-22', seconds: 3600, label: 'B', category: 'work' }
    ]
  });
  ctx.init();
  ctx.render();
  const weekly = ctx.sessionCards.find(card => card.label === 'هذا الأسبوع');
  assert.ok(weekly);
  assert.equal(weekly.sub, '1 جلسة');
  assert.equal(weekly.value, '0.2 س');
  assert.equal(today, '2026-12-21');
});

test('schedule overlap uses half-open intervals for containment, extension, adjacency, and edit exclusion', async () => {
  const window = { HT: { Utils: { toMinutes: value => {
    const [h, m] = value.split(':').map(Number);
    return h * 60 + m;
  } }, State: {}, UI: {} } };
  vm.runInNewContext(scheduleSource, { window, document: {}, Date, console }, { filename: 'schedule.js' });
  const schedule = window.HT.Pages.schedule;
  const existing = [{ id: 'class-1', subject: 'Existing', start: '09:00', end: '10:00' }];

  assert.equal(schedule.findConflict('08:30', '10:30', existing, null), existing[0], 'a new interval containing the class overlaps');
  assert.equal(schedule.findConflict('09:30', '10:30', existing, null), existing[0], 'an interval extending beyond the class overlaps');
  assert.equal(schedule.findConflict('10:00', '11:00', existing, null), null, 'touching end-to-start is not overlap');
  assert.equal(schedule.findConflict('08:00', '09:00', existing, null), null, 'touching start-to-end is not overlap');
  assert.equal(schedule.findConflict('09:00', '10:00', existing, 'class-1'), null, 'the class being edited is excluded');
  assert.equal(schedule.intervalsOverlap(540, 600, 600, 660), false);
  assert.equal(schedule.intervalsOverlap(540, 601, 600, 660), true);
});

function makeStatsContext() {
  const now = new Date(2026, 11, 21, 12).getTime();
  const tasks = [
    { id: 'week-done', date: '2026-12-20', completed: true, completedAt: new Date(2026, 11, 20, 10).getTime(), minutes: 20 },
    { id: 'today-pending', date: '2026-12-21', completed: false, completedAt: null, minutes: 0 },
    { id: 'future-done', date: '2026-12-22', completed: true, completedAt: new Date(2026, 11, 22, 10).getTime(), minutes: 60 },
    { id: 'old-done', date: '2026-12-18', completed: true, completedAt: new Date(2026, 11, 18, 10).getTime(), minutes: 5 }
  ];
  const sessions = [
    { id: 'week-session', date: '2026-12-19', seconds: 600, category: 'work' },
    { id: 'future-session', date: '2026-12-22', seconds: 600, category: 'study' }
  ];
  const goals = [];
  const elements = new Map();
  const chartCalls = {};
  const cards = [];
  function element(id) {
    if (!elements.has(id)) elements.set(id, { id, innerHTML: '' });
    return elements.get(id);
  }
  const U = {
    todayISO: () => dateISO(new Date(now)), toISO: dateISO,
    weekStartISO, addDays(iso, delta) { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + delta); return dateISO(d); },
    dayIndex, dayShort(i) { return ['سبت', 'أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'][i]; },
    dayName(i) { return ['السبت', 'الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'][i]; },
    toHours(minutes) { return Math.round(minutes / 6) / 10; },
    esc(value) { return String(value ?? ''); }, fmtDateAr(value) { return value; }
  };
  const S = {
    db: { tasks, sessions, goals },
    totalDoneTasks() { return tasks.filter(t => t.completed).length; },
    achievementMinutes() { return sessions.filter(s => s.date <= U.todayISO()).reduce((n, s) => n + s.seconds / 60, 0); },
    taskLoggedMinutes() { return tasks.filter(t => t.date <= U.todayISO()).reduce((n, t) => n + (t.minutes || 0), 0); },
    completionRate(date) { const dayTasks = tasks.filter(t => t.date === date); return dayTasks.length ? Math.round(dayTasks.filter(t => t.completed).length * 100 / dayTasks.length) : null; },
    tasksFor(date) { return tasks.filter(t => t.date === date); },
    sessionsFor(date) { return sessions.filter(s => s.date === date); },
    achievementMinutesOn(date) { return date > U.todayISO() ? 0 : sessions.filter(s => s.date === date).reduce((n, s) => n + s.seconds / 60, 0); }
  };
  const UI = {
    statCard(card) { cards.push(card); return `<card>${card.label}|${card.value}|${card.sub}</card>`; },
    emptyState() { return '<empty>'; }
  };
  const Charts = {
    colors: { turq: 'turq', blue: 'blue', gold: 'gold' },
    bars(canvas, data, opts) { chartCalls[canvas.id] = { data, opts }; },
    line(canvas, data, opts) { chartCalls[canvas.id] = { data, opts }; },
    donut(canvas, data, opts) { chartCalls[canvas.id] = { data, opts }; },
    hbars(canvas, data, opts) { chartCalls[canvas.id] = { data, opts }; }
  };
  const window = { HT: { Utils: U, State: S, UI, Charts } };
  vm.runInNewContext(statsSource, { window, document: { getElementById: element }, Date, console, Math, String, Number, Array, Object }, { filename: 'stats.js' });
  return { window, chartCalls, cards, elements };
}

test('stats include current-week data only through today and leave empty chart days null', async () => {
  const ctx = makeStatsContext();
  ctx.window.HT.Pages.stats.render();

  const doneCard = ctx.cards.find(card => card.label === 'المهام المنجزة');
  assert.equal(doneCard.sub, '1 هذا الأسبوع · متوسط يومي 67%', 'weekly completions exclude future and pre-week tasks; the daily average uses its own seven-day window');
  assert.equal(ctx.cards.find(card => card.label === 'ساعات المؤقت').value, '0.2');
  assert.equal(ctx.cards.find(card => card.label === 'وقت المهام المسجّل').value, '0.4');
  const weekTimer = ctx.cards.find(card => card.label === 'المؤقت هذا الأسبوع');
  assert.equal(weekTimer.value, '0.2');
  assert.equal(weekTimer.sub, '1 جلسة · 100% من الإجمالي');
  const weekRate = ctx.cards.find(card => card.label === 'معدل الإنجاز الأسبوعي');
  assert.equal(weekRate, undefined, 'timer-specific summaries replace the misleading mixed-duration KPI');

  const taskPlot = ctx.chartCalls.chartTasks.data;
  assert.equal(taskPlot.at(-1).value, 0, 'today has a task record, but it is not completed');
  assert.equal(taskPlot.length, 7, 'future-dated tasks do not extend the last-seven-days chart');
  assert.ok(taskPlot.slice(0, -1).some(point => point.value === null), 'days without tasks remain missing, not zero');
  const completionPlot = ctx.chartCalls.chartCompletion.data;
  assert.ok(completionPlot.some(point => point.value === null), 'days without tasks keep a null completion value');
  const weekdayPlot = ctx.chartCalls.chartWeekday.data;
  assert.ok(weekdayPlot.some(point => point.value === null), 'weekdays with no recorded task or session stay missing');
  assert.equal(ctx.chartCalls.chartWeekday.opts.valueFormat(null), '—');
  assert.equal(ctx.chartCalls.chartDonut.opts.centerValue, 0.2, 'future sessions do not inflate the timer total');
});
