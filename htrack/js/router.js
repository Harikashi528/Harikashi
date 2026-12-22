/* ============================================================
   H-Track — router.js
   Hash based router: #/home #/tasks #/schedule #/timer #/goals #/stats
   ============================================================ */
(function (global) {
  'use strict';

  var U = global.HT.Utils;
  var PAGES = ['home', 'tasks', 'schedule', 'timer', 'goals', 'stats'];
  var META = {
    home:    { eyebrow: 'لوحة التحكم', title: 'الرئيسية' },
    tasks:   { eyebrow: 'المهام اليومية', title: 'مهام اليوم' },
    schedule:{ eyebrow: 'الجدول الدراسي', title: 'جدول الأسبوع' },
    timer:   { eyebrow: 'تتبع الوقت', title: 'مؤقت الإنجاز' },
    goals:   { eyebrow: 'الأهداف', title: 'أهدافي' },
    stats:   { eyebrow: 'الإحصائيات', title: 'لوحة الأرقام' }
  };
  var current = null;

  function parseHash() {
    var hash = String(location.hash || '').replace(/^#\/?/, '').split('?')[0];
    if (!hash) return 'home';
    return PAGES.indexOf(hash) > -1 ? hash : 'home';
  }

  function show(page) {
    U.$$('.page').forEach(function (el) {
      el.classList.toggle('is-active', el.getAttribute('data-page') === page);
    });
    U.$$('#mainNav .nav-item').forEach(function (el) {
      el.classList.toggle('is-active', el.getAttribute('data-page') === page);
    });
    U.$$('.tabbar .tab').forEach(function (el) {
      el.classList.toggle('is-active', el.getAttribute('data-page') === page);
    });

    var meta = META[page] || META.home;
    var ey = document.getElementById('topEyebrow');
    var ti = document.getElementById('topTitle');
    if (ey) ey.textContent = meta.eyebrow;
    if (ti) ti.textContent = meta.title;
    document.title = 'H-Track — ' + meta.title;

    current = page;
    renderCurrent();
    closeDrawer();
    /* smooth scroll only when the document can actually scroll */
    var doc = document.documentElement;
    if (doc.scrollHeight > window.innerHeight + 40) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      window.scrollTo(0, 0);
    }
  }

  function renderCurrent() {
    if (!current) return;
    var mod = global.HT.Pages && global.HT.Pages[current];
    if (mod && mod.render) {
      try { mod.render(); } catch (e) { console.error('[H-Track] render error on ' + current, e); }
    }
  }

  function go(page) {
    if (PAGES.indexOf(page) === -1) page = 'home';
    if (location.hash === '#/' + page) { show(page); return; }
    location.hash = '#/' + page;
  }

  function closeDrawer() {
    var sb = document.getElementById('sidebar');
    var bd = document.getElementById('drawerBackdrop');
    if (sb) sb.classList.remove('is-open');
    if (bd) bd.hidden = true;
  }

  function init() {
    window.addEventListener('hashchange', function () { show(parseHash()); });
    show(parseHash());
  }

  global.HT = global.HT || {};
  global.HT.Router = { init: init, go: go, show: show, renderCurrent: renderCurrent, closeDrawer: closeDrawer, get current() { return current; } };
})(window);
