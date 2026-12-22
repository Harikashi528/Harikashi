/* ============================================================
   H-Track — utils.js
   Helpers: DOM, dates (week starts Saturday), formatting, ids
   ============================================================ */
(function (global) {
  'use strict';

  var DAYS = ['السبت', 'الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];
  var DAYS_SHORT = ['سبت', 'أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'];
  var MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function uid() {
    return 'id_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }

  function pad(n) { return n < 10 ? '0' + n : String(n); }

  /* ---- clock ---- */
  function fmtClock(totalSeconds) {
    var s = Math.max(0, Math.floor(totalSeconds || 0));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return pad(h) + ':' + pad(m) + ':' + pad(sec);
  }

  /* minutes -> "2 س 30 د" */
  function fmtDuration(minutes) {
    var m = Math.max(0, Math.round(minutes || 0));
    if (m < 60) return m + ' د';
    var h = Math.floor(m / 60), rest = m % 60;
    return rest ? h + ' س ' + rest + ' د' : h + ' س';
  }

  /* minutes -> "2.5" (decimal hours) */
  function toHours(minutes) { return Math.round((minutes || 0) / 6) / 10; }

  function fmtHoursLabel(minutes) {
    var h = toHours(minutes);
    return (h % 1 === 0 ? h : h.toFixed(1)) + ' س';
  }

  /* ---- dates (local time, no UTC shifting) ---- */
  function toISO(date) {
    var d = date instanceof Date ? date : new Date(date);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function parseISO(iso) {
    if (!iso) return new Date();
    var parts = String(iso).split('-');
    if (parts.length === 3) {
      return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 0, 0, 0, 0);
    }
    var d = new Date(iso);
    return isNaN(d.getTime()) ? new Date() : d;
  }

  function todayISO() { return toISO(new Date()); }

  function addDays(iso, delta) {
    var d = parseISO(iso);
    d.setDate(d.getDate() + delta);
    return toISO(d);
  }

  /* Saturday = 0 ... Friday = 6 */
  function dayIndex(dateOrIso) {
    var d = typeof dateOrIso === 'string' ? parseISO(dateOrIso) : (dateOrIso || new Date());
    return (d.getDay() + 1) % 7;
  }

  function dayName(idx) { return DAYS[idx] || ''; }
  function dayShort(idx) { return DAYS_SHORT[idx] || ''; }

  /* start of week (Saturday) containing given date */
  function weekStart(dateOrIso) {
    var d = typeof dateOrIso === 'string' ? parseISO(dateOrIso) : new Date(dateOrIso || new Date());
    var idx = dayIndex(d);
    d.setDate(d.getDate() - idx);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  function weekStartISO(dateOrIso) { return toISO(weekStart(dateOrIso)); }

  function fmtDateAr(iso, opts) {
    var d = parseISO(iso);
    opts = opts || {};
    var wd = opts.short ? '' : DAYS[dayIndex(d)] + '، ';
    var mo = MONTHS[d.getMonth()];
    if (opts.noYear) return wd + d.getDate() + ' ' + mo;
    return wd + d.getDate() + ' ' + mo + ' ' + d.getFullYear();
  }

  function fmtDateTimeAr(ts) {
    var d = new Date(ts);
    var h = d.getHours(), m = d.getMinutes();
    var ampm = h < 12 ? 'ص' : 'م';
    var hh = h % 12; if (hh === 0) hh = 12;
    return DAYS[dayIndex(d)] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' · ' + hh + ':' + pad(m) + ' ' + ampm;
  }

  /* "HH:MM" -> minutes from midnight */
  function toMinutes(hhmm) {
    if (!hhmm) return 0;
    var p = String(hhmm).split(':');
    return Number(p[0]) * 60 + Number(p[1] || 0);
  }

  function fmtTimeAr(hhmm) {
    if (!hhmm) return '';
    var p = String(hhmm).split(':');
    var h = Number(p[0]), m = Number(p[1] || 0);
    var ampm = h < 12 ? 'ص' : 'م';
    var hh = h % 12; if (hh === 0) hh = 12;
    return hh + ':' + pad(m) + ' ' + ampm;
  }

  /* relative day label for session history */
  function relDayLabel(iso) {
    var t = todayISO();
    if (iso === t) return 'اليوم';
    if (iso === addDays(t, -1)) return 'أمس';
    if (iso === addDays(t, 1)) return 'غداً';
    return fmtDateAr(iso, { short: true });
  }

  function daysBetween(a, b) {
    var da = parseISO(a), db = parseISO(b);
    return Math.round((db - da) / 86400000);
  }

  /* ---- misc ---- */
  function debounce(fn, wait) {
    var t;
    return function () {
      var ctx = this, args = arguments;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(ctx, args); }, wait || 220);
    };
  }

  function greetingFor(hour) {
    if (hour < 5) return 'ليلة موفقة';
    if (hour < 12) return 'صباح الخير';
    if (hour < 17) return 'نهار سعيد';
    if (hour < 21) return 'مساء الخير';
    return 'مساء الخير';
  }

  global.HT = global.HT || {};
  global.HT.Utils = {
    $: $, $$: $$, esc: esc, uid: uid, clamp: clamp, pad: pad,
    DAYS: DAYS, DAYS_SHORT: DAYS_SHORT, MONTHS: MONTHS,
    fmtClock: fmtClock, fmtDuration: fmtDuration, fmtHoursLabel: fmtHoursLabel, toHours: toHours,
    toISO: toISO, parseISO: parseISO, todayISO: todayISO, addDays: addDays,
    dayIndex: dayIndex, dayName: dayName, dayShort: dayShort,
    weekStart: weekStart, weekStartISO: weekStartISO,
    fmtDateAr: fmtDateAr, fmtDateTimeAr: fmtDateTimeAr, relDayLabel: relDayLabel, daysBetween: daysBetween,
    toMinutes: toMinutes, fmtTimeAr: fmtTimeAr,
    debounce: debounce, greetingFor: greetingFor
  };
})(window);
